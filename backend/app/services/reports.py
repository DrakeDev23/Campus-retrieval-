"""Found/missing reports and report-to-item promotion (implementation-plan.md Phase 6)."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core import audit
from app.core.config import settings
from app.core.errors import api_error
from app.models.enums import ItemStatus, ReportStatus, ReportType, ReviewDecision
from app.models.item import Item, is_sensitive_category
from app.models.item_photo import ItemPhoto
from app.models.item_report import ItemReport
from app.models.user import User
from app.schemas.common import Page
from app.schemas.photo import PhotoResponse
from app.schemas.report import ReportAdminResponse, ReportFields, ReportResponse, ReportReview, ReportUpdate
from app.services import email as notifications, photos, privacy, storage
from app.services.common import conflict, is_admin, forbidden, lock_account, lock_row, not_found, refuse_duplicate, user_summary, users_by_id, utcnow

DEFAULT_CATEGORY = "other"


def to_response(db: Session, report: ItemReport, viewer: User, reporter: User | None = None, signed_photos: list[PhotoResponse] | None = None):
    data = {c: getattr(report, c) for c in ReportResponse.model_fields if c != "photos"}
    data["photos"] = photos.to_report_responses(photos.photos_for(db, report_id=report.id)) if signed_photos is None else signed_photos
    if not is_admin(viewer):
        return ReportResponse.model_validate(data)
    data["reviewed_by_user_id"] = report.reviewed_by_user_id
    data["review_note"] = report.review_note
    data["reporter"] = user_summary(reporter or db.get(User, report.user_id))
    return ReportAdminResponse.model_validate(data)


def to_page(db: Session, rows: list[ItemReport], viewer: User, page: int, page_size: int, total: int) -> Page:
    """One photo query and one signing request for the whole page, not one per report."""
    reporters = users_by_id(db, (r.user_id for r in rows)) if is_admin(viewer) else {}
    grouped = photos.photos_for_reports(db, [r.id for r in rows])
    signed = {p.id: p for p in photos.to_report_responses([p for group in grouped.values() for p in group])}
    return Page(
        items=[to_response(db, r, viewer, reporters.get(r.user_id), [signed[p.id] for p in grouped[r.id]]) for r in rows],
        page=page,
        page_size=page_size,
        total=total,
    )


def _load(db: Session, report_id: uuid.UUID, *, lock: bool = False) -> ItemReport:
    stmt = select(ItemReport).where(
        ItemReport.id == report_id,
        ItemReport.deleted_at.is_(None),
        ItemReport.report_status != ReportStatus.CANCELLED,
    )
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    report = lock_row(db, stmt) if lock else db.scalar(stmt)
    if report is None:
        raise not_found("report", report_id)
    return report


def get_for(db: Session, viewer: User, report_id: uuid.UUID, *, lock: bool = False) -> ItemReport:
    report = _load(db, report_id, lock=lock)
    if not is_admin(viewer) and report.user_id != viewer.id:
        raise forbidden("report", report_id)
    return report


def _require_pending(report: ItemReport, action: str) -> None:
    if report.report_status != ReportStatus.PENDING_REVIEW:
        raise conflict(f"Only reports pending review can be {action} (this one is {report.report_status}).")


def _check_may_submit(db: Session, user: User, fields: ReportFields) -> None:
    pending = db.scalar(
        select(func.count()).select_from(ItemReport).where(
            ItemReport.user_id == user.id, ItemReport.report_status == ReportStatus.PENDING_REVIEW, ItemReport.deleted_at.is_(None)
        )
    )
    if pending >= settings.MAX_PENDING_REPORTS_PER_USER:
        raise api_error(429, "You have too many reports waiting for review. Wait for staff to review them first.")
    refuse_duplicate(
        db, ItemReport, ItemReport.user_id == user.id, ItemReport.report_status == ReportStatus.PENDING_REVIEW, fields=fields.model_dump()
    )


def create(db: Session, user: User, fields: ReportFields, image: storage.ValidatedImage | None) -> tuple[ItemReport, list]:
    """The checks run twice: before the upload (no point in storing a photo for a refused report) and again under the
    account lock, where a second identical request sent at the same time already sees the first one."""
    report_id = uuid.uuid4()
    _check_may_submit(db, user, fields)
    with photos.storage_compensation() as uploaded:
        key = photos.upload(db, "reports", report_id, image, uploaded) if image is not None else None
        user = lock_account(db, user.id)
        _check_may_submit(db, user, fields)
        report = ItemReport(id=report_id, user_id=user.id, report_status=ReportStatus.PENDING_REVIEW, **fields.model_dump())
        db.add(report)
        db.flush()
        if image is not None and key is not None:
            photos.add_photo(db, image, key, report=report)
        db.commit()
    return report, [notifications.report_submitted(user.email, privacy.report_display_title(report), report.report_type)]


def list_reports(db: Session, *, user_id=None, report_status=None, report_type=None, page: int, page_size: int):
    stmt = select(ItemReport).where(ItemReport.deleted_at.is_(None))
    if user_id is not None:
        stmt = stmt.where(ItemReport.user_id == user_id)
    if report_status is not None:
        stmt = stmt.where(ItemReport.report_status == report_status)
    else:
        stmt = stmt.where(ItemReport.report_status != ReportStatus.CANCELLED)
    if report_type is not None:
        stmt = stmt.where(ItemReport.report_type == report_type)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    order = ItemReport.created_at.asc() if report_status == ReportStatus.PENDING_REVIEW else ItemReport.created_at.desc()
    rows = list(db.scalars(stmt.order_by(order, ItemReport.id).offset((page - 1) * page_size).limit(page_size)))
    return rows, total


def update(db: Session, viewer: User, report_id: uuid.UUID, body: ReportUpdate) -> ItemReport:
    report = get_for(db, viewer, report_id, lock=True)
    _require_pending(report, "edited")
    for name in body.model_fields_set:
        setattr(report, name, getattr(body, name))
    db.commit()
    if report.user_id != viewer.id:  # staff changed a student's own words
        audit.record("report_updated", viewer.id, "report", report.id, fields=",".join(sorted(body.model_fields_set)))
    return report


def cancel(db: Session, viewer: User, report_id: uuid.UUID) -> ItemReport:
    report = _load(db, report_id, lock=True)
    if report.user_id != viewer.id:
        raise forbidden("report", report_id)
    _require_pending(report, "cancelled")
    report.report_status = ReportStatus.CANCELLED
    report.deleted_at = utcnow()
    db.commit()
    return report


def add_photo(db: Session, viewer: User, report_id: uuid.UUID, image: storage.ValidatedImage, make_primary: bool | None):
    _require_pending(get_for(db, viewer, report_id), "given new photos")
    photos.refuse_if_full(db, report_id=report_id)
    with photos.storage_compensation() as uploaded:
        key = photos.upload(db, "reports", report_id, image, uploaded)
        report = get_for(db, viewer, report_id, lock=True)
        _require_pending(report, "given new photos")
        photo = photos.add_photo(db, image, key, report=report, make_primary=make_primary)
        db.commit()
    if report.user_id != viewer.id:
        audit.record("report_photo_added", viewer.id, "report", report_id, photo_id=photo.id)
    return photo


def delete_photo(db: Session, viewer: User, report_id: uuid.UUID, photo_id: uuid.UUID) -> None:
    """Remove a photo from a report that is still pending review. Same people as for uploading: the reporter or an
    administrator. Once a report is decided its photos belong to the record (or to the item it became, which has
    its own delete). If the primary photo goes, the oldest remaining one becomes primary."""
    report = get_for(db, viewer, report_id, lock=True)
    _require_pending(report, "changed")
    photo = db.scalar(select(ItemPhoto).where(ItemPhoto.id == photo_id, ItemPhoto.report_id == report.id).with_for_update())
    if photo is None:
        raise not_found("report_photo", photo_id)
    key, was_primary = photo.s3_object_key, photo.is_primary
    db.delete(photo)
    db.flush()
    if was_primary:
        successor = db.scalar(select(ItemPhoto).where(ItemPhoto.report_id == report.id).order_by(ItemPhoto.uploaded_at, ItemPhoto.id).limit(1))
        if successor is not None:
            successor.is_primary = True
    db.commit()
    audit.record("report_photo_deleted", viewer.id, "report", report.id, photo_id=photo_id)
    storage.delete_object(key)  # after the commit: a failed commit must not leave a row pointing at a deleted object


def review(db: Session, admin: User, report_id: uuid.UUID, body: ReportReview) -> tuple[ItemReport, Item | None, list]:
    """Approve or reject. Approving a found report creates the canonical item and moves the
    report's photos to it in the same transaction (database-design.md §9.4). Approving a
    missing report only records the decision: missing reports never become claimable items."""
    report = _load(db, report_id, lock=True)
    _require_pending(report, "reviewed")
    now = utcnow()
    item = None
    if body.decision == ReviewDecision.APPROVED and report.report_type == ReportType.FOUND:
        category = body.category or report.category or DEFAULT_CATEGORY
        item = Item(
            reported_by_user_id=report.user_id,
            category=category,
            is_sensitive=is_sensitive_category(category),
            title=report.title,
            description=report.description,
            item_status=ItemStatus.ACTIVE,
            location_found_or_lost=report.location,
            found_date=report.reported_date,
        )
        db.add(item)
        db.flush()
        photos.transfer_report_photos(db, report.id, item.id)
        report.item_id = item.id

    report.report_status = ReportStatus.APPROVED if body.decision == ReviewDecision.APPROVED else ReportStatus.REJECTED
    report.reviewed_by_user_id = admin.id
    report.reviewed_at = now
    report.review_note = body.review_note
    db.commit()
    audit.record(
        "report_reviewed", admin.id, "report", report.id,
        decision=body.decision, report_type=report.report_type, item_id=item.id if item else None,
    )

    reporter = db.get(User, report.user_id)
    if item is not None:
        emails = [notifications.found_report_approved(reporter.email, privacy.display_title(item))]
    else:
        emails = [notifications.report_reviewed(reporter.email, privacy.report_display_title(report), body.decision == ReviewDecision.APPROVED)]
    return report, item, emails
