"""Plans configuration (ASM-F-100): one validated YAML file, read once at start.

An invalid file stops the application from starting, so a typo can never silently change limits.
ACF_PLANS_FILE may point to another file (same schema)."""

from __future__ import annotations

from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Literal

import yaml
from pydantic import BaseModel, ConfigDict, Field, model_validator

from acf.config import get_settings

BUNDLED = Path(__file__).with_name("plans.yaml")
LimitKey = Literal[
    "trial_ai_reviews", "platform_explore_per_day", "max_upload_mb", "ai_providers", "projects", "members", "api_keys"
]


class Limits(BaseModel):
    model_config = ConfigDict(extra="forbid")
    trial_ai_reviews: int = Field(ge=0, le=1000)
    platform_explore_per_day: int = Field(ge=0, le=100_000)
    max_upload_mb: int = Field(ge=1, le=10_000)
    ai_providers: int = Field(ge=0, le=20)
    projects: int | None = Field(default=None, ge=0)
    members: int | None = Field(default=None, ge=1)
    api_keys: int | None = Field(default=None, ge=0)


class Plan(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=60)
    price_monthly: Decimal | None = Field(default=None, ge=0)
    stripe_price_id: str | None = Field(default=None, pattern=r"^price_[A-Za-z0-9]{1,100}$")
    limits: Limits


class PlanFile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    default: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    currency: str = Field(pattern=r"^[A-Z]{3}$")
    plans: dict[str, Plan] = Field(min_length=1)

    @model_validator(mode="after")
    def _consistent(self) -> PlanFile:
        if self.default not in self.plans:
            raise ValueError(f"default plan {self.default!r} is not defined")
        for key in self.plans:
            if not key.replace("_", "").isalnum() or not key.islower():
                raise ValueError(f"plan key {key!r} must be lower-case letters, digits and _")
        ids = [p.stripe_price_id for p in self.plans.values() if p.stripe_price_id]
        if len(ids) != len(set(ids)):
            raise ValueError("a Stripe price id is used by two plans")
        return self

    def by_price(self, price_id: str | None) -> str | None:
        return next((k for k, p in self.plans.items() if price_id and p.stripe_price_id == price_id), None)


def parse(text: str) -> PlanFile:
    return PlanFile.model_validate(yaml.safe_load(text))


@lru_cache
def load() -> PlanFile:
    path = Path(get_settings().plans_file) if get_settings().plans_file else BUNDLED
    return parse(path.read_text())
