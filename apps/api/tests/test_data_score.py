"""ASM-F-042: data platform sub-score inside the Data pipelines tab; old reviews unchanged."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

from acf.domains.review import report
from acf.domains.review.analyzers.base import RawFinding
from acf.domains.review.analyzers.pipelines import analyze
from acf.domains.review.engine import data_score, score
from tests.test_data_corpus import CORPUS, snapshot


def test_same_formula_as_an_area_score():
    _, findings = analyze(snapshot(CORPUS / "glue_bad"))
    out = data_score(findings)
    alone = [RawFinding("cost", f.severity, f.title, "", "", f.rule_id) for f in findings]
    assert out["value"] == score(alone, {"cost"})[0]["cost"]
    assert len(out["issues"]) == len(findings) and out["issues"][0]["weight"] >= out["issues"][-1]["weight"]
    assert data_score([])["value"] == 100


def _review(profile):
    return SimpleNamespace(
        id=uuid4(), status="completed", created_at=None, finished_at=None, product_stage="existing",
        target_cloud=None, overall_score=71.0, scores={"cost": 80}, summary=None, profile=profile, coverage={},
    )  # fmt: skip


def test_report_shows_the_score_only_for_new_reviews():
    data, findings = analyze(snapshot(CORPUS / "glue_bad"))
    new = report.build(_review({"pipelines": {**data, "score": data_score(findings)}}), SimpleNamespace(name="J"), [])
    assert "**Data platform score: " in report.to_markdown(new)
    old = report.build(_review({"pipelines": data}), SimpleNamespace(name="J"), [])
    assert old["data_engineering"]["score"] is None and "Data platform score" not in report.to_markdown(old)
    assert old["header"]["overall_score"] == new["header"]["overall_score"] == 71.0
