"""Effort ranges for migration plans (ASM-F-071), from coefficients in a validated YAML file.

Ranges are computed when a plan is read, so a change to the file (or to a component's wave or strategy)
shows at once. They are labelled estimates and never presented as quotes."""

from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

from acf.config import get_settings

BUNDLED = Path(__file__).with_name("effort.yaml")
Factor = float
STRATEGIES = {"rehost", "replatform", "refactor", "repurchase", "retire", "retain"}


class EffortFile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    unit: Literal["person-days"]
    size_days: dict[str, tuple[float, float]]
    risk_multiplier: dict[str, Factor]
    strategy_multiplier: dict[str, Factor] = Field(default_factory=dict)

    @model_validator(mode="after")
    def _ranges(self) -> EffortFile:
        if set(self.size_days) != {"S", "M", "L"}:
            raise ValueError("size_days needs S, M and L")
        if set(self.risk_multiplier) != {"low", "medium", "high"}:
            raise ValueError("risk_multiplier needs low, medium and high")
        if not set(self.strategy_multiplier) <= STRATEGIES:
            raise ValueError("strategy_multiplier keys must be plan strategies: " + ", ".join(sorted(STRATEGIES)))
        for size, (low, high) in self.size_days.items():
            if not 0 <= low <= high <= 1000:
                raise ValueError(f"size {size}: need 0 <= low <= high <= 1000")
        for name, factor in [*self.risk_multiplier.items(), *self.strategy_multiplier.items()]:
            if not 0 <= factor <= 10:
                raise ValueError(f"multiplier {name}: need 0..10")
        return self


def parse(text: str) -> EffortFile:
    return EffortFile.model_validate(yaml.safe_load(text))


@lru_cache
def load() -> EffortFile:
    path = Path(get_settings().effort_file) if get_settings().effort_file else BUNDLED
    return parse(path.read_text())


def _round(v: float) -> int:
    return max(0, math.ceil(v - 1e-9))


def component(c: dict[str, Any], cfg: EffortFile) -> dict[str, Any] | None:
    size = c.get("effort")
    if size not in cfg.size_days:
        return None
    low, high = cfg.size_days[size]
    factor = cfg.risk_multiplier.get(c.get("risk_level") or "low", 1.0)
    factor *= cfg.strategy_multiplier.get(c.get("strategy") or "", 1.0)
    return dict(low=math.floor(low * factor), high=_round(high * factor))


def ranges(components: list[dict[str, Any]], cfg: EffortFile | None = None) -> dict[str, Any]:
    """Per-component and per-wave ranges plus the total. Components without a size are skipped and counted."""
    cfg = cfg or load()
    per: dict[str, dict[str, int]] = {}
    waves: dict[int, dict[str, int]] = {}
    for c in components:
        r = component(c, cfg)
        if r is None:
            continue
        per[c["id"]] = r
        w = waves.setdefault(c["wave"], dict(low=0, high=0))
        w["low"] += r["low"]
        w["high"] += r["high"]
    return dict(
        unit=cfg.unit,
        label="Estimate from configurable coefficients; not a quote",
        components=per,
        waves=[dict(wave=k, **v) for k, v in sorted(waves.items())],
        total=dict(low=sum(r["low"] for r in per.values()), high=sum(r["high"] for r in per.values())),
        unsized=len(components) - len(per),
    )
