"""Transactional email (ASM-F-011): provider-agnostic, off unless a provider is configured.

Mails are written to ``email_outbox`` in the transaction of the action that caused them, then sent by
``drain_once`` (run in the background by the API process, or later by a worker). Supported providers:
Brevo's HTTP API and plain SMTP with STARTTLS. Mails carry no code or findings, only short notices with
a link back to the app and a line saying how to manage email preferences."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import smtplib
import ssl
import uuid
from email.message import EmailMessage
from html import escape
from typing import Any

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from acf.config import Settings, get_settings

log = logging.getLogger("acf.email")

POLL_SECONDS = 15.0
_task: asyncio.Task[None] | None = None


def enabled(settings: Settings | None = None) -> bool:
    s = settings or get_settings()
    if s.email_provider == "brevo":
        return bool(s.brevo_api_key)
    if s.email_provider == "smtp":
        return bool(s.smtp_host)
    return False


def _footer(settings: Settings) -> str:
    return (
        f"\n\n--\n{settings.brand_name}\n"
        f"Manage email preferences or Unsubscribe: {settings.public_base_url.rstrip('/')}/app/settings/account/\n"
        f"Questions: {settings.email_from}\n"
    )


async def enqueue(session: AsyncSession, *, org_id: uuid.UUID, kind: str, to: str, subject: str, body: str) -> bool:
    """Queue one mail in the caller's transaction. Returns False (and queues nothing) when email is off."""
    settings = get_settings()
    if not enabled(settings):
        return False
    await session.execute(
        text("""INSERT INTO email_outbox(organization_id, kind, to_email, subject, body_text)
            VALUES (:org, :kind, :to, :subject, :body)"""),
        {"org": org_id, "kind": kind, "to": to, "subject": subject[:200], "body": (body + _footer(settings))[:8000]},
    )
    return True


def _html(settings: Settings, body: str) -> str:
    base = settings.public_base_url.rstrip("/")
    lines = []
    link = "color:#a14121;font-weight:600"
    for line in body.splitlines():
        safe = escape(line)
        if line.startswith((base + "/accept/#token=", base + "/app/reviews/detail/?id=")):
            # The main action is a button; the address stays visible below it for clients that strip styles.
            safe = (
                f'<a href="{safe}" style="display:inline-block;margin:8px 0;padding:10px 16px;border-radius:6px;'
                f'background:#983e20;background-image:{_BRAND_GRADIENT};color:#ffffff;font-weight:600;text-decoration:none">'
                f"{'Accept the invitation' if '/accept/' in line else 'Open the review'}</a>"
                f'<br><a href="{safe}" style="{link};font-weight:400;font-size:13px">{safe}</a>'
            )
        elif line.endswith(base + "/app/settings/account/"):
            href = escape(base + "/app/settings/account/")
            safe = f'<a href="{href}" style="{link}">Manage email preferences or unsubscribe</a>'
        lines.append(safe)
    origin = escape(base)
    brand = escape(settings.brand_name)
    return (
        '<div style="background:#f0f2f5;padding:16px;color:#080809;font:15px/20px system-ui,Arial,sans-serif">'
        '<div style="max-width:560px;margin:auto;background:#fff;border-radius:8px;overflow:hidden">'
        # Header band on the text-safe brand gradient (white reaches 4.5:1 at every stop; solid fallback first).
        f'<div style="background:#983e20;background-image:{_BRAND_GRADIENT};padding:14px 16px;color:#ffffff">'
        f'<picture><source media="(prefers-color-scheme: dark)" srcset="{origin}/dark-80.png">'
        f'<img src="{origin}/light-80.png" width="40" height="40" alt="{brand}" '
        'style="vertical-align:middle;border-radius:8px"></picture>'
        f'<span style="margin-left:10px;font-weight:700;font-size:17px;vertical-align:middle">{brand}</span></div>'
        '<p style="overflow-wrap:anywhere;padding:16px;margin:0">' + "<br>".join(lines) + "</p></div></div>"
    )


_BRAND_GRADIENT = "linear-gradient(135deg,#b5512f 0%,#983e20 55%,#8a5a00 100%)"


async def _brevo(settings: Settings, row: Any, transport: httpx.AsyncBaseTransport | None) -> None:
    assert settings.brevo_api_key is not None
    async with httpx.AsyncClient(timeout=20, transport=transport) as client:
        r = await client.post(
            settings.brevo_api_url,
            headers={"api-key": settings.brevo_api_key.get_secret_value(), "accept": "application/json"},
            json={
                "sender": {"email": settings.email_from, "name": settings.brand_name},
                "to": [{"email": row.to_email}],
                "subject": row.subject,
                "textContent": row.body_text,
                "htmlContent": _html(settings, row.body_text),
            },
        )
    if not r.is_success:
        raise RuntimeError(f"provider answered HTTP {r.status_code}")


def _smtp_send(settings: Settings, row: Any) -> None:
    msg = EmailMessage()
    msg["From"] = f"{settings.brand_name} <{settings.email_from}>"
    msg["To"] = row.to_email
    msg["Subject"] = row.subject
    msg.set_content(row.body_text)
    msg.add_alternative(_html(settings, row.body_text), subtype="html")
    with smtplib.SMTP(settings.smtp_host or "", settings.smtp_port, timeout=20) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        if settings.smtp_username and settings.smtp_password:
            smtp.login(settings.smtp_username, settings.smtp_password.get_secret_value())
        smtp.send_message(msg)


async def send(settings: Settings, row: Any, transport: httpx.AsyncBaseTransport | None = None) -> None:
    if settings.email_provider == "brevo":
        await _brevo(settings, row, transport)
    else:
        await asyncio.to_thread(_smtp_send, settings, row)


async def drain_once(limit: int = 20, transport: httpx.AsyncBaseTransport | None = None) -> int:
    """Claim due mails, send them and record the outcome. Returns the number delivered."""
    settings = get_settings()
    if not enabled(settings):
        return 0
    from acf.db import sessionmaker

    async with sessionmaker()() as s, s.begin():
        rows = (await s.execute(text("SELECT * FROM acf.email_claim(:n)"), {"n": limit})).all()
    delivered = 0
    for row in rows:
        error = ""
        try:
            if row.to_email:
                await send(settings, row, transport)
                delivered += 1
            else:
                error = "no recipient"
        except Exception as exc:  # provider or network failure: retried with backoff
            error = type(exc).__name__ + ": " + str(exc)[:150]
            log.warning("email %s (%s) not sent, attempt %d: %s", row.id, row.kind, row.attempts, type(exc).__name__)
        async with sessionmaker()() as s, s.begin():
            await s.execute(
                text("SELECT acf.email_done(:id, :ok, :err)"), {"id": row.id, "ok": not error, "err": error}
            )
    return delivered


async def _loop() -> None:
    while True:
        try:
            await drain_once()
        except Exception:
            log.exception("email outbox drain failed")
        await asyncio.sleep(POLL_SECONDS)


def start() -> None:
    """Start the background sender (API lifespan) when a provider is configured."""
    global _task
    if enabled() and _task is None:
        _task = asyncio.get_running_loop().create_task(_loop())
        log.info("email sender started (%s)", get_settings().email_provider)


async def stop() -> None:
    global _task
    if _task is not None:
        _task.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await _task
        _task = None
