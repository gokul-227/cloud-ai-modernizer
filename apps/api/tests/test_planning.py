from pathlib import Path

from acf.domains.review.analyzers.base import load_zip
from acf.domains.review.planning import build, export, waves
from tests.test_review_analyzers import make_zip


def test_waves() -> None:
    assert waves({"a": {"b", "c"}, "b": {"d"}, "c": set(), "d": set()})["a"] == (3, [])
    result = waves({"b": {"a", "c"}, "a": {"b"}, "c": set(), "d": {"a"}})
    assert result["a"] == result["b"] == (2, ["a", "b"])
    assert result["d"] == (3, [])


def test_plan() -> None:
    snap = load_zip(
        make_zip(
            {"compose.yaml": "services:\n  api:\n    build: .\n    depends_on: [db]\n  db:\n    image: postgres:16\n"}
        )
    )
    p = build("aws", {}, snap, {})
    assert p["edges"][0]["evidence"].startswith("compose.yaml:4")
    db = next(c for c in p["components"] if c["kind"] == "database")
    assert (db["wave"], db["strategy"], db["effort"]) == (1, "replatform", "M")
    db["notes"] = "=formula"
    p.update(version=1, status="draft", cloud="aws")
    assert "'=formula" in export(p, False)
    assert "## Wave 2" in export(p, True)


def test_queue_comes_before_its_consumer() -> None:
    worker = (
        "import pika\n"
        "conn = pika.BlockingConnection(pika.URLParameters('amqp://queue'))\n"
        "ch = conn.channel()\n"
        "ch.basic_consume(queue='orders', on_message_callback=print)\n"
    )
    compose = "services:\n  worker:\n    build: ./worker\n"
    p = build("aws", {}, load_zip(make_zip({"compose.yaml": compose, "worker/worker.py": worker})), {})
    by_kind = {c["kind"]: c for c in p["components"]}
    if "queue" in by_kind and "worker" in by_kind:
        assert by_kind["queue"]["wave"] < by_kind["worker"]["wave"]
        assert all(e["target"] != by_kind["worker"]["id"] for e in p["edges"] if e["source"] == by_kind["queue"]["id"])
    else:  # the analyzers must still find both, or this test proves nothing
        raise AssertionError(sorted(by_kind))


def test_strategy() -> None:
    from acf.domains.review.planning import advice

    node = {"kind": "service"}
    target = {"strategy": "replatform"}
    assert advice(node, target, ["a", "b"], 1)["strategy"] == "refactor"
    assert advice(node, dict(target, existing=True), [], 0)["strategy"] == "retain"


def test_terraform(tmp_path: Path) -> None:
    import io
    import re
    import shutil
    import subprocess
    import zipfile

    import pytest

    from acf.domains.review import starter

    for cloud in starter.PROVIDERS:
        rows = [
            dict(kind=k, strategy="replatform", name="untrusted", notes="untrusted")
            for k in ("service", "worker", "database", "queue", "storage")
        ]
        contents = starter.files(cloud, rows)
        bundle = zipfile.ZipFile(io.BytesIO(starter.archive(contents)))
        assert len(bundle.namelist()) == 8
        for name, value in contents.items():
            assert bundle.read(name).decode() == value
            assert "untrusted" not in value and not re.search(r"\d{12}|default\s*=|AKIA", value)
            (tmp_path / name).write_text(value)
        binary = shutil.which("terraform")
        if not binary:
            pytest.skip("Terraform missing")
        subprocess.run([binary, "fmt", "-check", "-diff"], cwd=tmp_path, check=True)


def test_plan_contract() -> None:
    from fastapi import FastAPI

    from acf.api.routers.plans import router

    app = FastAPI()
    app.include_router(router)
    paths = app.openapi()["paths"]
    root = "/api/v1/projects/{project_id}/plans"
    assert {"get", "post"} <= paths[root].keys()
    assert "patch" in paths[root + "/{version}"]
    for path in ("approve", "terraform", "export/{fmt}"):
        assert root + "/{version}/" + path in paths


def test_repeated_dependency_evidence() -> None:
    from acf.domains.review.planning import compose_reference

    text = "services:\n  api:\n    depends_on: [db]\n  worker:\n    depends_on:\n      db:\n        condition: ready"
    assert compose_reference(text, "worker", "db") == 6


def test_requirements_only_and_review_cost() -> None:
    from acf.domains.review.cloud_map import requirements_targets

    profile = {
        "target_architectures": requirements_targets([("Brief", "API and PostgreSQL database")]),
        "cloud_recommendation": {"relative_cost": {"azure": {"level": "higher"}}},
    }
    plan = build("azure", profile, None, {})
    assert plan["proposed"] and plan["components"] and plan["cost"] == "higher"


async def test_approval_and_viewer_denial() -> None:
    import uuid
    from types import SimpleNamespace
    from unittest.mock import AsyncMock, patch

    import pytest

    from acf.api.routers import plans
    from acf.errors import Forbidden

    pid = uuid.uuid4()
    plan = SimpleNamespace(
        id=uuid.uuid4(), project_id=pid, revision=1, status="draft", version=1, payload={}, cloud="aws"
    )
    ctx = AsyncMock()
    ctx.session.scalar.return_value = plan
    body = plans.Approve(reason="  Checked rollback  ", revision=1)
    with pytest.raises(Forbidden):
        await plans.approve(pid, 1, ctx, {"can_approve": False}, body)
    with pytest.raises(Forbidden):
        await plans.edit(
            pid,
            1,
            ctx,
            {"can_edit": False},
            plans.Edit(component="api", strategy="retain", wave=2, revision=1, notes=""),
        )
    ctx.session.scalar.assert_not_awaited()
    with (
        patch.object(plans, "record", new_callable=AsyncMock) as audit,
        patch("acf.domains.integrations.slack_bot.queue_plan"),
    ):
        updated = await plans.approve(pid, 1, ctx, {"can_approve": True}, body)
        assert updated["status"] == "approved"
        assert audit.await_args is not None
        assert audit.await_args.kwargs["action"] == "plan.approved"
        assert audit.await_args.kwargs["details"]["reason"] == "Checked rollback"


def test_data_pipeline_targets_and_waves() -> None:
    from tests.test_pipelines import DBT, archive

    snap = archive(
        {
            **DBT,
            "flow.py": "from airflow import DAG\ndag = DAG('nightly')",
            "job.py": "spark.table('orders').collect()",
            "stream.py": "from kafka import KafkaConsumer\nc = KafkaConsumer('sales')",
        }
    )
    plan = build("aws", {}, snap, {})
    rows = {c["name"]: c for c in plan["components"]}
    assert rows["nightly"]["target"] == "Amazon MWAA"
    assert rows["Spark job"]["target"] == "Amazon EMR"
    assert rows["Kafka topic sales"]["target"] == "Amazon MSK"
    assert rows["dbt base"]["wave"] < rows["dbt report"]["wave"] < rows["dbt final"]["wave"]
    assert rows["Kafka topic sales"]["wave"] < rows["Kafka consumer c"]["wave"]


def test_starters_validate_with_terraform(tmp_path) -> None:
    """ASM-F-018: every cloud starter, with all component kinds, passes `terraform init -backend=false` and
    `terraform validate`. Downloads providers, so it runs only when ACF_TERRAFORM_VALIDATE=1 (the CI
    `terraform` job sets it); no cloud credentials are used or needed."""
    import os
    import shutil
    import subprocess

    import pytest

    from acf.domains.review import starter

    binary = shutil.which("terraform")
    if os.environ.get("ACF_TERRAFORM_VALIDATE") != "1" or not binary:
        pytest.skip("set ACF_TERRAFORM_VALIDATE=1 with Terraform installed")
    env = {**os.environ, "TF_IN_AUTOMATION": "1", "CHECKPOINT_DISABLE": "1"}
    env.setdefault("TF_PLUGIN_CACHE_DIR", str(tmp_path / "plugins"))
    os.makedirs(env["TF_PLUGIN_CACHE_DIR"], exist_ok=True)
    rows = [
        dict(kind=k, strategy="replatform", name="x", notes="")
        for k in ("service", "frontend", "worker", "database", "queue", "storage")
    ]
    for cloud in starter.PROVIDERS:
        folder = tmp_path / cloud
        folder.mkdir()
        for name, value in starter.files(cloud, rows).items():
            (folder / name).write_text(value)
        for args in (["init", "-backend=false", "-input=false", "-no-color"], ["validate", "-no-color"]):
            done = subprocess.run([binary, *args], cwd=folder, env=env, capture_output=True, text=True, timeout=600)
            assert done.returncode == 0, f"{cloud} terraform {args[0]}:\n{done.stdout}\n{done.stderr}"


def test_risk_factors_each_explained() -> None:
    """ASM-F-070: every factor adds a stated amount; nothing detected means low risk with a reason."""
    from acf.domains.review.planning import risk

    plain = risk({"id": "web", "kind": "frontend"}, [], 0, 0, (0, 0))
    assert plain["risk_score"] == 0 and plain["risk_level"] == "low" and plain["risk_reasons"][0].startswith("No ")
    db = risk({"id": "db", "kind": "database"}, [], 0, 2, (0, 0))
    assert db["risk_score"] == 40 and db["risk_level"] == "medium"
    assert any("persistent data" in r and "+30" in r for r in db["risk_reasons"])
    assert any("2 depend on it" in r and "+10" in r for r in db["risk_reasons"])
    cyc = risk({"id": "a", "kind": "service"}, ["a", "b"], 1, 1, (1, 1))
    assert cyc["risk_level"] == "high" and cyc["risk_score"] == 25 + 10 + 15
    assert any("move together with b" in r for r in cyc["risk_reasons"])
    assert any("2 open critical or high findings" in r for r in cyc["risk_reasons"])
    flow = risk({"id": "p", "kind": "pipeline", "stateful": True}, ["p", "q"], 9, 9, (5, 5))
    assert flow["risk_score"] == 100  # capped
    assert sum(1 for r in flow["risk_reasons"] if "(+" in r) == 5


def test_risk_in_plan_counts_findings_per_component_file_and_waves() -> None:
    from acf.domains.review.planning import serious_by_path, wave_risk

    compose = "services:\n  api:\n    build: .\n    depends_on: [db]\n  db:\n    image: postgres:16\n"
    snap = load_zip(make_zip({"compose.yaml": compose}))
    findings = [
        {"severity": "critical", "status": "open", "evidence": [{"path": "compose.yaml", "line": 6}]},
        {"severity": "high", "status": "dismissed", "evidence": [{"path": "compose.yaml"}]},
        {"severity": "medium", "status": "open", "evidence": [{"path": "compose.yaml"}]},
        {"severity": "high", "status": "open", "evidence": [{"path": "other.py"}]},
    ]
    assert serious_by_path(findings) == {"compose.yaml": (1, 0), "other.py": (0, 1)}
    p = build("aws", {}, snap, {}, findings)
    db = next(c for c in p["components"] if c["kind"] == "database")
    assert db["risk_level"] in {"medium", "high"} and db["risk_reasons"]
    assert any("1 open critical or high finding in its files" in r for r in db["risk_reasons"])
    without = next(c for c in build("aws", {}, snap, {})["components"] if c["kind"] == "database")
    assert without["risk_score"] < db["risk_score"]
    waves_ = wave_risk(p["components"])
    assert [w["wave"] for w in waves_] == sorted({c["wave"] for c in p["components"]})
    first = next(w for w in waves_ if w["wave"] == db["wave"])
    assert first["risk_score"] >= db["risk_score"]
    assert wave_risk([{"wave": 1}]) == []  # plans generated before risk scoring stay unscored
    p.update(version=1, status="draft", cloud="aws")
    csv_out = export(p, False)
    assert "risk_score" in csv_out.splitlines()[0] and "persistent data" in csv_out
    old = dict(p, components=[{k: v for k, v in c.items() if not k.startswith("risk_")} for c in p["components"]])
    assert "not scored" in export(old, True)
