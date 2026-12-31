"""ASM-F-036: column-level lineage for dbt and SQL (sqlglot, bounded), impact analysis and the API."""

from __future__ import annotations

import json
import random
import time
import uuid

import sqlglot
from sqlglot.lineage import lineage

from acf.domains.review.analyzers.base import FileEntry
from acf.domains.review.analyzers.data import columns
from acf.domains.review.analyzers.pipelines import analyze
from tests.test_data_corpus import CORPUS, snapshot

REPO = CORPUS / "dbt_columns"


def _edges() -> list[dict]:
    data, _ = analyze(snapshot(REPO))
    return data["columns"]["edges"]


def test_fixture_dbt_project_column_lineage_is_exact():
    data, _ = analyze(snapshot(REPO))
    cols = data["columns"]
    assert (cols["parsed"], cols["failed"], cols["skipped"], cols["truncated"]) == (4, 0, 0, False)
    got = {(e["table"], e["column"], e["from_table"], e["from_column"]) for e in cols["edges"]}
    assert got == {
        ("stg_orders", "order_id", "shop.orders", "id"),
        ("stg_orders", "customer_id", "shop.orders", "customer_id"),
        ("stg_orders", "amount", "shop.orders", "amount_cents"),
        ("stg_customers", "customer_id", "shop.customers", "id"),
        ("stg_customers", "domain", "shop.customers", "email_domain"),
        ("customer_revenue", "customer_id", "stg_customers", "customer_id"),
        ("customer_revenue", "domain", "stg_customers", "domain"),
        ("customer_revenue", "revenue", "stg_orders", "amount"),
        ("mart.daily_orders", "day", "shop.orders", "created_on"),
        ("mart.daily_orders", "orders", "shop.orders", "id"),
    }
    lines = {(e["table"], e["column"]): (e["path"], e["line"]) for e in cols["edges"]}
    assert lines["customer_revenue", "revenue"] == ("models/customer_revenue.sql", 10)  # final select, not the CTE
    assert lines["stg_orders", "amount"] == ("models/stg_orders.sql", 5)


def test_impact_of_dropping_a_source_column():
    out = columns.impact(_edges(), "shop.orders", "amount_cents")
    assert out["upstream"] == []
    assert out["downstream"] == [
        {"table": "customer_revenue", "column": "revenue"},
        {"table": "stg_orders", "column": "amount"},
    ]
    up = columns.impact(_edges(), "customer_revenue", "domain")
    assert up["upstream"] == [
        {"table": "shop.customers", "column": "email_domain"},
        {"table": "stg_customers", "column": "domain"},
    ]
    assert up["downstream"] == [] and not up["truncated"]


def test_second_cte_resolves():
    """sqlglot 30.22+ returns a placeholder for columns of a second CTE; the pin keeps lineage correct."""
    sql = (
        "with a as (select id, amount from raw.orders), b as (select id, name from raw.customers) "
        "select b.name as x from a join b on a.id = b.id"
    )
    node = lineage("x", sql, schema={})
    assert [leaf.name for leaf in node.walk() if not leaf.downstream] == ["customers.name"]


def test_unresolved_columns_are_marked_not_guessed():
    sql = "create table out.t as select name, total from raw.customers c join raw.orders o on o.cid = c.id"
    res = columns.scan([(FileEntry("x.sql", len(sql), sql), "")])
    assert {(e["column"], e["resolved"], e["from_table"]) for e in res["edges"]} == {
        ("name", False, ""),
        ("total", False, ""),
    }
    assert columns.impact(res["edges"], "raw.customers", "name")["downstream"] == []


def test_jinja_is_blanked_not_rendered():
    sql = "{% set x = 1 %}select {{ var('col') }} as v, a.id from {{ ref('pkg', 'model_a') }} a {# note #}"
    assert columns.render(sql).split() == ["select", "NULL", "as", "v,", "a.id", "from", "model_a", "a"]


def test_hostile_sql_is_bounded():
    rnd = random.Random(7)
    tokens = [
        *"select from where join with as ( ) , . * ' \" ; -- /* */ {{ }} {% %} 0 1 a b c".split(),
        "\x00",
        "\u202e",
    ]
    files = [
        ("deep", "select " + "(" * 5000 + "1" + ")" * 5000),
        ("nested", "create table t as " + "select a from (" * 400 + "t" + ")" * 400),
        ("wide", "create table t as select " + ", ".join(f"c{i}" for i in range(3000)) + " from s"),
        ("big", "select 1 from t;" * 20_000),
    ]
    files += [(f"fuzz{i}", " ".join(rnd.choice(tokens) for _ in range(120))) for i in range(200)]
    entries = [(FileEntry(f"models/{n}.sql", len(t), t), n) for n, t in files]
    started = time.monotonic()
    res = columns.scan(entries)
    assert time.monotonic() - started < columns.BUDGET_SECONDS + 10
    assert res["skipped"] >= 1  # the 300 KB file is over MAX_SQL_CHARS
    wide = [e for e in res["edges"] if e["table"] == "t" and e["column"].startswith("c")]
    assert len(wide) <= columns.MAX_COLUMNS_PER_MODEL
    assert len(res["edges"]) <= columns.MAX_EDGES


def test_time_budget_stops_and_reports_truncation(monkeypatch):
    monkeypatch.setattr(columns, "BUDGET_SECONDS", 0.0)
    sql = "create table t as select a from s"
    res = columns.scan([(FileEntry("a.sql", len(sql), sql), ""), (FileEntry("b.sql", len(sql), sql), "")])
    assert res["truncated"] and res["skipped"] == 2 and res["edges"] == []


def test_parser_is_sqlglot_below_the_regression():
    major, minor = (int(x) for x in sqlglot.__version__.split(".")[:2])
    assert (major, minor) < (30, 22)


async def test_lineage_api_returns_columns_and_impact(client, make_user, owner_db):
    from tests.test_reviews_api import setup_project

    u, other = await make_user("collineage"), await make_user("collineageother")
    pid = await setup_project(u)
    await other.create_org()
    data, _ = analyze(snapshot(REPO))
    project = await owner_db.fetchrow("SELECT organization_id FROM projects WHERE id=$1", uuid.UUID(pid))
    rid = uuid.uuid4()
    await owner_db.execute(
        "INSERT INTO reviews(id, organization_id, project_id, status, profile, source_ids, product_stage, scores,"
        " coverage)"
        " VALUES($1,$2,$3,'completed',$4::jsonb,'[]'::jsonb,'existing','{}'::jsonb,'{}'::jsonb)",
        rid,
        project["organization_id"],
        uuid.UUID(pid),
        json.dumps({"pipelines": data}),
    )
    r = await client.get(f"/api/v1/reviews/{rid}/lineage", headers=u.h())
    assert r.status_code == 200
    body = r.json()
    assert body["mermaid"].startswith("flowchart LR") and body["columns"]["parsed"] == 4
    assert len(body["columns"]["edges"]) == 10

    hit = await client.get(f"/api/v1/reviews/{rid}/lineage?impact=shop.orders.amount_cents", headers=u.h())
    assert hit.status_code == 200
    assert hit.json()["downstream"] == [
        {"table": "customer_revenue", "column": "revenue"},
        {"table": "stg_orders", "column": "amount"},
    ]
    bad = await client.get(f"/api/v1/reviews/{rid}/lineage?impact=no-dot", headers=u.h())
    assert bad.status_code == 422
    injected = await client.get(f"/api/v1/reviews/{rid}/lineage?impact=a.b%27%3Bdrop", headers=u.h())
    assert injected.status_code == 422
    denied = await client.get(f"/api/v1/reviews/{rid}/lineage?impact=shop.orders.id", headers=other.h())
    assert denied.status_code == 404
