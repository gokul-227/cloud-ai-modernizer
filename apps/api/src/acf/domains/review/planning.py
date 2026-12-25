"""Static project plans. Edges point from a consumer to its prerequisites."""

import csv
import io
import re
from typing import Any, Literal

from . import cloud_map, cloud_reco, explore
from .analyzers import architecture, cost, inventory, pipelines
from .analyzers.base import Snapshot, line_of

Row = dict[str, Any]
Strategy = Literal["rehost", "replatform", "refactor", "repurchase", "retire", "retain"]
Cloud = Literal["aws", "azure", "gcp"]


def waves(deps: dict[str, set[str]]) -> dict[str, tuple[int, list[str]]]:
    # The review graph is bounded. Mutual reachability gives the strongly connected components.
    reach = {k: {k, *v} for k, v in deps.items()}
    for mid in sorted(deps):
        for seen in reach.values():
            if mid in seen:
                seen.update(reach[mid])
    result: dict[str, tuple[int, list[str]]] = {}
    for key in sorted(deps, key=lambda k: (len(reach[k]), k)):
        group = sorted(k for k in reach[key] if key in reach[k])
        prior = reach[key].difference(group)
        level = 1 + max((result[k][0] for k in prior), default=0)
        result[key] = level, group if len(group) > 1 or key in deps[key] else []
    return result


def advice(node: Row, target: Row, cycle: list[str], count: int) -> Row:
    kind = node["kind"]
    strategy = target["strategy"]
    reason = {
        "rehost": "Move the function with its current runtime.",
        "retain": "Keep the existing integration or local profile.",
        "refactor": "Adapt access rules to the new provider.",
        "replatform": f"Move the {kind} to a managed service to reduce maintenance.",
    }[strategy]
    if target.get("existing"):
        strategy, reason = "retain", "Already on the chosen cloud."
    elif cycle and strategy != "retain":
        strategy, reason = "refactor", "Break the circular dependency before separate releases."
    data = kind in {"database", "storage", "queue"} or node.get("stateful")
    if cycle or count >= 3:
        size, rule = "L", "Circular dependency" if cycle else "At least three dependencies"
    elif data or count or strategy == "refactor":
        size, rule = "M", "Persistent data or messages" if data else "Has dependencies or needs code changes"
    else:
        size, rule = "S", "No detected dependencies or persistent data"
    risk, check = {
        "pipeline": ("Missing or repeated rows", "Run a small batch twice and compare the results."),
        "topic": ("Lost or duplicate messages", "Check partitions, retention and consumer offsets."),
        "queue": ("Lost or duplicate messages", "Drain the queue and test retries."),
        "cron": ("Overlapping runs", "Check time zones and pause the old schedule."),
        "frontend": ("Broken links", "Test routes, certificates and sign-in."),
        "iam": ("Lost access", "Compare policies and test restricted access."),
    }.get(
        kind,
        ("Data loss", "Restore a backup and compare record counts.")
        if data
        else ("Service interruption", "Test connectivity, health checks and rollback."),
    )
    return dict(
        strategy=strategy,
        suggested=strategy,
        reason=reason,
        effort=size,
        rule=rule,
        risk=("Circular dependency. " if cycle else "") + risk,
        check=("Test the group together. " if cycle else "") + check,
    )


RISK_LEVELS = ((50, "high"), (25, "medium"), (0, "low"))
DATA_KINDS = {"database", "storage", "queue", "search"}
FLOW_KINDS = {"pipeline", "topic", "stream"}


def risk_level(score: int) -> str:
    return next(level for floor, level in RISK_LEVELS if score >= floor)


def risk(node: Row, cycle: list[str], deps: int, dependents: int, serious: tuple[int, int]) -> Row:
    """Migration risk for one component (ASM-F-070): a 0-100 score built only from detected facts, with every
    contributing factor stated. `serious` is (critical, high) open findings citing the component's files."""
    reasons: list[str] = []
    score = 0

    def add(points: int, why: str) -> None:
        nonlocal score
        score += points
        reasons.append(f"{why} (+{points})")

    kind = node.get("kind")
    if kind in DATA_KINDS or node.get("stateful"):
        add(30, "Holds persistent data, so a move needs a data migration and a rollback copy")
    if kind in FLOW_KINDS:
        add(15, "Moves data in batches or streams, so rows or messages can be lost or repeated")
    if cycle:
        add(
            25,
            "Part of a circular dependency, so it must move together with "
            + ", ".join(c for c in cycle if c != node.get("id")),
        )
    links = deps + dependents
    if links:
        parts = [f"depends on {deps}" if deps else "", f"{dependents} depend on it" if dependents else ""]
        add(min(20, 5 * links), "Connected to other components: " + ", ".join(p for p in parts if p))
    critical, high = serious
    if critical or high:
        n = critical + high
        add(min(20, 10 * critical + 5 * high), f"{n} open critical or high finding{'s' if n != 1 else ''} in its files")
    score = min(100, score)
    if not reasons:
        reasons.append("No persistent data, dependencies or serious findings detected")
    return dict(risk_score=score, risk_level=risk_level(score), risk_reasons=reasons)


def wave_risk(components: list[Row]) -> list[Row]:
    """Risk per wave: the riskiest component sets the level, so one hard move is never averaged away."""
    out: dict[int, Row] = {}
    for c in components:
        if "risk_score" not in c:
            continue
        w = out.setdefault(c["wave"], dict(wave=c["wave"], risk_score=0, high_components=0, components=0))
        w["components"] += 1
        w["risk_score"] = max(w["risk_score"], c["risk_score"])
        w["high_components"] += c["risk_level"] == "high"
    return [dict(w, risk_level=risk_level(w["risk_score"])) for _, w in sorted(out.items())]


def serious_by_path(findings: list[Row]) -> dict[str, tuple[int, int]]:
    """Open critical/high findings counted per cited file."""
    out: dict[str, list[int]] = {}
    for f in findings:
        if f.get("status", "open") != "open" or f.get("severity") not in ("critical", "high"):
            continue
        for path in {e.get("path") for e in f.get("evidence") or [] if isinstance(e, dict) and e.get("path")}:
            counts = out.setdefault(str(path), [0, 0])
            counts[0 if f["severity"] == "critical" else 1] += 1
    return {k: (v[0], v[1]) for k, v in out.items()}


def compose_reference(text: str, source: str, target: str) -> int | None:
    """Locate a dependency inside the consuming service, even with repeated targets."""
    indent = field = None
    token = re.compile(r"(?<![\w-])" + re.escape(target) + r"(?![\w-])")
    for number, line in enumerate(text.splitlines(), 1):
        content = line.partition("#")[0].strip()
        if not content:
            continue
        level = len(line) - len(line.lstrip())
        key, _, value = content.partition(":")
        if indent is not None and level <= indent:
            indent = field = None
        if indent is None:
            if key.strip("'\"") == source:
                indent = level
            continue
        if field is not None and level <= field and not content.startswith("-"):
            field = None
        if key in {"depends_on", "links"}:
            field = level
            content = value
        if field is not None and token.search(content):
            return number
    return None


def citation(item: Row, node: Row, snap: Snapshot | None, index: Row, source: str = "") -> str:
    evidence = item.get("evidence") or node.get("evidence") or []
    if not evidence:
        return "No file recorded"
    ev = evidence[0]
    path = ev["path"]
    if ev.get("line"):
        return f"{path}:{ev['line']}"
    text = snap.get(path) if snap else None
    if text:
        if item.get("kind") == "depends_on":
            line = compose_reference(text, source, node["name"])
            if line:
                return f"{path}:{line}"
        context = [e for e in node.get("evidence", []) if e["path"] == path]
        terms = [ev.get("env"), *(e.get("env") for e in context)]
        if node.get("resource_type"):
            terms.append(node["resource_type"] + "." + node["name"])
        for token in [*terms, node["name"], node.get("tech"), node["id"]]:
            if not token:
                continue
            matches = re.finditer(r"(?<![\w-])" + re.escape(token) + r"(?![\w-])", text, re.I)
            for match in matches:
                if item.get("kind") == "depends_on" and text.startswith(":", match.end()):
                    continue
                return f"{path}:{line_of(text, match.start())} (related match)"
        for entry in context:
            if entry.get("line"):
                return f"{path}:{entry['line']} (declaration)"
        for row in index.get("rows", []):
            if row["path"] == path and row["kind"] in {"endpoint", "dependency", "import"}:
                return f"{path}:{row['line']} (file context)"
        if text.strip():
            first = line_of(text, len(text) - len(text.lstrip()))
            return f"{path}:{first} (file start only)"
    return str(path) + " (line unavailable)"


def build(cloud: Cloud, profile: Row, snap: Snapshot | None, index: Row, findings: list[Row] | None = None) -> Row:
    data = profile.get("pipelines")
    graph = profile.get("current_architecture") or {}
    if snap and not graph.get("nodes"):
        graph = architecture.extract(snap)
        profile = inventory.profile(snap)
        inventory.merge_graph(profile, graph)
    proposed = not graph.get("nodes") and not snap
    if proposed:
        graph = (profile.get("target_architectures") or {}).get("proposed") or {}
    if data is None and snap:
        data, _ = pipelines.analyze(snap)
    if data:
        graph = pipelines.plan_graph(graph, data)
    targets = cloud_map.target_architectures(graph, profile, snap)
    recommendation = profile.get("cloud_recommendation") or cloud_reco.recommend(profile, graph, snap, [], None)
    costs = recommendation.get("relative_cost") or {}
    if cloud not in costs:
        costs = cost.relative_costs(targets, profile, recommendation.get("invested"))
    mapped = {r["component"]: r for r in cloud_map.target_clouds(targets)[cloud]["rows"]}
    nodes = {n["id"]: n for n in graph.get("nodes", [])}
    deps: dict[str, set[str]] = {k: set() for k in nodes}
    edges = []
    for edge in graph.get("edges", []):
        a, b = edge["source"], edge["target"]
        if a not in nodes or b not in nodes:
            continue
        ev = explore.clean(citation(edge, nodes[b], snap, index, nodes[a]["name"]))
        if edge["kind"] in ("triggers", "consumes"):  # the consumer depends on what feeds it
            a, b = b, a
        deps[a].add(b)
        edges.append(dict(source=a, target=b, basis=edge["basis"], evidence=ev))
    order = waves(deps)
    dependents = {k: sum(k in v for v in deps.values()) for k in nodes}
    serious = serious_by_path(findings or [])
    components = []
    for key, node in sorted(nodes.items()):
        wave, cycle = order[key]
        target = mapped[key]
        paths = {e.get("path") for e in node.get("evidence") or [] if isinstance(e, dict)}
        hits = [serious[p] for p in paths if p in serious]
        found = (sum(h[0] for h in hits), sum(h[1] for h in hits))
        components.append(
            dict(
                id=key,
                name=explore.clean(node["name"]),
                kind=node["kind"],
                target=explore.clean(target["service"]),
                evidence=explore.clean(citation(node, node, snap, index)),
                wave=wave,
                cycle=cycle,
                notes="",
                **advice(node, target, cycle, len(deps[key])),
                **risk(node, cycle, len(deps[key] - {key}), dependents[key] - (key in deps[key]), found),
            )
        )
    return dict(
        components=components,
        edges=edges,
        cost=costs[cloud]["level"],
        proposed=bool(proposed),
        truncated=bool(graph.get("truncated")),
    )


def export(plan: Row, markdown: bool) -> str:
    fields = (
        "id name kind wave cycle target strategy suggested reason effort rule risk check evidence notes"
        " risk_score risk_level risk_reasons"
    ).split()
    out = io.StringIO()
    writer = csv.writer(out)
    headers = ["version", "status", "cloud", "cost", "approval", "proposed", "truncated", *fields, "dependencies"]
    plan = dict(plan, approval=plan.get("reason", ""))
    if markdown:
        out.write("# Migration plan\n\n")
    else:
        writer.writerow(headers)
    wave = 0
    for c in sorted(plan["components"], key=lambda x: (x["wave"], x["id"])):
        deps = ", ".join(
            f"{e['target']} ({e['basis']}, {e['evidence']})" for e in plan["edges"] if e["source"] == c["id"]
        )
        c = dict(
            c,
            cycle=", ".join(c["cycle"]),
            risk_score=c.get("risk_score", ""),
            risk_level=c.get("risk_level", "not scored"),
            risk_reasons="; ".join(c.get("risk_reasons") or []),
        )
        values = [str(plan[k]) for k in headers[:7]] + [str(c[k]) for k in fields] + [deps]
        if markdown:
            if wave != c["wave"]:
                wave = c["wave"]
                out.write(f"## Wave {wave}\n\n")
            for key, value in zip(headers, values, strict=True):
                out.write(f"    {key}: {' '.join(value.splitlines())}\n")
            out.write("\n")
        else:
            writer.writerow(["'" + v if v.lstrip().startswith(("=", "+", "-", "@")) else v for v in values])
    return out.getvalue()
