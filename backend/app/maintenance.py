"""Operational commands. Run from backend/:

    python -m app.maintenance purge-photos            # dry run: lists what would be removed
    python -m app.maintenance purge-photos --execute  # removes S3 objects and photo rows

purge-photos removes photos of catalog items that were resolved or archived more than
PHOTO_RETENTION_DAYS ago. Item and claim records (and their history) are kept. The photo row is
deleted only after its S3 object is gone, so a failed S3 delete leaves the row for the next run.
"""

import argparse
import logging
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.enums import ItemStatus
from app.models.item import Item
from app.models.item_photo import ItemPhoto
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
            storage.get_s3_client().delete_object(Bucket=settings.AWS_S3_BUCKET, Key=photo.s3_object_key)
        except Exception as exc:
            logger.error("kept photo %s: S3 delete failed (%s)", photo.id, type(exc).__name__)
            continue
        db.delete(photo)
        removed += 1
    if execute:
        db.commit()
    return removed if execute else len(rows)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.maintenance")
    sub = parser.add_subparsers(dest="command", required=True)
    purge = sub.add_parser("purge-photos")
    purge.add_argument("--execute", action="store_true", help="actually delete (default is a dry run)")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    with SessionLocal() as db:
        count = purge_photos(db, execute=args.execute)
    logger.info("%s %d photo(s)", "removed" if args.execute else "would remove", count)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
