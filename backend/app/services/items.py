"""Catalog items, search and item lifecycle (implementation-plan.md Phases 7-8)."""

import uuid
from datetime import date

from sqlalchemy import Select, and_, case, func, or_, select
from sqlalchemy.orm import Session

from app.core import audit
from app.models.claim import ACTIVE_CLAIM_STATUSES, Claim
from app.models.claim_status_history import ClaimStatusHistory
from app.models.enums import ClaimStatus, ItemStatus
from app.models.item import Item, is_sensitive_category
from app.models.item_photo import ItemPhoto
from app.models.user import User
from app.schemas.common import Page
from app.schemas.item import ItemAdminDetail, ItemAdminSummary, ItemCreate, ItemDetail, ItemStatusUpdate, ItemSummary, ItemUpdate
from app.core.errors import api_error
from app.services import authz, email as notifications, handover, photos, privacy, storage, student_ids
from app.services.common import escape_like, is_admin, lock_row, not_found, unprocessable, users_by_id, utcnow

_MANUAL_TRANSITIONS = {
    ItemStatus.ACTIVE: {ItemStatus.ARCHIVED},

    ItemStatus.CLAIMED: {ItemStatus.RESOLVED, ItemStatus.ACTIVE},
}

_SORTS = {
    "-updated_at": (Item.updated_at.desc(),),
    "updated_at": (Item.updated_at.asc(),),
    "-created_at": (Item.created_at.desc(),),
    "created_at": (Item.created_at.asc(),),
    "title": (func.lower(Item.title).asc(),),
}


def _pending_counts(db: Session, item_ids: list[uuid.UUID]) -> dict[uuid.UUID, int]:
    if not item_ids:
        return {}
    rows = db.execute(
        select(Claim.item_id, func.count())
        .where(Claim.item_id.in_(item_ids), Claim.claim_status == ClaimStatus.PENDING_REVIEW, Claim.deleted_at.is_(None))
        .group_by(Claim.item_id)
    )
    return dict(rows.all())


def _summary_data(item: Item, model, viewer: User | None = None) -> dict:
    data = {c: getattr(item, c) for c in model.model_fields if hasattr(item, c)}
    if not is_admin(viewer):
        data.update({k: v for k, v in privacy.public_item_text(item).items() if k in data})
        if "is_own_report" in model.model_fields:
            # A flag only: the reporter's id is never sent. Anonymous visitors own no reports.
            data["is_own_report"] = viewer is not None and item.reported_by_user_id == viewer.id
    return data


def photos_hidden_for(viewer: User | None, item: Item) -> bool:
    """Students and anonymous visitors never receive photos of sensitive items (privacy shield). Administrators do."""
    return item.is_sensitive and not is_admin(viewer)


def to_detail(db: Session, item: Item, viewer: User | None):
    primary = None if photos_hidden_for(viewer, item) else photos.primary_photos(db, [item.id]).get(item.id)
    if is_admin(viewer):
        data = _summary_data(item, ItemAdminDetail, viewer)
        data["pending_claim_count"] = _pending_counts(db, [item.id]).get(item.id, 0)
        return ItemAdminDetail.model_validate({**data, "primary_photo": primary})
    return ItemDetail.model_validate({**_summary_data(item, ItemDetail, viewer), "primary_photo": primary})


def visible_item(db: Session, viewer: User | None, item_id: uuid.UUID, *, lock: bool = False) -> Item:
    """Students only see active items; anything else is a 404 so hidden items look missing."""
    stmt = select(Item).where(Item.id == item_id, Item.deleted_at.is_(None))
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    item = lock_row(db, stmt) if lock else db.scalar(stmt)
    if item is None or (not is_admin(viewer) and item.item_status != ItemStatus.ACTIVE):
        raise not_found("item", item_id)
    return item


def search(
    db: Session,
    viewer: User | None,
    *,
    keyword: str | None,
    category: str | None,
    location: str | None,
    item_status: ItemStatus | None,
    has_pending_claims: bool | None,
    sort: str,
    page: int,
    page_size: int,
    found_from: date | None = None,
    found_to: date | None = None,
) -> Page:
    stmt: Select = select(Item).where(Item.deleted_at.is_(None))
    admin = is_admin(viewer)
    if admin:
        if item_status is not None:
            stmt = stmt.where(Item.item_status == item_status)
        if has_pending_claims is not None:
            pending = (
                select(Claim.id)
                .where(Claim.item_id == Item.id, Claim.claim_status == ClaimStatus.PENDING_REVIEW, Claim.deleted_at.is_(None))
                .exists()
            )
            stmt = stmt.where(pending if has_pending_claims else ~pending)
    else:
        stmt = stmt.where(Item.item_status == ItemStatus.ACTIVE)
    if keyword:
        pattern = f"%{escape_like(keyword.lower())}%"
        if admin:
            text_match = or_(
                func.lower(Item.title).like(pattern, escape="\\"),
                func.lower(func.coalesce(Item.description, "")).like(pattern, escape="\\"),
                func.lower(func.coalesce(Item.location_found_or_lost, "")).like(pattern, escape="\\"),
            )
        else:
            # Students match the masked text they are shown. Matching the stored text would let partial queries
            # recover a phone number or e-mail address digit by digit. NULL (no match) for sensitive items.
            text_match = Item.search_text.like(pattern, escape="\\")
        stmt = stmt.where(or_(text_match, func.lower(Item.category).like(pattern, escape="\\")))
    if category:
        stmt = stmt.where(Item.category == category.lower())
    if location:
        pattern = f"%{escape_like(location.lower())}%"
        location_match = func.lower(func.coalesce(Item.location_found_or_lost, "")).like(pattern, escape="\\")
        if not admin:
            # Same rule as `keyword`: only text the student can read may match. The excluded rows are also left
            # out of `total`, so counts reveal nothing.
            location_match = and_(Item.search_text.like(pattern, escape="\\"), location_match)
        stmt = stmt.where(location_match)
    if found_from is not None:
        stmt = stmt.where(Item.found_date >= found_from)
    if found_to is not None:
        stmt = stmt.where(Item.found_date <= found_to)

    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    order = _SORTS[sort]
    if sort == "title" and not admin:
        # Ordering by the raw title would leak masked digits. `search_text` starts with the masked title.
        order = (case((Item.is_sensitive.is_(True), func.lower(Item.category)), else_=Item.search_text).asc(),)
    rows = list(db.scalars(stmt.order_by(*order, Item.id).offset((page - 1) * page_size).limit(page_size)))
    ids = [i.id for i in rows]
    primary = photos.primary_photos(db, [i.id for i in rows if not photos_hidden_for(viewer, i)])
    if admin:
        counts = _pending_counts(db, ids)
        items = [
            ItemAdminSummary.model_validate({**_summary_data(i, ItemAdminSummary, viewer), "primary_photo": primary.get(i.id), "pending_claim_count": counts.get(i.id, 0)})
            for i in rows
        ]
    else:
        items = [ItemSummary.model_validate({**_summary_data(i, ItemSummary, viewer), "primary_photo": primary.get(i.id)}) for i in rows]
    return Page(items=items, page=page, page_size=page_size, total=total)


def create(db: Session, admin: User, body: ItemCreate) -> Item:
    item = Item(
        reported_by_user_id=admin.id,
        item_status=ItemStatus.ACTIVE,
        is_sensitive=is_sensitive_category(body.category),
        **body.model_dump(),
    )
    db.add(item)
    db.commit()
    audit.record("item_created", admin.id, "item", item.id, sensitive=item.is_sensitive)
    return item


def update(db: Session, admin: User, item_id: uuid.UUID, body: ItemUpdate) -> Item:
    item = visible_item(db, admin, item_id, lock=True)
    for name in body.model_fields_set:
        setattr(item, name, getattr(body, name))
    if "category" in body.model_fields_set:
        item.is_sensitive = is_sensitive_category(item.category)
    db.commit()
    audit.record("item_updated", admin.id, "item", item.id, fields=",".join(sorted(body.model_fields_set)))
    return item


def change_status(db: Session, admin: User, item_id: uuid.UUID, body: ItemStatusUpdate) -> tuple[Item, list]:
    """Manual lifecycle step under the item row lock (same lock as claim review).
    claimed -> resolved: MANUAL handover, the fallback when the QR code cannot be used (the QR path is
    `handover.confirm`). It needs `id_verified` and a reason; both are recorded. The approved claim becomes `closed`.
    claimed -> active: approval revoked; the approved claim becomes `rejected` and the item can
    be claimed again. Claims rejected earlier as competing stay rejected: those students must
    submit a new claim.
    active -> archived: retention ended; pending claims are rejected."""
    item = visible_item(db, admin, item_id, lock=True)
    target = body.item_status
    if target not in _MANUAL_TRANSITIONS.get(ItemStatus(item.item_status), set()):
        hint = " Items become claimed by approving a claim." if target == ItemStatus.CLAIMED else ""
        raise unprocessable(f"An item cannot move from {item.item_status} to {target}.{hint}")

    if target == ItemStatus.RESOLVED:
        if not body.id_verified:
            audit.record("handover_confirm_refused", admin.id, "item", item.id, outcome="id_not_verified", via="manual")
            raise api_error(422, "Confirm that you checked the student's physical ID before handing over the item.", reason="id_not_verified")
        if not body.note:
            audit.record("handover_confirm_refused", admin.id, "item", item.id, outcome="reason_required", via="manual")
            raise api_error(422, "Give the reason for a manual handover (for example, the QR code could not be scanned).", reason="reason_required")

    now = utcnow()
    emails = []
    if target == ItemStatus.RESOLVED:
        affected = (ClaimStatus.APPROVED,)
        new_claim_status, default_note = ClaimStatus.CLOSED, "Item handed over"
    elif target == ItemStatus.ACTIVE:
        affected = (ClaimStatus.APPROVED,)
        new_claim_status, default_note = ClaimStatus.REJECTED, "Approval revoked"
    else:
        affected = (ClaimStatus.PENDING_REVIEW,)
        new_claim_status, default_note = ClaimStatus.REJECTED, "Item archived"
    claims = list(
        db.scalars(
            select(Claim).where(Claim.item_id == item.id, Claim.claim_status.in_(affected)).with_for_update()
        )
    )
    for claim in claims:  # nothing has been changed yet; refuse before touching any of them
        authz.forbid_own_claim(admin, claim, action="item_status_change")
    for claim in claims:
        history_note = f"Manual handover (student ID verified): {body.note}" if target == ItemStatus.RESOLVED else body.note or default_note
        db.add(
            ClaimStatusHistory(
                claim_id=claim.id,
                previous_status=claim.claim_status,
                new_status=new_claim_status,
                changed_by_user_id=admin.id,
                note=history_note,
            )
        )
        if target in (ItemStatus.RESOLVED, ItemStatus.ACTIVE):  # the claim leaves `approved`: its QR code must stop working
            handover.revoke_open(db, claim.id, admin, now, reason="manual_handover" if target == ItemStatus.RESOLVED else "approval_revoked")
        claim.claim_status = new_claim_status
        claim.resolved_at = now
        if new_claim_status == ClaimStatus.REJECTED:
            claim.reviewed_at, claim.reviewed_by_user_id, claim.review_note = now, admin.id, body.note or default_note

    previous = item.item_status
    item.item_status = target
    if target == ItemStatus.ACTIVE:
        item.resolved_at = item.resolved_by_user_id = None
    else:
        item.resolved_at = now
        item.resolved_by_user_id = admin.id
    db.commit()
    audit.record(
        "item_status_changed", admin.id, "item", item.id,
        previous=previous, new=target, claims_updated=len(claims),
    )
    if target == ItemStatus.RESOLVED:
        for claim in claims:
            audit.record("handover_confirmed", admin.id, "claim", claim.id, item_id=item.id, via="manual", id_verified=True, at=now.isoformat())

    claimants = users_by_id(db, (c.claimant_user_id for c in claims))
    if target == ItemStatus.RESOLVED:
        for claimant in claimants.values():
            student_ids.verified_at_handover(db, admin.id, claimant.id, claimant.student_id)
    build = {
        ItemStatus.ARCHIVED: notifications.claim_rejected,
        ItemStatus.RESOLVED: notifications.handover_confirmed,
        ItemStatus.ACTIVE: notifications.approval_revoked,
    }[target]
    emails = [build(claimants[c.claimant_user_id].email, privacy.display_title(item)) for c in claims if c.claimant_user_id in claimants]
    return item, emails


def delete_item(db: Session, admin: User, item_id: uuid.UUID) -> None:
    """Remove an item from the system (soft delete: `deleted_at` is set, the row stays).

    The item disappears from every list and lookup, for staff and students. Its claims, messages, status history and
    handover records are kept, so the audit trail stays complete. Refused while a claim is pending or approved: those
    students are still waiting, so staff must reject the claims, release or complete the handover first. The photos are
    removed from storage, because a deleted item has no use for them and they may show personal belongings."""
    item = visible_item(db, admin, item_id, lock=True)
    open_claims = db.scalar(
        select(func.count()).select_from(Claim).where(
            Claim.item_id == item.id, Claim.claim_status.in_(ACTIVE_CLAIM_STATUSES), Claim.deleted_at.is_(None)
        )
    )
    if open_claims:
        audit.record("item_delete_refused", admin.id, "item", item.id, outcome="open_claims", open_claims=open_claims)
        raise api_error(
            409,
            f"This item has {open_claims} open claim{'s' if open_claims != 1 else ''}. Reject the pending claims, or finish or "
            "release the approved one, before deleting it. To keep the record but hide it, archive it instead.",
            reason="open_claims",
            open_claims=open_claims,
        )
    photos_to_remove = list(db.scalars(select(ItemPhoto).where(ItemPhoto.item_id == item.id)))
    keys = [p.s3_object_key for p in photos_to_remove]
    for photo in photos_to_remove:
        db.delete(photo)
    item.deleted_at = utcnow()
    db.commit()
    audit.record("item_deleted", admin.id, "item", item.id, status=item.item_status, photos_removed=len(keys))
    for key in keys:  # after the commit, so a failed commit never leaves rows pointing at deleted files
        storage.delete_object(key)


def add_photo(db: Session, admin: User, item_id: uuid.UUID, image: storage.ValidatedImage, make_primary: bool | None) -> ItemPhoto:
    visible_item(db, admin, item_id)
    photos.refuse_if_full(db, item_id=item_id)
    with photos.storage_compensation() as uploaded:
        key = photos.upload(db, "items", item_id, image, uploaded)
        item = visible_item(db, admin, item_id, lock=True)
        photo = photos.add_photo(db, image, key, item=item, make_primary=make_primary)
        db.commit()
    audit.record("item_photo_added", admin.id, "item", item_id, photo_id=photo.id)
    return photo


def get_photo(db: Session, viewer: User | None, item_id: uuid.UUID, photo_id: uuid.UUID, *, lock: bool = False) -> ItemPhoto:
    item = visible_item(db, viewer, item_id, lock=lock)
    photo = db.scalar(select(ItemPhoto).where(ItemPhoto.id == photo_id, ItemPhoto.item_id == item.id))
    if photo is None or photos_hidden_for(viewer, item):
        raise not_found("item_photo", photo_id)
    return photo


def set_primary(db: Session, admin: User, item_id: uuid.UUID, photo_id: uuid.UUID) -> ItemPhoto:
    photo = get_photo(db, admin, item_id, photo_id, lock=True)
    if not photo.is_primary:
        db.query(ItemPhoto).filter(ItemPhoto.item_id == item_id, ItemPhoto.is_primary).update({"is_primary": False})
        db.flush()
        photo.is_primary = True
        db.commit()
        audit.record("item_photo_primary_changed", admin.id, "item", item_id, photo_id=photo.id)
    return photo


def delete_photo(db: Session, admin: User, item_id: uuid.UUID, photo_id: uuid.UUID) -> None:
    photo = get_photo(db, admin, item_id, photo_id, lock=True)
    key, was_primary = photo.s3_object_key, photo.is_primary
    db.delete(photo)
    db.flush()
    if was_primary:
        successor = db.scalar(select(ItemPhoto).where(ItemPhoto.item_id == item_id).order_by(ItemPhoto.uploaded_at, ItemPhoto.id).limit(1))
        if successor is not None:
            successor.is_primary = True
    db.commit()
    audit.record("item_photo_deleted", admin.id, "item", item_id, photo_id=photo_id)
    storage.delete_object(key)
