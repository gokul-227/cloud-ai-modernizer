"""Data lineage diagram (ASM-F-037): a bounded Mermaid flowchart built in code from the pipeline scan.

Jobs and datasets come from repository content, which is untrusted: labels go through the same sanitiser as
the architecture diagrams (no quotes, brackets, pipes, HTML or Mermaid directives; 48 characters), and node
ids are generated, never taken from names."""

from __future__ import annotations

from typing import Any

from acf.domains.review.cloud_map import _label

MAX_EDGES = 80
# Mermaid shapes per dataset kind; jobs are rounded boxes.
SHAPES = {
    "table": ('[("', '")]'),
    "model": ('[("', '")]'),
    "file": ('[/"', '"/]'),
    "topic": ('(["', '"])'),
}
JOB = ('("', '")')


def mermaid(pipelines: dict[str, Any] | None, max_edges: int = MAX_EDGES) -> dict[str, Any]:
    """Returns {"mermaid": str | None, "edges": shown, "total": all, "truncated": bool}."""
    rows = [r for r in (pipelines or {}).get("lineage") or [] if isinstance(r, dict)]
    ids: dict[tuple[str, ...], str] = {}
    nodes: list[str] = []
    lines: list[str] = []

    def node(key: tuple[str, ...], text: str, shape: tuple[str, str]) -> str:
        if key not in ids:
            ids[key] = f"n{len(ids)}"
            nodes.append(f"  {ids[key]}{shape[0]}{text}{shape[1]}")
        return ids[key]

    seen: set[tuple[str, str, str]] = set()
    for r in rows:
        if len(lines) >= max_edges:
            break
        job_name, kind, name, action = (str(r.get(k) or "") for k in ("job", "kind", "name", "action"))
        if not job_name or not name or action not in ("reads", "writes"):
            continue
        job = node(("job", str(r.get("source") or ""), str(r.get("path") or ""), job_name), _label(job_name), JOB)
        data = node(
            ("data", str(r.get("project") or r.get("source") or ""), kind, name),
            _label(name, kind),
            SHAPES.get(kind, ('["', '"]')),
        )
        a, b = (data, job) if action == "reads" else (job, data)
        if (a, b, action) in seen:
            continue
        seen.add((a, b, action))
        lines.append(f"  {a} -->|{action}| {b}")
    total = len(rows)
    if not lines:
        return {"mermaid": None, "edges": 0, "total": total, "truncated": False}
    truncated = (len(lines) < total and len(lines) >= max_edges) or bool((pipelines or {}).get("truncated"))
    return {
        "mermaid": "\n".join(["flowchart LR", *nodes, *lines]),
        "edges": len(lines),
        "total": total,
        "truncated": truncated,
    }
