"""Private S3 storage and upload validation (implementation-plan.md Phase 5, security-design.md §9).

- Files are read server-side, capped at MAX_UPLOAD_BYTES, and identified from their bytes
  with libmagic. The filename and the client's Content-Type are never trusted.
- Object keys are server-generated: {prefix}/{parent_id}/{uuid}.{ext}.
- Objects are written private with SSE-S3 and read through 15-minute presigned GET URLs.
"""

import io
import logging
import re
import threading
import uuid
from dataclasses import dataclass

import boto3
import magic
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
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
_client = None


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


def get_s3_client():
    global _client
    with _client_lock:
        if _client is None:
            kwargs = {
                "region_name": settings.AWS_REGION,
                "config": Config(signature_version="s3v4", retries={"max_attempts": 3}),
            }
            if settings.AWS_S3_ENDPOINT_URL:
                kwargs["endpoint_url"] = settings.AWS_S3_ENDPOINT_URL
            if settings.AWS_ACCESS_KEY_ID and settings.AWS_SECRET_ACCESS_KEY:
                kwargs["aws_access_key_id"] = settings.AWS_ACCESS_KEY_ID
                kwargs["aws_secret_access_key"] = settings.AWS_SECRET_ACCESS_KEY
            _client = boto3.client("s3", **kwargs)
        return _client


def reset_s3_client() -> None:
    global _client
    with _client_lock:
        _client = None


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
    try:
        get_s3_client().put_object(
            Bucket=settings.AWS_S3_BUCKET,
            Key=key,
            Body=image.data,
            ContentType=image.mime_type,
            ServerSideEncryption="AES256",
            ACL="private",
        )
    except (BotoCoreError, ClientError) as exc:
        logger.error("S3 upload failed for %s: %s", key, type(exc).__name__)
        raise StorageUnavailable from exc


def delete_object(key: str) -> None:
    """Best effort: failures are logged, never raised (used for compensation and cleanup)."""
    try:
        get_s3_client().delete_object(Bucket=settings.AWS_S3_BUCKET, Key=key)
    except (BotoCoreError, ClientError) as exc:
        logger.error("S3 delete failed for %s (orphaned object): %s", key, type(exc).__name__)


def presigned_get_url(key: str) -> str:
    return get_s3_client().generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.AWS_S3_BUCKET, "Key": key},
        ExpiresIn=settings.PRESIGNED_URL_TTL_SECONDS,
    )


def storage_unavailable() -> HTTPException:
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Photo storage is unavailable. Try again shortly.")
