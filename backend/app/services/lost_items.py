"""Lost-item reports: a student's report of something they lost (separate from found items and claims).

Rules enforced here, not in the routes:
- Students see other students' reports only while they are `open` or `potential_match`, with masked text, no
  identifying details and no reporter identity. The owner sees all of their own reports. Administrators see everything.
- Only the owner edits, closes or changes the photo of a report, and only while it can still change. An administrator
  never edits a student's text, and never acts on their own lost report (separation of duties, like claims).
- `recovered` and `closed` are final: every write is refused afterwards, including messages.
- Marking a possible match only stores a pointer to an eligible found item. It never creates or changes a claim or
  the found item. The handover itself stays in the claim workflow.
"""

import logging
import re
import uuid
from datetime import date

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.pagination import MessageWindow
from app.core import audit
from app.core.config import settings
from app.core.errors import api_error
from app.models.enums import ItemStatus, LostItemStatus
from app.models.item import Item, is_sensitive_category
from app.models.lost_item import ACTIVE_LOST_ITEM_STATUSES, FINAL_LOST_ITEM_STATUSES, LostItem
from app.models.lost_item_message import LostItemMessage
from app.models.user import User
from app.schemas.claim_message import MessageCreate
from app.schemas.common import Page
from app.schemas.lost_item import (
    LostItemAdminResponse,
    LostItemFields,
    LostItemMessageResponse,
    LostItemOwnerResponse,
    LostItemPhoto,
    LostItemPublic,
    LostItemStatusUpdate,
    LostItemUpdate,
    MatchedItemSummary,
)
from app.services import email as notifications
from app.services import photos, privacy, storage
from app.services.common import (
    conflict,
    escape_like,
    forbidden,
    is_admin,
    lock_account,
    lock_row,
    message_window,
    not_found,
    refuse_duplicate,
    unprocessable,
    user_summary,
    users_by_id,
    utcnow,
)

logger = logging.getLogger(__name__)

OWN_REPORT_MESSAGE = "You cannot act as staff on your own lost-item report. Another administrator must handle it."

# What an administrator may change a status to, per current status. recovered and closed have no way out.
_ADMIN_TRANSITIONS = {
    LostItemStatus.OPEN: {LostItemStatus.POTENTIAL_MATCH, LostItemStatus.RECOVERED, LostItemStatus.CLOSED},
    LostItemStatus.POTENTIAL_MATCH: {LostItemStatus.OPEN, LostItemStatus.RECOVERED, LostItemStatus.CLOSED},
}


def normalize_category(category: str) -> str:
    """Same normal form `is_sensitive_category` uses, so the stored value can be compared in SQL."""
    cleaned = re.sub(r"[^a-z0-9]+", "_", category.lower()).strip("_")
    if not cleaned:
        raise unprocessable("Category must contain letters or digits.")
    return cleaned


# ---- responses -------------------------------------------------------------------------------------------------

def _sign(rows: list[LostItem]) -> dict[uuid.UUID, str]:
    """Signed URLs for the photos of `rows`, in one request. If storage cannot sign right now the reports are still
    returned without photos: reading reports must not depend on the photo service being up."""
    keys = {r.id: r.photo_object_key for r in rows if r.photo_object_key}
    if not keys:
        return {}
    try:
        urls = storage.presigned_get_urls(list(keys.values()))
    except storage.StorageUnavailable:
        logger.warning("Photo storage unavailable: returning %d lost item(s) without photos", len(keys))
        return {}
    return {rid: urls[key] for rid, key in keys.items() if key in urls}


def to_responses(db: Session, rows: list[LostItem], viewer: User | None) -> list:
    admin = is_admin(viewer)
    reporters = users_by_id(db, (r.user_id for r in rows)) if admin else {}
    matched = {}
    if admin:
        ids = {r.matched_item_id for r in rows if r.matched_item_id}
        matched = {i.id: i for i in db.scalars(select(Item).where(Item.id.in_(ids)))} if ids else {}
    urls = _sign(rows)
    out = []
    for r in rows:
        mine = viewer is not None and r.user_id == viewer.id
        full = admin or mine  # the owner and staff see the stored text; everyone else sees it masked
        sensitive = is_sensitive_category(r.category)
        data = {
            "id": r.id,
            "title": r.title if full else privacy.public_text(r.title, sensitive=sensitive),
            "category": r.category,
            "description": r.description if full else privacy.public_text(r.description, sensitive=sensitive),
            "last_known_location": r.last_known_location if full else privacy.public_text(r.last_known_location, sensitive=sensitive),
            "date_lost": r.date_lost,
            "status": r.status,
            "created_at": r.created_at,
            "updated_at": r.updated_at,
            "is_mine": mine,
            # Photos of ID/wallet/document reports are shown to the owner and staff only (privacy shield).
            "photo": LostItemPhoto(presigned_url=urls[r.id], mime_type=r.photo_mime_type) if r.id in urls and (full or not sensitive) else None,
        }
        if not full:
            out.append(LostItemPublic.model_validate(data))
            continue
        data.update(identifying_details=r.identifying_details, status_changed_at=r.status_changed_at)
        if not admin:
            out.append(LostItemOwnerResponse.model_validate(data))
            continue
        item = matched.get(r.matched_item_id)
        data.update(
            reporter=user_summary(reporters.get(r.user_id)),
            reporter_id=r.user_id,
            matched_item=MatchedItemSummary(id=item.id, title=item.title, item_status=item.item_status) if item else None,
            status_note=r.status_note,
            status_changed_by_user_id=r.status_changed_by_user_id,
            recovered_at=r.recovered_at,
            closed_at=r.closed_at,
        )
        out.append(LostItemAdminResponse.model_validate(data))
    return out


def to_response(db: Session, report: LostItem, viewer: User | None):
    return to_responses(db, [report], viewer)[0]


def to_page(db: Session, rows: list[LostItem], viewer: User | None, page: int, page_size: int, total: int) -> Page:
    return Page(items=to_responses(db, rows, viewer), page=page, page_size=page_size, total=total)


# ---- loading and access ----------------------------------------------------------------------------------------

def _load(db: Session, report_id: uuid.UUID, *, lock: bool = False) -> LostItem:
    stmt = select(LostItem).where(LostItem.id == report_id, LostItem.deleted_at.is_(None))
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    report = lock_row(db, stmt) if lock else db.scalar(stmt)
    if report is None:
        raise not_found("lost_item", report_id)
    return report


def _reporter_listed(db: Session, report: LostItem) -> bool:
    owner = db.get(User, report.user_id)
    return owner is not None and owner.is_active and owner.deleted_at is None


def get_visible(db: Session, viewer: User | None, report_id: uuid.UUID) -> LostItem:
    """Owner and administrators: any report. Other students and anonymous visitors: active reports only.
    Anything else is a 404, so a private report looks the same as one that does not exist."""
    report = _load(db, report_id)
    if is_admin(viewer) or (viewer is not None and report.user_id == viewer.id):
        return report
    if report.status not in ACTIVE_LOST_ITEM_STATUSES or not _reporter_listed(db, report):
        raise not_found("lost_item", report_id)
    return report


def _owner_or_admin(db: Session, viewer: User, report_id: uuid.UUID, *, lock: bool = False) -> LostItem:
    report = _load(db, report_id, lock=lock)
    if not is_admin(viewer) and report.user_id != viewer.id:
        raise forbidden("lost_item", report_id)
    return report


def _owner_only(db: Session, viewer: User, report_id: uuid.UUID) -> LostItem:
    """Locks the row. Administrators are refused too: they do not edit a student's report."""
    report = _load(db, report_id, lock=True)
    if report.user_id != viewer.id:
        raise forbidden("lost_item", report_id)
    return report


def _forbid_own_report(admin: User, report: LostItem, action: str) -> None:
    if report.user_id != admin.id:
        return
    audit.record("own_lost_item_refused", admin.id, "lost_item", report.id, operation=action)
    raise api_error(403, OWN_REPORT_MESSAGE, reason="own_lost_item", resource="lost_item", resource_id=str(report.id))


def _require_not_final(report: LostItem) -> None:
    if report.status in FINAL_LOST_ITEM_STATUSES:
        raise conflict(f"This report is {report.status} and can no longer be changed.")


def _require_open(report: LostItem, action: str) -> None:
    _require_not_final(report)
    if report.status != LostItemStatus.OPEN:
        raise conflict(f"A report can only be {action} while it is open. Staff are checking a possible match for this one.")


# ---- queries ---------------------------------------------------------------------------------------------------

def list_reports(
    db: Session,
    viewer: User | None,
    *,
    mine: bool = False,
    keyword: str | None = None,
    category: str | None = None,
    status: LostItemStatus | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    reporter_id: uuid.UUID | None = None,
    page: int,
    page_size: int,
) -> tuple[list[LostItem], int]:
    admin = is_admin(viewer)
    stmt = select(LostItem).where(LostItem.deleted_at.is_(None))
    if mine:
        stmt = stmt.where(LostItem.user_id == viewer.id)  # `/lost-items/mine` is authenticated, so viewer is set
        if status is not None:
            stmt = stmt.where(LostItem.status == status)
    elif admin:
        if status is not None:
            stmt = stmt.where(LostItem.status == status)
        if reporter_id is not None:
            stmt = stmt.where(LostItem.user_id == reporter_id)
    else:
        owners = select(User.id).where(User.is_active.is_(True), User.deleted_at.is_(None))
        stmt = stmt.where(LostItem.status.in_(list(ACTIVE_LOST_ITEM_STATUSES)), LostItem.user_id.in_(owners))
        if status is not None:
            stmt = stmt.where(LostItem.status == status)  # narrows within the active statuses, never widens them
    if keyword:
        pattern = f"%{escape_like(keyword.lower())}%"
        fields = [
            func.lower(LostItem.title).like(pattern, escape="\\"),
            func.lower(LostItem.description).like(pattern, escape="\\"),
            func.lower(LostItem.last_known_location).like(pattern, escape="\\"),
        ]
        if admin and not mine:
            fields.append(func.lower(LostItem.identifying_details).like(pattern, escape="\\"))
            people = select(User.id).where(
                or_(
                    func.lower(User.email).like(pattern, escape="\\"),
                    func.lower(func.coalesce(User.first_name, "")).like(pattern, escape="\\"),
                    func.lower(func.coalesce(User.last_name, "")).like(pattern, escape="\\"),
                )
            )
            fields.append(LostItem.user_id.in_(people))
        text_match = or_(*fields)
        if not admin:
            # Other people's reports (and anonymous catalog searches) match on the masked text only (nothing for
            # ID/wallet/document reports), so partial queries cannot recover what the response hides. Same rule
            # as the found-item catalog. Owners still match their own full text.
            masked_match = LostItem.search_text.like(pattern, escape="\\")
            text_match = (
                or_(and_(LostItem.user_id == viewer.id, text_match), masked_match)
                if viewer is not None
                else masked_match
            )
        stmt = stmt.where(or_(text_match, LostItem.category.like(pattern, escape="\\")))
    if category:
        stmt = stmt.where(LostItem.category == normalize_category(category))
    if date_from is not None:
        stmt = stmt.where(LostItem.date_lost >= date_from)
    if date_to is not None:
        stmt = stmt.where(LostItem.date_lost <= date_to)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = list(db.scalars(stmt.order_by(LostItem.created_at.desc(), LostItem.id).offset((page - 1) * page_size).limit(page_size)))
    return rows, total


# ---- owner actions ---------------------------------------------------------------------------------------------

def _check_may_submit(db: Session, user: User, data: dict) -> None:
    active = db.scalar(
        select(func.count()).select_from(LostItem).where(
            LostItem.user_id == user.id, LostItem.status.in_(list(ACTIVE_LOST_ITEM_STATUSES)), LostItem.deleted_at.is_(None)
        )
    )
    if active >= settings.MAX_ACTIVE_LOST_ITEMS_PER_USER:
        raise api_error(429, "You have too many active lost-item reports. Close one you no longer need before adding another.")
    refuse_duplicate(db, LostItem, LostItem.user_id == user.id, LostItem.status.in_(list(ACTIVE_LOST_ITEM_STATUSES)), fields=data)


def create(db: Session, user: User, fields: LostItemFields, image: storage.ValidatedImage | None) -> LostItem:
    """Checked before the upload and again under the account lock, like `reports.create`."""
    data = fields.model_dump()
    data["category"] = normalize_category(data["category"])
    _check_may_submit(db, user, data)
    report = LostItem(id=uuid.uuid4(), user_id=user.id, status=LostItemStatus.OPEN, **data)
    with photos.storage_compensation() as uploaded:
        if image is not None:
            _attach_photo(report, image, photos.upload(db, "lost-items", report.id, image, uploaded))
        user = lock_account(db, user.id)
        _check_may_submit(db, user, data)
        db.add(report)
        db.commit()
    audit.record("lost_item_created", user.id, "lost_item", report.id)
    return report


def _attach_photo(report: LostItem, image: storage.ValidatedImage, key: str) -> None:
    report.photo_object_key, report.photo_mime_type, report.photo_size_bytes = key, image.mime_type, image.size


def update(db: Session, viewer: User, report_id: uuid.UUID, body: LostItemUpdate) -> LostItem:
    report = _owner_only(db, viewer, report_id)
    _require_open(report, "edited")
    for name in body.model_fields_set:
        value = getattr(body, name)
        setattr(report, name, normalize_category(value) if name == "category" else value)
    db.commit()
    return report


def close_own(db: Session, viewer: User, report_id: uuid.UUID) -> LostItem:
    report = _owner_only(db, viewer, report_id)
    _require_not_final(report)
    _finish(report, LostItemStatus.CLOSED, viewer)
    db.commit()
    audit.record("lost_item_closed", viewer.id, "lost_item", report.id, by="owner")
    return report


def replace_photo(db: Session, viewer: User, report_id: uuid.UUID, image: storage.ValidatedImage) -> LostItem:
    _require_open(_owner_only(db, viewer, report_id), "given a new photo")
    with photos.storage_compensation() as uploaded:
        key = photos.upload(db, "lost-items", report_id, image, uploaded)
        report = _owner_only(db, viewer, report_id)
        _require_open(report, "given a new photo")
        old_key = report.photo_object_key
        _attach_photo(report, image, key)
        db.commit()
    if old_key:
        storage.delete_object(old_key)  # after the commit: a failed commit must not leave a row pointing at a deleted object
    return report


def remove_photo(db: Session, viewer: User, report_id: uuid.UUID) -> LostItem:
    report = _owner_only(db, viewer, report_id)
    _require_open(report, "changed")
    key = report.photo_object_key
    if key is None:
        raise not_found("lost_item_photo", report_id)
    report.photo_object_key = report.photo_mime_type = report.photo_size_bytes = None
    db.commit()
    storage.delete_object(key)
    return report


def _finish(report: LostItem, status: LostItemStatus, actor: User, note: str | None = None) -> None:
    now = utcnow()
    report.status = status
    report.status_changed_by_user_id = actor.id
    report.status_changed_at = now
    if status == LostItemStatus.RECOVERED:
        report.recovered_at = now
    if status == LostItemStatus.CLOSED:
        report.closed_at = now
    if note is not None:
        report.status_note = note


# ---- administrator actions -------------------------------------------------------------------------------------

def _eligible_found_item(db: Session, report: LostItem, item_id: uuid.UUID) -> Item:
    """A potential match must be a listed (active) found item that someone else reported. It is never claimed,
    reserved or changed by being pointed at. The row is locked until the pointer is saved, so an item that is being
    claimed or archived at this moment is seen with its new status."""
    item = lock_row(db, select(Item).where(Item.id == item_id).with_for_update(read=True).execution_options(populate_existing=True))
    if item is None or item.deleted_at is not None or item.item_status != ItemStatus.ACTIVE:
        raise unprocessable("matched_item_id must be an active found item.")
    if item.reported_by_user_id == report.user_id:
        raise unprocessable("A found item reported by the same student cannot be a match for their lost report.")
    return item


def _refuse_second_recovery(db: Session, report: LostItem) -> None:
    """A found item can be handed back once, so only one report can be recovered with it. The item row lock makes
    simultaneous recoveries of two reports run one after another; `uq_lost_item_recovered_match` backs it up."""
    if report.matched_item_id is None:
        return
    lock_row(db, select(Item.id).where(Item.id == report.matched_item_id).with_for_update())
    other = db.scalar(
        select(LostItem.id).where(
            LostItem.matched_item_id == report.matched_item_id, LostItem.status == LostItemStatus.RECOVERED, LostItem.id != report.id
        ).limit(1)
    )
    if other is not None:
        db.rollback()
        raise api_error(
            409,
            "The matched found item was already recovered for another lost report. Reopen this report and choose another match, or close it.",
            reason="match_already_recovered",
            resource="lost_item",
            resource_id=str(other),
        )


def set_status(db: Session, admin: User, report_id: uuid.UUID, body: LostItemStatusUpdate) -> tuple[LostItem, list]:
    report = _load(db, report_id, lock=True)
    _forbid_own_report(admin, report, "lost_item_status")
    _require_not_final(report)
    target = body.status
    if target == report.status:
        raise conflict(f"This report is already {report.status}.")
    if target not in _ADMIN_TRANSITIONS[LostItemStatus(report.status)]:
        raise conflict(f"A report cannot move from {report.status} to {target}.")

    if target == LostItemStatus.POTENTIAL_MATCH:
        if body.matched_item_id is None:
            raise unprocessable("Choose the found item that might match.")
        report.matched_item_id = _eligible_found_item(db, report, body.matched_item_id).id
    elif body.matched_item_id is not None:
        raise unprocessable("matched_item_id can only be set when marking a potential match.")
    elif target == LostItemStatus.OPEN:
        report.matched_item_id = None  # the match did not hold up
    if target == LostItemStatus.RECOVERED and not body.note:
        raise unprocessable("Record how ownership was verified before marking a report as recovered.")
    if target == LostItemStatus.RECOVERED:
        _refuse_second_recovery(db, report)

    _finish(report, target, admin, body.note)
    db.commit()
    audit.record("lost_item_status_changed", admin.id, "lost_item", report.id, status=target, matched_item_id=report.matched_item_id)

    emails = []
    owner = db.get(User, report.user_id)
    if owner is not None and owner.is_active and owner.deleted_at is None:
        if target == LostItemStatus.POTENTIAL_MATCH:
            emails.append(notifications.lost_item_potential_match(owner.email, privacy.report_display_title(report)))
        elif target == LostItemStatus.RECOVERED:
            emails.append(notifications.lost_item_recovered(owner.email, privacy.report_display_title(report)))
    return report, emails


# ---- messages --------------------------------------------------------------------------------------------------

def _message_response(message: LostItemMessage, sender: User | None) -> LostItemMessageResponse:
    return LostItemMessageResponse(
        id=message.id,
        lost_item_id=message.lost_item_id,
        sender_user_id=message.sender_user_id,
        sender_role=sender.role if sender else "unknown",
        content=message.content,
        created_at=message.created_at,
    )


def list_messages(db: Session, viewer: User, report_id: uuid.UUID, window: MessageWindow = MessageWindow()) -> list[LostItemMessageResponse]:
    report = _owner_or_admin(db, viewer, report_id)
    rows = message_window(db, LostItemMessage, LostItemMessage.lost_item_id == report.id, window)
    senders = users_by_id(db, (m.sender_user_id for m in rows))
    return [_message_response(m, senders.get(m.sender_user_id)) for m in rows]


def post_message(db: Session, viewer: User, report_id: uuid.UUID, body: MessageCreate) -> tuple[LostItemMessageResponse, list]:
    """Owner or administrator only. Only an administrator's message notifies the student, and the text is never put
    in the email."""
    report = _owner_or_admin(db, viewer, report_id, lock=True)
    if is_admin(viewer):
        _forbid_own_report(viewer, report, "lost_item_message")
    if report.status in FINAL_LOST_ITEM_STATUSES:
        raise conflict(f"This report is {report.status}; its message thread is closed.")
    message = LostItemMessage(lost_item_id=report.id, sender_user_id=viewer.id, content=body.content)
    db.add(message)
    db.commit()
    emails = []
    if is_admin(viewer):
        owner = db.get(User, report.user_id)
        if owner is not None and owner.is_active and owner.deleted_at is None:
            emails.append(notifications.lost_item_message_received(owner.email, privacy.report_display_title(report)))
    return _message_response(message, viewer), emails


# ---- account deletion ------------------------------------------------------------------------------------------

def withdraw_for_deleted_user(db: Session, user: User) -> list[str]:
    """Account deletion: hide the user's lost reports, drop their private text and photos. Returns the storage keys to
    delete after the caller commits. Messages stay (staff history); they point at the anonymised account."""
    keys = []
    for report in db.scalars(select(LostItem).where(LostItem.user_id == user.id, LostItem.deleted_at.is_(None)).order_by(LostItem.id).with_for_update().execution_options(populate_existing=True)):
        if report.status in ACTIVE_LOST_ITEM_STATUSES:
            _finish(report, LostItemStatus.CLOSED, user)
        report.deleted_at = utcnow()
        report.identifying_details = None
        if report.photo_object_key:
            keys.append(report.photo_object_key)
            report.photo_object_key = report.photo_mime_type = report.photo_size_bytes = None
    return keys
