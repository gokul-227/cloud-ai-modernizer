import secrets
import uuid
from unittest.mock import AsyncMock

from cryptography.fernet import Fernet
from pydantic import SecretStr

from acf.api.routers import ai_providers
from acf.config import get_settings
from tests.test_rbac import _invite


async def test_provider_lifecycle(client, make_user, app_db, monkeypatch):
    monkeypatch.setattr(get_settings(), "encryption_key", SecretStr(Fernet.generate_key().decode()))
    monkeypatch.setattr(ai_providers, "target", AsyncMock())
    owner, admin, viewer, other = [await make_user() for _ in range(4)]
    org = await owner.create_org()
    await other.create_org()
    await _invite(client, owner, admin, "org_admin")
    await _invite(client, owner, viewer, "developer")
    path = "/api/v1/ai-providers"
    monkeypatch.setattr(get_settings(), "platform_ai_fallback", True)
    empty = (await client.get(path, headers=owner.h())).json()
    assert empty["platform_fallback"] is True and empty["policy"] == "own_provider_only"
    key = secrets.token_urlsafe()
    body = dict(kind="openai", base_url="https://example.org/v1", model="example", api_key=key)
    assert (await client.post(path, headers=viewer.h(), json=body)).status_code == 403
    response = await client.post(path, headers=owner.h(), json=body)
    assert response.status_code == 201 and key not in response.text
    data = response.json()
    assert data["key_set"] and data["last_four"] == key[-4:]
    item = path + "/" + data["id"]
    for method, suffix, payload in [("PUT", "", body), ("POST", "/test", None), ("DELETE", "", None)]:
        assert (await client.request(method, item + suffix, headers=viewer.h(), json=payload)).status_code == 403
    assert (await client.delete(item, headers=other.h())).status_code == 404
    assert not (await client.get(path, headers=other.h())).json()["items"]
    async with app_db.transaction():
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", org)
        row = await app_db.fetchrow("SELECT * FROM ai_providers WHERE id=$1", uuid.UUID(data["id"]))
        assert row["sealed_key"].startswith("enc:v1:") and key not in str(row)
        await app_db.execute("SELECT set_config('app.org_id',$1,true)", other.org)
        assert not await app_db.fetchval("SELECT count(*) FROM ai_providers")
    body.pop("api_key")
    assert (await client.put(item, headers=admin.h(), json=body)).json()["last_four"] == key[-4:]
    body["base_url"] = "https://example.net"
    assert (await client.put(item, headers=admin.h(), json=body)).status_code == 422
    body["api_key"] = key
    for status in (201, 201, 409):
        assert (await client.post(path, headers=admin.h(), json=body)).status_code == status
    assert (await client.post(item + "/move?direction=down", headers=admin.h())).json()["priority"] == 2
    listing = await client.get(path, headers=owner.h())
    assert listing.json()["platform_fallback"] is False  # ASM-F-005: own provider -> no platform fallback
    assert key not in listing.text and listing.json()["items"][1]["id"] == data["id"]
    assert (await client.delete(item, headers=admin.h())).status_code == 204
    audit = await client.get("/api/v1/audit-events", headers=owner.h())
    assert key not in audit.text and "ai_provider.deleted" in audit.text
