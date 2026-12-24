"""Request ID, access log, security headers and request-size guard."""

import logging
import re
import time
import uuid

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from starlette.datastructures import Headers

from app.core.client_address import client_address
from app.core.config import settings
from app.core.errors import error_body

logger = logging.getLogger("app.access")

_REQUEST_ID = re.compile(r"^[A-Za-z0-9._-]{8,64}$")

_MULTIPART_OVERHEAD_BYTES = 512 * 1024
# Every JSON body is a few text fields (the longest is 5000 characters), so only uploads get the upload limit.
_MAX_JSON_BYTES = 128 * 1024
_DOC_PATHS = ("/docs", "/redoc", "/openapi.json")


def max_request_bytes(content_type: str = "multipart/form-data") -> int:
    if content_type.strip().lower().startswith("multipart/form-data"):
        return settings.MAX_UPLOAD_BYTES + _MULTIPART_OVERHEAD_BYTES
    return _MAX_JSON_BYTES


def _too_large_message(content_type: str) -> str:
    if max_request_bytes(content_type) == _MAX_JSON_BYTES:
        return "The request is too large."
    return f"Requests must be {settings.MAX_UPLOAD_BYTES // (1024 * 1024)} MB or smaller."


class BodyLimitMiddleware:
    """Counts the request body as it streams in and stops at the limit. The Content-Length check
    in `request_context` cannot see chunked uploads (no Content-Length), which the multipart
    parser would otherwise buffer to disk in full before any size check runs. The 413 is an
    HTTPException so FastAPI passes it through (any other exception becomes a 400) to the
    normal error handlers."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        content_type = Headers(scope=scope).get("content-type", "")
        limit, received = max_request_bytes(content_type), 0

        async def limited_receive():
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > limit:
                    raise HTTPException(413, _too_large_message(content_type))
            return message

        await self.app(scope, limited_receive, send)


def register_middleware(app: FastAPI) -> None:
    app.add_middleware(BodyLimitMiddleware)
    @app.middleware("http")
    async def request_context(request: Request, call_next):
        supplied = request.headers.get("x-request-id", "")
        request_id = supplied if _REQUEST_ID.match(supplied) else uuid.uuid4().hex
        request.state.request_id = request_id
        started = time.perf_counter()

        declared = request.headers.get("content-length", "")
        content_type = request.headers.get("content-type", "")
        if declared.isdigit() and int(declared) > max_request_bytes(content_type):
            response = JSONResponse(status_code=413, content=error_body(413, _too_large_message(content_type)))
        else:
            try:
                response = await call_next(request)
            except Exception:
                logger.exception("request_failed id=%s method=%s path=%s", request_id, request.method, request.url.path)
                raise

        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "DENY"
        if not request.url.path.endswith(_DOC_PATHS):
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if request.url.path.startswith(settings.API_V1_STR):
            response.headers["Cache-Control"] = "no-store"
        if settings.is_deployed:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"



        logger.info(
            "request id=%s client=%s method=%s path=%s status=%s ms=%.1f",
            request_id, client_address(request), request.method, request.url.path, response.status_code,
            (time.perf_counter() - started) * 1000,
        )
        return response
