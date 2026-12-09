from urllib.parse import urlsplit

from pydantic_settings import BaseSettings, SettingsConfigDict

_DEFAULT_QR_SECRET = "dev-only-change-me"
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

    DATABASE_URL: str = _DEFAULT_DATABASE_URL

    DB_CONNECT_TIMEOUT_SECONDS: int = 5
    LOCK_TIMEOUT_SECONDS: float = 10.0  # max wait for an item row lock (claim review, status change)

    READINESS_TIMEOUT_SECONDS: float = 3.0

    CLERK_SECRET_KEY: str = ""
    CLERK_JWKS_URL: str = ""
    CLERK_ISSUER: str = ""
    CLERK_JWKS_CACHE_TTL_SECONDS: int = 3600
    CLERK_API_URL: str = "https://api.clerk.com/v1"

    FRONTEND_BASE_URL: str = ""  # where invitation links point; empty = first BACKEND_CORS_ORIGINS entry
    ADMIN_INVITE_TTL_DAYS: int = 14

    AWS_S3_BUCKET: str = "campus-lost-and-found"
    AWS_REGION: str = "us-east-1"
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_S3_ENDPOINT_URL: str = ""
    PRESIGNED_URL_TTL_SECONDS: int = 900
    MAX_UPLOAD_BYTES: int = 5 * 1024 * 1024
    MAX_IMAGE_PIXELS: int = 40_000_000  # decoded size cap against decompression bombs

    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = "Campus Lost & Found <no-reply@example.edu>"

    QR_SIGNING_SECRET: str = _DEFAULT_QR_SECRET
    QR_REFERENCE_TTL_HOURS: int = 72



    RATE_LIMIT_ENABLED: bool = True
    RATE_LIMIT_IP_PER_MINUTE: int = 240
    RATE_LIMIT_SEARCH_PER_MINUTE: int = 60
    RATE_LIMIT_WRITE_PER_MINUTE: int = 20
    RATE_LIMIT_UPLOAD_PER_MINUTE: int = 10
    MAX_ACTIVE_CLAIMS_PER_USER: int = 10
    MAX_PENDING_REPORTS_PER_USER: int = 20
    MAX_PHOTOS_PER_PARENT: int = 8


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

    def production_problems(self) -> list[str]:
        """Unsafe settings for a staging or production deployment. Empty list means acceptable.
        Production additionally requires live Clerk keys. Messages never include secret values."""
        problems = []
        live = not self.ENVIRONMENT.lower() == "staging"

        if self.DEBUG:
            problems.append("DEBUG must be false")
        if self.QR_SIGNING_SECRET in {"", _DEFAULT_QR_SECRET} or len(self.QR_SIGNING_SECRET) < 32:
            problems.append("QR_SIGNING_SECRET must be a random value of at least 32 characters (not the default)")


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


        if not self.AWS_S3_BUCKET or not self.AWS_REGION:
            problems.append("AWS_S3_BUCKET and AWS_REGION must be set")
        if bool(self.AWS_ACCESS_KEY_ID) != bool(self.AWS_SECRET_ACCESS_KEY):
            problems.append("Set both AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY, or neither (IAM role)")
        if self.AWS_S3_ENDPOINT_URL:
            endpoint = urlsplit(self.AWS_S3_ENDPOINT_URL)
            if endpoint.scheme != "https" or (endpoint.hostname or "") in _LOCAL_HOSTS:
                problems.append("AWS_S3_ENDPOINT_URL must be an https:// endpoint that is not localhost (or unset for AWS)")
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
