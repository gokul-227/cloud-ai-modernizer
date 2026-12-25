"""ASM-F-039: data quality and governance signals from dbt YAML, code and IaC (column names only)."""

from __future__ import annotations

import time

from acf.domains.review.analyzers.data import governance
from acf.domains.review.analyzers.pipelines import analyze
from tests.test_data_corpus import CORPUS, snapshot
from tests.test_lake import run


def test_dbt_fixture_coverage_and_signals():
    data, findings = analyze(snapshot(CORPUS / "dbt_governance"))
    g = data["governance"]
    assert (g["dbt_models"], g["dbt_tested"], g["test_coverage"]) == (3, 1, 33)
    assert g["frameworks"] == ["dbt-expectations"] and g["contracts"] and g["ownership"]
    assert (g["pii_columns"], g["pii_unprotected"], g["masking_policies"]) == (2, 1, False)
    (pii,) = [f for f in findings if f.rule_id == "data.governance.pii"]
    assert len(pii.evidence) == 1 and pii.evidence[0]["path"].endswith("schema.yml")


def test_masking_policy_counts_as_protection_and_frameworks_are_found():
    files = {
        "dbt_project.yml": "name: x\n",
        "models/a.sql": "select 1 as id\n",
        "models/schema.yml": "version: 2\nmodels:\n  - name: a\n    columns:\n      - name: email\n",
        "infra/masking.tf": 'resource "snowflake_masking_policy" "email" { name = "EMAIL_MASK" }\n',
        "checks/gx.py": "import great_expectations as gx\ncontext = gx.get_context()\n",
        "jobs/dq.py": "from pydeequ.checks import Check\n",
    }
    data, findings = analyze(snapshot_from(files))
    g = data["governance"]
    assert g["masking_policies"] and g["pii_unprotected"] == 1
    assert not [f for f in findings if f.rule_id == "data.governance.pii"]
    assert g["frameworks"] == ["Deequ", "Great Expectations"] and g["test_coverage"] == 0


def snapshot_from(files):
    import io
    import zipfile

    from acf.domains.review.analyzers.base import load_zip

    stream = io.BytesIO()
    with zipfile.ZipFile(stream, "w") as z:
        for name, text in files.items():
            z.writestr(name, text)
    return load_zip(stream.getvalue(), "gov")


def test_no_governance_block_without_data_signals():
    assert "governance" not in run({"app/main.py": "print('hello')\n", "infra/main.tf": 'resource "x" "y" {}\n'})


def test_governance_patterns_are_linear():
    patterns = {"pii": governance.PII_NAME, "protected": governance._PROTECTED, "column": governance._COLUMN,
                "masking": governance._MASKING, "contract": governance._CONTRACT, "owner": governance._OWNER,
                **governance.FRAMEWORKS}  # fmt: skip
    text = "- name: emailx contract: \n   enforced: tru owner great_expectation soda.sca masking polic " * 10_000
    for name, pattern in patterns.items():
        start = time.perf_counter()
        list(pattern.finditer(text))
        assert time.perf_counter() - start < 1, name


def test_report_shows_governance():
    from types import SimpleNamespace
    from uuid import uuid4

    from acf.domains.review import report

    data, _ = analyze(snapshot(CORPUS / "dbt_governance"))
    review = SimpleNamespace(
        id=uuid4(), status="completed", created_at=None, finished_at=None, product_stage="existing",
        target_cloud=None, overall_score=None, scores={}, summary=None, profile={"pipelines": data}, coverage={},
    )  # fmt: skip
    r = report.build(review, SimpleNamespace(name="Shop"), [])
    md = report.to_markdown(r)
    assert "### Data quality and governance" in md and "dbt models with tests: 1 of 3 (33%)" in md
    assert "Columns named like personal data: 2, without tags: 1" in md
    assert "<h3>Data quality and governance</h3>" in report.to_html(r, False)
