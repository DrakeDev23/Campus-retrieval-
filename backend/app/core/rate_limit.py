"""In-process sliding-window rate limiting (security-design.md §7.10).

Two kinds of limit, both returning 429 with a Retry-After header:
- `ip_rate_limit`: applied to the whole API router, keyed by client address.
- `user_rate_limit(scope, limit)`: per-route, keyed by the authenticated local user, so one
  student cannot exhaust another's allowance and shared campus NAT addresses are not punished
  for write actions.

State lives in this process only. With several workers each has its own counters; use a shared
store (e.g. Redis) before scaling out. Behind a reverse proxy, run uvicorn with --proxy-headers
and --forwarded-allow-ips so request.client is the real client.
"""

import threading
import time
from collections import defaultdict, deque

from fastapi import Depends, HTTPException, Request, status

from app.core.config import settings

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
                return max(hits[0] + window - now, 1.0)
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


limiter = SlidingWindowLimiter()


def _too_many(retry_after: float) -> HTTPException:
    seconds = str(int(retry_after + 0.999))
    return HTTPException(
        status.HTTP_429_TOO_MANY_REQUESTS,
        "Too many requests. Please wait a moment and try again.",
        headers={"Retry-After": seconds},
    )


def ip_rate_limit(request: Request) -> None:
    if not settings.RATE_LIMIT_ENABLED:
        return
    host = request.client.host if request.client else "unknown"
    retry = limiter.check(f"ip:{host}", settings.RATE_LIMIT_IP_PER_MINUTE)
    if retry is not None:
        raise _too_many(retry)


def user_rate_limit(scope: str, setting_name: str):
    """Dependency factory. `setting_name` is read at request time so limits can be tuned in tests."""
    from app.api.deps import get_current_user  

    def dependency(user=Depends(get_current_user)) -> None:
        if not settings.RATE_LIMIT_ENABLED:
            return
        retry = limiter.check(f"{scope}:{user.id}", getattr(settings, setting_name))
        if retry is not None:
            raise _too_many(retry)

    return dependency
