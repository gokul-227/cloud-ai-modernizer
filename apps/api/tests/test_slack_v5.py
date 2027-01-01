"""Customer Slack app hardening (v5): the install is finished by the member who started it, states are
single use, Slack event ids are handled once, disconnect revokes the token, per-project kinds, security
findings and plan approvals. Slack is fully mocked (tests.test_slack.FakeSlack)."""

import asyncio
import json
from urllib.parse import parse_qs, urlparse

import httpx

from acf.domains.integrations import slack as sl
from acf.domains.integrations import slack_bot
from tests.test_reviews_api import setup_project
from tests.test_slack import connect, say, signed, slack_app  # noqa: F401  (fixture)


async def _install(client, u, code):
    url = (await client.get("/api/v1/integrations/slack/install", headers=u.h())).json()["url"]
    state = parse_qs(urlparse(url).query)["state"][0]
    r = await client.get(f"/api/v1/integrations/slack/callback?code={code}&state={state}")
    return r.headers["location"], state


async def test_callback_connects_nothing_and_only_the_starter_completes(client, make_user, slack_app):  # noqa: F811
    victim, attacker = await make_user("slv"), await make_user("sla")
    await victim.create_org()
    await attacker.create_org()
    location, state = await _install(client, attacker, "code-T0VICTIM1")
    assert "#slack_code=" in location and "?code" not in location.split("#")[0]
    assert (await client.get("/api/v1/integrations", headers=attacker.h())).json() == []  # nothing yet
    # The victim's browser lands on the app with the attacker's state: refused, nothing attached.
    r = await client.post(
        "/api/v1/integrations/slack/complete",
        headers=victim.h(),
        json={"code": "code-T0VICTIM1", "state": state},
    )
    assert r.status_code == 400
    assert r.json()["code"] == "invalid_state"
    assert (await client.get("/api/v1/integrations", headers=victim.h())).json() == []
    # The same member, but acting for another organization: refused.
    other = await attacker.client.post("/api/v1/organizations", json={"name": "Second"}, headers=attacker.h())
    r = await client.post(
        "/api/v1/integrations/slack/complete",
        headers=attacker.h(other.json()["id"]),
        json={"code": "code-T0VICTIM1", "state": state},
    )
    assert r.status_code == 400
    # The starter completes once; replaying the same state is refused.
    ok = await client.post(
        "/api/v1/integrations/slack/complete", headers=attacker.h(), json={"code": "code-T0VICTIM1", "state": state}
    )
    assert ok.status_code == 200, ok.text
    again = await client.post(
        "/api/v1/integrations/slack/complete", headers=attacker.h(), json={"code": "code-T0VICTIM1", "state": state}
    )
    assert again.status_code == 400
    assert again.json()["code"] == "invalid_state"


async def test_extra_scopes_are_refused(client, make_user, slack_app, monkeypatch):  # noqa: F811
    u = await make_user("sls")
    await u.create_org()
    real = slack_app.__call__

    def wider(req: httpx.Request) -> httpx.Response:
        res = real(req)
        if req.url.path == "/api/oauth.v2.access":
            data = json.loads(res.content)
            data["scope"] += ",channels:history"
            return httpx.Response(200, json=data)
        return res

    monkeypatch.setattr(sl, "transport", httpx.MockTransport(wider))
    assert "error=slack_oauth_failed" in await connect(client, u, "code-T0WIDER01")
    assert (await client.get("/api/v1/integrations", headers=u.h())).json() == []


async def test_event_ids_are_handled_once(client, make_user, slack_app):  # noqa: F811
    u = await make_user("sle")
    await u.create_org()
    assert "connected=slack" in await connect(client, u, "code-T0DEDUP01")
    event = {
        "type": "event_callback",
        "team_id": "T0DEDUP01",
        "event_id": "Ev0DEDUP1",
        "event": {"type": "app_mention", "text": "<@UBOT> help", "user": "U1", "channel": "C0CHANNEL1", "ts": "1.1"},
    }
    body = json.dumps(event).encode()
    for _ in range(2):
        r = await client.post("/webhooks/slack/events", content=body, headers=signed(body))
        assert r.status_code == 200
    await asyncio.sleep(0.2)
    helps = [p for p in slack_app.posted if "Commands:" in p.get("text", "")]
    assert len(helps) == 1


async def test_disconnect_revokes_the_token(client, make_user, slack_app, monkeypatch):  # noqa: F811
    u = await make_user("sld")
    await u.create_org()
    assert "connected=slack" in await connect(client, u, "code-T0REVOKE1")
    revoked: list[str] = []
    real = slack_app.__call__

    def handler(req: httpx.Request) -> httpx.Response:
        if req.url.path == "/api/auth.revoke":
            revoked.append(req.headers["authorization"])
            return httpx.Response(200, json={"ok": True, "revoked": True})
        return real(req)

    monkeypatch.setattr(sl, "transport", httpx.MockTransport(handler))
    integ = (await client.get("/api/v1/integrations", headers=u.h())).json()[0]
    assert (await client.delete(f"/api/v1/integrations/{integ['id']}", headers=u.h())).status_code == 204
    assert revoked == ["Bearer xoxb-T0REVOKE1"]
    assert (await client.get("/api/v1/integrations", headers=u.h())).json() == []


async def _channel_posts(slack_app, channel, n, tries=60):  # noqa: F811
    for _ in range(tries):
        notes = [p for p in slack_app.posted if p["channel"] == channel]
        if len(notes) >= n:
            return notes
        await asyncio.sleep(0.1)
    return [p for p in slack_app.posted if p["channel"] == channel]


async def test_plan_approvals_and_kinds(client, make_user, slack_app):  # noqa: F811
    u = await make_user("slp")
    pid = await setup_project(u)
    assert "connected=slack" in await connect(client, u, "code-T0PLANS01")
    integ = (await client.get("/api/v1/integrations", headers=u.h())).json()[0]
    link = await client.put(
        f"/api/v1/projects/{pid}/slack",
        headers=u.h(),
        json={"integration_id": integ["id"], "channel": "C0PLANS01", "kinds": {"approvals": True}},
    )
    assert link.status_code == 200, link.text
    assert link.json()["kinds"] == {"analysis_completed": True, "security_findings": True, "approvals": True}
    await slack_bot.notify_plan(__import__("uuid").UUID(u.org), __import__("uuid").UUID(pid), 1, "generated")
    notes = await _channel_posts(slack_app, "C0PLANS01", 1)
    assert "waiting for approval" in notes[0]["text"]
    assert "Shop" in notes[0]["text"]
    await client.put(
        f"/api/v1/projects/{pid}/slack",
        headers=u.h(),
        json={"integration_id": integ["id"], "channel": "C0PLANS01", "kinds": {"approvals": False}},
    )
    await slack_bot.notify_plan(__import__("uuid").UUID(u.org), __import__("uuid").UUID(pid), 1, "approved")
    await asyncio.sleep(0.2)
    assert len([p for p in slack_app.posted if p["channel"] == "C0PLANS01"]) == 1


def test_kinds_default_on_and_respect_switches():
    link = {"channel": "C1", "integration_id": "x"}
    assert slack_bot.wants(link, "approvals")
    assert not slack_bot.wants({**link, "kinds": {"approvals": False}}, "approvals")
    assert slack_bot.wants({**link, "kinds": {"approvals": False}}, "security_findings")
    assert not slack_bot.wants({"channel": "C1"}, "approvals")
