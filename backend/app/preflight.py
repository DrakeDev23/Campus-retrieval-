"""Configuration check run by docker-entrypoint.sh before migrations and before serving.

Exits 1 listing every unsafe setting (names only, never values) when ENVIRONMENT is staging or
production, so a misconfigured container stops before it touches any database.

    python -m app.preflight
"""

import os
import sys

from app.core.config import settings


def scaling_warnings(environ=None) -> list[str]:
    """Deployment assumptions that hold only for one API process (not startup blockers)."""
    environ = os.environ if environ is None else environ
    try:
        workers = int(environ.get("WEB_CONCURRENCY", "1") or "1")
    except ValueError:
        workers = 1
    if workers > 1 and settings.RATE_LIMIT_BACKEND == "database":
        return [f"WEB_CONCURRENCY={workers}: queued emails are lost if a worker stops (there is no durable email queue)."]
    if workers > 1:
        return [
            f"WEB_CONCURRENCY={workers}: rate-limit counters are per process, so effective limits are "
            f"{workers}x higher, and queued emails are lost if a worker stops. Set RATE_LIMIT_BACKEND=database to share "
            "the counters; there is no durable email queue."
        ]
    return []


def main() -> int:
    if not settings.is_deployed:
        print(f"preflight: ENVIRONMENT={settings.ENVIRONMENT}, deployment checks skipped")
        return 0
    for warning in scaling_warnings():
        print(f"preflight: warning: {warning}", file=sys.stderr)
    problems = settings.production_problems()
    if problems:
        print(f"preflight: unsafe {settings.ENVIRONMENT} configuration:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return 1
    print(f"preflight: {settings.ENVIRONMENT} configuration OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
