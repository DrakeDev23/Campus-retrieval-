from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "Campus Lost-and-Found Retrieval System"
    VERSION: str = "0.1.0"
    API_V1_STR: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    BACKEND_CORS_ORIGINS: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]

    DATABASE_URL: str = "postgresql://postgres:postgres@localhost:5432/campus_retrieval"

    CLERK_SECRET_KEY: str = ""
    CLERK_JWKS_URL: str = ""
    CLERK_ISSUER: str = ""
    CLERK_JWKS_CACHE_TTL_SECONDS: int = 3600
    CLERK_API_URL: str = "https://api.clerk.com/v1"

    INITIAL_ADMIN_EMAIL: str = ""

    AWS_S3_BUCKET: str = "campus-lost-and-found"
    AWS_REGION: str = "us-east-1"
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_S3_ENDPOINT_URL: str = ""
    PRESIGNED_URL_TTL_SECONDS: int = 900
    MAX_UPLOAD_BYTES: int = 5 * 1024 * 1024

    RESEND_API_KEY: str = ""
    EMAIL_FROM: str = "Campus Lost & Found <no-reply@example.edu>"

    QR_SIGNING_SECRET: str = "dev-only-change-me"
    QR_REFERENCE_TTL_HOURS: int = 72

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=True,
    )


settings = Settings()
