import base64
import json
import re
from urllib.parse import urlsplit

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_QR_SECRET = "dev-only-change-me"
_DEFAULT_PIN_SECRET = "dev-only-pin-secret-change-me"
_KEY_ID = re.compile(r"^[A-Za-z0-9_.-]{1,32}$")
_BUCKET_NAME = re.compile(r"^[a-z0-9][a-z0-9_-]{1,62}$")


def service_role_key_problem(key: str) -> str | None:
    """Why `key` cannot be a Supabase service role (secret) key, or None. Never echoes the value.

    Accepts the new `sb_secret_...` keys and legacy JWT keys whose role claim is `service_role`. A publishable or
    anon key is rejected: it would make every upload fail, and a mix-up with the key shipped to browsers is the
    classic way a service role key ends up public."""
    if not key or key.startswith("<") or "your-" in key:
        return "must be set to the project's service role (secret) key"
    if key.startswith("sb_publishable_"):
        return "is a publishable key; use the secret key (sb_secret_...) or the legacy service_role key"
    if key.startswith("sb_secret_"):
        return None
    parts = key.split(".")
    if len(parts) == 3 and key.startswith("eyJ"):
        try:
            payload = json.loads(base64.urlsafe_b64decode(parts[1] + "=" * (-len(parts[1]) % 4)))
        except (ValueError, json.JSONDecodeError):
            return "is not a valid Supabase key"
        return None if payload.get("role") == "service_role" else "is not a service_role key (the role claim is not service_role)"
    return "is not a Supabase secret key (expected sb_secret_... or a legacy service_role JWT)"

_DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@localhost:5432/campus_retrieval"
_LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "0.0.0.0", ""}  # noqa: S104 (deny-list, not a bind address)
_PLACEHOLDER_EMAIL_DOMAINS = {"example.edu", "example.com", "example.org", "example.test", "localhost"}


class Settings(BaseSettings):
    PROJECT_NAME: str = "Campus Lost-and-Found Retrieval System"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = False
    LOG_LEVEL: str = "INFO"

    BACKEND_CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    @field_validator("BACKEND_CORS_ORIGINS")
    @classmethod
    def _origins_without_trailing_slash(cls, origins: list[str]) -> list[str]:
        """Browsers send an origin without a trailing slash and the CORS middleware compares it exactly, so normalize
        here: the middleware, the Clerk `azp` check and the startup check then all use the same list."""
        return [origin.strip().rstrip("/") for origin in origins]

    DATABASE_URL: str = _DEFAULT_DATABASE_URL

    DB_CONNECT_TIMEOUT_SECONDS: int = 5
    LOCK_TIMEOUT_SECONDS: float = 10.0  # max wait for a row lock (claim review, status change, submissions)
    # Connections per API process: DB_POOL_SIZE kept open, DB_MAX_OVERFLOW more under load. Keep
    # (size + overflow) x workers below the database's connection limit. A request that cannot get a connection
    # within DB_POOL_TIMEOUT_SECONDS answers 503 with Retry-After.
    DB_POOL_SIZE: int = 10
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_TIMEOUT_SECONDS: float = 10.0
    DB_POOL_RECYCLE_SECONDS: int = 300  # below the idle cut-off of managed PostgreSQL (Neon suspends after 5 minutes)

    READINESS_TIMEOUT_SECONDS: float = 3.0

    CLERK_SECRET_KEY: str = ""
    CLERK_JWKS_URL: str = ""
    CLERK_ISSUER: str = ""
    CLERK_JWKS_CACHE_TTL_SECONDS: int = 3600
    CLERK_API_URL: str = "https://api.clerk.com/v1"

    FRONTEND_BASE_URL: str = ""  # where invitation links point; empty = first BACKEND_CORS_ORIGINS entry
    ADMIN_INVITE_TTL_DAYS: int = 14

    # Photo storage: one PRIVATE Supabase Storage bucket, reached only by this backend. The service role key
    # bypasses Row Level Security and has full access to the project's storage, so it must stay on the server:
    # never in the frontend, never in a VITE_* variable, never in logs.
    # "supabase" (default, required in staging and production) or "local": development only, photos are kept on disk
    # under LOCAL_STORAGE_DIR and served by this backend through short-lived signed links, like Supabase signed URLs.
    STORAGE_BACKEND: str = "supabase"
    LOCAL_STORAGE_DIR: str = "local-storage"

    @field_validator("STORAGE_BACKEND")
    @classmethod
    def _known_storage_backend(cls, value: str) -> str:
        """A typo (for example "supabse") used to be accepted and silently left the server without photo storage,
        so every upload failed with "Photo storage is not set up". Refuse to start instead, and say which setting."""
        cleaned = value.strip().lower()
        if cleaned not in {"supabase", "local"}:
            raise ValueError(f"STORAGE_BACKEND must be supabase or local (got {value!r}). Fix it in backend/.env.")
        return cleaned

    @field_validator("RATE_LIMIT_BACKEND")
    @classmethod
    def _known_rate_limit_backend(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in {"memory", "database"}:
            raise ValueError(f"RATE_LIMIT_BACKEND must be memory or database (got {value!r}).")
        return cleaned

    SUPABASE_URL: str = ""  # https://<project-ref>.supabase.co
    SUPABASE_SERVICE_ROLE_KEY: str = ""
    SUPABASE_STORAGE_BUCKET: str = "campus-lost-and-found"
    SUPABASE_STORAGE_TIMEOUT_SECONDS: float = 10.0
    PRESIGNED_URL_TTL_SECONDS: int = 900
    MAX_UPLOAD_BYTES: int = 5 * 1024 * 1024
    MAX_IMAGE_PIXELS: int = 40_000_000  # decoded size cap against decompression bombs

    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = "Campus Lost & Found <no-reply@example.edu>"

    QR_SIGNING_SECRET: str = _DEFAULT_QR_SECRET
    QR_REFERENCE_TTL_HOURS: int = 72
    HANDOVER_TOKEN_TTL_HOURS: int = 72  # how long a handover QR code stays valid, counted from the moment staff send it
    # Transition flag. The QR handover is the primary workflow. While true, the legacy 6-digit pickup PIN endpoints
    # and screens stay available as a rollback path. Set to false to retire the PIN (its endpoints answer 404).
    PICKUP_PIN_ENABLED: bool = True
    PICKUP_PIN_TTL_HOURS: int = 72  # how long an issued pickup PIN stays valid
    # Keyed hashing of pickup PINs (separate from QR_SIGNING_SECRET). Each stored hash records the id of the
    # key that made it, so the secret can be rotated: put the old ones in PICKUP_PIN_PREVIOUS_SECRETS as
    # "id=secret,id=secret" until every PIN issued under them has expired (PICKUP_PIN_TTL_HOURS).
    PICKUP_PIN_SECRET: str = _DEFAULT_PIN_SECRET
    PICKUP_PIN_SECRET_ID: str = "1"
    PICKUP_PIN_PREVIOUS_SECRETS: str = ""
    PICKUP_PIN_ATTEMPT_RETENTION_DAYS: int = 90  # non-success rows older than this are purged by app.maintenance



    # The one header that names the visitor, when every request passes the service that writes it. Only Cloudflare's
    # is accepted: X-Forwarded-For is partly written by the visitor. Empty = not used. See app/core/client_address.py.
    TRUSTED_CLIENT_IP_HEADER: str = ""
    RENDER: bool = False  # set to true by Render itself, on every service

    @field_validator("TRUSTED_CLIENT_IP_HEADER")
    @classmethod
    def _known_client_ip_header(cls, value: str) -> str:
        cleaned = value.strip().lower()
        if cleaned not in {"", "cf-connecting-ip"}:
            raise ValueError(f"TRUSTED_CLIENT_IP_HEADER must be CF-Connecting-IP or empty (got {value!r}).")
        return cleaned

    RATE_LIMIT_ENABLED: bool = True
    # "memory" (one worker) or "database" (counters shared by all workers and replicas through PostgreSQL).
    RATE_LIMIT_BACKEND: str = "memory"
    # Ceiling per client address, against floods. High on purpose: a campus shares a few NAT addresses.
    RATE_LIMIT_IP_PER_MINUTE: int = 3000
    RATE_LIMIT_USER_PER_MINUTE: int = 240  # everything one signed-in account does
    RATE_LIMIT_AUTH_FAILURES_PER_MINUTE: int = 60  # rejected tokens per address
    RATE_LIMIT_PROVISION_PER_MINUTE: int = 10  # first sign-ins that call the Clerk API, per Clerk account
    RATE_LIMIT_ADMIN_PER_MINUTE: int = 60  # administrator changes
    RATE_LIMIT_SEARCH_PER_MINUTE: int = 60
    RATE_LIMIT_WRITE_PER_MINUTE: int = 20
    RATE_LIMIT_UPLOAD_PER_MINUTE: int = 10
    MAX_ACTIVE_CLAIMS_PER_USER: int = 10
    MAX_PENDING_REPORTS_PER_USER: int = 20
    MAX_ACTIVE_LOST_ITEMS_PER_USER: int = 20
    MAX_PHOTOS_PER_PARENT: int = 8
    # The same report sent again within this time (double click, retry after a lost response) is refused with 409.
    DUPLICATE_SUBMISSION_WINDOW_SECONDS: int = 300
    # Photos decoded at the same time. A 40-megapixel photo needs about 160 MB while it is processed.
    IMAGE_DECODE_CONCURRENCY: int = 2


    EMAIL_MAX_ATTEMPTS: int = 3
    EMAIL_RETRY_DELAY_SECONDS: float = 1.0



    PHOTO_RETENTION_DAYS: int = 90

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )

    @property
    def frontend_base_url(self) -> str:
        return (self.FRONTEND_BASE_URL or (self.BACKEND_CORS_ORIGINS[0] if self.BACKEND_CORS_ORIGINS else "")).rstrip("/")

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() in {"production", "prod"}

    @property
    def is_deployed(self) -> bool:
        """Staging and production: strict configuration, no API docs."""
        return self.is_production or self.ENVIRONMENT.lower() == "staging"

    @property
    def pickup_pin_keys(self) -> dict[str, str]:
        """Key id -> secret for PIN hashing. The current key comes first; malformed previous entries are skipped
        here and reported by production_problems()."""
        keys = {self.PICKUP_PIN_SECRET_ID: self.PICKUP_PIN_SECRET}
        for entry in filter(None, (e.strip() for e in self.PICKUP_PIN_PREVIOUS_SECRETS.split(","))):
            key_id, _, secret = entry.partition("=")
            if _KEY_ID.match(key_id) and secret and key_id not in keys:
                keys[key_id] = secret
        return keys

    def production_problems(self) -> list[str]:
        """Unsafe settings for a staging or production deployment. Empty list means acceptable.
        Production additionally requires live Clerk keys. Messages never include secret values."""
        problems = []
        live = not self.ENVIRONMENT.lower() == "staging"

        if self.DEBUG:
            problems.append("DEBUG must be false")
        if self.QR_SIGNING_SECRET in {"", _DEFAULT_QR_SECRET} or len(self.QR_SIGNING_SECRET) < 32:
            problems.append("QR_SIGNING_SECRET must be a random value of at least 32 characters (not the default)")

        if self.PICKUP_PIN_SECRET in {"", _DEFAULT_PIN_SECRET} or len(self.PICKUP_PIN_SECRET) < 32:
            problems.append("PICKUP_PIN_SECRET must be a random value of at least 32 characters (not the default)")
        elif self.PICKUP_PIN_SECRET == self.QR_SIGNING_SECRET:
            problems.append("PICKUP_PIN_SECRET must differ from QR_SIGNING_SECRET")
        if not _KEY_ID.match(self.PICKUP_PIN_SECRET_ID):
            problems.append("PICKUP_PIN_SECRET_ID must be 1 to 32 letters, digits, '.', '_' or '-'")
        seen = {self.PICKUP_PIN_SECRET_ID}
        for entry in filter(None, (e.strip() for e in self.PICKUP_PIN_PREVIOUS_SECRETS.split(","))):
            key_id, _, secret = entry.partition("=")
            if not _KEY_ID.match(key_id) or len(secret) < 32 or key_id in seen or secret == self.PICKUP_PIN_SECRET:
                problems.append("PICKUP_PIN_PREVIOUS_SECRETS entries must be id=secret with a new id and a secret of at least 32 characters")
                break
            seen.add(key_id)
        if self.HANDOVER_TOKEN_TTL_HOURS < 1:
            problems.append("HANDOVER_TOKEN_TTL_HOURS must be at least 1")
        if self.PICKUP_PIN_ATTEMPT_RETENTION_DAYS < 1:
            problems.append("PICKUP_PIN_ATTEMPT_RETENTION_DAYS must be at least 1")

        if not self.CLERK_JWKS_URL.startswith("https://"):
            problems.append("CLERK_JWKS_URL must be set to an https:// URL")
        elif live and ".clerk.accounts.dev" in self.CLERK_JWKS_URL:
            problems.append("CLERK_JWKS_URL points at a Clerk development instance; use the production instance")
        secret_prefixes = ("sk_live_",) if live else ("sk_live_", "sk_test_")
        if not self.CLERK_SECRET_KEY.startswith(secret_prefixes):
            problems.append(f"CLERK_SECRET_KEY must be a {'production (sk_live_)' if live else 'Clerk (sk_test_/sk_live_)'} secret key")


        origins = [o.rstrip("/") for o in self.BACKEND_CORS_ORIGINS]
        if not origins:
            problems.append("BACKEND_CORS_ORIGINS must list the deployed frontend origin(s)")
        for origin in origins:
            host = urlsplit(origin).hostname or ""
            if origin == "*" or not origin.startswith("https://") or host in _LOCAL_HOSTS or host.endswith(".localhost"):
                problems.append(f"BACKEND_CORS_ORIGINS entry {origin!r} must be an https:// origin that is not localhost")


        db = urlsplit(self.DATABASE_URL)
        if not db.scheme.startswith("postgres"):
            problems.append("DATABASE_URL must be a PostgreSQL URL")
        if self.DATABASE_URL == _DEFAULT_DATABASE_URL or (db.hostname or "") in _LOCAL_HOSTS:
            problems.append("DATABASE_URL must point at the deployed database, not the local default")
        if db.username == "postgres" and db.password == "postgres":
            problems.append("DATABASE_URL uses the default postgres/postgres credentials")


        if self.STORAGE_BACKEND.lower() != "supabase":
            problems.append("STORAGE_BACKEND must be supabase outside development (local photo storage is for development only)")
        supabase = urlsplit(self.SUPABASE_URL)
        if supabase.scheme != "https" or not supabase.hostname or supabase.hostname in _LOCAL_HOSTS or supabase.hostname.endswith(".localhost"):
            problems.append("SUPABASE_URL must be the https:// URL of your Supabase project (not localhost)")
        elif supabase.path not in {"", "/"}:
            problems.append("SUPABASE_URL must be the project origin only, without a path (the app adds /storage/v1)")
        problem = service_role_key_problem(self.SUPABASE_SERVICE_ROLE_KEY)
        if problem:
            problems.append(f"SUPABASE_SERVICE_ROLE_KEY {problem}")
        if not _BUCKET_NAME.match(self.SUPABASE_STORAGE_BUCKET):
            problems.append("SUPABASE_STORAGE_BUCKET must be a valid bucket name (lowercase letters, digits, '-' or '_')")
        if not 60 <= self.PRESIGNED_URL_TTL_SECONDS <= 3600:
            problems.append("PRESIGNED_URL_TTL_SECONDS must be between 60 and 3600")


        if not self.RESEND_API_KEY.startswith("re_"):
            problems.append("RESEND_API_KEY must be set to a Resend API key")
        sender = self.EMAIL_FROM.rsplit("<", 1)[-1].rstrip(">").strip()
        if "@" not in sender or sender.split("@", 1)[1].lower() in _PLACEHOLDER_EMAIL_DOMAINS:
            problems.append("EMAIL_FROM must use your verified sending domain")

        if not self.RATE_LIMIT_ENABLED:
            problems.append("RATE_LIMIT_ENABLED must be true")
        return problems


settings = Settings()
