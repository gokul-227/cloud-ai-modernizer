"""ASM-F-043: legacy ETL packages (SSIS, Pentaho Kettle, Talend, Informatica PowerCenter exports).

The files are untrusted XML. They are parsed only with defusedxml (entity declarations and external
references are refused, so XXE and "billion laughs" payloads fail instead of expanding) and only up to a
size cap. Connection managers and connection strings are never read: they can hold passwords. Only
package, step and table names leave this module, and only as bounded literals.
"""

from __future__ import annotations

import re
from collections import Counter
from pathlib import PurePosixPath
from typing import Any
from xml.etree.ElementTree import Element

from defusedxml import DefusedXmlException
from defusedxml.ElementTree import ParseError, fromstring

from ..base import FileEntry, Snapshot, exclusion_reason

MAX_XML_CHARS = 1_000_000  # the snapshot never decodes larger files; keep the parser bound explicit
MAX_ELEMENTS = 50_000
MAX_EDGES_PER_PACKAGE = 100
SUFFIXES = (".dtsx", ".ktr", ".kjb", ".item", ".xml")

# Suggested target per kind of work. Shown as a suggestion with the reason, never as an automated conversion.
TARGET = {
    "flow": "AWS Glue job (Spark) or dbt models",
    "control": "AWS Step Functions (or Amazon MWAA)",
    "sql": "dbt model or SQL in the warehouse",
    "script": "manual rewrite in Python (Glue job or Lambda)",
}

SSIS_NS = "www.microsoft.com/SqlServer/Dts"
SSIS_TASK = {
    "pipeline": "flow",  # Microsoft.Pipeline / SSIS.Pipeline.N: a data flow task
    "executesqltask": "sql",
    "scripttask": "script",
    "sequence": "control",
    "forloop": "control",
    "foreachloop": "control",
    "executepackagetask": "control",
}
KETTLE_STEP = {
    "tableinput": "flow",
    "tableoutput": "flow",
    "insertupdate": "flow",
    "mergejoin": "flow",
    "sortrows": "flow",
    "execsql": "sql",
    "sql": "sql",
    "scriptvaluemod": "script",
    "userdefinedjavaclass": "script",
    "shell": "script",
    "trans": "control",
    "job": "control",
}
_NAME = re.compile(r"^[\w .:/\[\]@$#()-]{1,140}$")


def _clean(value: object) -> str:
    text = re.sub(r"\s+", " ", str(value or "")).strip().strip("\"'")
    return text if _NAME.match(text) and "://" not in text and "=" not in text else ""


def _table(value: object) -> str:
    """[dbo].[Orders] -> dbo.Orders, so table names match the SQL lineage the other analyzers record."""
    return _clean(re.sub(r"[\[\]`]", "", str(value or "")))


def _local(tag: object) -> str:
    return str(tag).rsplit("}", 1)[-1].rsplit(":", 1)[-1]


def _parse(text: str) -> Element | None:
    if len(text) > MAX_XML_CHARS:
        return None
    try:
        root = fromstring(text.encode("utf-8"), forbid_dtd=False, forbid_entities=True, forbid_external=True)
    except (DefusedXmlException, ParseError, ValueError, UnicodeError):
        return None
    count = 0
    for _ in root.iter():
        count += 1
        if count > MAX_ELEMENTS:
            return None
    return root


def _ssis_attr(el: Element, name: str) -> str:
    """SSIS 2012+ stores DTS:ObjectName as an attribute; 2008 packages use <DTS:Property DTS:Name=...>."""
    for key, value in el.attrib.items():
        if _local(key) == name:
            return str(value)
    for child in el:
        if _local(child.tag) == "Property" and any(v == name for k, v in child.attrib.items() if _local(k) == "Name"):
            return child.text or ""
    return ""


def _ssis(root: Element) -> dict[str, Any] | None:
    if _local(root.tag) != "Executable" or SSIS_NS not in str(root.tag):
        return None
    steps: Counter[str] = Counter()
    edges: list[tuple[str, str, str]] = []
    for el in root.iter():
        tag = _local(el.tag)
        if tag == "Executable" and el is not root:
            kind = _ssis_attr(el, "ExecutableType").lower()
            key = next((v for k, v in SSIS_TASK.items() if k in kind.replace(".", "").replace(" ", "")), "control")
            steps[key] += 1
        elif tag == "component":
            cls = (el.get("componentClassID") or "").lower()
            props = {p.get("name"): (p.text or "") for p in el.iter() if _local(p.tag) == "property"}
            table = _table(props.get("OpenRowset", ""))
            if "source" in cls and table:
                edges.append(("reads", "table", table))
            elif "destination" in cls and table:
                edges.append(("writes", "table", table))
            if "scriptcomponent" in cls or "script" == cls.rsplit(".", 1)[-1]:
                steps["script"] += 1
    return dict(tech="SSIS", name=_clean(_ssis_attr(root, "ObjectName")), steps=steps, edges=edges, orchestration=False)


def _kettle(root: Element) -> dict[str, Any] | None:
    tag = _local(root.tag)
    if tag not in ("transformation", "job"):
        return None
    info = root.find("info")
    name = (info.findtext("name") if info is not None else None) or root.findtext("name") or ""
    steps: Counter[str] = Counter()
    edges: list[tuple[str, str, str]] = []
    for step in root.iter("step" if tag == "transformation" else "entry"):
        kind = (step.findtext("type") or "").lower()
        steps[KETTLE_STEP.get(kind, "flow" if tag == "transformation" else "control")] += 1
        table = _table(step.findtext("table"))
        schema = _table(step.findtext("schema"))
        full = f"{schema}.{table}" if schema and table else table
        if full and kind in ("tableoutput", "insertupdate", "update", "synchronizeaftermerge"):
            edges.append(("writes", "table", full))
        elif full and kind in ("tableinput", "databaselookup", "dblookup"):
            edges.append(("reads", "table", full))
    tech = "Pentaho transformation" if tag == "transformation" else "Pentaho job"
    return dict(tech=tech, name=_clean(name), steps=steps, edges=edges, orchestration=tag == "job")


def _talend(root: Element, path: str) -> dict[str, Any] | None:
    if _local(root.tag) != "ProcessType":
        return None
    steps: Counter[str] = Counter()
    edges: list[tuple[str, str, str]] = []
    for node in root.iter():
        if _local(node.tag) != "node":
            continue
        comp = node.get("componentName") or ""
        low = comp.lower()
        if low.startswith(("tjava", "tgroovy", "tsystem")):
            steps["script"] += 1
        elif low.endswith(("row", "sqlrow")):
            steps["sql"] += 1
        elif low.startswith(("trunjob", "tprejob", "tpostjob", "tloop", "tparallelize")):
            steps["control"] += 1
        else:
            steps["flow"] += 1
        table = ""
        for param in node:
            if _local(param.tag) == "elementParameter" and param.get("name") == "TABLE":
                table = _table(param.get("value"))
        if table and low.endswith("input"):
            edges.append(("reads", "table", table))
        elif table and low.endswith("output"):
            edges.append(("writes", "table", table))
    stem = re.sub(r"_\d+(\.\d+)*$", "", PurePosixPath(path).stem)  # Talend items are named <job>_<version>.item
    return dict(tech="Talend", name=_clean(stem), steps=steps, edges=edges, orchestration=False)


def _informatica(root: Element) -> list[dict[str, Any]]:
    if _local(root.tag) != "POWERMART":
        return []
    out: list[dict[str, Any]] = []
    for folder in root.iter("FOLDER"):
        sources = [_clean(s.get("NAME")) for s in folder.iter("SOURCE")]
        targets = [_clean(t.get("NAME")) for t in folder.iter("TARGET")]
        for mapping in folder.iter("MAPPING"):
            steps: Counter[str] = Counter()
            for tr in mapping.iter("TRANSFORMATION"):
                kind = (tr.get("TYPE") or "").lower()
                steps["script" if "java" in kind or "custom" in kind else "sql" if "sql" in kind else "flow"] += 1
            used = {i.get("TRANSFORMATION_NAME") for i in mapping.iter("INSTANCE")}
            edges = [("reads", "table", s) for s in sources if s and s in used]
            edges += [("writes", "table", t) for t in targets if t and t in used]
            out.append(
                dict(tech="Informatica mapping", name=_clean(mapping.get("NAME")), steps=steps, edges=edges,
                     orchestration=False)
            )  # fmt: skip
        for wf in folder.iter("WORKFLOW"):
            steps = Counter(control=sum(1 for _ in wf.iter("TASKINSTANCE")) or 1)
            out.append(
                dict(tech="Informatica workflow", name=_clean(wf.get("NAME")), steps=steps, edges=[],
                     orchestration=True)
            )  # fmt: skip
    return out


def packages(f: FileEntry) -> list[dict[str, Any]]:
    """Legacy ETL packages defined in one file, or [] when it is not one (or cannot be parsed safely)."""
    text = f.text or ""
    suffix = PurePosixPath(f.path).suffix.lower()
    head = text[:4000]
    if suffix == ".xml" and "POWERMART" not in head:
        return []
    if suffix == ".item" and "ProcessType" not in head:
        return []
    root = _parse(text)
    if root is None:
        return []
    if suffix == ".dtsx":
        found = _ssis(root)
    elif suffix in (".ktr", ".kjb"):
        found = _kettle(root)
    elif suffix == ".item":
        found = _talend(root, f.path)
    else:
        return [p for p in _informatica(root) if p["name"]]
    return [found] if found else []


def target(pkg: dict[str, Any]) -> str:
    steps: Counter[str] = pkg["steps"]
    if pkg["orchestration"] or (steps["control"] and not (steps["flow"] or steps["sql"])):
        return TARGET["control"]
    parts = [TARGET["flow"] if steps["flow"] or not (steps["sql"] or steps["script"]) else TARGET["sql"]]
    if steps["control"] or (pkg["tech"] == "SSIS" and len(+steps) > 1):
        parts.append("orchestrated by " + TARGET["control"])
    if steps["script"]:
        parts.append(TARGET["script"] + " for the script steps")
    return ", ".join(parts)


def summary(steps: Counter[str]) -> str:
    labels = {"flow": "data flow", "control": "control flow", "sql": "SQL", "script": "script"}
    return ", ".join(f"{n} {labels[k]}" for k, n in sorted(steps.items()) if n) or "no steps found"


def scan(s: Any, snap: Snapshot) -> None:
    """Add one inventory job per package, lineage to the tables it reads and writes, and one finding
    listing every package. Files the loader could not decode (too large) are listed as not parsed."""
    for f in snap.files.values():
        if len(s.items) >= 2000:
            s.truncated = True
            return
        suffix = PurePosixPath(f.path).suffix.lower()
        if suffix not in SUFFIXES or exclusion_reason(f.path, None) in ("vendored", "lockfile"):
            continue
        s.file = f
        s.starts = [0] + [m.end() for m in re.finditer("\n", f.text or "")]
        if f.text is None:
            if suffix in (".dtsx", ".ktr", ".kjb"):
                s.item("Legacy ETL (not parsed)", PurePosixPath(f.path).name, 1, "too large to analyse safely")
            continue
        for pkg in packages(f):
            name = pkg["name"] or PurePosixPath(f.path).stem
            job = f"{pkg['tech']} {name}"
            line = s.line(m.start()) if name and (m := re.search(re.escape(name), f.text)) else 1
            steps: Counter[str] = pkg["steps"]
            suggested = target(pkg)
            detail = f"{summary(steps)}; suggested target: {suggested}"
            s.item(pkg["tech"], job, line, detail, job=True)
            for action, kind, table in pkg["edges"][:MAX_EDGES_PER_PACKAGE]:
                hit = f.text.find(table)
                s.edge(job, action, kind, table, s.line(hit) if hit >= 0 else line)
            manual = f" {steps['script']} script step(s) need a manual rewrite." if steps["script"] else ""
            s.issue(
                "legacy_etl",
                line,
                "Legacy ETL packages to migrate",
                "These jobs run on a proprietary ETL tool (SSIS, Pentaho, Talend or Informatica). They cannot "
                "move to a managed cloud service as they are and need a rebuild plan.",
                "Rebuild each package on the suggested target, starting with the ones that feed others; keep "
                "the old job running until row counts and checksums match.",
                "low",
                "architecture",
                ev=dict(s.evidence(line), detail=f"{job}: {detail}.{manual}"[:300]),
            )
