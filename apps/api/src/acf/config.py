"""Typed application configuration. Every value comes from the environment (prefix ACF_)."""

from __future__ import annotations

from functools import lru_cache
from typing import TYPE_CHECKING, Literal
from urllib.parse import urlsplit

from pydantic import Field, PrivateAttr, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

if TYPE_CHECKING:
    from acf.domains.review.gateway import Provider

_DEFAULT_DEV_TOKEN_SECRET = "dev-only-not-a-secret-change-me-32bytes!"  # noqa: S105 - public dev default
_DEFAULT_STATE_SECRET = "dev-only-state-secret-change-me-32-bytes"  # noqa: S105 - public dev default


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="ACF_", env_file=(".env", "../../.env.dev"), extra="ignore")

    environment: Literal["development", "test", "staging", "production"] = "development"
    brand_name: str = "AI Software Modernizer"
    public_base_url: str = "http://localhost:3000"
    # Second address for the staff portal (same app). Sign-in may return here as well.
    admin_base_url: str = ""

    # The API connects with a role that is subject to row-level security.
    database_url: str  # from .env.dev locally (make dev-env), Infisical elsewhere
    # Owner role, used only by migrations.
    migration_database_url: str
    redis_url: str = "redis://127.0.0.1:56390/0"

    auth_mode: Literal["dev", "workos", "demo"] = "dev"
    dev_token_secret: SecretStr = SecretStr(_DEFAULT_DEV_TOKEN_SECRET)
    # Shared passcode for the public demo deployment (auth_mode=demo only).
    demo_passcode: SecretStr | None = None
    access_token_ttl_seconds: int = 3600
    trial_ai_reviews: int = Field(default=3, ge=0, le=3)
    # Organizations one person may own at a time (owner decision OD-1).
    max_owned_organizations: int = Field(default=5, ge=1, le=100)
    _platform_used: bool = PrivateAttr(default=False)
    _trial_exhausted: bool = PrivateAttr(default=False)
    workos_api_key: SecretStr | None = None
    workos_client_id: str | None = None
    # OAuth providers configured in WorkOS (comma-separated: google,microsoft,github).
    workos_providers: str = ""
    workos_issuer: str = "https://api.workos.com"

    # Model gateway (D-6). Keys come from Infisical via the environment; none are required.
    allow_private_ai_urls: bool = False
    platform_ai_fallback: bool = True
    _org_providers: tuple[Provider, ...] = PrivateAttr(default=())
    groq_api_key: SecretStr | None = None
    groq_model: str = "openai/gpt-oss-120b"
    cloudflare_account_id: str | None = None
    cloudflare_ai_token: SecretStr | None = None
    cloudflare_model: str = "@cf/openai/gpt-oss-120b"
    ollama_url: str | None = None
    ollama_model: str = "qwen2.5-coder:7b"

    # Product review
    data_dir: str = "var/data"
    max_upload_bytes: int = 50_000_000
    osv_enabled: bool = True
    # Reviews analysed at the same time in this process, across all organizations (memory and CPU bound).
    max_concurrent_reviews: int = Field(default=2, ge=1, le=16)
    # Hours between data-retention clean-up runs in the API process (0 turns the job off).
    retention_interval_hours: float = Field(default=24, ge=0, le=168)
    # ASM-F-004: true -> the API only enqueues reviews and the acf-worker container (python -m acf.worker)
    # runs them from the durable review_jobs queue. false (default) keeps today's in-process path.
    review_worker: bool = False
    review_job_lease_seconds: int = Field(default=120, ge=30, le=3600)
    # Legacy rollout compatibility. New uploads use the organization policy.
    archive_retention_days: int = Field(default=0, ge=0, le=3650)

    # GitHub App (registered once by the platform owner; see docs/integrations/github-app.md)
    public_api_url: str = "http://127.0.0.1:8000"
    github_app_id: str | None = None
    github_app_slug: str | None = None
    github_private_key: SecretStr | None = None
    github_webhook_secret: SecretStr | None = None
    github_client_id: str | None = None
    github_client_secret: SecretStr | None = None
    # Pull-request reviews need an app registration with write permission on pull requests. The registered app is
    # read-only, so the option is offered only where the owner switches this on.
    github_pull_requests: bool = False
    github_api_url: str = "https://api.github.com"
    state_secret: SecretStr = SecretStr(_DEFAULT_STATE_SECRET)

    # Slack app (registered once by the platform owner; see docs/integrations/slack.md)
    slack_client_id: str | None = None
    slack_client_secret: SecretStr | None = None
    slack_signing_secret: SecretStr | None = None
    slack_api_url: str = "https://slack.com/api"
    # Owner operations alerts (domains/ops/notifier.py): the internal "portfolio" bot in the owner's own
    # workspace, separate from the customer Slack app above. Empty token or channel id = that alert is skipped.
    ops_slack_bot_token: SecretStr | None = None
    ops_slack_enabled: bool = True  # kill switch for every owner alert
    ops_slack_dry_run: bool = False  # run routing, policy, dedup and rate limit without calling Slack
    ops_slack_channel_incidents: str = ""  # #portfolio-incidents
    ops_slack_channel_deployments: str = ""  # #portfolio-deployments
    ops_slack_channel_security: str = ""  # #portfolio-security
    ops_slack_channel_growth: str = ""  # #portfolio-growth (digests, milestones)
    ops_slack_channel_support: str = ""  # #portfolio-support
    ops_slack_dedup_seconds: int = 900
    ops_slack_max_per_minute: int = 20
    ops_auth_failure_burst: int = 30  # rejected bearer tokens in 10 minutes
    ops_ai_failure_burst: int = 5  # reviews where every model provider failed, in 10 minutes
    ops_review_failure_burst: int = 5  # failed reviews in an hour
    ops_queue_backlog: int = 20  # review jobs waiting longer than ops_queue_backlog_minutes
    ops_queue_backlog_minutes: int = 30
    ops_ai_spend_percent: int = 80  # share of ops_ai_daily_platform_tokens used today
    ops_ai_daily_platform_tokens: int = 1_000_000  # platform-paid (free-tier) tokens per day; 0 = off
    ops_org_milestone_step: int = 25  # organizations; 0 = off
    # Ticket trackers (OAuth apps registered once by the platform owner; see docs/integrations/tickets.md)
    jira_client_id: str | None = None
    jira_client_secret: SecretStr | None = None
    linear_client_id: str | None = None
    linear_client_secret: SecretStr | None = None
    # Fernet key (urlsafe base64, 32 bytes) used to encrypt OAuth tokens at rest.
    encryption_key: SecretStr | None = None
    # Key rotation (ASM-F-093). Empty id: values keep the enc:v1 format (readable by older releases). Set an id
    # (letters, digits, - and _) to write enc:v2:<id>:...; old keys stay readable as "id:key,id:key".
    encryption_key_id: str = Field(default="", pattern=r"^[A-Za-z0-9_-]{0,32}$")
    encryption_old_keys: SecretStr | None = None
    # Organisation MFA requirement (ASM-F-014). Empty claim: the requirement cannot be switched on ("needs setup").
    # Set it to the access-token claim that lists how the person signed in (for example "amr") once the identity
    # provider is confirmed to send it; any listed value counts as multi-factor.
    mfa_claim: str = Field(default="", pattern=r"^[A-Za-z0-9_:./-]{0,64}$")
    mfa_claim_values: str = "mfa,otp,totp,webauthn,hwk,swk"

    # Cloud connectors (read-only). AWS: the platform's own IAM principal that customers' roles trust;
    # its credentials come from the standard AWS environment/instance profile, never from customers.
    aws_platform_principal_arn: str | None = None
    aws_template_url: str | None = None  # public (e.g. S3) copy of the role template for quick-create
    # Azure/GCP workload identity federation: the platform signs short-lived assertions with this key;
    # the issuer must serve /.well-known/openid-configuration and the JWKS publicly.
    cloud_oidc_issuer: str | None = None
    cloud_oidc_private_key: SecretStr | None = None
    cloud_oidc_key_id: str = "acf-cloud-1"

    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000"])
    rate_limit_per_minute: int = 600
    # Per client IP, for POST requests under /api/v1/auth/ (demo passcode, magic code, OAuth exchanges).
    auth_rate_limit_per_minute: int = 20
    log_level: str = "INFO"
    # Error tracking: DSN of the self-hosted GlitchTip project (Sentry protocol). Unset -> off.
    sentry_dsn: SecretStr | None = None
    release: str = ""  # image tag / commit, shown on error events
    # Product analytics forwarding (server-side only). Unset key -> no-op. EU cloud by default.
    posthog_key: SecretStr | None = None
    posthog_host: str = "https://eu.i.posthog.com"
    posthog_timeout_seconds: float = 2.0
    # Key for the opaque (HMAC) person id sent to PostHog. Unset -> events carry no person profile.
    analytics_id_salt: SecretStr | None = None
    # Transactional email (invitations, review ready). "none" -> off; invitations keep the copy-link flow.
    email_provider: Literal["none", "brevo", "smtp"] = "none"
    email_from: str = "contact@ai-software-modernizer.com"
    brevo_api_key: SecretStr | None = None
    brevo_api_url: str = "https://api.brevo.com/v3/smtp/email"
    smtp_host: str | None = None
    smtp_port: int = 587
    smtp_username: str | None = None
    smtp_password: SecretStr | None = None
    # Plans and billing (ASM-F-100..102). Billing stays OFF in production; Stripe TEST keys only.
    plans_file: str = ""  # empty -> bundled acf/domains/billing/plans.yaml
    effort_file: str = ""  # empty -> bundled acf/domains/review/effort.yaml (ASM-F-071)
    billing_enabled: bool = False
    stripe_secret_key: SecretStr | None = None
    stripe_webhook_secret: SecretStr | None = None
    stripe_api_url: str = "https://api.stripe.com"

    @field_validator(
        "encryption_key",
        "encryption_old_keys",
        "github_private_key",
        "github_webhook_secret",
        "github_client_secret",
        "demo_passcode",
        "workos_api_key",
        "slack_client_secret",
        "slack_signing_secret",
        "ops_slack_bot_token",
        "jira_client_secret",
        "linear_client_secret",
        "groq_api_key",
        "cloudflare_ai_token",
        "cloud_oidc_private_key",
        "sentry_dsn",
        "posthog_key",
        "brevo_api_key",
        "smtp_password",
        "stripe_secret_key",
        "stripe_webhook_secret",
        mode="before",
    )
    @classmethod
    def _empty_is_unset(cls, value: object) -> object:
        # Compose passes `${VAR:-}`, i.e. an empty string, when a secret is not configured. SecretStr("") is truthy,
        # so without this an empty signing secret would be used as an (empty) HMAC key instead of disabling the feature.
        return None if isinstance(value, str) and not value.strip() else value

    @field_validator("github_private_key", mode="before")
    @classmethod
    def _pem_line_breaks(cls, value: object) -> object:
        # Env files hold one line per value, so the key is stored with a literal backslash-n for each line break.
        return value.replace("\\n", "\n") if isinstance(value, str) else value

    @model_validator(mode="after")
    def _stripe_test_only(self) -> Settings:
        # Owner rule: no real charges. Live keys are refused outright, whatever the environment.
        key = self.stripe_secret_key.get_secret_value() if self.stripe_secret_key else ""
        if key and not key.startswith(("sk_test_", "rk_test_")):
            raise ValueError("ACF_STRIPE_SECRET_KEY must be a Stripe TEST key (sk_test_/rk_test_)")
        return self

    @model_validator(mode="after")
    def _safe_production(self) -> Settings:
        if self.environment not in ("development", "test"):
            # Signs OAuth install state and Slack link tokens. The public default, or an empty value from
            # `${ACF_STATE_SECRET:-}`, would let anyone forge them.
            state = self.state_secret.get_secret_value()
            if state == _DEFAULT_STATE_SECRET or len(state) < 32:
                raise ValueError(f"ACF_STATE_SECRET must be a non-default value of >=32 chars in {self.environment}")
        if self.auth_mode == "dev" and self.environment != "test":
            # Dev tokens are self-issued. If a deployment forgets ACF_ENVIRONMENT it still defaults to development,
            # so also refuse dev auth whenever the site is not served from a loopback address.
            host = (urlsplit(self.public_base_url).hostname or "").lower()
            if host not in ("localhost", "127.0.0.1", "::1"):
                raise ValueError("ACF_AUTH_MODE=dev is only allowed when ACF_PUBLIC_BASE_URL is a loopback address")
        if self.auth_mode == "demo":
            passcode = self.demo_passcode.get_secret_value() if self.demo_passcode else ""
            if len(passcode) < 16:
                raise ValueError("ACF_DEMO_PASSCODE (>=16 chars) is required when auth_mode=demo")
            secret = self.dev_token_secret.get_secret_value()
            if secret == _DEFAULT_DEV_TOKEN_SECRET or len(secret) < 32:
                raise ValueError("ACF_DEV_TOKEN_SECRET must be a non-default value of >=32 chars when auth_mode=demo")
            return self
        if self.environment in ("staging", "production"):
            if self.auth_mode == "dev":
                raise ValueError("ACF_AUTH_MODE=dev is forbidden outside development/test")
        if self.auth_mode == "workos":
            if not self.workos_api_key or not self.workos_api_key.get_secret_value().strip():
                raise ValueError("ACF_WORKOS_API_KEY is required when auth_mode=workos")
            if not self.workos_client_id:
                raise ValueError("ACF_WORKOS_CLIENT_ID is required when auth_mode=workos")
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
