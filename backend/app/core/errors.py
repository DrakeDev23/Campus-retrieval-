"""Error responses in the api-design.md §9.1 envelope: {"error": {"code", "message"}}."""

import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import DBAPIError
from sqlalchemy.exc import TimeoutError as PoolTimeoutError
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.config import settings

logger = logging.getLogger(__name__)

# PostgreSQL gave up on this transaction because of another one; nothing was saved, so trying again is safe.
_CONTENTION_SQLSTATES = {"40P01": "deadlock", "40001": "serialization failure", "55P03": "lock timeout"}
_CONTENTION_MESSAGE = "Someone else changed this at the same moment, so nothing was saved. Refresh and try again."
_BUSY_MESSAGE = "The service is busy right now. Try again in a few seconds."
_UNEXPECTED_ERROR_MESSAGE = "An unexpected error occurred."

_CODE_BY_STATUS = {
    400: "BAD_REQUEST",
    401: "UNAUTHORIZED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    410: "GONE",
    413: "CONTENT_TOO_LARGE",
    415: "UNSUPPORTED_MEDIA_TYPE",
    422: "VALIDATION_ERROR",
    429: "TOO_MANY_REQUESTS",
    500: "INTERNAL_ERROR",
    503: "SERVICE_UNAVAILABLE",
}


def error_body(status_code: int, message: str, details: dict | None = None) -> dict:
    error = {"code": _CODE_BY_STATUS.get(status_code, "ERROR"), "message": message}
    if details:
        error["details"] = details
    return {"error": error}


def api_error(status_code: int, message: str, **details) -> HTTPException:
    """HTTPException rendered in the §9.1 envelope, with optional `details`."""
    return HTTPException(status_code, detail={"message": message, "details": details or None})


def _field_path(loc: tuple) -> str:
    parts = [str(p) for p in loc[1:]] if len(loc) > 1 else [str(p) for p in loc]
    return ".".join(parts)


def _clean_validation_message(message: str) -> str:
    return message.removeprefix("Value error, ")


def validation_error_body(exc: RequestValidationError) -> dict:
    fields = [
        {"field": _field_path(tuple(e.get("loc", ()))), "message": _clean_validation_message(e.get("msg", "Invalid value."))}
        for e in exc.errors()
    ]
    if fields:
        first = fields[0]
        message = f"{first['field']}: {first['message']}" if first["field"] else first["message"]
    else:
        message = "The request is invalid."
    return error_body(422, message, {"fields": fields})


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        details = None
        if isinstance(exc.detail, str):
            message = exc.detail
        elif isinstance(exc.detail, dict) and isinstance(exc.detail.get("message"), str):
            message, details = exc.detail["message"], exc.detail.get("details")
        else:
            message = "The request could not be processed."
        return JSONResponse(
            status_code=exc.status_code,
            content=error_body(exc.status_code, message, details),
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(status_code=422, content=validation_error_body(exc))

    @app.exception_handler(PoolTimeoutError)
    async def pool_timeout_handler(request: Request, _exc: PoolTimeoutError) -> JSONResponse:
        logger.error("No free database connection for %s %s", request.method, request.url.path)
        return JSONResponse(status_code=503, content=error_body(503, _BUSY_MESSAGE), headers={"Retry-After": "5"})

    @app.exception_handler(DBAPIError)
    async def database_error_handler(request: Request, exc: DBAPIError) -> JSONResponse:
        reason = _CONTENTION_SQLSTATES.get(getattr(exc.orig, "sqlstate", None) or "")
        if reason is None:
            return await unhandled_exception_handler(request, exc)
        logger.warning("Transaction given up (%s) on %s %s", reason, request.method, request.url.path)
        return JSONResponse(status_code=409, content=error_body(409, _CONTENTION_MESSAGE, {"reason": "try_again"}), headers={"Retry-After": "1"})

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error on %s %s", request.method, request.url.path, exc_info=exc)
        response = JSONResponse(status_code=500, content=error_body(500, _UNEXPECTED_ERROR_MESSAGE))
        origin = request.headers.get("origin")
        if origin and origin in {o.rstrip("/") for o in settings.BACKEND_CORS_ORIGINS}:
            response.headers["Access-Control-Allow-Origin"] = origin
            response.headers["Vary"] = "Origin"
        return response
