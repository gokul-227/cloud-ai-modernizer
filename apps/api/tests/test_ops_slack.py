"""Owner operations alerts (domains/ops): routing, Block Kit, severity, dedup, rate limit, retry, kill switch,
dry run, billing gate, staff policies with platform audit, producers and digests from real counts.
Slack is mocked with httpx.MockTransport; nothing leaves the test."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import httpx
import pytest
from pydantic import SecretStr

from acf.config import get_settings
from acf.domains.ops import notifier, producers
from tests.test_slack import slack_app  # noqa: F401  (fixture)

SRC = Path(__file__).resolve().parents[1] / "src" / "acf"
ROOT = "/api/v1/staff"
WHY = "testing Slack policies"


@pytest.fixture
def ops(monkeypatch):
    s = get_settings()
    monkeypatch.setattr(s, "ops_slack_bot_token", SecretStr("xoxb-ops"))
    monkeypatch.setattr(s, "ops_slack_enabled", True)
    monkeypatch.setattr(s, "ops_slack_dry_run", False)
    for name, cid in {
        "incidents": "C_INC",
        "deployments": "C_DEP",
        "security": "C_SEC",
        "growth": "C_GRO",
        "support": "C_SUP",
    }.items():
        monkeypatch.setattr(s, f"ops_slack_channel_{name}", cid)
    sent: list[dict] = []
    state = {"status": 200, "ok": True, "calls": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        state["calls"] += 1
        sent.append(json.loads(req.content))
        if state["status"] != 200:
            return httpx.Response(state["status"], headers={"Retry-After": "0"})
        return httpx.Response(200, json={"ok": state["ok"]})

    monkeypatch.setattr(notifier, "transport", httpx.MockTransport(handler))

    async def no_sleep(_: float) -> None:
        return None

    monkeypatch.setattr(notifier.asyncio, "sleep", no_sleep)
    notifier.reset()
    producers._known.clear()
    yield sent, state
    notifier.reset()
    producers._known.clear()


def test_every_alert_names_a_registered_event():
    import ast

    seen = 0
    for path in SRC.rglob("*.py"):
        if path.name == "notifier.py":
            continue
        for node in ast.walk(ast.parse(path.read_text())):
            if (
                isinstance(node, ast.Call)
                and isinstance(node.func, ast.Attribute)
                and node.func.attr in {"post", "notify", "count_burst"}
                and isinstance(node.func.value, ast.Name)
                and node.func.value.id == "notifier"
            ):
                seen += 1
                first = node.args[0]
                assert isinstance(first, ast.Constant), f"{path}:{node.lineno}"
                assert first.value in notifier.EVENTS, f"{path}:{node.lineno} {first.value}"
    assert seen >= 15
    for name, spec in notifier.EVENTS.items():
        assert spec.channel in notifier.CHANNELS, name
        assert spec.severity in notifier.SEVERITIES, name
        if spec.threshold_setting:
            assert isinstance(getattr(get_settings(), spec.threshold_setting), int), name


async def test_routing_blocks_severity_and_escaping(ops):
    sent, _ = ops
    assert await notifier.post("backup.failed", "Backup <!channel> failed", fields={"archive": "a&b"})
    msg = sent[-1]
    assert msg["channel"] == "C_INC"
    assert msg["blocks"][0]["text"]["text"].startswith("*ASM · critical*")
    assert "<!channel>" not in msg["text"]
    assert "a&amp;b" in msg["text"]
    assert await notifier.post("security.staff_new_device", "x")
    assert sent[-1]["channel"] == "C_SEC"
    assert await notifier.post("digest.daily", "x")
    assert sent[-1]["channel"] == "C_GRO"


async def test_dedup_rate_limit_and_missing_channel(ops, monkeypatch):
    sent, _ = ops
    assert await notifier.post("queue.dead", "x", dedup_key="k")
    assert not await notifier.post("queue.dead", "x", dedup_key="k")
    monkeypatch.setattr(get_settings(), "ops_slack_max_per_minute", 2)
    assert await notifier.post("queue.dead", "y")
    assert not await notifier.post("queue.dead", "z")
    assert len(sent) == 2
    monkeypatch.setattr(get_settings(), "ops_slack_channel_support", "")
    assert not await notifier.post("support.critical", "x")


async def test_retry_transient_then_give_up_on_client_errors(ops):
    sent, state = ops
    state["status"] = 503
    assert not await notifier.post("health.degraded", "x")
    assert state["calls"] == 3
    state["status"], state["calls"] = 400, 0
    assert not await notifier.post("health.degraded", "y")
    assert state["calls"] == 1


@pytest.mark.parametrize(("attr", "value"), [("ops_slack_enabled", False), ("ops_slack_dry_run", True)])
async def test_kill_switch_and_dry_run(ops, monkeypatch, attr, value):
    sent, state = ops
    monkeypatch.setattr(get_settings(), attr, value)
    assert not await notifier.post("backup.failed", "x")
    notifier.notify("backup.failed", "y")
    await notifier.drain()
    assert state["calls"] == 0


async def test_billing_events_quiet_while_billing_off(ops, monkeypatch):
    sent, _ = ops
    monkeypatch.setattr(get_settings(), "billing_enabled", False)
    assert not await notifier.post("payment.event", "x")
    assert not await notifier.post("payment.provider_failure", "x")
    monkeypatch.setattr(get_settings(), "billing_enabled", True)
    assert await notifier.post("payment.event", "x")


async def test_policy_switch_and_threshold_override(ops):
    sent, _ = ops
    notifier.set_policies({"queue.dead": (False, None), "security.auth_failures": (None, 2)})
    assert not await notifier.post("queue.dead", "x")
    assert notifier.threshold("security.auth_failures") == 2
    producers.on_auth_failure()
    producers.on_auth_failure()
    await notifier.drain()
    assert [m["channel"] for m in sent] == ["C_SEC"]


async def test_bursts(ops):
    sent, _ = ops
    notifier.set_policies({"ai.provider_failure": (None, 2), "errors.burst": (None, 2)})
    producers.on_models_exhausted(["groq", "cloudflare"])
    producers.on_models_exhausted(["groq", "cloudflare"])
    producers.on_review_failed(uuid.uuid4(), uuid.uuid4())
    producers.on_review_failed(uuid.uuid4(), uuid.uuid4())
    await notifier.drain()
    texts = [m["text"] for m in sent]
    assert any("Every model provider failed 2 times" in t and "groq" in t for t in texts)
    assert any("2 reviews failed" in t for t in texts)


async def test_audit_routes_ids_only(ops):
    sent, _ = ops
    org = uuid.uuid4()
    producers.on_audit("member.role_changed", org, "membership", "m1")
    producers.on_audit("integration.needs_reconnect", org, "integration", "i1")
    producers.on_audit("project.created", org, "project", "p1")
    await notifier.drain()
    assert sorted(m["channel"] for m in sent) == ["C_INC", "C_SEC"]
    assert str(org) in next(m["text"] for m in sent if m["channel"] == "C_SEC")


async def test_staff_policies_are_audited_and_announced(client, make_user, owner_db, ops):
    from tests.test_staff import user_id

    sent, _ = ops
    staff, support = await make_user(), await make_user()
    actor, helper = await user_id(client, staff), await user_id(client, support)
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'owner',$1)", actor)
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'support',$2)", helper, actor)
    try:
        r = await client.get(ROOT + "/slack-events", headers=staff.h())
        assert r.status_code == 200, r.text
        events = {e["event"]: e for e in r.json()["events"]}
        assert set(events) == set(notifier.EVENTS)
        assert events["queue.backlog"]["threshold_default"] == get_settings().ops_queue_backlog
        r = await client.put(
            ROOT + "/slack-events/queue.backlog",
            headers=staff.h(),
            json={"enabled": "on", "threshold": 3, "reason": WHY},
        )
        assert r.status_code == 204, r.text
        assert notifier.threshold("queue.backlog") == 3
        r = await client.put(
            ROOT + "/slack-events/digest.daily", headers=staff.h(), json={"enabled": "off", "reason": WHY}
        )
        assert r.status_code == 204
        assert not notifier.is_enabled("digest.daily")
        bad = await client.put(
            ROOT + "/slack-events/digest.daily",
            headers=staff.h(),
            json={"enabled": "off", "threshold": 4, "reason": WHY},
        )
        assert bad.status_code == 422
        assert (
            await client.put(
                ROOT + "/slack-events/nope.nope", headers=staff.h(), json={"enabled": "off", "reason": WHY}
            )
        ).status_code == 404
        denied = await client.put(
            ROOT + "/slack-events/digest.daily", headers=support.h(), json={"enabled": "on", "reason": WHY}
        )
        assert denied.status_code == 403
        audit = await owner_db.fetch(
            "SELECT action, target, reason FROM acf.platform_audit WHERE target = ANY($1)",
            ["queue.backlog", "digest.daily"],
        )
        assert {a["action"] for a in audit} == {"slack_policy.on.threshold=3", "slack_policy.off"}
        assert all(a["reason"] == WHY for a in audit)
        await notifier.drain()
        assert len([m for m in sent if "policy changed" in m["text"]]) == 2
        # Back to the default.
        r = await client.put(
            ROOT + "/slack-events/digest.daily", headers=staff.h(), json={"enabled": "default", "reason": WHY}
        )
        assert r.status_code == 204
        assert notifier.is_enabled("digest.daily")
    finally:
        await owner_db.execute("DELETE FROM acf.slack_policies")
        await owner_db.execute("DELETE FROM acf.staff WHERE user_id = ANY($1)", [actor, helper])


async def test_staff_new_device(client, make_user, owner_db, ops):
    from tests.test_staff import user_id

    sent, _ = ops
    staff = await make_user()
    actor = await user_id(client, staff)
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'owner',$1)", actor)
    mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) Chrome/131.0.0.0 Safari/537.36"
    win = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gecko/20100101 Firefox/133.0"
    try:
        for ua in (mac, mac.replace("131.0.0.0", "132.1.0.0"), win, win):
            assert (await client.get(ROOT + "/me", headers=staff.h(**{"User-Agent": ua}))).status_code == 200
            producers._known.clear()  # every request as if from a fresh process
        await notifier.drain()
        alerts = [m for m in sent if "new device" in m["text"]]
        assert len(alerts) == 1
        assert "Firefox on Windows" in alerts[0]["text"]
        rows = await owner_db.fetch("SELECT fingerprint FROM acf.staff_devices WHERE user_id = $1", actor)
        assert len(rows) == 2
    finally:
        await owner_db.execute("DELETE FROM acf.staff_devices WHERE user_id = $1", actor)
        await owner_db.execute("DELETE FROM acf.staff WHERE user_id = $1", actor)


async def test_digest_counts_are_real_and_claimed_once(client, make_user, owner_db, ops, monkeypatch):
    sent, _ = ops
    await owner_db.execute("DELETE FROM acf.ops_runs")
    u = await make_user("dig")
    await u.create_org()
    monday = datetime(2027, 1, 4, 8, 0, tzinfo=UTC)  # a Monday after 07:10
    monkeypatch.setattr(get_settings(), "ops_org_milestone_step", 0)
    counts = await producers.digest(monday)
    assert counts is not None
    assert await producers.digest(monday) is None  # claimed once across processes
    daily = next(m for m in sent if "Daily summary" in m["text"])
    assert "reviews failed (24 h)*: 0" in daily["text"]  # zero stays zero
    assert any("Weekly growth" in m["text"] for m in sent)
    early = monday.replace(day=5, hour=6)
    assert await producers.digest(early) is None


async def test_queue_backlog_and_ai_tokens(client, make_user, owner_db, ops, monkeypatch):
    sent, _ = ops
    await owner_db.execute("DELETE FROM acf.ops_runs")
    out = await producers.check_queue()
    assert out == {"waiting": 0, "dead_last_hour": 0}
    assert not sent
    monkeypatch.setattr(get_settings(), "ops_ai_daily_platform_tokens", 0)
    assert await producers.check_ai_tokens() is None
    monkeypatch.setattr(get_settings(), "ops_ai_daily_platform_tokens", 1)
    notifier.set_policies({"ai.spend_threshold": (None, 1)})
    used = await producers.check_ai_tokens(datetime.now(UTC) - timedelta(seconds=1))
    assert used is not None
    assert (len(sent) == 1) == (used >= 1)  # posts only when real usage crosses the threshold


async def test_staff_sees_integrations_without_credentials(client, make_user, owner_db, ops, slack_app):  # noqa: F811
    from tests.test_slack import connect
    from tests.test_staff import user_id

    staff, customer = await make_user(), await make_user()
    actor = await user_id(client, staff)
    await customer.create_org()
    assert "connected=slack" in await connect(client, customer, "code-T0STAFF01")
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'support',$1)", actor)
    try:
        r = await client.get(ROOT + "/integrations", headers=staff.h(), params={"q": customer.org})
        assert r.status_code == 200, r.text
        row = r.json()["items"][0]
        assert row["provider"] == "slack"
        assert row["status"] == "active"
        assert "credential" not in json.dumps(r.json())
        assert "xoxb" not in r.text
    finally:
        await owner_db.execute("DELETE FROM acf.staff WHERE user_id = $1", actor)


async def test_intake_counts_and_privacy(client, make_user, owner_db, ops):
    from tests.test_staff import user_id

    sent, _ = ops
    staff = await make_user()
    actor = await user_id(client, staff)
    await owner_db.execute("INSERT INTO acf.staff(user_id,role,created_by) VALUES($1,'owner',$1)", actor)
    query = "SELECT acf.ops_digest(now() - interval '1 day')::text"
    before = json.loads(await owner_db.fetchval(query))
    for kind in ("support", "critical", "feedback", "inquiry"):
        body = {"kind": kind, "reference": str(uuid.uuid4()), "reason": WHY}
        for _ in range(2):
            r = await client.post(ROOT + "/intake", headers=staff.h(), json=body)
            assert r.status_code == 204, r.text
    await notifier.drain()
    after = json.loads(await owner_db.fetchval(query))
    assert [after[k] - before[k] for k in ("support", "feedback", "inquiries")] == [2, 1, 1]
    assert [m["channel"] for m in sent] == ["C_SUP", "C_SUP"]
    assert WHY not in json.dumps(sent)
