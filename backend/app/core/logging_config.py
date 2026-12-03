"""Application logging to stdout, one line per record, for the container log collector.

Without this, app loggers (access log, auth failures, email and storage errors) have no
handler and only WARNING+ reaches stderr through Python's last-resort handler.
"""

import logging
import sys

from app.core.config import settings

_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"


def configure_logging() -> None:
    level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)
    app_logger = logging.getLogger("app")
    if not any(getattr(h, "_campus_handler", False) for h in app_logger.handlers):
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter(_FORMAT))
        handler._campus_handler = True
        app_logger.addHandler(handler)
    app_logger.setLevel(level)
    app_logger.propagate = False
