"""Private Supabase Storage and upload validation (implementation-plan.md Phase 5, security-design.md §9).

- Files are read server-side, capped at MAX_UPLOAD_BYTES, and identified from their bytes
  with libmagic. The filename and the client's Content-Type are never trusted.
- Object keys are server-generated: {prefix}/{parent_id}/{uuid}.{ext}.
- Objects live in one PRIVATE Supabase Storage bucket. Only this backend talks to Supabase, with the
  service role key (SUPABASE_SERVICE_ROLE_KEY): it uploads, deletes, and asks Supabase for short-lived
  signed URLs (PRESIGNED_URL_TTL_SECONDS, 15 minutes by default). Browsers only ever receive a signed
  URL, never a key, and the bucket has no public access and no storage policies.

Supabase Storage REST API used (all under {SUPABASE_URL}/storage/v1):
    POST   /object/{bucket}/{key}          upload (x-upsert: false, so an existing key is never overwritten)
    DELETE /object/{bucket}                remove, body {"prefixes": [key, ...]}
    POST   /object/sign/{bucket}/{key}     one signed URL, body {"expiresIn": seconds}
    POST   /object/sign/{bucket}           several, body {"expiresIn": seconds, "paths": [key, ...]}
    GET    /bucket/{bucket}                bucket settings (used by `python -m app.maintenance check-storage`)
"""

import io
import logging
import re
import threading
import uuid
from dataclasses import dataclass
from urllib.parse import quote

import httpx
import magic
from fastapi import HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.config import settings
from app.models.enums import ALLOWED_IMAGE_MIME_TYPES

logger = logging.getLogger(__name__)

_PIL_FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}
_EXTENSIONS = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
_GENERIC_CONTENT_TYPES = {"", "application/octet-stream"}
_UNSAFE_FILENAME_CHARS = re.compile(r"[^A-Za-z0-9._ -]")
_READ_CHUNK = 64 * 1024

_client_lock = threading.Lock()
_client: httpx.Client | None = None
_transport: httpx.BaseTransport | None = None  # tests inject an in-memory Supabase here; None = the network


class StorageUnavailable(Exception):
    pass


@dataclass(frozen=True)
class ValidatedImage:
    data: bytes
    mime_type: str
    extension: str
    original_filename: str | None

    @property
    def size(self) -> int:
        return len(self.data)


def storage_base_url() -> str:
    return f"{settings.SUPABASE_URL.rstrip('/')}/storage/v1"


def get_client() -> httpx.Client:
    """One pooled HTTP client for the process. The service role key is attached here, server side only."""
    global _client
    with _client_lock:
        if _client is None:
            key = settings.SUPABASE_SERVICE_ROLE_KEY
            _client = httpx.Client(
                base_url=storage_base_url(),
                headers={"Authorization": f"Bearer {key}", "apikey": key},
                timeout=httpx.Timeout(settings.SUPABASE_STORAGE_TIMEOUT_SECONDS),
                follow_redirects=False,
                transport=_transport,
            )
        return _client


def anonymous_client() -> httpx.Client:
    """A client with NO credentials, to prove what the outside world can (not) read. Caller closes it."""
    return httpx.Client(timeout=httpx.Timeout(settings.SUPABASE_STORAGE_TIMEOUT_SECONDS), follow_redirects=False, transport=_transport)


def reset_client() -> None:
    global _client
    with _client_lock:
        if _client is not None:
            _client.close()
        _client = None


def _bucket() -> str:
    return quote(settings.SUPABASE_STORAGE_BUCKET, safe="")


def _object_path(key: str) -> str:
    return f"/object/{_bucket()}/{quote(key, safe='/')}"


def _sign_path(key: str) -> str:
    return f"/object/sign/{_bucket()}/{quote(key, safe='/')}"


def _fail(action: str, key: str, response: httpx.Response | None = None, exc: Exception | None = None) -> StorageUnavailable:
    """Log what failed without the response body (it can echo paths) or any credential."""
    reason = f"HTTP {response.status_code}" if response is not None else type(exc).__name__
    logger.error("Supabase Storage %s failed for %s: %s", action, key, reason)
    return StorageUnavailable(f"{action} failed: {reason}")


def sanitize_filename(filename: str | None) -> str | None:
    if not filename:
        return None
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    name = _UNSAFE_FILENAME_CHARS.sub("_", name).strip(" .")
    return name[:255] or None


def _reencode(data: bytes, mime_type: str) -> bytes:
    """Decode the whole image and write it out again (security-design.md §9.1).

    This rejects files that only look like images (truncated or polyglot data), refuses
    decompression bombs, applies EXIF rotation and drops all metadata, including the GPS
    position and camera details phones embed. Animated images keep their first frame."""
    expected = _PIL_FORMATS[mime_type]
    try:
        with Image.open(io.BytesIO(data)) as image:
            if image.format != expected:
                raise ValueError("format mismatch")
            if image.width * image.height > settings.MAX_IMAGE_PIXELS:
                raise HTTPException(
                    status.HTTP_413_CONTENT_TOO_LARGE, f"Images can be at most {settings.MAX_IMAGE_PIXELS // 1_000_000} megapixels."
                )
            image.load()
            image = ImageOps.exif_transpose(image)
            if expected == "JPEG" and image.mode not in ("RGB", "L"):
                image = image.convert("RGB")
            options = {"JPEG": {"quality": 90, "optimize": True}, "PNG": {"optimize": True}, "WEBP": {"quality": 90}}[expected]
            out = io.BytesIO()
            image.save(out, format=expected, **options)
    except HTTPException:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError, EOFError):
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "The file is not a valid JPEG, PNG, or WebP image.") from None
    result = out.getvalue()
    if len(result) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(status.HTTP_413_CONTENT_TOO_LARGE, f"Photos must be {settings.MAX_UPLOAD_BYTES // (1024 * 1024)} MB or smaller.")
    return result


async def read_validated_image(upload: UploadFile) -> ValidatedImage:
    """413 if larger than MAX_UPLOAD_BYTES, 422 if empty, 415 if the bytes are not JPEG/PNG/WebP
    or do not match a declared image Content-Type."""
    limit = settings.MAX_UPLOAD_BYTES
    chunks, size = [], 0
    while chunk := await upload.read(_READ_CHUNK):
        size += len(chunk)
        if size > limit:
            raise HTTPException(
                status.HTTP_413_CONTENT_TOO_LARGE, f"Photos must be {limit // (1024 * 1024)} MB or smaller."
            )
        chunks.append(chunk)
    data = b"".join(chunks)
    if not data:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The uploaded file is empty.")

    detected = magic.from_buffer(data[:8192], mime=True)
    if detected not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "Upload a JPEG, PNG, or WebP image.")
    declared = (upload.content_type or "").split(";")[0].strip().lower()
    if declared not in _GENERIC_CONTENT_TYPES and declared != detected:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, "The file content does not match its declared type."
        )
    data = await run_in_threadpool(_reencode, data, detected)
    return ValidatedImage(data, detected, _EXTENSIONS[detected], sanitize_filename(upload.filename))


def build_object_key(prefix: str, parent_id: uuid.UUID, extension: str) -> str:
    return f"{prefix}/{parent_id}/{uuid.uuid4()}.{extension}"


def put_object(key: str, image: ValidatedImage) -> None:
    """Upload to the private bucket. Never overwrites: an existing key is a failure (x-upsert false)."""
    try:
        response = get_client().post(
            _object_path(key),
            content=image.data,
            headers={"Content-Type": image.mime_type, "Cache-Control": "max-age=3600", "x-upsert": "false"},
        )
    except httpx.HTTPError as exc:
        raise _fail("upload", key, exc=exc) from exc
    if response.status_code not in (200, 201):
        raise _fail("upload", key, response)


def delete_object_strict(key: str) -> None:
    """Delete one object. Deleting a key that is already gone is fine; any other failure raises StorageUnavailable."""
    try:
        response = get_client().request("DELETE", f"/object/{_bucket()}", json={"prefixes": [key]})
    except httpx.HTTPError as exc:
        raise _fail("delete", key, exc=exc) from exc
    if response.status_code not in (200, 204):
        raise _fail("delete", key, response)


def delete_object(key: str) -> None:
    """Best effort: failures are logged, never raised (used for compensation and cleanup)."""
    try:
        delete_object_strict(key)
    except StorageUnavailable:
        logger.error("Orphaned storage object (delete failed): %s", key)


def _absolute(signed_path: str) -> str:
    """Supabase returns the signed URL relative to /storage/v1."""
    return signed_path if signed_path.startswith("https://") else f"{storage_base_url()}{signed_path}"


def presigned_get_urls(keys: list[str]) -> dict[str, str]:
    """Signed GET URLs (valid PRESIGNED_URL_TTL_SECONDS) for many keys in one request. Keys Supabase could not
    sign are left out. Raises StorageUnavailable if the request itself fails."""
    unique = list(dict.fromkeys(keys))
    if not unique:
        return {}
    try:
        response = get_client().post(f"/object/sign/{_bucket()}", json={"expiresIn": settings.PRESIGNED_URL_TTL_SECONDS, "paths": unique})
        if response.status_code != 200:
            raise _fail("sign", f"{len(unique)} object(s)", response)
        rows = response.json()
    except httpx.HTTPError as exc:
        raise _fail("sign", f"{len(unique)} object(s)", exc=exc) from exc
    except ValueError as exc:
        raise _fail("sign", f"{len(unique)} object(s)", exc=exc) from exc
    return {row["path"]: _absolute(row["signedURL"]) for row in rows if isinstance(row, dict) and row.get("signedURL") and row.get("path")}


def presigned_get_url(key: str) -> str:
    try:
        response = get_client().post(_sign_path(key), json={"expiresIn": settings.PRESIGNED_URL_TTL_SECONDS})
        if response.status_code != 200:
            raise _fail("sign", key, response)
        return _absolute(response.json()["signedURL"])
    except httpx.HTTPError as exc:
        raise _fail("sign", key, exc=exc) from exc
    except (ValueError, KeyError, TypeError) as exc:
        raise _fail("sign", key, exc=exc) from exc


def storage_unavailable() -> HTTPException:
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Photo storage is unavailable. Try again shortly.")
