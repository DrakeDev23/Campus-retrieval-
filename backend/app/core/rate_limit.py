"""Rate limiting (security-design.md §7.10). Every refusal is a 429 with a Retry-After header.

Who is counted
- `ip_rate_limit`: every API request, by client address. A whole campus can share one NAT address, so this is a
  high ceiling against floods, not the per-person limit.
- `enforce_account_limit`: every authenticated request, by the verified Clerk ID (`resolve_current_user`).
- `user_rate_limit(scope, setting)`: one kind of action (claims, uploads, search, ...), by local user ID.
- `auth_failure_limit`: rejected tokens, by address. Only the failing requests are refused, so one device guessing
  tokens cannot lock out classmates behind the same address.
- `enforce_provision_limit`: first sign-ins that call the Clerk API, by the verified Clerk ID.

Addresses come from `client_address`. While TRUSTED_CLIENT_IP_HEADER is unset, an address the visitor can write is not
trusted: on Render all visitors are counted together. When it is set, the configured header is trusted as it arrives;
checking that the request really came through Cloudflare (origin verification) is not implemented yet.

Where counts live (RATE_LIMIT_BACKEND)
- "memory" (default): exact sliding window in this process. Correct for one worker.
- "database": `rate_limit_counters` in PostgreSQL, shared by every worker and replica. No extra service to run; one
  small upsert per check, on its own connections. If the database cannot answer, that check falls back to memory.
"""

import logging
import random
import threading
import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.core.client_address import address_key
from app.core.config import settings

logger = logging.getLogger(__name__)

_WINDOW_SECONDS = 60.0


class SlidingWindowLimiter:
    def __init__(self) -> None:
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, limit: int, window: float = _WINDOW_SECONDS, now: float | None = None) -> float | None:
        """Record a hit. Returns None if allowed, else seconds until the next hit is allowed."""
        now = time.monotonic() if now is None else now
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - window:
                hits.popleft()
            if len(hits) >= limit:
                return max(hits[0] + window - now, 1.0) if hits else window
            hits.append(now)
            if len(self._hits) > 50_000:
                self._evict(now, window)
            return None

    def _evict(self, now: float, window: float) -> None:
        for key in [k for k, v in self._hits.items() if not v or v[-1] <= now - window]:
            del self._hits[key]

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


class DatabaseLimiter:
    """Sliding-window counter shared through PostgreSQL. Each key has one row per fixed window; the estimate is this
    window's count plus the previous window's, weighted by how much of it still overlaps the last 60 seconds.
    The upsert only counts a hit that is allowed, in one atomic statement, so simultaneous requests on different
    workers cannot pass the limit together and refused requests do not prolong the wait."""

    _HIT = text(
        "INSERT INTO rate_limit_counters (key, window_start, hits) VALUES (:key, :start, 1) "
        "ON CONFLICT (key, window_start) DO UPDATE SET hits = rate_limit_counters.hits + 1 "
        "WHERE rate_limit_counters.hits < :allowed RETURNING hits"
    )
    _PREVIOUS = text("SELECT hits FROM rate_limit_counters WHERE key = :key AND window_start = :start")
    _PURGE = text("DELETE FROM rate_limit_counters WHERE window_start < :before")
    _PURGE_CHANCE = 0.002

    def __init__(self, engine: Engine) -> None:
        self._engine = engine

    def check(self, key: str, limit: int, window: float = _WINDOW_SECONDS, now: float | None = None) -> float | None:
        now = time.time() if now is None else now  # wall clock: workers must agree on the window
        size = int(window)
        start = int(now // size) * size
        elapsed = now - start
        with self._engine.begin() as conn:
            previous = conn.scalar(self._PREVIOUS, {"key": key, "start": start - size}) or 0
            allowed = int(limit - previous * (1 - elapsed / size))
            counted = allowed >= 1 and conn.scalar(self._HIT, {"key": key, "start": start, "allowed": allowed}) is not None
            if random.random() < self._PURGE_CHANCE:
                conn.execute(self._PURGE, {"before": start - 2 * size})
        return None if counted else max(size - elapsed, 1.0)


limiter = SlidingWindowLimiter()
_shared: DatabaseLimiter | None = None
_shared_lock = threading.Lock()


def _database_limiter() -> DatabaseLimiter:
    """Its own small pool: a request already holding a session connection must never wait for a second one from the
    same pool, or a busy moment could leave every request waiting on the others."""
    global _shared
    with _shared_lock:
        if _shared is None:
            from app.core.database import make_engine

            _shared = DatabaseLimiter(make_engine(settings.DATABASE_URL, pool_size=3, max_overflow=5, pool_timeout=2))
        return _shared


def reset_database_limiter() -> None:
    global _shared
    with _shared_lock:
        _shared = None


def _check(key: str, limit: int) -> float | None:
    if settings.RATE_LIMIT_BACKEND == "database":
        try:
            return _database_limiter().check(key, limit)
        except SQLAlchemyError as exc:
            logger.error("Shared rate limiter unavailable (%s); counting in this process", type(exc).__name__)
    return limiter.check(key, limit)


def _too_many(retry_after: float) -> HTTPException:
    seconds = str(int(retry_after + 0.999))
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        "Too many requests. Please wait a moment and try again.",
        headers={"Retry-After": seconds},
    )


def _enforce(key: str, limit: int) -> None:
    if not settings.RATE_LIMIT_ENABLED:
        return
    retry = _check(key, limit)
    if retry is not None:
        raise _too_many(retry)


def ip_rate_limit(request: Request) -> None:
    """Always counted in memory: it runs on every request, and a flood must not become database load."""
    if not settings.RATE_LIMIT_ENABLED:
        return
    retry = limiter.check(f"ip:{address_key(request)}", settings.RATE_LIMIT_IP_PER_MINUTE)
    if retry is not None:
        raise _too_many(retry)


def auth_failure_limit(request: Request) -> None:
    """Call when a token was rejected: 429 instead of 401 once this address has failed too often."""
    _enforce(f"authfail:{address_key(request)}", settings.RATE_LIMIT_AUTH_FAILURES_PER_MINUTE)


def enforce_account_limit(clerk_user_id: str) -> None:
    _enforce(f"account:{clerk_user_id}", settings.RATE_LIMIT_USER_PER_MINUTE)


def enforce_provision_limit(clerk_user_id: str) -> None:
    _enforce(f"provision:{clerk_user_id}", settings.RATE_LIMIT_PROVISION_PER_MINUTE)


def user_rate_limit(scope: str, setting_name: str):
    """Dependency factory. `setting_name` is read at request time so limits can be tuned in tests."""
    from app.api.deps import get_current_user

    def dependency(user=Depends(get_current_user)) -> None:
        _enforce(f"{scope}:{user.id}", getattr(settings, setting_name))

    return dependency


def optional_user_rate_limit(scope: str, setting_name: str):
    """Like `user_rate_limit`, for public catalog reads: signed-in callers count by user ID,
    anonymous callers by client address."""
    from app.api.deps import get_optional_current_user

    def dependency(request: Request, user=Depends(get_optional_current_user)) -> None:
        key = f"{scope}:{user.id}" if user is not None else f"{scope}:ip:{address_key(request)}"
        _enforce(key, getattr(settings, setting_name))

    return dependency
