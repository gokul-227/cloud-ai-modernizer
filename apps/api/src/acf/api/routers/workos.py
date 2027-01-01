"""WorkOS exchanges. The browser keeps the short-lived access token; the refresh token lives only in a
Secure HttpOnly SameSite=Strict cookie scoped to these routes, so page scripts can never read it
(docs/security/session-storage.md)."""

import secrets
import time
from typing import Any, Literal, cast
from urllib.parse import urlencode
from uuid import UUID

import httpx
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, EmailStr, Field, SecretStr
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from acf.api.deps import SessionDep, SettingsDep, get_identity
from acf.api.routers.organizations import OrgCreate, create_owned_org
from acf.auth import Identity, hash_secret, workos_user
from acf.config import Settings
from acf.domains.analytics import service as analytics
from acf.domains.analytics.context import attribution
from acf.domains.audit.service import Actor, record
from acf.errors import Conflict, ProblemError, Unauthorized

router = APIRouter(prefix="/api/v1/auth/workos", tags=["auth"])
PROVIDERS = {"google": "GoogleOAuth", "microsoft": "MicrosoftOAuth", "github": "GitHubOAuth"}
FREE_MAIL = set(
    "gmail.com googlemail.com outlook.com live.com hotmail.com yahoo.com icloud.com "
    "proton.me protonmail.com me.com aol.com ymail.com".split()
)


def key(settings: SettingsDep) -> str:
    if settings.auth_mode != "workos" or not settings.workos_api_key:
        raise ProblemError(404, "not_found", "Not found")
    return settings.workos_api_key.get_secret_value()


def enabled(settings: SettingsDep) -> list[str]:
    wanted = {p.strip().lower() for p in settings.workos_providers.split(",")}
    return [p for p in PROVIDERS if p in wanted]


def redirects(settings: SettingsDep) -> list[str]:
    """Addresses sign-in may return to: the main site, then the staff portal when it has its own."""
    return [url.rstrip("/") + "/login/" for url in (settings.public_base_url, settings.admin_base_url) if url]


@router.get("/config")
async def config(settings: SettingsDep) -> dict[str, object]:
    key(settings)
    return {"providers": enabled(settings), "redirect_uri": redirects(settings)[0]}


class Authorization(BaseModel):
    provider: Literal["google", "microsoft", "github"]
    redirect_uri: str
    state: str = Field(min_length=32, max_length=128)
    code_challenge: str = Field(pattern=r"^[a-zA-Z0-9_-]{43}$")


@router.post("/authorize")
async def authorize(body: Authorization, settings: SettingsDep) -> dict[str, str]:
    if body.provider not in enabled(settings):
        raise ProblemError(400, "invalid_provider", "This sign-in option is not available")
    key(settings)
    if body.redirect_uri not in redirects(settings):
        raise ProblemError(400, "invalid_redirect", "Invalid redirect address")
    params = {
        **body.model_dump(),
        "provider": PROVIDERS[body.provider],
        "response_type": "code",
        "client_id": settings.workos_client_id,
        "code_challenge_method": "S256",
    }
    return {"url": settings.workos_issuer + "/user_management/authorize?" + urlencode(params)}


async def post(settings: SettingsDep, path: str, data: dict[str, Any]) -> dict[str, Any]:
    secret = key(settings)
    headers = {}
    if path == "authenticate":
        data.update(client_id=settings.workos_client_id, client_secret=secret)
    else:
        headers["Authorization"] = "Bearer " + secret
    try:
        async with httpx.AsyncClient(timeout=12) as client:
            response = await client.post(
                settings.workos_issuer + "/user_management/" + path, json=data, headers=headers
            )
        if response.status_code == 429:
            raise ProblemError(429, "rate_limited", "Please wait before trying again")
        if response.status_code in (400, 401, 403, 422):
            raise Unauthorized("Sign-in failed. Please try again.")
        if response.is_success:
            if path != "authenticate":
                return {}
            result = response.json()
            if isinstance(result, dict) and all(
                isinstance(result.get(k), str) and result[k] for k in ("access_token", "refresh_token")
            ):
                return result
    except (httpx.HTTPError, ValueError):
        pass
    raise ProblemError(503, "unavailable", "Sign-in is unavailable. Please try again later.")


class Email(BaseModel):
    email: EmailStr


@router.post("/magic-auth/send", status_code=204, response_model=None)
async def send(body: Email, request: Request, settings: SettingsDep) -> Response | None:
    key(settings)
    email = body.email.lower()
    for kind, value, limit in [("ip", request.client.host if request.client else "unknown", 10), ("email", email, 1)]:
        result = await request.app.state.limiter.window(
            f"acf:magic:{kind}:{hash_secret(value)}:{int(time.time() // 60)}", limit, required=True
        )
        if result is not None:
            return cast(Response, result)
    await post(settings, "magic_auth", {"email": email})
    return None


async def provision(session: SessionDep, user: dict[str, Any], method: str = "oauth") -> UUID | None:
    subject = user["id"]
    email = user["email"].lower()
    local, domain = email.rsplit("@", 1)
    first = user.get("first_name") or local
    await session.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:s,0))"), {"s": subject})
    existing = await workos_user(session, subject)
    if existing:
        if existing.email != email:
            raise Conflict("Your sign-in email has changed. Contact support.")
        return None
    try:
        uid = await session.scalar(
            text("SELECT acf.resolve_user(:s,:e,:n)"), {"s": subject, "e": email, "n": first[:200]}
        )
    except IntegrityError:
        raise Conflict("This email is already linked to another sign-in. Contact support.") from None
    name = f"{first}'s workspace" if domain in FREE_MAIL else domain
    org = await create_owned_org(
        session,
        Identity("user", user_id=uid, email=email),
        OrgCreate(name=name[:200], slug="org-" + secrets.token_hex(12)),
    )
    await record(
        session,
        org_id=org.id,
        actor=Actor("user", str(uid)),
        action="user.signed_up",
        resource_type="user",
        resource_id=uid,
    )
    # WorkOS signs a person in only with a verified email, so verification and sign-up happen together.
    first_touch = attribution.get() or {}
    referred = "ref" in first_touch
    await analytics.emit(
        session,
        "signup_completed",
        org_id=org.id,
        user_id=uid,
        props={"method": method, "referred": referred, **{k: v for k, v in first_touch.items() if k != "ref"}},
    )
    await analytics.emit(session, "email_verified", org_id=org.id, user_id=uid, props={"method": method})
    if referred:
        await analytics.emit(
            session, "referral_attributed", org_id=org.id, user_id=uid, props={"code": first_touch["ref"]}
        )
    return org.id


async def exchange(settings: SettingsDep, session: SessionDep, data: dict[str, Any], method: str) -> Response:
    result = await post(settings, "authenticate", data)
    user = result.get("user") or {}
    if (
        not isinstance(user, dict)
        or user.get("email_verified") is not True
        or not str(user.get("id")).startswith("user_")
        or "@" not in str(user.get("email"))
    ):
        raise Unauthorized("Verify your email before signing in.")
    org = await provision(session, user, method)
    return ResponseTokens.issue(settings, result, str(org) if org else None)


REFRESH_COOKIE = "acf_refresh"
REFRESH_PATH = "/api/v1/auth/workos"
REFRESH_MAX_AGE = 30 * 24 * 3600


class ResponseTokens(BaseModel):
    """What the browser gets: the access token only. `refresh_token` is always null in the body (kept in
    the shape so a tab still running the previous release keeps working through the cookie)."""

    access_token: str
    refresh_token: None = None
    new_org: str | None

    @classmethod
    def issue(cls, settings: Settings, result: dict[str, Any], new_org: str | None = None) -> Response:
        response = Response(
            content=cls(access_token=result["access_token"], new_org=new_org).model_dump_json(),
            media_type="application/json",
            headers={"Cache-Control": "no-store"},
        )
        response.set_cookie(
            REFRESH_COOKIE,
            result["refresh_token"],
            max_age=REFRESH_MAX_AGE,
            path=REFRESH_PATH,
            secure=_secure(settings),
            httponly=True,
            samesite="strict",
        )
        return response


def _secure(settings: Settings) -> bool:
    return settings.public_base_url.startswith("https://")


def cleared_cookie(settings: Settings) -> str:
    """A Set-Cookie value that removes the refresh cookie."""
    response = Response()
    response.delete_cookie(
        REFRESH_COOKIE, path=REFRESH_PATH, secure=_secure(settings), httponly=True, samesite="strict"
    )
    return response.headers["set-cookie"]


def own_origin(request: Request, settings: Settings) -> bool:
    """The cookie is sent automatically, so a request that uses it must come from one of our own pages
    (SameSite=Strict already stops other sites; this also covers browsers that ignore it)."""
    allowed = {
        u.rstrip("/").lower() for u in (settings.public_base_url, settings.admin_base_url, *settings.cors_origins) if u
    }
    return (request.headers.get("origin") or "").rstrip("/").lower() in allowed


class Verify(Email):
    code: str = Field(pattern=r"^\d{6}$")


@router.post("/magic-auth/verify")
async def verify(body: Verify, settings: SettingsDep, session: SessionDep) -> Response:
    return await exchange(
        settings,
        session,
        {"grant_type": "urn:workos:oauth:grant-type:magic-auth:code", "email": body.email.lower(), "code": body.code},
        "email_code",
    )


class Callback(BaseModel):
    code: SecretStr
    code_verifier: SecretStr


@router.post("/callback")
async def callback(body: Callback, settings: SettingsDep, session: SessionDep) -> Response:
    return await exchange(
        settings,
        session,
        {
            "grant_type": "authorization_code",
            "code": body.code.get_secret_value(),
            "code_verifier": body.code_verifier.get_secret_value(),
        },
        "oauth",
    )


class Refresh(BaseModel):
    # Only sent by a browser signed in before the cookie existed; it is moved into the cookie on first use.
    refresh_token: SecretStr | None = Field(default=None, max_length=4096)


@router.post("/refresh")
async def refresh(request: Request, settings: SettingsDep, body: Refresh | None = None) -> Response:
    key(settings)
    if not own_origin(request, settings):
        raise ProblemError(403, "bad_origin", "Forbidden", "Sign-in can only be renewed from this site.")
    legacy = body.refresh_token.get_secret_value() if body and body.refresh_token else ""
    token = request.cookies.get(REFRESH_COOKIE) or legacy
    try:
        if len(token) < 16:  # none, or the "null" a tab from the previous release may send
            raise Unauthorized("Your session has ended. Please sign in again.")
        result = await post(settings, "authenticate", {"grant_type": "refresh_token", "refresh_token": token})
    except Unauthorized as exc:
        exc.headers["set-cookie"] = cleared_cookie(settings)  # a dead token is not worth keeping
        raise
    return ResponseTokens.issue(settings, result)


@router.post("/logout", status_code=204, response_model=None)
async def logout(request: Request, settings: SettingsDep, session: SessionDep) -> Response:
    # Sign-out must remove the refresh cookie even when the access token has already expired or the
    # provider cannot be reached, but only for a request from our own pages.
    clear = {"set-cookie": cleared_cookie(settings)} if own_origin(request, settings) else {}
    try:
        identity = await get_identity(request, session, settings)
        sid = identity.claims.get("sid")
        if not sid:
            raise Unauthorized()
        await post(settings, "sessions/revoke", {"session_id": sid})
    except ProblemError as exc:
        exc.headers.update(clear)
        raise
    return Response(status_code=204, headers=clear)
