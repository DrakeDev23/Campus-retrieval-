"""item_photos persistence on top of storage.py (dual parentage, database-design.md §5.7)."""

import logging
import uuid
from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.item import Item
from app.models.item_photo import ItemPhoto
from app.models.item_report import ItemReport
from app.schemas.photo import PhotoResponse, PrimaryPhoto
from app.services import storage
from app.services.common import conflict

logger = logging.getLogger(__name__)


@contextmanager
def storage_compensation() -> Iterator[list[str]]:
    """Collects keys uploaded inside the block. If the block raises (including a failed
    commit), those objects are deleted again so the storage bucket holds no orphans (security-design.md §9.7)."""
    uploaded: list[str] = []
    try:
        yield uploaded
    except BaseException:
        for key in uploaded:
            storage.delete_object(key)
        raise


def _parent_filter(report_id: uuid.UUID | None, item_id: uuid.UUID | None):
    return ItemPhoto.report_id == report_id if report_id else ItemPhoto.item_id == item_id


def upload(db: Session, prefix: str, parent_id: uuid.UUID, image: storage.ValidatedImage, uploaded: list[str]) -> str:
    """Put the file in storage and return its key. Call it inside storage_compensation(), BEFORE locking the parent.

    The upload is a network call that can take seconds. Ending the (read-only) transaction first gives the database
    connection back and makes sure no row lock is held meanwhile, so slow storage cannot stall other requests. The
    caller locks and re-checks the parent afterwards; if that fails, the block deletes the file again."""
    db.commit()
    key = storage.build_object_key(prefix, parent_id, image.extension)
    storage.put_object(key, image)
    uploaded.append(key)
    return key


def refuse_if_full(db: Session, *, report_id: uuid.UUID | None = None, item_id: uuid.UUID | None = None) -> None:
    existing = db.scalar(select(func.count()).select_from(ItemPhoto).where(_parent_filter(report_id, item_id)))
    if existing >= settings.MAX_PHOTOS_PER_PARENT:
        raise conflict(f"At most {settings.MAX_PHOTOS_PER_PARENT} photos can be attached.")


def add_photo(
    db: Session,
    image: storage.ValidatedImage,
    key: str,
    *,
    report: ItemReport | None = None,
    item: Item | None = None,
    make_primary: bool | None = None,
) -> ItemPhoto:
    """Stage the metadata row for an uploaded file. The caller holds the parent's row lock (or has just created the
    parent) and commits inside storage_compensation().
    make_primary=None: primary only if the parent has no primary photo yet."""
    if (report is None) == (item is None):
        raise ValueError("exactly one parent is required")
    report_id = report.id if report else None
    item_id = item.id if item else None
    refuse_if_full(db, report_id=report_id, item_id=item_id)

    has_primary = db.scalar(select(ItemPhoto.id).where(_parent_filter(report_id, item_id), ItemPhoto.is_primary).limit(1))
    primary = (not has_primary) if make_primary is None else make_primary
    if primary and has_primary:
        db.execute(update(ItemPhoto).where(_parent_filter(report_id, item_id)).values(is_primary=False))

    photo = ItemPhoto(
        report_id=report_id,
        item_id=item_id,
        s3_object_key=key,
        original_filename=image.original_filename,
        mime_type=image.mime_type,
        file_size_bytes=image.size,
        is_primary=primary,
    )
    db.add(photo)
    db.flush()
    return photo


def photos_for(db: Session, *, report_id: uuid.UUID | None = None, item_id: uuid.UUID | None = None) -> list[ItemPhoto]:
    return list(
        db.scalars(
            select(ItemPhoto)
            .where(_parent_filter(report_id, item_id))
            .order_by(ItemPhoto.is_primary.desc(), ItemPhoto.uploaded_at, ItemPhoto.id)
        )
    )


def photos_for_reports(db: Session, report_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[ItemPhoto]]:
    """Photos of several reports in one query, primary first."""
    grouped: dict[uuid.UUID, list[ItemPhoto]] = {rid: [] for rid in report_ids}
    if report_ids:
        rows = select(ItemPhoto).where(ItemPhoto.report_id.in_(report_ids)).order_by(ItemPhoto.is_primary.desc(), ItemPhoto.uploaded_at, ItemPhoto.id)
        for photo in db.scalars(rows):
            grouped[photo.report_id].append(photo)
    return grouped


def _response_data(photo: ItemPhoto, hide_internal: bool) -> dict:
    data = {c: getattr(photo, c) for c in PhotoResponse.model_fields if c != "presigned_url"}
    if hide_internal:  # catalog photos shown to students: no storage key, no uploader filename
        data["s3_object_key"] = None
        data["original_filename"] = None
    return data


def to_response(photo: ItemPhoto, *, hide_internal: bool = False) -> PhotoResponse:
    try:
        url = storage.presigned_get_url(photo.s3_object_key)
    except storage.StorageUnavailable:
        raise storage.storage_unavailable() from None
    return PhotoResponse.model_validate({**_response_data(photo, hide_internal), "presigned_url": url})


def to_responses(photos: list[ItemPhoto], *, hide_internal: bool = False) -> list[PhotoResponse]:
    """Several photos with one signing request."""
    if not photos:
        return []
    try:
        urls = storage.presigned_get_urls([p.s3_object_key for p in photos])
    except storage.StorageUnavailable:
        raise storage.storage_unavailable() from None
    if len(urls) < len({p.s3_object_key for p in photos}):
        raise storage.storage_unavailable()
    return [PhotoResponse.model_validate({**_response_data(p, hide_internal), "presigned_url": urls[p.s3_object_key]}) for p in photos]


def to_report_responses(photos: list[ItemPhoto]) -> list[PhotoResponse]:
    """Photos inside a report response. A photo that cannot be signed (storage down, or its file is gone) is still
    listed, with no URL. One bad photo must not hide the whole review queue, and a decision that is already committed
    must not be answered with an error (which would also drop its e-mail)."""
    try:
        urls = storage.presigned_get_urls([p.s3_object_key for p in photos])
    except storage.StorageUnavailable:
        logger.warning("Photo storage unavailable: returning %d report photo(s) without a URL", len(photos))
        urls = {}
    return [PhotoResponse.model_validate({**_response_data(p, False), "presigned_url": urls.get(p.s3_object_key)}) for p in photos]


def primary_photos(db: Session, item_ids: list[uuid.UUID]) -> dict[uuid.UUID, PrimaryPhoto]:
    """Primary photo per item, signed in one request. If storage cannot sign right now the items are still
    returned, just without a photo: browsing the catalog must not depend on the photo service being up."""
    if not item_ids:
        return {}
    rows = list(db.scalars(select(ItemPhoto).where(ItemPhoto.item_id.in_(item_ids), ItemPhoto.is_primary)))
    try:
        urls = storage.presigned_get_urls([p.s3_object_key for p in rows])
    except storage.StorageUnavailable:
        logger.warning("Photo storage unavailable: returning %d item(s) without photos", len(item_ids))
        return {}
    return {p.item_id: PrimaryPhoto(id=p.id, presigned_url=urls[p.s3_object_key]) for p in rows if p.s3_object_key in urls}


def transfer_report_photos(db: Session, report_id: uuid.UUID, item_id: uuid.UUID) -> None:
    """Found-report promotion: re-parent rows, storage objects stay where they are (§9.5)."""
    db.execute(
        update(ItemPhoto).where(ItemPhoto.report_id == report_id).values(item_id=item_id, report_id=None)
    )
