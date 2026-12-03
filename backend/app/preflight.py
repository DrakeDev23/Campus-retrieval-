"""Configuration check run by docker-entrypoint.sh before migrations and before serving.

Exits 1 listing every unsafe setting (names only, never values) when ENVIRONMENT is staging or
production, so a misconfigured container stops before it touches any database.

    python -m app.preflight
"""

import sys

from app.core.config import settings


def main() -> int:
    if not settings.is_deployed:
        print(f"preflight: ENVIRONMENT={settings.ENVIRONMENT}, deployment checks skipped")
        return 0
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
