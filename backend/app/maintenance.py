"""Operational commands. Run from backend/:

    python -m app.maintenance purge-photos            # dry run: lists what would be removed
    python -m app.maintenance purge-photos --execute  # removes storage objects and photo rows
    python -m app.maintenance purge-pin-attempts [--execute]
    python -m app.maintenance check-storage           # end-to-end check of the Supabase bucket (uploads, then deletes, one test object)

purge-photos removes photos of catalog items that were resolved or archived more than
PHOTO_RETENTION_DAYS ago. Item and claim records (and their history) are kept. The photo row is
deleted only after its storage object is gone, so a failed delete leaves the row for the next run.

purge-pin-attempts removes pickup PIN attempt rows other than `success` that are older than
PICKUP_PIN_ATTEMPT_RETENTION_DAYS. Successful verifications are the handover record and are kept
(one per claim at most, so they do not grow with abuse); the claim status history keeps its own copy.
"""

import argparse
import base64
import logging
import uuid
from datetime import timedelta
from typing import cast

import httpx

from sqlalchemy import CursorResult, delete, func, select
from sqlalchemy.orm import Session

from app.core.config import service_role_key_problem, settings
from app.core.database import SessionLocal
from app.models.enums import ItemStatus, PinAttemptOutcome
from app.models.item import Item
from app.models.item_photo import ItemPhoto
from app.models.pickup_pin import PickupPinAttempt
from app.services import storage
from app.services.common import utcnow

logger = logging.getLogger("app.maintenance")


def purge_photos(db: Session, *, execute: bool, retention_days: int | None = None) -> int:
    days = settings.PHOTO_RETENTION_DAYS if retention_days is None else retention_days
    cutoff = utcnow() - timedelta(days=days)
    rows = list(
        db.scalars(
            select(ItemPhoto)
            .join(Item, ItemPhoto.item_id == Item.id)
            .where(Item.item_status.in_([ItemStatus.RESOLVED, ItemStatus.ARCHIVED]), Item.resolved_at.is_not(None), Item.resolved_at < cutoff)
        )
    )
    removed = 0
    for photo in rows:
        if not execute:
            logger.info("would remove photo %s (item %s)", photo.id, photo.item_id)
            continue
        try:
            storage.delete_object_strict(photo.s3_object_key)
        except storage.StorageUnavailable as exc:
            logger.error("kept photo %s: storage delete failed (%s)", photo.id, exc)
            continue
        db.delete(photo)
        removed += 1
    if execute:
        db.commit()
    return removed if execute else len(rows)


def purge_pin_attempts(db: Session, *, execute: bool, retention_days: int | None = None) -> int:
    days = settings.PICKUP_PIN_ATTEMPT_RETENTION_DAYS if retention_days is None else retention_days
    cutoff = utcnow() - timedelta(days=days)
    stale = (PickupPinAttempt.outcome != PinAttemptOutcome.SUCCESS, PickupPinAttempt.created_at < cutoff)
    if not execute:
        return db.scalar(select(func.count()).select_from(PickupPinAttempt).where(*stale)) or 0
    removed = cast(CursorResult, db.execute(delete(PickupPinAttempt).where(*stale))).rowcount
    db.commit()
    return removed


# A valid 1x1 PNG, used only by check-storage.
_TEST_PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==")


def check_storage() -> list[tuple[str, bool, str]]:
    """Verify the configured Supabase bucket end to end, using one temporary object that is always removed.

    Checks: the bucket exists and is not public; upload works with the service role key; a signed URL returns the
    exact bytes; the same object is NOT readable without a signature (neither at the object URL nor at the public
    URL); delete works and the signed URL stops working. Returns (check, passed, detail) rows. Never prints keys."""
    results: list[tuple[str, bool, str]] = []

    def record(name: str, passed: bool, detail: str = "") -> bool:
        results.append((name, passed, detail))
        return passed

    if not settings.SUPABASE_URL.startswith("https://") and not settings.SUPABASE_URL.startswith("http://"):
        record("configuration", False, "set SUPABASE_URL to https://<project-ref>.supabase.co")
        return results
    key_problem = service_role_key_problem(settings.SUPABASE_SERVICE_ROLE_KEY)
    if key_problem:
        record("configuration", False, f"SUPABASE_SERVICE_ROLE_KEY {key_problem}")
        return results
    bucket = storage.settings.SUPABASE_STORAGE_BUCKET
    base = storage.storage_base_url()
    key = f"healthcheck/{uuid.uuid4()}.png"
    image = storage.ValidatedImage(_TEST_PNG, "image/png", "png", None)
    uploaded = False
    try:
        info = storage.get_client().get(f"/bucket/{bucket}")
        if not record("bucket exists", info.status_code == 200, f"HTTP {info.status_code}") or not record(
            "bucket is private", info.json().get("public") is False, f"public={info.json().get('public')}"
        ):
            return results
        storage.put_object(key, image)
        uploaded = True
        record("upload with service role key", True)
        url = storage.presigned_get_url(key)
        with storage.anonymous_client() as anonymous:
            signed = anonymous.get(url)
            record("signed URL returns the uploaded bytes", signed.status_code == 200 and signed.content == _TEST_PNG, f"HTTP {signed.status_code}")
            direct = anonymous.get(f"{base}/object/{bucket}/{key}")
            record("object URL without a signature is refused", direct.status_code != 200, f"HTTP {direct.status_code}")
            public = anonymous.get(f"{base}/object/public/{bucket}/{key}")
            record("public URL is refused", public.status_code != 200, f"HTTP {public.status_code}")
            storage.delete_object_strict(key)
            uploaded = False
            gone = anonymous.get(url)
            record("deleted object is no longer served", gone.status_code != 200, f"HTTP {gone.status_code}")
    except (storage.StorageUnavailable, httpx.HTTPError, ValueError) as exc:
        record("storage reachable", False, type(exc).__name__)
    finally:
        if uploaded:
            storage.delete_object(key)
    return results


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.maintenance")
    sub = parser.add_subparsers(dest="command", required=True)
    purge = sub.add_parser("purge-photos")
    purge.add_argument("--execute", action="store_true", help="actually delete (default is a dry run)")
    sub.add_parser("check-storage", help="check the Supabase Storage bucket end to end")
    purge_attempts = sub.add_parser("purge-pin-attempts")
    purge_attempts.add_argument("--execute", action="store_true", help="actually delete (default is a dry run)")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    if args.command == "check-storage":
        results = check_storage()
        for name, passed, detail in results:
            print(f"{'PASS' if passed else 'FAIL'}  {name}{f' ({detail})' if detail else ''}")
        return 0 if results and all(passed for _, passed, _ in results) else 1
    with SessionLocal() as db:
        if args.command == "purge-pin-attempts":
            count = purge_pin_attempts(db, execute=args.execute)
            logger.info("%s %d PIN attempt row(s)", "removed" if args.execute else "would remove", count)
        else:
            count = purge_photos(db, execute=args.execute)
            logger.info("%s %d photo(s)", "removed" if args.execute else "would remove", count)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
