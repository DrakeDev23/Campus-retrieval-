from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.errors import register_error_handlers
from app.core.logging_config import configure_logging
from app.core.middleware import register_middleware
from app.api.v1.router import api_router

configure_logging()

if settings.is_deployed:
    _problems = settings.production_problems()
    if _problems:
        raise RuntimeError(f"Unsafe {settings.ENVIRONMENT} configuration: " + "; ".join(_problems))

_docs_enabled = not settings.is_deployed

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    openapi_url=f"{settings.API_V1_STR}/openapi.json" if _docs_enabled else None,
    docs_url=f"{settings.API_V1_STR}/docs" if _docs_enabled else None,
    redoc_url=f"{settings.API_V1_STR}/redoc" if _docs_enabled else None,
)

register_error_handlers(app)
register_middleware(app)

if settings.BACKEND_CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=False,  # sign-in is a Bearer token, never a cookie, so browsers must not attach credentials
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID", "Retry-After"],
    )

@app.get("/health", tags=["Health"])
def root_health():
    return {"status": "healthy", "service": settings.PROJECT_NAME}

app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/", tags=["Root"])
def root():
    return {
        "message": f"Welcome to the {settings.PROJECT_NAME} API",
        "docs": f"{settings.API_V1_STR}/docs" if _docs_enabled else None,
        "health": f"{settings.API_V1_STR}/health",
    }
