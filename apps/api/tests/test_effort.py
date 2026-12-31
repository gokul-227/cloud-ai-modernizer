"""Effort ranges per wave from configurable coefficients (ASM-F-071)."""

import pytest
from pydantic import ValidationError

from acf.domains.review import effort

ITEMS = [
    {"id": "db", "wave": 1, "effort": "M", "risk_level": "medium", "strategy": "replatform"},
    {"id": "api", "wave": 2, "effort": "S", "risk_level": "low", "strategy": "rehost"},
    {"id": "job", "wave": 2, "effort": "L", "risk_level": "high", "strategy": "refactor"},
    {"id": "old", "wave": 3},  # plan made before sizes or risk: skipped and counted
]


def test_bundled_file_is_valid_and_ranges_add_up() -> None:
    cfg = effort.parse(effort.BUNDLED.read_text())
    r = effort.ranges(ITEMS, cfg)
    assert r["unit"] == "person-days" and "not a quote" in r["label"]
    assert r["components"]["db"] == {"low": 3, "high": 10}  # [3, 8] x 1.25
    assert r["components"]["api"] == {"low": 0, "high": 3}  # [1, 3] x 0.8 -> floor / ceil
    assert r["components"]["job"] == {"low": 19, "high": 48}  # [8, 20] x 1.6 x 1.5
    assert r["waves"] == [{"wave": 1, "low": 3, "high": 10}, {"wave": 2, "low": 19, "high": 51}]
    assert r["total"] == {"low": 22, "high": 61} and r["unsized"] == 1


def test_ranges_change_when_the_config_changes() -> None:
    text = effort.BUNDLED.read_text().replace("M: [3, 8]", "M: [5, 10]").replace("medium: 1.25", "medium: 1.0")
    r = effort.ranges(ITEMS[:1], effort.parse(text))
    assert r["components"]["db"] == {"low": 5, "high": 10}


@pytest.mark.parametrize(
    "change",
    [
        ("M: [3, 8]", "M: [9, 8]"),  # low above high
        ("L: [8, 20]", ""),  # missing size
        ("high: 1.6", "high: 99"),  # absurd factor
        ("retain: 0.1", "keep: 0.1"),  # unknown strategy
        ("unit: person-days", "unit: hours"),
        ("unit: person-days", "unit: person-days\nextra: 1"),
    ],
)
def test_invalid_files_are_refused(change: tuple[str, str]) -> None:
    with pytest.raises(ValidationError):
        effort.parse(effort.BUNDLED.read_text().replace(*change))


def test_load_reads_the_configured_file(tmp_path, monkeypatch) -> None:
    from acf.config import get_settings

    custom = tmp_path / "effort.yaml"
    custom.write_text(effort.BUNDLED.read_text().replace("S: [1, 3]", "S: [2, 4]"))
    monkeypatch.setenv("ACF_EFFORT_FILE", str(custom))
    get_settings.cache_clear()
    effort.load.cache_clear()
    try:
        assert effort.load().size_days["S"] == (2, 4)
    finally:
        monkeypatch.delenv("ACF_EFFORT_FILE")
        get_settings.cache_clear()
        effort.load.cache_clear()
