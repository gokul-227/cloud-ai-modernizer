"""ASM-F-041: pipeline cost drivers cite evidence and never state prices."""

from __future__ import annotations

import json
import re

from acf.domains.review.analyzers.pipelines import analyze
from tests.test_data_corpus import CORPUS, snapshot


def test_drivers_cite_evidence_without_prices():
    services = set()
    for repo in ("glue_bad", "redshift_bad", "streaming_bad", "streaming_clean"):
        data, _ = analyze(snapshot(CORPUS / repo))
        for d in data.get("cost_drivers") or []:
            services.add(d["service"])
            assert d["path"] and d["line"] >= 1 and d["driver"] and d["detail"]
        assert not re.search(r"[$€£]\s?\d|\d\s?(?:USD|EUR)|per month|/month", json.dumps(data.get("cost_drivers")))
    assert {"AWS Glue", "Amazon Redshift", "Amazon EMR", "Kinesis Data Streams"} <= services


def test_spot_and_on_demand_are_told_apart():
    bad, _ = analyze(snapshot(CORPUS / "streaming_bad"))
    clean, _ = analyze(snapshot(CORPUS / "streaming_clean"))
    emr = lambda d: next(x for x in d["cost_drivers"] if x["service"] == "Amazon EMR")["detail"]  # noqa: E731
    kin = lambda d: next(x for x in d["cost_drivers"] if x["service"] == "Kinesis Data Streams")  # noqa: E731
    assert emr(bad).startswith("On-demand") and "auto-termination" in emr(clean)
    assert kin(bad)["detail"] == "8 provisioned shards" and kin(clean)["detail"] == "on-demand mode"


def test_no_drivers_without_data_infrastructure():
    data, _ = analyze(snapshot(CORPUS / "dbt_project"))
    assert "cost_drivers" not in data


def test_report_lists_cost_drivers():
    from types import SimpleNamespace
    from uuid import uuid4

    from acf.domains.review import report

    data, _ = analyze(snapshot(CORPUS / "streaming_bad"))
    review = SimpleNamespace(
        id=uuid4(), status="completed", created_at=None, finished_at=None, product_stage="existing",
        target_cloud=None, overall_score=None, scores={}, summary=None, profile={"pipelines": data}, coverage={},
    )  # fmt: skip
    r = report.build(review, SimpleNamespace(name="S"), [])
    md = report.to_markdown(r)
    assert "### Cost drivers" in md and "- Amazon EMR: Instance hours" in md and "No prices" in md
    assert "<h3>Cost drivers</h3>" in report.to_html(r, False)
