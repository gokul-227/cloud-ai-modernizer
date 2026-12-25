"""Architecture pillar view of a review's findings (ASM-F-052).

Six commonly used cloud architecture pillars. Each scored finding gets one pillar from its rule id (specific
rules first) or its area. This is our own grouping for orientation: it is not an assessment by, or endorsed
by, any cloud provider. Findings about requirements or product features do not belong to a pillar."""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from .models import SEVERITIES

PILLARS: tuple[tuple[str, str, str], ...] = (
    ("operational_excellence", "Operational excellence", "Build, test, deploy and observe changes safely."),
    ("security", "Security", "Protect data, identities and systems."),
    ("reliability", "Reliability", "Keep working through failures and recover data."),
    ("performance", "Performance efficiency", "Use resources that fit the workload."),
    ("cost", "Cost optimisation", "Avoid paying for what is not needed."),
    ("sustainability", "Sustainability", "Use less energy and storage for the same result."),
)
DISCLAIMER = (
    "Our own grouping of this review's findings into six common cloud architecture pillars, for orientation. "
    "It is not an assessment by or endorsed by any cloud provider."
)

# Specific rules first; the first matching pattern wins.
RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(lifecycle|always-on|nonprod|idle|log-retention|graviton|arm64)"), "sustainability"),
    (
        re.compile(r"(backup|pdb|single-replica|spof|healthcheck|probes|sqlite-server|stateful-app|retry|catchup)"),
        "reliability",
    ),
    (re.compile(r"(idempotence|commit$|multi-az|cross-region)"), "reliability"),
    (re.compile(r"^inv\.no-(ci|tests|observability|iac|cloud-iac|readme|lockfile)$"), "operational_excellence"),
    (re.compile(r"(no-version-constraints|docker-latest|\.eol|untagged|governance|tests$)"), "operational_excellence"),
    (re.compile(r"(no-limits|large-requests|large-instance|n-plus-one|lambda-extremes|spark|driver)"), "performance"),
    (re.compile(r"(secret|public|open-ingress|unencrypted|root|privileged|env-committed)"), "security"),
]
AREA_PILLAR = {
    "security": "security",
    "cost": "cost",
    "performance": "performance",
    "bugs": "reliability",
    "architecture": "reliability",
    "code_quality": "operational_excellence",
    "cloud": "operational_excellence",
}


def pillar(area: str, rule_id: str) -> str | None:
    if area in ("requirements", "features"):
        return None
    if area == "security" or rule_id.startswith(("sec.", "flow.", "dep.")):
        return "security"  # a security finding never moves to another pillar
    for pattern, key in RULES:
        if pattern.search(rule_id):
            return key
    return AREA_PILLAR.get(area)


def summary(items: list[dict[str, Any]], scored: Callable[[dict[str, Any]], bool] | None = None) -> dict[str, Any]:
    """Counts per pillar and severity over open findings that the score counts. `scored(f)` filters items."""
    rows: dict[str, dict[str, Any]] = {
        k: {"key": k, "label": label, "about": about, "total": 0, "counts": dict.fromkeys(SEVERITIES, 0), "top": []}
        for k, label, about in PILLARS
    }
    for f in items:
        if f.get("status", "open") != "open" or (scored and not scored(f)):
            continue
        key = pillar(f["area"], f["rule_id"])
        if key is None:
            continue
        row = rows[key]
        row["total"] += 1
        row["counts"][f["severity"]] = row["counts"].get(f["severity"], 0) + 1
        if len(row["top"]) < 3 and f["severity"] in ("critical", "high", "medium"):
            row["top"].append(f["title"])
    return {"disclaimer": DISCLAIMER, "pillars": list(rows.values())}
