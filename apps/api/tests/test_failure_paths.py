"""Item 5: every failure ends in a clear message with a next step, never a review that waits for ever."""

from __future__ import annotations

import io
import uuid
import zipfile

import pytest

from acf.config import get_settings
from acf.domains.review import ai, engine
from acf.domains.review.analyzers.base import ArchiveError, load_zip
from acf.domains.review.gateway import NoModelAvailable
from tests.test_review_analyzers import SAMPLE, make_zip
from tests.test_reviews_api import setup_project, wait_review


def _encrypted_zip() -> bytes:
    """A member flagged as encrypted, as a password-protected archive stores it (zipfile cannot write one)."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("app.py", "print('hidden')\n")
    data = bytearray(buf.getvalue())
    for signature, flag_offset in ((b"PK\x03\x04", 6), (b"PK\x01\x02", 8)):
        data[data.index(signature) + flag_offset] |= 0x1
    return bytes(data)


def _binary_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("logo.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00" + bytes(range(256)) * 4)
        z.writestr("photo.jpg", b"\xff\xd8\xff\x00" + bytes(200))
    return buf.getvalue()


def _damaged_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
        z.writestr("good.py", "print('ok')\n")
        z.writestr("bad.py", "print('this member will be damaged')\n")
    data = bytearray(buf.getvalue())
    i = data.index(b"this member")
    data[i : i + 4] = b"XXXX"  # content no longer matches its CRC
    return bytes(data)


@pytest.mark.parametrize(
    ("data", "words"),
    [
        (b"", "The file is empty"),
        (b"%PDF-1.7 not a zip", "not a valid ZIP archive"),
        (_encrypted_zip(), "password-protected"),
    ],
)
def test_unusable_archives_say_what_to_do(data: bytes, words: str) -> None:
    with pytest.raises(ArchiveError) as err:
        load_zip(data)
    assert words in str(err.value) and ("upload it" in str(err.value) or "try again" in str(err.value))


def test_a_damaged_member_is_skipped_and_the_rest_is_read() -> None:
    snap = load_zip(_damaged_zip())
    assert "good.py" in snap.files and "bad.py" not in snap.files and snap.skipped == 1


async def _upload(client, u, pid, data: bytes, name: str = "code.zip"):  # type: ignore[no-untyped-def]
    return await client.post(
        f"/api/v1/projects/{pid}/sources/archive", headers=u.h(), files={"file": (name, data, "application/zip")}
    )


async def test_upload_refuses_empty_encrypted_and_non_code_archives_with_a_next_step(client, make_user):  # type: ignore[no-untyped-def]
    u = await make_user("fail-up")
    pid = await setup_project(u)
    cases = [
        (b"", "invalid_archive", "empty"),
        (make_zip({}), "invalid_archive", "Upload a .zip that contains your source code"),
        (_encrypted_zip(), "invalid_archive", "without a password"),
        (_binary_zip(), "no_source_code", "Upload a .zip of your source code"),
    ]
    for data, code, words in cases:
        r = await _upload(client, u, pid, data)
        assert r.status_code == 422, r.text
        assert r.json()["code"] == code and words in r.json()["detail"], r.json()
    assert (await _upload(client, u, pid, make_zip(SAMPLE))).status_code == 201


async def test_reviews_a_restart_interrupted_fail_with_a_message_instead_of_waiting(client, make_user, owner_db):  # type: ignore[no-untyped-def]
    u = await make_user("fail-restart")
    pid = await setup_project(u)
    await _upload(client, u, pid, make_zip(SAMPLE))
    rids = []
    for _ in range(2):
        rv = (await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=u.h())).json()
        await wait_review(u, rv["id"])
        rids.append(rv["id"])
    # As the previous process left them: one mid-run, one never started.
    await owner_db.execute("UPDATE reviews SET status='running', finished_at=NULL WHERE id=$1", uuid.UUID(rids[0]))
    await owner_db.execute("UPDATE reviews SET status='queued', finished_at=NULL WHERE id=$1", uuid.UUID(rids[1]))
    assert await engine.fail_interrupted_reviews() >= 2
    for rid in rids:
        rv = (await client.get(f"/api/v1/reviews/{rid}", headers=u.h())).json()
        assert rv["status"] == "failed" and rv["finished_at"]
        assert rv["error"] == engine.RESTARTED and "Run it again" in rv["error"]
    assert await engine.fail_interrupted_reviews() == 0  # completed and failed reviews are left alone


async def _requirements_review(client, u):  # type: ignore[no-untyped-def]
    pid = await setup_project(u)
    await client.post(
        f"/api/v1/projects/{pid}/sources/requirements",
        headers=u.h(),
        json={"name": "Spec", "content": "Users can sign up, log in and buy products from the shop."},
    )
    rv = (await client.post(f"/api/v1/projects/{pid}/reviews", json={}, headers=u.h())).json()
    return await wait_review(u, rv["id"])


async def test_model_provider_down_still_finishes_the_review_and_says_what_to_do(client, make_user, monkeypatch):  # type: ignore[no-untyped-def]
    async def down(*_a, **_k):  # type: ignore[no-untyped-def]
        raise NoModelAvailable("groq: HTTP 401 unauthorized")

    monkeypatch.setattr(ai, "complete_json", down)
    monkeypatch.setattr(engine, "providers", lambda s: ["groq"])
    rv = await _requirements_review(client, await make_user("fail-ai"))
    cov = rv["coverage"]["ai"]
    assert rv["status"] == "completed" and cov["used"] is False
    assert "The AI provider did not answer. Check the key and model in Settings" in cov["reason"]
    assert "review_retry" not in cov  # a refused key is not retried for ever


async def test_quota_reached_finishes_without_ai_and_says_how_to_include_it(client, make_user, monkeypatch):  # type: ignore[no-untyped-def]
    exhausted = get_settings().model_copy()
    exhausted._trial_exhausted = True

    async def scoped(*_a, **_k):  # type: ignore[no-untyped-def]
        return exhausted

    monkeypatch.setattr(engine, "_ai_settings", scoped)
    monkeypatch.setattr(engine, "providers", lambda s: [])
    rv = await _requirements_review(client, await make_user("fail-quota"))
    reason = rv["coverage"]["ai"]["reason"]
    assert rv["status"] == "completed" and "free AI reviews are used up" in reason and "AI key in Settings" in reason
