"""Application logging to stdout, one line per record, for the container log collector.

Without this, app loggers (access log, auth failures, email and storage errors) have no
handler and only WARNING+ reaches stderr through Python's last-resort handler.
"""

import logging
import re
import sys

from app.core.config import settings

_FORMAT = "%(asctime)s %(levelname)s %(name)s %(message)s"
# C0 and C1 control characters (line breaks, terminal escapes) and the Unicode line separators.
_CONTROL_CHARS = re.compile("[\x00-\x1f\x7f-\x9f\u2028\u2029]")


class SingleLineFormatter(logging.Formatter):
    """Escapes control characters in the message, so text from a request (a token's `kid`, a URL path) can neither
    start a line that looks like a genuine record, such as an `app.audit` one, nor send escape codes to a terminal.
    A traceback is appended after this step and keeps its line breaks."""

    def formatMessage(self, record: logging.LogRecord) -> str:
        return _CONTROL_CHARS.sub(lambda c: c.group().encode("unicode_escape").decode(), super().formatMessage(record))


def configure_logging() -> None:
    level = getattr(logging, settings.LOG_LEVEL.upper(), logging.INFO)
    app_logger = logging.getLogger("app")
    if not any(getattr(h, "_campus_handler", False) for h in app_logger.handlers):
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(SingleLineFormatter(_FORMAT))
        handler._campus_handler = True
        app_logger.addHandler(handler)
    app_logger.setLevel(level)
    app_logger.propagate = False


# ---- HTTP client logs ----------------------------------------------------------------------------------------
# httpx logs every request at INFO as 'HTTP Request: GET <full URL> "HTTP/1.1 200 OK"'. For Supabase Storage the URL
# of a signed download carries a temporary access token (?token=<JWT>), so these lines must never reach a console
# or log file as they are. Redaction keeps the method, host, path and status (still useful for debugging) and drops
# query strings, token-like parameters and anything shaped like a JWT.

HTTP_CLIENT_LOGGERS = ("httpx", "httpcore")
_URL_QUERY = re.compile(r"(https?://[^\s\"'?#]+)\?[^\s\"'#]*")
_SECRET_PARAM = re.compile(r"\b(token|sig|signature|apikey|api_key|access_token|exp)=[^&\s\"']+", re.IGNORECASE)
_JWT = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+")
REDACTED = "<redacted>"


def redact_url_secrets(text: str) -> str:
    text = _URL_QUERY.sub(rf"\1?{REDACTED}", text)
    text = _SECRET_PARAM.sub(rf"\1={REDACTED}", text)
    return _JWT.sub(REDACTED, text)


class RedactUrlSecrets(logging.Filter):
    """Rewrites a record's message with query strings and tokens removed. Never drops the record."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # a malformed record: leave it to the handler to report
            return True
        cleaned = redact_url_secrets(message)
        if cleaned != message:
            record.msg, record.args = cleaned, None
        return True


def quiet_http_client_logs() -> None:
    """Stop per-request INFO lines from HTTP client libraries and redact URLs in whatever they still log
    (warnings, errors, or DEBUG if someone turns it on). Safe to call more than once."""
    for name in HTTP_CLIENT_LOGGERS:
        client_logger = logging.getLogger(name)
        if client_logger.getEffectiveLevel() < logging.WARNING:
            client_logger.setLevel(logging.WARNING)
        if not any(isinstance(f, RedactUrlSecrets) for f in client_logger.filters):
            client_logger.addFilter(RedactUrlSecrets())
