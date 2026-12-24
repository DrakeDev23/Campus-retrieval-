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

Local mode (STORAGE_BACKEND=local, development only; staging and production refuse to start with it):
objects are files under LOCAL_STORAGE_DIR, written once and never overwritten. Browsers get a link to
GET /api/v1/local-storage/{key}?exp=...&sig=... signed with HMAC-SHA256 (QR_SIGNING_SECRET, own domain prefix)
and valid PRESIGNED_URL_TTL_SECONDS, so the files are as private as the Supabase bucket: no link, no photo.
"""

import base64
import hashlib
import hmac
import io
import logging
import re
import time
from pathlib import Path
import threading
import uuid
from dataclasses import dataclass
from urllib.parse import quote

import httpx
import magic
from fastapi import HTTPException, UploadFile, status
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


class StorageNotConfigured(StorageUnavailable):
    """No photo storage is set up on this server (neither Supabase nor local mode)."""


@dataclass(frozen=True)
class ValidatedImage:
    data: bytes
    mime_type: str
    extension: str
    original_filename: str | None

    @property
    def size(self) -> int:
        return len(self.data)


def is_local() -> bool:
    return settings.STORAGE_BACKEND.strip().lower() == "local"


def is_configured() -> bool:
    """Whether photos can be stored at all. False means uploads are refused with a clear message."""
    return is_local() or settings.SUPABASE_URL.startswith(("https://", "http://"))


# ---- local mode ---------------------------------------------------------------------------------------------

_LOCAL_KEY = re.compile(r"^[A-Za-z0-9_-]+(/[A-Za-z0-9_-]+)*\.(jpg|png|webp)$")
LOCAL_MIME = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


def _local_root() -> Path:
    return Path(settings.LOCAL_STORAGE_DIR).resolve()


def local_path(key: str) -> Path | None:
    """The file for `key`, or None when the key is malformed or would leave the storage directory."""
    if not _LOCAL_KEY.match(key or ""):
        return None
    root = _local_root()
    path = (root / key).resolve()
    return path if path.is_relative_to(root) else None


def _local_mac(key: str, exp: int) -> str:
    digest = hmac.new(settings.QR_SIGNING_SECRET.encode(), f"local-storage:{key}:{exp}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def local_signed_url(key: str) -> str:
    exp = int(time.time()) + settings.PRESIGNED_URL_TTL_SECONDS
    return f"{settings.API_V1_STR}/local-storage/{quote(key, safe='/')}?exp={exp}&sig={_local_mac(key, exp)}"


def local_signature_ok(key: str, exp: int, sig: str) -> bool:
    return exp >= int(time.time()) and hmac.compare_digest(sig.encode(), _local_mac(key, exp).encode())


def _local_put(key: str, image: "ValidatedImage") -> None:
    path = local_path(key)
    if path is None:
        raise _fail("upload", key, exc=ValueError("invalid key"), local=True)
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "xb") as handle:  # "x": never overwrite an existing object, like x-upsert: false
            handle.write(image.data)
    except OSError as exc:
        raise _fail("upload", key, exc=exc, local=True) from exc


def _local_delete(key: str) -> None:
    path = local_path(key)
    if path is None:
        return
    try:
        path.unlink(missing_ok=True)
    except OSError as exc:
        raise _fail("delete", key, exc=exc, local=True) from exc


# ---- Supabase -----------------------------------------------------------------------------------------------

class SignedUrlCache:
    """Signed URLs handed out recently, so listing the same photos again needs no call to Supabase and the browser
    can use its own cached copy (a new signature is a new URL, which would be downloaded again).

    A URL is reused only during the first half of its life, so whoever receives it has at least half of
    PRESIGNED_URL_TTL_SECONDS left. Who may see a photo is decided before any URL is looked up here. Per process;
    deleting a photo drops its entry."""

    _MAX_ENTRIES = 5000

    def __init__(self) -> None:
        self._urls: dict[str, tuple[str, float]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> str | None:
        with self._lock:
            entry = self._urls.get(key)
            return entry[0] if entry and entry[1] > time.monotonic() else None

    def put(self, key: str, url: str) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._urls) >= self._MAX_ENTRIES:
                self._urls = {k: v for k, v in self._urls.items() if v[1] > now}
                if len(self._urls) >= self._MAX_ENTRIES:
                    self._urls.clear()
            self._urls[key] = (url, now + settings.PRESIGNED_URL_TTL_SECONDS / 2)

    def drop(self, key: str) -> None:
        with self._lock:
            self._urls.pop(key, None)

    def clear(self) -> None:
        with self._lock:
            self._urls.clear()


signed_urls = SignedUrlCache()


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
    signed_urls.clear()


def _bucket() -> str:
    return quote(settings.SUPABASE_STORAGE_BUCKET, safe="")


def _object_path(key: str) -> str:
    return f"/object/{_bucket()}/{quote(key, safe='/')}"


def _sign_path(key: str) -> str:
    return f"/object/sign/{_bucket()}/{quote(key, safe='/')}"


def _fail(action: str, key: str, response: httpx.Response | None = None, exc: Exception | None = None, *, local: bool = False) -> StorageUnavailable:
    """Log what failed without the response body (it can echo paths) or any credential."""
    reason = f"HTTP {response.status_code}" if response is not None else type(exc).__name__
    logger.error("%s storage %s failed for %s: %s", "Local" if local else "Supabase", action, key, reason)
    return StorageUnavailable(f"{action} failed: {reason}")


def sanitize_filename(filename: str | None) -> str | None:
    if not filename:
        return None
    name = filename.replace("\\", "/").rsplit("/", 1)[-1]
    name = _UNSAFE_FILENAME_CHARS.sub("_", name).strip(" .")
    return name[:255] or None


_decode_slots = threading.BoundedSemaphore(max(1, settings.IMAGE_DECODE_CONCURRENCY))
_DECODE_WAIT_SECONDS = 20


def _reencode_in_turn(data: bytes, mime_type: str) -> bytes:
    """At most IMAGE_DECODE_CONCURRENCY photos are held decoded in memory at once, however many arrive together."""
    if not _decode_slots.acquire(timeout=_DECODE_WAIT_SECONDS):
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, "Many photos are being uploaded right now. Try again in a moment.", headers={"Retry-After": "10"}
        )
    try:
        return _reencode(data, mime_type)
    finally:
        _decode_slots.release()


def _reencode(data: bytes, mime_type: str) -> bytes:
    """Decode the whole image and write it out again (security-design.md §9.1).

    This rejects files that only look like images (truncated or polyglot data), refuses
    decompression bombs, applies EXIF rotation and drops all metadata, including the GPS
    position and camera details phones embed. Animated images keep their first frame."""
    expected = _PIL_FORMATS[mime_type]
    try:
        with Image.open(io.BytesIO(data), formats=[expected]) as image:  # never try Pillow's other decoders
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
            # comment: Pillow copies a JPEG comment from the original unless told otherwise.
            options = {"JPEG": {"quality": 90, "optimize": True, "comment": b""}, "PNG": {"optimize": True}, "WEBP": {"quality": 90}}[expected]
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


def read_validated_image(upload: UploadFile) -> ValidatedImage:
    """413 if larger than MAX_UPLOAD_BYTES, 422 if empty, 415 if the bytes are not JPEG/PNG/WebP
    or do not match a declared image Content-Type. Blocking (reads the spooled file, decodes the photo): call it from
    a plain `def` route, which FastAPI runs in a worker thread, never from an `async def` one."""
    limit = settings.MAX_UPLOAD_BYTES
    chunks, size = [], 0
    while chunk := upload.file.read(_READ_CHUNK):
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
    data = _reencode_in_turn(data, detected)
    return ValidatedImage(data, detected, _EXTENSIONS[detected], sanitize_filename(upload.filename))


def build_object_key(prefix: str, parent_id: uuid.UUID, extension: str) -> str:
    return f"{prefix}/{parent_id}/{uuid.uuid4()}.{extension}"


# Browsers and the Supabase CDN may keep a photo this long. Kept below the shortest signed-URL lifetime that matters
# in practice (PRESIGNED_URL_TTL_SECONDS, 900 by default) so a deleted photo stops being served within minutes, and
# "private" so shared caches between the CDN and the browser do not store it.
UPLOAD_CACHE_CONTROL = "private, max-age=300"


def put_object(key: str, image: ValidatedImage) -> None:
    """Upload to the configured storage. Never overwrites an existing object."""
    if is_local():
        return _local_put(key, image)
    if not is_configured():
        raise StorageNotConfigured("photo storage is not configured")
    supabase_put_object(key, image)


def supabase_put_object(key: str, image: ValidatedImage) -> None:
    """Upload to the private Supabase bucket, whatever STORAGE_BACKEND says (used directly by check-storage).
    Never overwrites: an existing key is a failure (x-upsert false)."""
    try:
        response = get_client().post(
            _object_path(key),
            content=image.data,
            headers={"Content-Type": image.mime_type, "Cache-Control": UPLOAD_CACHE_CONTROL, "x-upsert": "false"},
        )
    except httpx.HTTPError as exc:
        raise _fail("upload", key, exc=exc) from exc
    if response.status_code not in (200, 201):
        raise _fail("upload", key, response)


def delete_object_strict(key: str) -> None:
    """Delete one object. Deleting a key that is already gone is fine; any other failure raises StorageUnavailable."""
    signed_urls.drop(key)
    if is_local():
        return _local_delete(key)
    if not is_configured():
        raise StorageNotConfigured("photo storage is not configured")
    supabase_delete_object_strict(key)


def supabase_delete_object_strict(key: str) -> None:
    """Delete one object from the Supabase bucket, whatever STORAGE_BACKEND says (used directly by check-storage)."""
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
    if is_local():
        return {key: local_signed_url(key) for key in unique}
    if not is_configured():
        raise StorageNotConfigured("photo storage is not configured")
    found = {key: url for key in unique if (url := signed_urls.get(key))}
    missing = [key for key in unique if key not in found]
    if not missing:
        return found
    try:
        response = get_client().post(f"/object/sign/{_bucket()}", json={"expiresIn": settings.PRESIGNED_URL_TTL_SECONDS, "paths": missing})
        if response.status_code != 200:
            raise _fail("sign", f"{len(missing)} object(s)", response)
        rows = response.json()
        if not isinstance(rows, list):
            raise ValueError("not a list")
    except httpx.HTTPError as exc:
        raise _fail("sign", f"{len(unique)} object(s)", exc=exc) from exc
    except ValueError as exc:
        raise _fail("sign", f"{len(unique)} object(s)", exc=exc) from exc
    for row in rows:
        if isinstance(row, dict) and row.get("signedURL") and row.get("path"):
            found[row["path"]] = _absolute(row["signedURL"])
            signed_urls.put(row["path"], found[row["path"]])
    return found


def presigned_get_url(key: str) -> str:
    if is_local():
        return local_signed_url(key)
    if not is_configured():
        raise StorageNotConfigured("photo storage is not configured")
    url = signed_urls.get(key)
    if url is None:
        url = supabase_presigned_get_url(key)
        signed_urls.put(key, url)
    return url


def supabase_presigned_get_url(key: str) -> str:
    """Signed GET URL from Supabase, whatever STORAGE_BACKEND says (used directly by check-storage)."""
    try:
        response = get_client().post(_sign_path(key), json={"expiresIn": settings.PRESIGNED_URL_TTL_SECONDS})
        if response.status_code != 200:
            raise _fail("sign", key, response)
        return _absolute(response.json()["signedURL"])
    except httpx.HTTPError as exc:
        raise _fail("sign", key, exc=exc) from exc
    except (ValueError, KeyError, TypeError) as exc:
        raise _fail("sign", key, exc=exc) from exc


NOT_CONFIGURED_MESSAGE = (
    "Photo storage is not set up on this server, so photos cannot be uploaded right now. "
    "Submit without a photo, or ask an administrator to set up photo storage."
)
UNAVAILABLE_MESSAGE = "Photo storage is not responding right now. Try again in a few minutes, or submit without a photo."


def storage_unavailable() -> HTTPException:
    """503 with a message the person at the keyboard can act on."""
    if not is_configured():
        return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, NOT_CONFIGURED_MESSAGE)
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, UNAVAILABLE_MESSAGE)
