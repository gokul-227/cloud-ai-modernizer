"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from acf.api.routers import (
    access,
    account,
    ai_providers,
    analytics,
    billing,
    cloud,
    github,
    integrations,
    mcp,
    organizations,
    plans,
    reports,
    repository,
    reviews,
    slack,
    staff,
    tickets,
    usage,
    workos,
    workspaces,
)
from acf.bodylimit import BodyLimit
from acf.config import get_settings
from acf.db import dispose_engine, sessionmaker
from acf.domains.analytics.context import AnalyticsContext
from acf.domains.billing.plans import load as load_plans
from acf.domains.notifications import review_ready  # noqa: F401 - registers the review-ready email listener
from acf.domains.review.effort import load as load_effort
from acf.errors import install_error_handlers
from acf.errortracking import init_error_tracking
from acf.logging import configure_logging, org_id_var, request_id_var
from acf.ratelimit import RateLimiter

log = logging.getLogger("acf.http")

_SHARED_CACHE_DIRECTIVES = ("public", "s-maxage", "immutable", "stale-while-revalidate", "stale-if-error")


def _private_cache_control(value: str | None) -> str:
    """Every API answer may depend on who asks, so no shared cache (Cloudflare) may ever keep one.
    A route may choose a stricter private value; anything a shared cache would store becomes no-store."""
    if not value:
        return "no-store"
    directives = {d.strip().split("=", 1)[0].lower() for d in value.split(",")}
    if directives & set(_SHARED_CACHE_DIRECTIVES) or not directives & {"no-store", "private"}:
        return "private, no-store"
    return value


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)
    init_error_tracking(settings)
    load_plans()  # an invalid plans file refuses to start
    load_effort()  # an invalid effort file refuses to start
    limiter = RateLimiter(
        settings.redis_url, settings.rate_limit_per_minute, auth_per_minute=settings.auth_rate_limit_per_minute
    )

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:  # resume rate-limited cloud-options retries that a restart interrupted
            from acf.domains.review.engine import resume_cloud_retries

            resumed = await resume_cloud_retries()
            if resumed:
                log.info("resumed %d cloud options retries", resumed)
        except Exception:
            log.exception("could not resume cloud options retries")
        if not settings.review_worker:
            try:  # reviews this process's predecessor was running are lost: say so instead of spinning
                from acf.domains.review.engine import fail_interrupted_reviews

                if stopped := await fail_interrupted_reviews():
                    log.warning("marked %d reviews interrupted by a restart as failed", stopped)
            except Exception:
                log.exception("could not mark interrupted reviews")
        from acf.domains.notifications import email
        from acf.domains.review import archive_retention

        cleanup = None
        if settings.retention_interval_hours > 0:
            from acf.domains.audit.retention import run_forever

            cleanup = asyncio.create_task(run_forever(settings.retention_interval_hours))
        email.start()
        archive_retention.start()
        from acf.domains.ops import producers as ops

        ops_loop = asyncio.create_task(ops.run_forever()) if settings.environment != "test" else None
        yield
        if ops_loop:
            ops_loop.cancel()
            await asyncio.gather(ops_loop, return_exceptions=True)
        await archive_retention.stop()
        await email.stop()
        if cleanup:
            cleanup.cancel()
            await asyncio.gather(cleanup, return_exceptions=True)
        await limiter.close()
        await dispose_engine()

    app = FastAPI(
        title=f"{settings.brand_name} API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/api/docs",
        openapi_url="/api/v1/openapi.json",
    )
    app.state.limiter = limiter
    install_error_handlers(app)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "Idempotency-Key",
            "X-Organization-Id",
            "X-Request-ID",
            "X-ASM-Attribution",
        ],
        expose_headers=["Content-Disposition", "X-Request-ID", "Retry-After", "Idempotent-Replayed"],
    )

    # DNT / Sec-GPC and first-touch attribution for product analytics (context variables).
    app.add_middleware(AnalyticsContext)
    # Added after the others, so it is the outermost: bodies are bounded before any of them read one.
    app.add_middleware(BodyLimit, upload_limit=settings.max_upload_bytes)

    @app.middleware("http")
    async def request_context(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex
        if len(rid) > 64:
            rid = uuid.uuid4().hex
        request_id_var.set(rid)
        org_id_var.set(None)
        started = time.perf_counter()
        limited = await limiter.check(request)
        response = limited if limited is not None else await call_next(request)
        response.headers["X-Request-ID"] = rid
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = _private_cache_control(response.headers.get("Cache-Control"))
        log.info(
            "request",
            extra={
                "fields": {
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "duration_ms": round((time.perf_counter() - started) * 1000, 1),
                }
            },
        )
        return response

    @app.post("/api/v1/browser-error", status_code=204, include_in_schema=False)
    async def browser_error(rejection: bool = False) -> None:
        if settings.sentry_dsn and settings.sentry_dsn.get_secret_value():
            import sentry_sdk

            sentry_sdk.capture_event({"message": "Unhandled browser rejection" if rejection else "Browser error"})

    @app.get("/health/live", tags=["health"])
    async def live() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/health/ready", tags=["health"])
    async def ready() -> dict[str, str]:
        try:
            async with sessionmaker()() as s:
                await s.execute(text("SELECT 1"))
        except Exception:
            from acf.domains.ops import notifier

            notifier.notify(
                "health.degraded", ":red_circle: API readiness check failed: database unreachable", dedup_key="ready:db"
            )
            raise
        return {"status": "ready", "redis": "ok" if await limiter.healthy() else "unavailable"}

    for r in (
        organizations.router,
        workos.router,
        plans.router,
        access.router,
        account.router,
        workspaces.router,
        repository.router,
        ai_providers.router,
        usage.router,
        reviews.router,
        reports.router,
        integrations.router,
        github.router,
        slack.router,
        staff.router,
        tickets.router,
        cloud.router,
        mcp.router,
        billing.router,
        analytics.router,
    ):
        app.include_router(r)
    return app


app = create_app()
