"""Claim submission, review and audit history (implementation-plan.md Phase 9).

Locking: every claim state change locks the item row first (`SELECT ... FOR UPDATE`), then
the claim rows. A submission locks the student's own account row before that. One lock order everywhere means approval, withdrawal, new claims and item
status changes on the same item run one after another, never interleaved.
"""

import uuid

from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import audit
from app.core.config import settings
from app.core.errors import api_error
from app.models.claim import ACTIVE_CLAIM_STATUSES, Claim
from app.models.claim_status_history import ClaimStatusHistory
from app.models.enums import ClaimStatus, ItemStatus, ReviewDecision
from app.models.item import Item
from app.models.user import User
from app.schemas.claim import (
    ClaimAdminResponse,
    ClaimCreate,
    ClaimItemSummary,
    ClaimPublicResponse,
    ClaimReview,
    ClaimStatusHistoryAdminResponse,
    ClaimStatusHistoryPublicResponse,
)
from app.schemas.common import Page
from app.services import email as notifications
from app.services import authz, privacy, qr
from app.services.common import conflict, forbidden, is_admin, lock_account, lock_row, not_found, user_summary, users_by_id, utcnow

COMPETING_CLAIM_NOTE = "Competing claim approved"
OWN_FOUND_ITEM_MESSAGE = "You reported this found item, so you cannot claim it. Staff will return it to its owner."
_PICKUP_STATUSES = {ClaimStatus.APPROVED, ClaimStatus.CLOSED}



def item_summary(item: Item, viewer: User) -> ClaimItemSummary:
    """The item inside a claim response. Students get the same masked text as the catalog."""
    summary = ClaimItemSummary.model_validate(item)
    if is_admin(viewer):
        return summary
    text = privacy.public_item_text(item)
    return summary.model_copy(update={"title": text["title"], "location_found_or_lost": text["location_found_or_lost"]})


def to_response(claim: Claim, viewer: User, item: Item | None, claimant: User | None = None):
    data = {c: getattr(claim, c) for c in ClaimPublicResponse.model_fields if c != "item"}
    data["item"] = item_summary(item, viewer) if item else None
    if not is_admin(viewer):
        return ClaimPublicResponse.model_validate(data)
    data["reviewed_by_user_id"] = claim.reviewed_by_user_id
    data["review_note"] = claim.review_note
    data["claimant"] = user_summary(claimant)
    data["pickup_reference"] = qr.pickup_reference(claim.id) if claim.claim_status in _PICKUP_STATUSES else None
    return ClaimAdminResponse.model_validate(data)


def to_responses(db: Session, claims: list[Claim], viewer: User) -> list:
    items = {i.id: i for i in db.scalars(select(Item).where(Item.id.in_({c.item_id for c in claims})))} if claims else {}
    claimants = users_by_id(db, (c.claimant_user_id for c in claims)) if is_admin(viewer) else {}
    return [to_response(c, viewer, items.get(c.item_id), claimants.get(c.claimant_user_id)) for c in claims]


def history_response(rows: list[ClaimStatusHistory], viewer: User) -> list:
    model = ClaimStatusHistoryAdminResponse if is_admin(viewer) else ClaimStatusHistoryPublicResponse
    return [model.model_validate(r) for r in rows]



def _record(db: Session, claim: Claim, new_status: ClaimStatus, actor: User, note: str | None = None) -> None:
    db.add(
        ClaimStatusHistory(
            claim_id=claim.id,
            previous_status=claim.claim_status if claim.claim_status != new_status else None,
            new_status=new_status,
            changed_by_user_id=actor.id,
            note=note,
        )
    )
    claim.claim_status = new_status


def _load(db: Session, claim_id: uuid.UUID, *, lock: bool = False) -> Claim:
    stmt = select(Claim).where(Claim.id == claim_id, Claim.deleted_at.is_(None))
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    claim = db.scalar(stmt)
    if claim is None:
        raise not_found("claim", claim_id)
    return claim


def get_for(db: Session, viewer: User, claim_id: uuid.UUID) -> Claim:
    """Claimant or administrator only (BOLA/IDOR, security-design.md §6.5)."""
    claim = _load(db, claim_id)
    if not is_admin(viewer) and claim.claimant_user_id != viewer.id:
        raise forbidden("claim", claim_id)
    return claim


def _lock_item(db: Session, item_id: uuid.UUID) -> Item:
    item = lock_row(db, select(Item).where(Item.id == item_id).with_for_update().execution_options(populate_existing=True))
    if item is None:
        raise not_found("item", item_id)
    return item



def create(db: Session, student: User, body: ClaimCreate) -> tuple[Claim, Item, list]:
    student = lock_account(db, student.id)  # parallel claims of one student are counted one after another
    item = lock_row(
        db,
        select(Item).where(Item.id == body.item_id, Item.deleted_at.is_(None)).with_for_update().execution_options(populate_existing=True),
    )
    if item is None or item.item_status != ItemStatus.ACTIVE:
        raise not_found("item", body.item_id)
    if item.reported_by_user_id == student.id:
        raise api_error(403, OWN_FOUND_ITEM_MESSAGE, reason="own_found_item", resource="item", resource_id=str(item.id))
    existing = db.scalar(
        select(Claim.id).where(
            Claim.item_id == item.id,
            Claim.claimant_user_id == student.id,
            Claim.claim_status.in_(ACTIVE_CLAIM_STATUSES),
            Claim.deleted_at.is_(None),
        )
    )
    if existing:
        raise conflict("You already have an active claim on this item.")
    open_claims = db.scalar(
        select(func.count()).select_from(Claim).where(
            Claim.claimant_user_id == student.id, Claim.claim_status == ClaimStatus.PENDING_REVIEW, Claim.deleted_at.is_(None)
        )
    )
    if open_claims >= settings.MAX_ACTIVE_CLAIMS_PER_USER:
        raise api_error(429, f"You have {open_claims} claims waiting for review. Wait for a decision or withdraw one first.")
    claim = Claim(item_id=item.id, claimant_user_id=student.id, claim_message=body.claim_message)
    db.add(claim)
    db.flush()
    db.add(ClaimStatusHistory(claim_id=claim.id, previous_status=None, new_status=ClaimStatus.PENDING_REVIEW, changed_by_user_id=student.id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise conflict("You already have an active claim on this item.") from None
    return claim, item, [notifications.claim_submitted(student.email, privacy.display_title(item))]


def list_for_user(db: Session, user: User, *, claim_status: ClaimStatus | None, page: int, page_size: int) -> Page:
    stmt = select(Claim).where(Claim.claimant_user_id == user.id, Claim.deleted_at.is_(None))
    if claim_status is not None:
        stmt = stmt.where(Claim.claim_status == claim_status)
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = list(db.scalars(stmt.order_by(Claim.submitted_at.desc(), Claim.id).offset((page - 1) * page_size).limit(page_size)))
    return Page(items=to_responses(db, rows, user), page=page, page_size=page_size, total=total)


def list_for_item(db: Session, admin: User, item_id: uuid.UUID, *, limit: int = 200, offset: int = 0) -> list:
    """Claims that need a decision first, then the approved one, then the rest; oldest first within each group."""
    if db.scalar(select(Item.id).where(Item.id == item_id, Item.deleted_at.is_(None))) is None:
        raise not_found("item", item_id)
    rows = list(
        db.scalars(
            select(Claim)
            .where(Claim.item_id == item_id, Claim.deleted_at.is_(None))
            .order_by(
                case((Claim.claim_status == ClaimStatus.PENDING_REVIEW, 0), (Claim.claim_status == ClaimStatus.APPROVED, 1), else_=2),
                Claim.submitted_at,
                Claim.id,
            )
            .offset(offset)
            .limit(limit)
        )
    )
    return to_responses(db, rows, admin)


def withdraw(db: Session, student: User, claim_id: uuid.UUID) -> Claim:
    claim = _load(db, claim_id)
    if claim.claimant_user_id != student.id:
        raise forbidden("claim", claim_id)
    _lock_item(db, claim.item_id)
    claim = _load(db, claim_id, lock=True)
    if claim.claim_status != ClaimStatus.PENDING_REVIEW:
        raise conflict(f"Only pending claims can be withdrawn (this one is {claim.claim_status}).")
    _record(db, claim, ClaimStatus.WITHDRAWN, student)
    claim.resolved_at = utcnow()
    db.commit()
    return claim


def withdraw_pending_for_user(db: Session, claimant: User, actor: User, note: str) -> int:
    """Withdraw every pending claim of `claimant` (account deactivation or deletion). Does not
    commit. The caller holds the claimant's account lock, so no new claim can appear. Takes each item lock (in id
    order) before its claim lock, like every other claim change."""
    ids = list(
        db.scalars(
            select(Claim.id).where(
                Claim.claimant_user_id == claimant.id, Claim.claim_status == ClaimStatus.PENDING_REVIEW, Claim.deleted_at.is_(None)
            ).order_by(Claim.item_id)
        )
    )
    withdrawn = 0
    for claim_id in ids:
        _lock_item(db, _load(db, claim_id).item_id)
        claim = _load(db, claim_id, lock=True)
        if claim.claim_status == ClaimStatus.PENDING_REVIEW:
            _record(db, claim, ClaimStatus.WITHDRAWN, actor, note)
            claim.resolved_at = utcnow()
            withdrawn += 1
    return withdrawn


def review(db: Session, admin: User, claim_id: uuid.UUID, body: ClaimReview) -> tuple[Claim, Item, list[Claim], list]:
    """Approve or reject in one transaction under the item row lock (database-design.md §8.4).

    Approval: claim -> approved, item -> claimed, every other pending claim -> rejected with
    COMPETING_CLAIM_NOTE, one history row per changed claim. A second administrator blocked on
    the lock sees the committed result afterwards and gets 409."""
    claim = _load(db, claim_id)
    authz.forbid_staff_conflict(db, admin, claim, action="claim_review")  # own claim, or any claim on an item the admin has claimed
    item_id = claim.item_id
    item = _lock_item(db, item_id)
    claim = _load(db, claim_id, lock=True)
    if claim.claim_status != ClaimStatus.PENDING_REVIEW:
        raise conflict(f"This claim was already reviewed ({claim.claim_status}).")

    now = utcnow()
    competing: list[Claim] = []

    if body.decision == ReviewDecision.APPROVED:
        if item.item_status != ItemStatus.ACTIVE:
            raise conflict(f"This item is no longer available ({item.item_status}); another claim may have been approved.")
        competing = list(
            db.scalars(
                select(Claim)
                .where(Claim.item_id == item.id, Claim.id != claim.id, Claim.claim_status == ClaimStatus.PENDING_REVIEW)
                .with_for_update()
            )
        )
        _record(db, claim, ClaimStatus.APPROVED, admin, body.review_note)
        claim.resolved_at = now
        item.item_status = ItemStatus.CLAIMED
        for other in competing:
            _record(db, other, ClaimStatus.REJECTED, admin, COMPETING_CLAIM_NOTE)
            other.reviewed_by_user_id, other.reviewed_at, other.review_note = admin.id, now, COMPETING_CLAIM_NOTE
            other.resolved_at = now
    else:
        _record(db, claim, ClaimStatus.REJECTED, admin, body.review_note)
        claim.resolved_at = now
    claim.reviewed_by_user_id, claim.reviewed_at, claim.review_note = admin.id, now, body.review_note
    db.commit()
    audit.record(
        "claim_reviewed", admin.id, "claim", claim.id,
        decision=body.decision, item_id=item.id, auto_rejected=len(competing),
    )

    people = users_by_id(db, [claim.claimant_user_id, *(c.claimant_user_id for c in competing)])
    title = privacy.display_title(item)  # recipients are claimants: never the raw sensitive title
    if body.decision == ReviewDecision.APPROVED:
        emails = [notifications.claim_approved(people[claim.claimant_user_id].email, title)]
    else:
        emails = [notifications.claim_rejected(people[claim.claimant_user_id].email, title)]
    emails += [notifications.claim_rejected(people[c.claimant_user_id].email, title) for c in competing]
    return claim, item, competing, emails


def history(db: Session, viewer: User, claim_id: uuid.UUID) -> list:
    claim = get_for(db, viewer, claim_id)
    rows = list(
        db.scalars(
            select(ClaimStatusHistory)
            .where(ClaimStatusHistory.claim_id == claim.id)
            .order_by(ClaimStatusHistory.changed_at, ClaimStatusHistory.id)
        )
    )
    return history_response(rows, viewer)
