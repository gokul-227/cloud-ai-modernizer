"""Review report export: one complete, self-contained document per review (JSON, Markdown or HTML).

The report is built only from what the review stored: findings exactly as persisted (secrets were
already redacted by the analyzers, and nothing here re-reads source files), the stored profile and
coverage. AI-produced sections are labelled as such. All text from repositories, documents and AI
output is untrusted and is escaped in HTML; Mermaid diagrams are rendered client-side with
``securityLevel: strict`` and always fall back to their source as a code block.
"""

from __future__ import annotations

import base64
import hashlib
import html
import json
import re
from datetime import UTC, datetime
from typing import Any

from acf.domains.review import lineage, pillars
from acf.domains.review.cloud_map import CLOUD_LABEL, target_clouds
from acf.domains.review.models import AREAS, SEVERITIES
from acf.domains.review.postprocess import NEEDS_VERIFICATION

AREA_LABEL = {
    "requirements": "Requirements",
    "architecture": "Architecture",
    "cloud": "Cloud",
    "features": "Features",
    "bugs": "Bugs",
    "security": "Security",
    "code_quality": "Code quality",
    "performance": "Performance",
    "cost": "Cost",
}
SEV_RANK = {s: i for i, s in enumerate(SEVERITIES)}
DEP_ROLLUP = "dep.rollup"
REPORT_VERSION = 1


def _d(v: object) -> dict[str, Any]:
    return v if isinstance(v, dict) else {}


def _l(v: object) -> list[Any]:
    return v if isinstance(v, list) else []


def _iso(v: datetime | None) -> str | None:
    return v.isoformat() if v else None


def _finding(f: Any) -> dict[str, Any]:
    return {
        "id": str(f.id),
        "area": f.area,
        "severity": f.severity,
        "title": f.title,
        "description": f.description,
        "recommendation": f.recommendation,
        "rule_id": f.rule_id,
        "origin": f.origin,
        "confidence": f.confidence,
        "effort": f.effort,
        "status": f.status,
        "status_reason": f.status_reason,
        "evidence": list(f.evidence or []),  # as stored: analyzers redact secrets before persisting
    }


REQ_TITLE = {
    "requirements": "Refined requirements",
    "inferred_from_code": "Inferred product capabilities (inferred from code)",
}


def finding_counts(items: list[dict[str, Any]]) -> tuple[dict[str, int], dict[str, int]]:
    """Severity counts as the API computes them (reviews._counts_many): per-package dependency findings
    under a roll-up and AI claims awaiting verification are not severity-counted but reported separately."""
    has_rollup = any(f["rule_id"] == DEP_ROLLUP for f in items)
    counts: dict[str, int] = {}
    separate = {"dependencies_rollup": 0, "needs_verification": 0}
    for f in items:
        if any(isinstance(e, dict) and e.get("type") == NEEDS_VERIFICATION for e in f.get("evidence") or []):
            separate["needs_verification"] += 1
        elif has_rollup and f["rule_id"].startswith("dep.") and f["rule_id"] != DEP_ROLLUP:
            separate["dependencies_rollup"] += 1
        else:
            counts[f["severity"]] = counts.get(f["severity"], 0) + 1
    return counts, separate


REPORT_ENDPOINTS = 200


def _module_summary(mg: dict[str, Any]) -> str:
    n = len(_l(mg.get("cycles")))
    cyc = f"{n} circular dependency group{'s' if n != 1 else ''}" if n else "no circular dependencies"
    cut = " The diagram shows the first edges only." if mg.get("truncated") else ""
    return f"{mg.get('modules')} modules, {mg.get('edges')} import links between them, {cyc}.{cut}"


def _module_md(mg: dict[str, Any]) -> list[str]:
    if not mg.get("modules"):
        return []
    o = ["", "### Module dependencies", "", _module_summary(mg)]
    for g in _l(mg.get("cycles"))[:10]:
        for loop in _l(_d(g).get("loops"))[:1]:
            hops = [_d(i) for i in _l(loop)]
            o.append(
                "- Cycle: "
                + " -> ".join(f"`{_md(i.get('from'))}`" for i in hops)
                + " ("
                + "; ".join(f"{_md(i.get('path'))}:{_md(i.get('line'))}" for i in hops)
                + ")"
            )
    if mg.get("mermaid"):
        o += ["", "```mermaid", str(mg["mermaid"]), "```"]
    return o


def _scored(f: dict[str, Any]) -> bool:
    return not any(isinstance(e, dict) and e.get("type") == NEEDS_VERIFICATION for e in f.get("evidence") or [])


_SEPARATE_LABEL = (
    ("dependencies_rollup", "grouped dependency advisories"),
    ("needs_verification", "unverified AI claims"),
)


def _separately(h: dict[str, Any]) -> str:
    sep = h.get("counted_separately") or {}
    parts = [f"{sep[k]} {label}" for k, label in _SEPARATE_LABEL if sep.get(k)]
    return f"; not counted: {', '.join(parts)}" if parts else ""


def build(review: Any, project: Any, findings: list[Any]) -> dict[str, Any]:
    """The structured report (also the JSON export)."""
    profile, coverage = _d(review.profile), _d(review.coverage)
    ai = _d(profile.get("ai"))
    targets = _d(profile.get("target_architectures"))
    items = sorted(
        (_finding(f) for f in findings), key=lambda f: (SEV_RANK.get(f["severity"], 9), f["area"], f["title"])
    )
    deps = [f for f in items if f["rule_id"].startswith("dep.") and f["rule_id"] != DEP_ROLLUP]
    rollup = next((f for f in items if f["rule_id"] == DEP_ROLLUP), None)
    main = [f for f in items if not (rollup and f["rule_id"].startswith("dep.") and f["rule_id"] != DEP_ROLLUP)]
    grouped: dict[str, dict[str, list[dict[str, Any]]]] = {}
    for f in main:
        grouped.setdefault(f["area"], {}).setdefault(f["severity"], []).append(f)
    counts, counted_separately = finding_counts(items)
    per_cloud = {
        c: {
            "cloud": t.get("cloud", CLOUD_LABEL[c]),
            "platform": t.get("platform"),
            "rows": _l(t.get("rows")),
            "mermaid": t.get("mermaid"),
        }
        for c, t in target_clouds(targets).items()  # new {clouds: ...} shape and older reviews
    }
    narrative = _d(profile.get("architecture_narrative"))
    ai_cov = _d(coverage.get("ai"))
    return {
        "report_version": REPORT_VERSION,
        "generated_at": datetime.now(UTC).isoformat(),
        "header": {
            "project": getattr(project, "name", None),
            "sample": _d(getattr(project, "settings", None)).get("sample") is True,
            "review_id": str(review.id),
            "status": review.status,
            "created_at": _iso(review.created_at),
            "finished_at": _iso(review.finished_at),
            "product_stage": review.product_stage,
            "preferred_cloud": review.target_cloud or "undecided",
            "overall_score": review.overall_score,
            "scores": {a: _d(review.scores).get(a) for a in AREAS},
            "finding_counts": counts,
            "counted_separately": counted_separately,
        },
        "executive_summary": {
            "summary": review.summary,
            "product_understanding": ai.get("product_understanding"),
            "origin": "ai" if ai_cov.get("used") and review.summary else "none",
        },
        "refined_requirements": {
            "origin": "ai",
            "basis": ai.get("requirements_basis") or "requirements",
            "title": REQ_TITLE.get(str(ai.get("requirements_basis")), REQ_TITLE["requirements"]),
            "items": _l(ai.get("requirements_refined")),
        },
        "current_architecture": {
            "origin": "deterministic",
            "mermaid": targets.get("current_mermaid"),
            "components": _l(_d(profile.get("current_architecture")).get("nodes")),
            "tooling": _l(targets.get("tooling")),
        },
        "data_lineage": {"origin": "deterministic", **lineage.mermaid(_d(profile.get("pipelines")))},
        "data_engineering": _data_engineering(_d(profile.get("pipelines")), items),
        "cloud_options": {
            "origin": "ai",
            "options": _d(ai.get("cloud_options")),
            "recommended_cloud": ai.get("recommended_cloud")
            or _d(profile.get("cloud_recommendation")).get("recommended"),
            "recommendation_reason": ai.get("recommendation_reason")
            or _d(profile.get("cloud_recommendation")).get("reason"),
            "deterministic": _d(profile.get("cloud_recommendation")) or None,
        },
        "target_architectures": {"origin": "deterministic", "clouds": per_cloud},
        "migration_plan": {
            "origin": "ai",
            "available": bool(narrative.get("phases")),
            "kind": narrative.get("kind") or "migration",
            "title": "Build plan" if narrative.get("kind") == "build_plan" else "Migration plan",
            "phases": _l(narrative.get("phases")),
            "risks": _l(narrative.get("risks")),
            "rationale": narrative.get("rationale"),
            "model": narrative.get("model"),
        },
        "pillars": pillars.summary(main, _scored),
        "api_endpoints": _d(profile.get("api_endpoints")),
        "module_graph": _d(profile.get("module_graph")),
        "findings": {
            "total": len(items),
            "by_area": {a: grouped[a] for a in AREAS if a in grouped}
            | {a: v for a, v in grouped.items() if a not in AREAS},
        },
        "dependencies": {
            "rollup": rollup,
            "packages": deps,
            "coverage": _d(coverage.get("dependencies")),
        },
        "suggestions": {"origin": "ai", "items": _l(profile.get("suggestions"))},
        "coverage": {
            "not_analysed": _l(coverage.get("not_analysed")),
            "files_analysed": coverage.get("files_analysed"),
            "excluded": coverage.get("excluded"),
            "dependencies": coverage.get("dependencies"),
            "cloud": coverage.get("cloud"),
            "ai": {k: v for k, v in ai_cov.items() if k in ("used", "model", "reason", "partial", "partial_reason")}
            | {
                "retries_pending": sorted(
                    k for k in ("cloud_retry", "narrative_retry", "review_retry") if _d(ai_cov.get(k)).get("pending")
                )
            },
            "limitations": _limitations(coverage),
        },
    }


# Rule id -> technology (same grouping as the Data pipelines tab).
DATA_FAMILIES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"^data\.glue\."), "AWS Glue"),
    (re.compile(r"^data\.redshift\."), "Amazon Redshift"),
    (re.compile(r"^data\.(?:spark\.|driver$)"), "Spark"),
    (re.compile(r"^data\.(?:airflow\.|retry$|catchup$)"), "Airflow"),
    (re.compile(r"^data\.(?:commit|idempotence)$"), "Kafka"),
    (re.compile(r"^data\.emr\."), "Amazon EMR"),
    (re.compile(r"^data\.(?:kinesis|firehose)\."), "Kinesis and Firehose"),
    (re.compile(r"^data\.msk\."), "Amazon MSK"),
    (re.compile(r"^data\.lambda\."), "Lambda stream consumers"),
    (re.compile(r"^data\.sfn\."), "Step Functions"),
    (re.compile(r"^data\.snowflake\."), "Snowflake"),
    (re.compile(r"^data\.databricks\."), "Databricks"),
    (re.compile(r"^data\.governance\."), "Data governance"),
    (re.compile(r"^data\.legacy_etl$"), "Legacy ETL"),
    (re.compile(r"^data\.(?:star|cross|filter|where|tests)$"), "SQL and dbt"),
]


def data_technology(rule_id: str) -> str:
    return next((name for pattern, name in DATA_FAMILIES if pattern.match(rule_id)), "Other")


def _data_engineering(pipelines: dict[str, Any], items: list[dict[str, Any]]) -> dict[str, Any]:
    techs: dict[str, int] = {}
    for item in _l(pipelines.get("inventory")):
        if isinstance(item, dict):
            techs[str(item.get("tech"))] = techs.get(str(item.get("tech")), 0) + 1
    by_tech: dict[str, list[dict[str, Any]]] = {}
    for f in items:
        if str(f.get("rule_id") or "").startswith("data."):
            by_tech.setdefault(data_technology(f["rule_id"]), []).append(
                {k: f[k] for k in ("severity", "title", "rule_id", "recommendation")}
            )
    lake = _d(pipelines.get("lake")) or None
    governance = _d(pipelines.get("governance")) or None
    score = _d(pipelines.get("score")) or None
    drivers = [d for d in _l(pipelines.get("cost_drivers")) if isinstance(d, dict)]
    return {
        "score": score,
        "cost_drivers": drivers,
        "origin": "deterministic",
        "available": bool(techs or by_tech or lake or governance or drivers),
        "lake": lake,
        "governance": governance,
        "technologies": [{"tech": t, "count": n} for t, n in sorted(techs.items(), key=lambda kv: (-kv[1], kv[0]))],
        "findings_by_technology": by_tech,
        "truncated": bool(pipelines.get("truncated")),
    }


COST_DRIVER_NOTE = (
    "What each service bills by and the setting in this repository that multiplies it. No prices: they depend on "
    "region, contract and usage."
)


def _governance_lines(g: dict[str, Any]) -> list[str]:
    yes = {True: "yes", False: "none found"}
    out = []
    if g.get("dbt_models"):
        out.append(f"dbt models with tests: {g['dbt_tested']} of {g['dbt_models']} ({g['test_coverage']}%)")
    out.append("Data quality frameworks: " + (", ".join(map(str, _l(g.get("frameworks")))) or "none found"))
    if g.get("pii_columns"):
        out.append(
            f"Columns named like personal data: {g['pii_columns']}, without tags: {g['pii_unprotected']}"
            f" (masking policies: {yes[bool(g.get('masking_policies'))]})"
        )
    out.append(f"Data contracts: {yes[bool(g.get('contracts'))]}; ownership metadata: {yes[bool(g.get('ownership'))]}")
    return out


def _lineage_note(dl: dict[str, Any]) -> str:
    note = "Inputs and outputs named in the code (names set at run time may be missing)."
    if dl.get("truncated"):
        note += f" Showing {dl.get('edges')} of {dl.get('total')} links."
    return note


def _limitations(coverage: dict[str, Any]) -> list[str]:
    out = [
        "Static review: code was read, not executed; reachability of vulnerable dependencies is not analysed.",
        "Secrets found in sources are redacted in evidence and never included in this report.",
    ]
    na = _l(coverage.get("not_analysed"))
    if na:
        out.append("Not analysed: " + ", ".join(AREA_LABEL.get(a, a) for a in na) + ".")
    ai = _d(coverage.get("ai"))
    if not ai.get("used"):
        out.append(f"AI review not used ({ai.get('reason') or 'unavailable'}); AI sections are empty.")
    elif ai.get("partial"):
        out.append(f"AI review partial: {ai.get('partial_reason') or 'some AI sections are missing'}.")
    else:
        out.append("AI-generated sections are labelled; AI findings may need verification.")
    deps = _d(coverage.get("dependencies"))
    if deps and not deps.get("checked", True):
        why = deps.get("reason") or deps.get("error") or "unavailable"
        out.append(f"Dependency vulnerabilities not checked ({why}).")
    cloud = _d(coverage.get("cloud"))
    if cloud and not cloud.get("checked"):
        out.append(f"Cloud account not scanned ({cloud.get('reason') or 'not connected'}).")
    return out


# ---------------------------------------------------------------- Markdown


def _md(v: object) -> str:
    """One-line Markdown-safe text (tables and headings)."""
    return str(v if v is not None else "").replace("\n", " ").replace("|", "\\|").strip()


def _ev_line(e: dict[str, Any]) -> str:
    t = e.get("type")
    if t in ("code", "document"):
        loc = str(e.get("path") or e.get("source") or "")
        if e.get("line"):
            loc += f":{e['line']}"
        snip = f" — `{_md(e['snippet'])[:200].replace('`', "'")}`" if e.get("snippet") else ""
        return f"{loc}{snip}"
    if t == "advisory":
        return f"advisory {e.get('id', '')} {e.get('url', '')}".strip()
    if t == "ai_reasoning":
        return "AI reasoning (no code location)"
    if t == "ai_context":
        return f"AI also noted: {_md(e.get('title'))}"
    if t == "needs_verification":
        return f"Needs verification: {_md(e.get('reason'))}"
    if t == "rollup":
        return f"{e.get('packages')} packages, {e.get('advisories')} advisories"
    return _md(json.dumps({k: v for k, v in e.items() if k != "type"}, default=str))[:200]


def _score(v: object) -> str:
    return "not analysed" if v is None else str(round(float(v)))  # type: ignore[arg-type]


def to_markdown(r: dict[str, Any]) -> str:
    h = r["header"]
    o: list[str] = [f"# Product review report — {_md(h['project'])}", ""]
    if h.get("sample"):
        o += ["> **Sample:** a review of a small made-up project, not of your code.", ""]
    o += [
        f"- **Date:** {h['finished_at'] or h['created_at']}",
        f"- **Product stage:** {h['product_stage']}",
        f"- **Preferred cloud:** {h['preferred_cloud']}",
        f"- **Overall score:** {_score(h['overall_score'])}",
        f"- **Findings:** {sum(h['finding_counts'].values())} "
        + "("
        + ", ".join(f"{h['finding_counts'][s]} {s}" for s in SEVERITIES if s in h["finding_counts"])
        + _separately(h)
        + ")",
        "",
        "| Area | Score |",
        "| --- | --- |",
    ]
    o += [f"| {AREA_LABEL[a]} | {_score(v)} |" for a, v in h["scores"].items()]
    es = r["executive_summary"]
    o += ["", "## Executive summary", ""]
    o.append(("_AI-generated._ " if es["origin"] == "ai" else "") + (es["summary"] or "No summary available."))
    if es.get("product_understanding"):
        o += ["", f"**Product understanding (AI):** {es['product_understanding']}"]
    reqs = r["refined_requirements"]["items"]
    o += ["", f"## {r['refined_requirements']['title']} (AI)", ""]
    o += [f"{i}. {_md(x)}" for i, x in enumerate(reqs, 1)] or ["None produced."]
    ca = r["current_architecture"]
    o += ["", "## Current architecture", ""]
    if ca["mermaid"]:
        o += ["```mermaid", str(ca["mermaid"]), "```"]
    else:
        o.append("No architecture was extracted (no code sources).")
    if ca["tooling"]:
        o += ["", "Tooling (not migrated): " + ", ".join(_md(t) for t in ca["tooling"])]
    o += _module_md(r.get("module_graph") or {})
    de, dl = r.get("data_engineering") or {}, r.get("data_lineage") or {}
    if de.get("available") or dl.get("mermaid"):
        o += ["", "## Data engineering", ""]
        if sc := de.get("score"):
            o += [f"**Data platform score: {sc['value']}/100.** {sc['method']}", ""]
        if de.get("technologies"):
            o.append("Found: " + ", ".join(f"{_md(t['tech'])} ({t['count']})" for t in de["technologies"]) + ".")
        if de.get("truncated"):
            o.append("The pipeline scan reached its limit; some items are missing.")
        if lh := de.get("lake"):
            o += [
                "",
                f"### Lakehouse readiness: {lh['met']} of {lh['total']} ({lh['score']}%)",
                "",
                str(lh["basis"]),
                "",
            ]
            for i in _l(lh.get("items")):
                where_ev = _d(i.get("evidence"))
                where = (
                    f" ({_md(where_ev.get('path'))}:{where_ev.get('line')})"
                    if where_ev
                    else f": {_md(i.get('advice'))}"
                )
                o.append(f"- {'Met' if i.get('met') else 'Missing'}: {_md(i.get('label'))}{where}")
        if de.get("cost_drivers"):
            o += ["", "### Cost drivers", "", COST_DRIVER_NOTE, ""]
            for d in de["cost_drivers"]:
                o.append(
                    f"- {_md(d['service'])}: {_md(d['driver'])}. {_md(d['detail'])} ({_md(d['path'])}:{d['line']})"
                )
        if gv := de.get("governance"):
            o += ["", "### Data quality and governance", "", str(gv["basis"]), ""]
            o += [f"- {line}" for line in _governance_lines(gv)]
        for tech, found in (de.get("findings_by_technology") or {}).items():
            o += ["", f"### {_md(tech)} ({len(found)})", ""]
            o += [f"- **{_md(f['severity'])}** {_md(f['title'])}: {_md(f['recommendation'])}" for f in found]
        if dl.get("mermaid"):
            o += ["", "### Data lineage", "", _lineage_note(dl), "", "```mermaid", str(dl["mermaid"]), "```"]
    co = r["cloud_options"]
    o += ["", "## Cloud options (AI)", ""]
    if co["options"]:
        if co["recommended_cloud"]:
            rec = CLOUD_LABEL.get(co["recommended_cloud"], co["recommended_cloud"])
            o += [f"**Recommended:** {rec} — {co['recommendation_reason'] or ''}", ""]
        for key, opt in co["options"].items():
            opt = _d(opt)
            o += [f"### {_md(opt.get('cloud') or CLOUD_LABEL.get(key, key))}", "", str(opt.get("overview") or "")]
            comps = _l(opt.get("components"))
            if comps:
                o += ["", "| Component | Service | Why |", "| --- | --- | --- |"]
                o += [f"| {_md(c.get('name'))} | {_md(c.get('service'))} | {_md(c.get('why'))} |" for c in comps]
            for label, k in (("Strengths", "strengths"), ("Trade-offs", "trade_offs")):
                if _l(opt.get(k)):
                    o += ["", f"**{label}:**"] + [f"- {_md(x)}" for x in opt[k]]
            cost = _d(opt.get("relative_cost"))
            if cost.get("level"):
                o += ["", f"**Relative cost:** {cost['level']} — {_md(cost.get('reasoning'))}"]
            o.append("")
    else:
        o.append("Not available (AI cloud options were not produced).")
    o += ["", "## Target architecture per cloud", ""]
    clouds = r["target_architectures"]["clouds"]
    if not clouds:
        o.append("Not available (no architecture extracted).")
    for c in clouds.values():
        o += [f"### {_md(c['cloud'])}", ""]
        if c.get("platform"):
            o += [f"Platform: {_md(c['platform'])}", ""]
        o += ["| Component | Current | Target service | Strategy |", "| --- | --- | --- | --- |"]
        o += [
            f"| {_md(x.get('name'))} | {_md(x.get('current'))} | {_md(x.get('service'))} | {_md(x.get('strategy'))} |"
            for x in c["rows"]
        ]
        if c.get("mermaid"):
            o += ["", "```mermaid", str(c["mermaid"]), "```"]
        o.append("")
    mp = r["migration_plan"]
    o += ["", f"## {mp['title']} (AI-generated)", ""]
    if mp["available"]:
        if mp["rationale"]:
            o += [str(mp["rationale"]), ""]
        for i, p in enumerate(mp["phases"], 1):
            o.append(f"{i}. **{_md(p.get('name'))}**")
            o += [
                f"   - `{_md(c.get('id'))}` — {c.get('strategy')}: {_md(c.get('why'))}" for c in _l(p.get("components"))
            ]
        if mp["risks"]:
            o += ["", "**Risks:**"] + [f"- {_md(x)}" for x in mp["risks"]]
    else:
        o.append("Not available.")
    ep = r.get("api_endpoints") or {}
    if ep.get("total"):
        shown = _l(ep.get("endpoints"))[:REPORT_ENDPOINTS]
        o += ["", f"## API endpoints ({ep['total']})", "", "| Service | Method | Path | Source |", "|---|---|---|---|"]
        o += [
            f"| {_md(e.get('service'))} | {_md(e.get('method'))} | `{_md(e.get('path'))}` | "
            f"{_md(e.get('file'))}:{_md(e.get('line'))} |"
            for e in shown
        ]
        if ep["total"] > len(shown):
            o.append(f"\n_{ep['total'] - len(shown)} more endpoints are listed in the review._")
    pl = r.get("pillars")
    if pl:
        o += [
            "",
            "## Architecture pillars",
            "",
            f"_{_md(pl['disclaimer'])}_",
            "",
            "| Pillar | Open findings | Critical | High | Medium | Low | Info |",
            "|---|---|---|---|---|---|---|",
        ]
        o += [
            f"| {p['label']} | {p['total']} | " + " | ".join(str(p["counts"].get(s, 0)) for s in SEVERITIES) + " |"
            for p in pl["pillars"]
        ]
        for p in pl["pillars"]:
            if p["top"]:
                o.append(f"- **{p['label']}**: " + "; ".join(_md(t) for t in p["top"]))
    fs = r["findings"]
    o += ["", f"## Findings ({fs['total']})", ""]
    for area, by_sev in fs["by_area"].items():
        o += [f"### {AREA_LABEL.get(area, area)}", ""]
        for sev in SEVERITIES:
            for f in by_sev.get(sev, []):
                tags = [sev]
                if f["origin"] == "ai":
                    tags.append(f"AI {round(f['confidence'] * 100)}%")
                if f["status"] != "open":
                    tags.append(f["status"])
                o += [f"#### [{', '.join(tags)}] {_md(f['title'])}", "", f["description"], ""]
                o += [f"**How to fix:** {f['recommendation']}", ""]
                ev = [_ev_line(e) for e in f["evidence"] if isinstance(e, dict)]
                if ev:
                    o += ["Evidence:"] + [f"- {x}" for x in ev[:20]] + [""]
    dp = r["dependencies"]
    o += ["## Dependency roll-up", ""]
    if dp["rollup"]:
        o += [_md(dp["rollup"]["title"]), "", dp["rollup"]["description"], ""]
        o += ["| Package finding | Severity |", "| --- | --- |"]
        o += [f"| {_md(f['title'])} | {f['severity']} |" for f in dp["packages"]]
    else:
        o.append("No vulnerable dependencies reported.")
    sg = r["suggestions"]["items"]
    o += ["", "## Suggestions (AI, not counted in the score)", ""]
    o += [
        f"- **{_md(s.get('title'))}** ({s.get('kind')}, effort {s.get('effort') or '?'}): {_md(s.get('why'))}"
        for s in sg
    ]
    if not sg:
        o.append("None.")
    cv = r["coverage"]
    o += ["", "## Coverage and limitations", ""]
    o.append(f"- Files analysed: {cv['files_analysed'] or 0}")
    ai = cv["ai"]
    o.append(
        f"- AI: {'used' if ai.get('used') else 'not used'}"
        + (f" ({ai['model']})" if ai.get("model") else "")
        + (f" — {ai['reason']}" if ai.get("reason") else "")
        + (f"; retries pending: {', '.join(ai['retries_pending'])}" if ai.get("retries_pending") else "")
    )
    o += [f"- {x}" for x in cv["limitations"]]
    o += ["", f"_Generated {r['generated_at']} · review {h['review_id']}_", ""]
    return "\n".join(o)


# ---------------------------------------------------------------- HTML

# Exact version (the one apps/web ships) and a CSP limited to that package path: a new or compromised
# release on the CDN cannot run in a report page.
MERMAID_VERSION = "11.17.2"
MERMAID_BASE = f"https://cdn.jsdelivr.net/npm/mermaid@{MERMAID_VERSION}/dist/"
MERMAID_SRC = MERMAID_BASE + "mermaid.esm.min.mjs"
MERMAID_INIT = (
    f"import mermaid from '{MERMAID_SRC}';"
    "mermaid.initialize({startOnLoad:false,securityLevel:'strict',theme:'neutral'});"
    "mermaid.run({querySelector:'pre.mermaid'}).catch(()=>{});"
)
MERMAID_HASH = "sha256-" + base64.b64encode(hashlib.sha256(MERMAID_INIT.encode()).digest()).decode()


def csp(diagrams: bool) -> str:
    """Content-Security-Policy for the HTML report: no script except the pinned Mermaid loader."""
    script = f"'{MERMAID_HASH}' {MERMAID_BASE}" if diagrams else "'none'"
    return (
        f"default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; "
        f"script-src {script}; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; "
        # Opaque origin: the shared report is served on the app's origin, and nothing in it may reach the
        # signed-in app's storage there.
        f"sandbox{' allow-scripts' if diagrams else ''}"
    )


CSS = """
:root{--fg:#0f172a;--muted:#64748b;--line:#e2e8f0;--brand:#4f46e5}
*{box-sizing:border-box}body{font:14px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:var(--fg);
max-width:960px;margin:0 auto;padding:32px 24px}h1{font-size:26px;margin:0 0 4px}h2{font-size:20px;margin:32px 0 8px;
border-bottom:2px solid var(--line);padding-bottom:4px}h3{font-size:16px;margin:20px 0 6px}h4{font-size:14px;margin:0}
.muted{color:var(--muted)}table{border-collapse:collapse;width:100%;margin:8px 0}th,td{border:1px solid var(--line);
padding:4px 8px;text-align:left;vertical-align:top}th{background:#f8fafc}.tag{display:inline-block;font-size:11px;
padding:1px 6px;border-radius:4px;background:#eef2ff;color:#3730a3;margin-right:4px;text-transform:uppercase}
.sev-critical,.sev-high{background:#fee2e2;color:#991b1b}.sev-medium{background:#fef3c7;color:#92400e}
.sev-low{background:#f1f5f9;color:#334155}.ai{background:#ede9fe;color:#5b21b6}
.finding{border:1px solid var(--line);border-radius:6px;padding:10px 12px;margin:8px 0;break-inside:avoid}
.fix{background:#ecfdf5;border-left:3px solid #10b981;padding:6px 10px;margin:6px 0}
pre{background:#f8fafc;border:1px solid var(--line);padding:8px;overflow-x:auto;white-space:pre-wrap;font-size:12px}
code{font-size:12px}.score{font-size:40px;font-weight:700}.grid{display:flex;gap:24px;align-items:center}
.noprint{border:1px solid var(--line);background:#f8fafc;border-radius:6px;padding:6px 10px;font-size:12px}
.cover{padding:24px 0 8px}.cover h1{font-size:30px}.lead{font-size:18px;margin:4px 0 16px}
.meta th{width:34%;background:none}.where{margin:2px 0}.index td{font-size:12px}
td,th,code{overflow-wrap:anywhere}
@page{size:A4;margin:16mm 14mm 18mm}
@media print{body{padding:0;max-width:none;font-size:11pt}h1,h2,h3,h4{break-after:avoid;page-break-after:avoid}
h2{break-before:auto}.noprint{display:none}.cover{min-height:240mm;padding-top:40mm}
.cover,.summary,.actions{break-after:page;page-break-after:always}a{color:inherit;text-decoration:none}table{page-break-inside:auto}
thead{display:table-header-group}tr,li,.fix,pre.mermaid,svg{break-inside:avoid;page-break-inside:avoid}
p{orphans:3;widows:3}pre{overflow:visible;white-space:pre-wrap;word-break:break-word}
.tag,.finding,th,.fix{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
"""


def _e(v: object) -> str:
    return html.escape(str(v if v is not None else ""))


def _ev_html(e: dict[str, Any]) -> str:
    t = e.get("type")
    if t in ("code", "document"):
        loc = _e(e.get("path") or e.get("source") or "") + (f":{_e(e['line'])}" if e.get("line") else "")
        snip = f" <code>{_e(str(e['snippet'])[:200])}</code>" if e.get("snippet") else ""
        return f"<li><code>{loc}</code>{snip}</li>"
    return f"<li>{_e(_ev_line(e))}</li>"


def _ai(label: str = "AI-generated") -> str:
    return f'<span class="tag ai">{_e(label)}</span>'


def _mermaid(src: object) -> str:
    return f'<pre class="mermaid">{_e(src)}</pre>' if src else ""


# ------------------------------------------------ client-ready HTML: cover, summary, first actions, limits

SEV_WEIGHT = {"critical": 5, "high": 4, "medium": 3, "low": 2, "info": 1}
EFFORT_DIVISOR = {"S": 1, "M": 2, "L": 3}


def _long_date(v: object) -> str:
    try:
        d = datetime.fromisoformat(str(v))
    except ValueError:
        return str(v or "date not recorded")
    return f"{d.day} {d.strftime('%B %Y')}"


def _where(f: dict[str, Any]) -> str:
    """The first file and line the finding points to, or '' when its evidence names no file."""
    for e in f.get("evidence") or []:
        if isinstance(e, dict) and e.get("path"):
            return str(e["path"]) + (f":{e['line']}" if e.get("line") else "")
    return ""


def _main_findings(r: dict[str, Any]) -> list[dict[str, Any]]:
    rows = [f for by_sev in r["findings"]["by_area"].values() for fs in by_sev.values() for f in fs]
    return sorted(rows, key=lambda f: (SEV_RANK.get(f["severity"], 9), f["area"], f["title"]))


def first_actions(r: dict[str, Any], n: int = 3) -> list[dict[str, Any]]:
    """Open findings ranked as the review page ranks them (Priorities.tsx): severity x confidence / effort.
    AI claims still waiting for verification are left out of a report meant for a client."""

    def weight(f: dict[str, Any]) -> float:
        conf = f["confidence"] if isinstance(f.get("confidence"), int | float) else 1.0
        return SEV_WEIGHT.get(f["severity"], 1) * conf / EFFORT_DIVISOR.get(f.get("effort") or "M", 2)

    rows = [f for f in _main_findings(r) if f["status"] == "open" and _scored(f)]
    return sorted(rows, key=lambda f: -weight(f))[:n]


def _scope(r: dict[str, Any]) -> list[tuple[str, str]]:
    cv = r["coverage"]
    na = set(_l(cv.get("not_analysed")))
    reviewed = [AREA_LABEL.get(a, a) for a in AREAS if a not in na]
    rows = [("Files read", str(cv.get("files_analysed") or 0))]
    ex = _d(cv.get("excluded"))
    if ex.get("excluded_files"):
        why = ", ".join(f"{k}: {v}" for k, v in _d(ex.get("by_reason")).items())
        rows.append(("Files excluded from code rules", f"{ex['excluded_files']}" + (f" ({why})" if why else "")))
    rows.append(("Areas reviewed", ", ".join(reviewed) or "none"))
    if na:
        rows.append(("Areas not analysed", ", ".join(AREA_LABEL.get(a, a) for a in AREAS if a in na)))
    return rows


def plain_summary(r: dict[str, Any]) -> list[str]:
    """A short summary in plain English, built only from the review's own numbers."""
    h, cv = r["header"], r["coverage"]
    files = cv.get("files_analysed")
    when = _long_date(h["finished_at"] or h["created_at"])
    out = [
        f"We reviewed {files} files of {h['project']} on {when}." if files else f"We reviewed {h['project']} on {when}."
    ]
    counts = h["finding_counts"]
    total = sum(counts.values())
    sep_rollup = bool((h.get("counted_separately") or {}).get("dependencies_rollup"))
    if total:
        parts = ", ".join(f"{counts[s]} {s}" for s in SEVERITIES if counts.get(s))
        out.append(f"The review found {total} issue{'s' if total != 1 else ''}: {parts}.")
        per_area: dict[str, int] = {}
        for f in _main_findings(r):
            if _scored(f) and not (f["rule_id"].startswith("dep.") and f["rule_id"] != DEP_ROLLUP and sep_rollup):
                per_area[f["area"]] = per_area.get(f["area"], 0) + 1
        by_area = sorted(
            ((n, a) for a, n in per_area.items()), key=lambda x: (-x[0], AREAS.index(x[1]) if x[1] in AREAS else 99)
        )
        top = [f"{AREA_LABEL.get(a, a)} ({n})" for n, a in by_area[:2] if n]
        if top:
            out.append(f"Most of them are in {' and '.join(top)}.")
    else:
        out.append("The review found no issues in the areas it checked.")
    sep = h.get("counted_separately") or {}
    if sep.get("dependencies_rollup"):
        out.append(f"{sep['dependencies_rollup']} dependency advisories are grouped into one dependency finding.")
    if sep.get("needs_verification"):
        n = sep["needs_verification"]
        out.append(
            f"{n} AI claim{'s' if n != 1 else ''} could not be confirmed in the code and "
            f"{'are' if n != 1 else 'is'} not counted."
        )
    scored = {a: v for a, v in h["scores"].items() if v is not None}
    if h["overall_score"] is not None and scored:
        out.append(
            f"The overall score is {_score(h['overall_score'])} out of 100 (higher is better), the average of the "
            f"{len(scored)} area{'s' if len(scored) != 1 else ''} analysed."
        )
        low, low_v = min(scored.items(), key=lambda kv: float(kv[1]))
        out.append(f"The lowest area score is {AREA_LABEL.get(low, low)} at {_score(low_v)}.")
    else:
        out.append("There is no overall score because no area could be analysed.")
    urgent = sum(
        1 for f in _main_findings(r) if f["status"] == "open" and f["severity"] in ("critical", "high") and _scored(f)
    )
    if urgent:
        out.append(f"{urgent} critical or high issue{'s are' if urgent != 1 else ' is'} still open.")
    return out


def not_checked(r: dict[str, Any]) -> list[str]:
    cv = r["coverage"]
    out = [
        "The code was read, not run: no runtime, load or performance testing and no penetration test.",
        "Whether vulnerable dependency code is actually reachable from the application was not analysed.",
        "Only the files supplied for this review were read; other repositories, live systems and data were not.",
    ]
    na = _l(cv.get("not_analysed"))
    if na:
        out.append("No files for: " + ", ".join(AREA_LABEL.get(a, a) for a in na) + ".")
    ex = _d(cv.get("excluded"))
    if ex.get("excluded_files"):
        out.append(f"{ex['excluded_files']} files were excluded from code rules (for example vendored or generated).")
    if ex.get("skipped_at_load"):
        out.append(f"Files skipped while loading (binary, too large or unreadable): {_ev_text(ex['skipped_at_load'])}.")
    deps = _d(cv.get("dependencies"))
    if deps and not deps.get("checked", True):
        why = deps.get("reason") or deps.get("error") or "unavailable"
        out.append(f"Dependency vulnerabilities were not checked ({why}).")
    cloud = _d(cv.get("cloud"))
    if not cloud.get("checked"):
        out.append(f"No cloud account was scanned ({cloud.get('reason') or 'not connected'}).")
    ai = cv["ai"]
    if not ai.get("used"):
        out.append(f"The AI review did not run ({ai.get('reason') or 'unavailable'}), so AI sections are empty.")
    elif ai.get("partial"):
        out.append(f"The AI review is partial: {ai.get('partial_reason') or 'some AI sections are missing'}.")
    if ai.get("retries_pending"):
        out.append("AI sections still waiting for a retry: " + ", ".join(ai["retries_pending"]) + ".")
    return out


def _ev_text(v: object) -> str:
    if isinstance(v, dict):
        return ", ".join(f"{k}: {n}" for k, n in v.items()) or "0"
    if isinstance(v, list):
        return str(len(v))
    return str(v)


def method(r: dict[str, Any]) -> list[str]:
    ai = r["coverage"]["ai"]
    out = [
        "Rule-based analysers read the supplied files (except those listed as excluded) and report each problem "
        "with the file and line it was found in. The same code gives the same rule-based findings.",
        "Each area is scored from 0 to 100 from its findings: more severe findings lower the score more, further "
        "findings in the same area count progressively less, and dependency advisories count half, capped.",
        "Dependency versions are compared with public vulnerability advisories when that check is switched on "
        "(see What was not checked).",
    ]
    if ai.get("used"):
        out.append(
            "An AI model"
            + (f" ({ai['model']})" if ai.get("model") else "")
            + " wrote the sections marked AI-generated and may add findings with a confidence value. AI findings "
            "that could not be matched to the code are marked for verification and do not affect the scores."
        )
    else:
        out.append("No AI model was used for this review: every finding comes from the rule-based analysers.")
    out.append(
        "Findings are evidence to check, not a guarantee: false positives and missed issues are possible, and "
        "a clean result does not mean the code is free of defects. Secrets found in the code are redacted."
    )
    return out


def to_html(r: dict[str, Any], diagrams: bool = True) -> str:
    h = r["header"]
    b: list[str] = []
    b.append(
        '<p class="noprint">To save this report as a PDF, use your browser\'s Print command and choose '
        '"Save as PDF". Pages break between findings and tables keep their headings.</p>'
    )
    # Cover: project, date and scope on a page of their own when printed.
    b.append('<section class="cover"><p class="muted">Software review report</p>')
    if h.get("sample"):
        b.append(
            '<p class="tag">Sample</p><p><strong>This is a sample review of a small made-up project. '
            "It was not made from your code.</strong></p>"
        )
    b.append(f"<h1>Product review report — {_e(h['project'])}</h1>")
    b.append(f"<p class='lead'>{_e(_long_date(h['finished_at'] or h['created_at']))}</p><table class='meta'>")
    meta = [
        *_scope(r),
        ("Product stage", str(h["product_stage"] or "not set")),
        ("Preferred cloud", str(h["preferred_cloud"])),
        ("Review reference", str(h["review_id"])),
    ]
    b += [f"<tr><th scope='row'>{_e(k)}</th><td>{_e(v)}</td></tr>" for k, v in meta]
    b.append(
        "</table><p class='muted'>Produced by automated analysis of the code supplied for this review. "
        "Read “What was not checked” and “Method and limits” at the end before acting on it.</p></section>"
    )
    # One-page summary in plain English.
    b.append('<section class="summary"><h2>Summary</h2>')
    b += [f"<p>{_e(line)}</p>" for line in plain_summary(r)]
    counts = ", ".join(f"{h['finding_counts'][s]} {s}" for s in SEVERITIES if s in h["finding_counts"])
    b.append(
        f'<div class="grid"><div><div class="score">{_e(_score(h["overall_score"]))}</div>'
        f'<div class="muted">overall score</div></div><div>{sum(h["finding_counts"].values())} findings'
        f"{f' ({_e(counts + _separately(h))})' if counts else ''}</div></div>"
    )
    b.append("<table><thead><tr><th>Area</th><th>Score</th></tr></thead>")
    b += [f"<tr><td>{_e(AREA_LABEL[a])}</td><td>{_e(_score(v))}</td></tr>" for a, v in h["scores"].items()]
    b.append("</table>")
    es = r["executive_summary"]
    if es["summary"]:
        b.append(f"<h3>Executive summary {_ai() if es['origin'] == 'ai' else ''}</h3><p>{_e(es['summary'])}</p>")
    if es.get("product_understanding"):
        b.append(f"<p><strong>Product understanding:</strong> {_e(es['product_understanding'])}</p>")
    b.append("</section>")
    # The three first actions, the same ones the review page shows.
    top = first_actions(r)
    b.append('<section class="actions"><h2>Do these three things first</h2>')
    if top:
        b.append("<ol>")
        for f in top:
            where = _where(f)
            b.append(
                f"<li><strong>{_e(f['title'])}</strong> · {_e(f['severity'])}"
                + (f" · <code>{_e(where)}</code>" if where else "")
                + f"<div class='fix'>{_e(f['recommendation'])}</div></li>"
            )
        b.append("</ol></section>")
    else:
        b.append("<p>No open findings.</p></section>")
    reqs = r["refined_requirements"]["items"]
    b.append(f"<h2>{_e(r['refined_requirements']['title'])} {_ai()}</h2>")
    b.append("<ol>" + "".join(f"<li>{_e(x)}</li>" for x in reqs) + "</ol>" if reqs else "<p>None produced.</p>")
    ca = r["current_architecture"]
    b.append("<h2>Current architecture</h2>")
    b.append(_mermaid(ca["mermaid"]) or "<p>No architecture was extracted (no code sources).</p>")
    if ca["tooling"]:
        b.append(f"<p class='muted'>Tooling (not migrated): {_e(', '.join(map(str, ca['tooling'])))}</p>")
    mg = r.get("module_graph") or {}
    if mg.get("modules"):
        b.append(f"<h3>Module dependencies</h3><p class='muted'>{_e(_module_summary(mg))}</p>")
        for g in _l(mg.get("cycles"))[:10]:
            for loop in _l(_d(g).get("loops"))[:1]:
                b.append(
                    "<p>Cycle: "
                    + " → ".join(f"<code>{_e(_d(i).get('from'))}</code>" for i in _l(loop))
                    + " — "
                    + "; ".join(f"<code>{_e(_d(i).get('path'))}:{_e(_d(i).get('line'))}</code>" for i in _l(loop))
                    + "</p>"
                )
        b.append(_mermaid(mg.get("mermaid")))
    de, dl = r.get("data_engineering") or {}, r.get("data_lineage") or {}
    if de.get("available") or dl.get("mermaid"):
        b.append("<h2>Data engineering</h2>")
        if sc := de.get("score"):
            b.append(f"<p><strong>Data platform score: {_e(sc['value'])}/100.</strong> {_e(sc['method'])}</p>")
        if de.get("technologies"):
            found = ", ".join(f"{t['tech']} ({t['count']})" for t in de["technologies"])
            b.append(f"<p>Found: {_e(found)}.</p>")
        if de.get("truncated"):
            b.append("<p class='muted'>The pipeline scan reached its limit; some items are missing.</p>")
        if lh := de.get("lake"):
            b.append(f"<h3>Lakehouse readiness: {lh['met']} of {lh['total']} ({lh['score']}%)</h3>")
            b.append(f"<p class='muted'>{_e(lh['basis'])}</p><ul>")
            for i in _l(lh.get("items")):
                where_ev = _d(i.get("evidence"))
                where = f" ({where_ev.get('path')}:{where_ev.get('line')})" if where_ev else f": {i.get('advice')}"
                b.append(f"<li>{'Met' if i.get('met') else 'Missing'}: {_e(str(i.get('label')) + where)}</li>")
            b.append("</ul>")
        if de.get("cost_drivers"):
            b.append(f"<h3>Cost drivers</h3><p class='muted'>{_e(COST_DRIVER_NOTE)}</p><ul>")
            b += [
                f"<li><strong>{_e(d['service'])}</strong>: {_e(d['driver'])}. {_e(d['detail'])} "
                f"({_e(d['path'])}:{_e(d['line'])})</li>"
                for d in de["cost_drivers"]
            ]
            b.append("</ul>")
        if gv := de.get("governance"):
            b.append(f"<h3>Data quality and governance</h3><p class='muted'>{_e(gv['basis'])}</p><ul>")
            b += [f"<li>{_e(line)}</li>" for line in _governance_lines(gv)]
            b.append("</ul>")
        for tech, rows in (de.get("findings_by_technology") or {}).items():
            b.append(f"<h3>{_e(tech)} ({len(rows)})</h3><ul>")
            b += [
                f"<li><strong>{_e(f['severity'])}</strong> {_e(f['title'])}: {_e(f['recommendation'])}</li>"
                for f in rows
            ]
            b.append("</ul>")
        if dl.get("mermaid"):
            b.append("<h3>Data lineage</h3>")
            b.append(f"<p class='muted'>{_e(_lineage_note(dl))}</p>" + _mermaid(dl["mermaid"]))
    co = r["cloud_options"]
    b.append(f"<h2>Cloud options {_ai()}</h2>")
    if co["options"]:
        if co["recommended_cloud"]:
            rec = CLOUD_LABEL.get(co["recommended_cloud"], co["recommended_cloud"])
            b.append(f"<p><strong>Recommended: {_e(rec)}</strong> — {_e(co['recommendation_reason'])}</p>")
        for key, opt in co["options"].items():
            opt = _d(opt)
            b.append(f"<h3>{_e(opt.get('cloud') or CLOUD_LABEL.get(key, key))}</h3><p>{_e(opt.get('overview'))}</p>")
            comps = _l(opt.get("components"))
            if comps:
                b.append("<table><thead><tr><th>Component</th><th>Service</th><th>Why</th></tr></thead>")
                b += [
                    f"<tr><td>{_e(c.get('name'))}</td><td>{_e(c.get('service'))}</td><td>{_e(c.get('why'))}</td></tr>"
                    for c in comps
                ]
                b.append("</table>")
            for label, k in (("Strengths", "strengths"), ("Trade-offs", "trade_offs")):
                if _l(opt.get(k)):
                    b.append(f"<p><strong>{label}:</strong></p><ul>{''.join(f'<li>{_e(x)}</li>' for x in opt[k])}</ul>")
            cost = _d(opt.get("relative_cost"))
            if cost.get("level"):
                b.append(f"<p><strong>Relative cost:</strong> {_e(cost['level'])} — {_e(cost.get('reasoning'))}</p>")
    else:
        b.append("<p>Not available (AI cloud options were not produced).</p>")
    b.append("<h2>Target architecture per cloud</h2>")
    clouds = r["target_architectures"]["clouds"]
    if not clouds:
        b.append("<p>Not available (no architecture extracted).</p>")
    for c in clouds.values():
        b.append(f"<h3>{_e(c['cloud'])}</h3>")
        if c.get("platform"):
            b.append(f"<p class='muted'>Platform: {_e(c['platform'])}</p>")
        b.append(
            "<table><thead><tr><th>Component</th><th>Current</th><th>Target service</th><th>Strategy</th></tr></thead>"
        )
        b += [
            f"<tr><td>{_e(x.get('name'))}</td><td>{_e(x.get('current'))}</td><td>{_e(x.get('service'))}</td>"
            f"<td>{_e(x.get('strategy'))}</td></tr>"
            for x in c["rows"]
        ]
        b.append("</table>" + _mermaid(c.get("mermaid")))
    mp = r["migration_plan"]
    b.append(f"<h2>{_e(mp['title'])} {_ai()}</h2>")
    if mp["available"]:
        if mp["rationale"]:
            b.append(f"<p>{_e(mp['rationale'])}</p>")
        b.append("<ol>")
        for p in mp["phases"]:
            items = "".join(
                f"<li><code>{_e(c.get('id'))}</code> — {_e(c.get('strategy'))}: {_e(c.get('why'))}</li>"
                for c in _l(p.get("components"))
            )
            b.append(f"<li><strong>{_e(p.get('name'))}</strong><ul>{items}</ul></li>")
        b.append("</ol>")
        if mp["risks"]:
            b.append(f"<p><strong>Risks:</strong></p><ul>{''.join(f'<li>{_e(x)}</li>' for x in mp['risks'])}</ul>")
    else:
        b.append("<p>Not available.</p>")
    ep = r.get("api_endpoints") or {}
    if ep.get("total"):
        shown = _l(ep.get("endpoints"))[:REPORT_ENDPOINTS]
        b.append(f"<h2>API endpoints ({int(ep['total'])})</h2>")
        b.append("<table><thead><tr><th>Service</th><th>Method</th><th>Path</th><th>Source</th></tr></thead>")
        b += [
            f"<tr><td>{_e(e.get('service'))}</td><td>{_e(e.get('method'))}</td><td><code>{_e(e.get('path'))}</code>"
            f"</td><td><code>{_e(e.get('file'))}:{_e(e.get('line'))}</code></td></tr>"
            for e in shown
        ]
        b.append("</table>")
        if ep["total"] > len(shown):
            b.append(f"<p class='muted'>{int(ep['total']) - len(shown)} more endpoints are listed in the review.</p>")
    pl = r.get("pillars")
    if pl:
        b.append(f"<h2>Architecture pillars</h2><p class='muted'>{_e(pl['disclaimer'])}</p>")
        b.append(
            "<table><thead><tr><th>Pillar</th><th>Open findings</th>"
            + "".join(f"<th>{_e(s.capitalize())}</th>" for s in SEVERITIES)
            + "<th>Highest-severity examples</th></tr></thead>"
        )
        b += [
            f"<tr><td><strong>{_e(p['label'])}</strong><br><span class='muted'>{_e(p['about'])}</span></td>"
            f"<td>{p['total']}</td>"
            + "".join(f"<td>{int(p['counts'].get(s, 0))}</td>" for s in SEVERITIES)
            + f"<td>{_e('; '.join(p['top'])) or '–'}</td></tr>"
            for p in pl["pillars"]
        ]
        b.append("</table>")
    fs = r["findings"]
    b.append(f"<h2>Findings ({fs['total']})</h2>")
    listed = _main_findings(r)
    if listed:
        b.append(
            "<table class='index'><thead><tr><th>Severity</th><th>Finding</th><th>File and line</th>"
            "<th>Status</th></tr></thead>"
        )
        b += [
            f"<tr><td>{_e(f['severity'])}</td><td>{_e(f['title'])}</td>"
            f"<td><code>{_e(_where(f) or '–')}</code></td><td>{_e(f['status'])}</td></tr>"
            for f in listed
        ]
        b.append("</table>")
    for area, by_sev in fs["by_area"].items():
        b.append(f"<h3>{_e(AREA_LABEL.get(area, area))}</h3>")
        for sev in SEVERITIES:
            for f in by_sev.get(sev, []):
                tags = f'<span class="tag sev-{_e(sev)}">{_e(sev)}</span>'
                if f["origin"] == "ai":
                    tags += _ai(f"AI {round(f['confidence'] * 100)}%")
                if f["status"] != "open":
                    tags += f'<span class="tag">{_e(f["status"])}</span>'
                ev = [_ev_html(e) for e in f["evidence"] if isinstance(e, dict)][:20]
                b.append(
                    f'<div class="finding"><h4>{tags} {_e(f["title"])}</h4>'
                    + (f"<p class='where'>Where: <code>{_e(_where(f))}</code></p>" if _where(f) else "")
                    + f"<p>{_e(f['description'])}</p>"
                    f'<div class="fix"><strong>How to fix:</strong> {_e(f["recommendation"])}</div>'
                    + (f"<p class='muted'>Evidence:</p><ul>{''.join(ev)}</ul>" if ev else "")
                    + "</div>"
                )
    dp = r["dependencies"]
    b.append("<h2>Dependency roll-up</h2>")
    if dp["rollup"]:
        b.append(f"<p><strong>{_e(dp['rollup']['title'])}</strong></p><p>{_e(dp['rollup']['description'])}</p>")
        b.append("<table><thead><tr><th>Package finding</th><th>Severity</th></tr></thead>")
        b += [f"<tr><td>{_e(f['title'])}</td><td>{_e(f['severity'])}</td></tr>" for f in dp["packages"]]
        b.append("</table>")
    else:
        b.append("<p>No vulnerable dependencies reported.</p>")
    sg = r["suggestions"]["items"]
    b.append(f"<h2>Suggestions {_ai('AI · not scored')}</h2>")
    b.append(
        "<ul>"
        + "".join(
            f"<li><strong>{_e(s.get('title'))}</strong> ({_e(s.get('kind'))}, effort {_e(s.get('effort') or '?')}): "
            f"{_e(s.get('why'))}</li>"
            for s in sg
        )
        + "</ul>"
        if sg
        else "<p>None.</p>"
    )
    b.append('<section class="limits"><h2>What was not checked</h2><ul>')
    b += [f"<li>{_e(x)}</li>" for x in not_checked(r)]
    b.append("</ul><h2>Method and limits</h2><ul>")
    b += [f"<li>{_e(x)}</li>" for x in method(r)]
    b.append(f"</ul><p class='muted'>Generated {_e(r['generated_at'])}</p></section>")
    script = f'<script type="module">{MERMAID_INIT}</script>' if diagrams else ""
    return (
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">'
        f"<title>Review report — {_e(h['project'])}</title><style>{CSS}</style></head><body>"
        + "\n".join(b)
        + script
        + "</body></html>"
    )
