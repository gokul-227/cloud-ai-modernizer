"""ASM-F-037: bounded, sanitised Mermaid lineage diagram; report sections; download endpoint."""

from __future__ import annotations

from types import SimpleNamespace
from uuid import uuid4

from acf.domains.review import lineage, report
from acf.domains.review.analyzers.pipelines import analyze
from tests.test_data_corpus import CORPUS, snapshot


def test_fixture_repositories_produce_a_diagram():
    for repo in ("dbt_project", "spark_clean", "kafka_app"):
        data, _ = analyze(snapshot(CORPUS / repo))
        out = lineage.mermaid(data)
        assert out["mermaid"] and out["mermaid"].startswith("flowchart LR"), repo
        assert (out["edges"] >= 1 and "-->|reads|" in out["mermaid"]) or "-->|writes|" in out["mermaid"]


def test_untrusted_names_cannot_break_out():
    hostile = '"]); click n0 call alert(1) %%{init: {}}%% <img src=x onerror=alert(1)> `x` | # ;'
    out = lineage.mermaid(
        {"lineage": [{"job": hostile, "action": "reads", "kind": "table", "name": hostile, "source": "s", "path": "p"}]}
    )
    body = out["mermaid"]
    labels = [line.split('"')[1].replace("<br/>", " ") for line in body.splitlines()[1:3]]
    for label in labels:
        assert not set(label) & set('"<>{}[]()|#;`&') and len(label) <= 48 * 2 + 5
    # Node ids are generated; only two quoted labels, so nothing escaped its quotes.
    assert body.count('"') == 4 and "click" not in body.split("\n")[-1]


def test_bounded_and_deduplicated():
    rows = [
        {"job": f"job{i % 7}", "action": "writes", "kind": "table", "name": f"t{i}", "source": "s", "path": "p"}
        for i in range(500)
    ]
    out = lineage.mermaid({"lineage": rows + rows})
    assert out["edges"] == lineage.MAX_EDGES and out["truncated"] and out["total"] == 1000
    assert len(out["mermaid"].splitlines()) <= 1 + lineage.MAX_EDGES * 3
    same = lineage.mermaid({"lineage": rows[:3] * 5})
    assert same["edges"] == 3 and not same["truncated"]
    assert lineage.mermaid({"lineage": []}) == {"mermaid": None, "edges": 0, "total": 0, "truncated": False}
    assert lineage.mermaid({"lineage": [{"job": "j", "action": "deletes", "kind": "t", "name": "n"}]})["edges"] == 0


def _review(profile):
    return SimpleNamespace(
        id=uuid4(),
        status="completed",
        created_at=None,
        finished_at=None,
        product_stage="existing",
        target_cloud=None,
        overall_score=None,
        scores={},
        summary=None,
        profile=profile,
        coverage={},
    )


def test_report_sections_only_when_lineage_exists():
    data, _ = analyze(snapshot(CORPUS / "dbt_project"))
    r = report.build(_review({"pipelines": data}), SimpleNamespace(name="Shop"), [])
    assert r["data_lineage"]["mermaid"] and r["data_lineage"]["origin"] == "deterministic"
    md, html = report.to_markdown(r), report.to_html(r, True)
    assert "## Data engineering" in md and "### Data lineage" in md and md.count("```mermaid") >= 1
    assert "<h2>Data engineering</h2>" in html and "<h3>Data lineage</h3>" in html and '<pre class="mermaid">' in html
    assert "Found: dbt" in md
    empty = report.build(_review({}), SimpleNamespace(name="Shop"), [])
    assert empty["data_lineage"]["mermaid"] is None and empty["data_engineering"]["available"] is False
    assert "Data engineering" not in report.to_markdown(empty) and "Data engineering" not in report.to_html(empty, True)


def test_data_findings_are_grouped_by_technology_and_escaped():
    from acf.domains.review.analyzers.pipelines import analyze as run

    data, findings = run(snapshot(CORPUS / "glue_bad"))
    rows = [
        SimpleNamespace(
            id=uuid4(),
            area="performance",
            severity=f.severity,
            title=f.title,
            description=f.description,
            recommendation=f.recommendation,
            rule_id=f.rule_id,
            origin="analyzer",
            confidence=1.0,
            effort=None,
            status="open",
            status_reason=None,
            evidence=[],
        )
        for f in findings
    ]
    rows.append(
        SimpleNamespace(
            **{
                **vars(rows[0]),
                "id": uuid4(),
                "rule_id": "data.spark.udf_builtin",
                "title": "<script>alert(1)</script>",
            }
        )
    )
    r = report.build(_review({"pipelines": data}), SimpleNamespace(name="Jobs"), rows)
    groups = r["data_engineering"]["findings_by_technology"]
    assert set(groups) == {"AWS Glue", "Spark"} and len(groups["AWS Glue"]) == len(findings)
    assert report.data_technology("data.redshift.dist") == "Amazon Redshift"
    assert report.data_technology("data.tests") == "SQL and dbt" and report.data_technology("data.x") == "Other"
    assert report.data_technology("data.kinesis.retention") == "Kinesis and Firehose"
    assert report.data_technology("data.lambda.batch_failure") == "Lambda stream consumers"
    html = report.to_html(r, False)
    assert "<h3>AWS Glue (" in html and "<script>alert(1)</script>" not in html
    assert "### Spark (1)" in report.to_markdown(r)


async def test_lineage_endpoint(client, make_user, owner_db):
    import json

    from tests.test_reviews_api import setup_project

    u, other = await make_user("lineage"), await make_user("lineageother")
    pid = await setup_project(u)
    await other.create_org()
    data, _ = analyze(snapshot(CORPUS / "dbt_project"))
    project = await owner_db.fetchrow("SELECT organization_id FROM projects WHERE id=$1", __import__("uuid").UUID(pid))
    rid = uuid4()
    await owner_db.execute(
        "INSERT INTO reviews(id, organization_id, project_id, status, profile, source_ids, product_stage, scores,"
        " coverage)"
        " VALUES($1,$2,$3,'completed',$4::jsonb,'[]'::jsonb,'existing','{}'::jsonb,'{}'::jsonb)",
        rid,
        project["organization_id"],
        __import__("uuid").UUID(pid),
        json.dumps({"pipelines": data}),
    )
    r = await client.get(f"/api/v1/reviews/{rid}/lineage", headers=u.h())
    assert r.status_code == 200 and r.json()["mermaid"].startswith("flowchart LR")
    mmd = await client.get(f"/api/v1/reviews/{rid}/lineage?format=mermaid", headers=u.h())
    assert mmd.text.startswith("flowchart LR") and ".mmd" in mmd.headers["content-disposition"]
    md = await client.get(f"/api/v1/reviews/{rid}/lineage?format=md", headers=u.h())
    assert md.text.startswith("# Data lineage: Shop") and "```mermaid" in md.text
    assert (await client.get(f"/api/v1/reviews/{rid}/lineage", headers=other.h())).status_code == 404
