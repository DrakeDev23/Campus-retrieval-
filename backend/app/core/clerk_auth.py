"""Clerk session-token verification as a FastAPI dependency.

Use it per route (`Depends(get_clerk_user_id)`), not as global middleware, so public routes
such as /health stay public.

Checks, in order: Bearer header present -> signing key from Clerk's JWKS (cached) -> RS256
signature -> exp/nbf/iat (with small leeway) -> iss -> azp in BACKEND_CORS_ORIGINS -> sub.
Any failure is a 401 with a generic message; the reason is only logged server-side.
"""

import logging
import threading

import jwt
from fastapi import HTTPException, Request, status

from app.core.config import settings
from app.core.rate_limit import auth_failure_limit

logger = logging.getLogger(__name__)

_ALGORITHMS = ["RS256"]
_LEEWAY_SECONDS = 5
_UNAUTHORIZED_MESSAGE = "Authentication is required."

_jwks_lock = threading.Lock()
_jwks_client: jwt.PyJWKClient | None = None
_jwks_client_url: str | None = None


class _AuthFailure(Exception):
    """Internal reason for a rejected token. Logged, never returned to the client."""


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=_UNAUTHORIZED_MESSAGE,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _expected_issuer() -> str:
    if settings.CLERK_ISSUER:
        return settings.CLERK_ISSUER.rstrip("/")
    suffix = "/.well-known/jwks.json"
    url = settings.CLERK_JWKS_URL.rstrip("/")
    return url[: -len(suffix)] if url.endswith(suffix) else url


def _allowed_azp() -> set[str]:
    return {origin.rstrip("/") for origin in settings.BACKEND_CORS_ORIGINS}


def _get_jwks_client() -> jwt.PyJWKClient:
    """One PyJWKClient per JWKS URL. It caches the key set for CLERK_JWKS_CACHE_TTL_SECONDS.
    A token with an unknown `kid` (Clerk key rotation) triggers one early refetch, at most once
    per PyJWT's 30 s cooldown, so random `kid`s cannot force a fetch on every request."""
    global _jwks_client, _jwks_client_url
    with _jwks_lock:
        if _jwks_client is None or _jwks_client_url != settings.CLERK_JWKS_URL:
            _jwks_client = jwt.PyJWKClient(
                settings.CLERK_JWKS_URL,
                cache_jwk_set=True,
                lifespan=settings.CLERK_JWKS_CACHE_TTL_SECONDS,
                timeout=5,
            )
            _jwks_client_url = settings.CLERK_JWKS_URL
        return _jwks_client


def reset_jwks_cache() -> None:
    global _jwks_client, _jwks_client_url
    with _jwks_lock:
        _jwks_client = None
        _jwks_client_url = None


def _bearer_token(request: Request) -> str:
    header = request.headers.get("Authorization", "")
    scheme, _, token = header.partition(" ")
    if scheme.lower() != "bearer" or not token.strip():
        raise _AuthFailure("missing or non-Bearer Authorization header")
    return token.strip()


def verify_clerk_token(token: str) -> dict:
    """Return the verified claims, or raise _AuthFailure."""
    try:
        signing_key = _get_jwks_client().get_signing_key_from_jwt(token)
    except jwt.PyJWKClientConnectionError as exc:
        logger.warning("Clerk JWKS fetch failed: %s", exc)
        raise _AuthFailure("JWKS unavailable") from exc
    except (jwt.PyJWKClientError, jwt.InvalidTokenError) as exc:
        raise _AuthFailure(f"no usable signing key: {exc}") from exc

    try:
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=_ALGORITHMS,
            issuer=_expected_issuer(),
            leeway=_LEEWAY_SECONDS,
            options={"require": ["exp", "iat", "iss", "sub"], "verify_aud": False},
        )
    except jwt.InvalidTokenError as exc:
        raise _AuthFailure(f"{type(exc).__name__}: {exc}") from exc

    azp = claims.get("azp")
    if not isinstance(azp, str) or azp.rstrip("/") not in _allowed_azp():
        raise _AuthFailure(f"azp not allowed: {azp!r}")

    sub = claims.get("sub")
    if not isinstance(sub, str) or not sub:
        raise _AuthFailure("empty sub")
    return claims


def get_optional_clerk_user_id(request: Request) -> str | None:
    """FastAPI dependency for public catalog reads: no Authorization header is anonymous (None);
    a supplied header is still verified and rejected with 401 when it is invalid."""
    if not request.headers.get("Authorization", "").strip():
        return None
    return get_clerk_user_id(request)


def get_clerk_user_id(request: Request) -> str:
    """FastAPI dependency: the verified Clerk user ID (`sub`), or 401."""
    if not settings.CLERK_JWKS_URL:
        logger.error("CLERK_JWKS_URL is not set; rejecting all authenticated requests.")
        raise _unauthorized()
    try:
        claims = verify_clerk_token(_bearer_token(request))
    except _AuthFailure as failure:
        logger.info("Rejected Clerk token: %s", failure)
        auth_failure_limit(request)
        raise _unauthorized() from None
    return claims["sub"]
