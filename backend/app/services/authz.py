"""Object-level authorization rules shared by several services.

Separation of duties, two rules:
1. An administrator never decides, hands over or speaks for staff on a claim that is their own.
2. An administrator who holds a pending or approved claim on an item is conflicted for that whole
   item: they cannot review, post staff messages on, or verify a PIN for ANY claim on it, because
   rejecting or stalling a competitor would improve their own chance. They are unaffected on every
   other item.
Everyone else's claims stay open to every administrator (there is no department or custody
scoping). Reading a claim is never restricted.

An account can hold both facts, administrator and claimant, when a student with an open claim is
promoted. Promotion is allowed (and the open-claim count is audited); this guard is what keeps the
account from approving, releasing or closing its own claim.
"""

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit
from app.core.errors import api_error
from app.models.claim import ACTIVE_CLAIM_STATUSES, Claim
from app.models.user import User

logger = logging.getLogger(__name__)

OWN_CLAIM_MESSAGE = "You cannot act as staff on your own claim. Another administrator must handle it."
CONFLICTED_ITEM_MESSAGE = (
    "You have your own pending or approved claim on this item, so you cannot act as staff on any claim for it. "
    "Another administrator must handle it."
)


def forbid_own_claim(actor: User, claim: Claim, *, action: str = "") -> None:
    """Raise 403 (`details.reason == "own_claim"`) when `actor` is the claimant. Writes an audit line
    so attempts are visible. Call it before any lock is taken or any change is made."""
    if claim.claimant_user_id != actor.id:
        return
    audit.record("own_claim_refused", actor.id, "claim", claim.id, operation=action or None)
    raise api_error(403, OWN_CLAIM_MESSAGE, reason="own_claim", resource="claim", resource_id=str(claim.id))


def forbid_conflicted_item(db: Session, actor: User, item_id: uuid.UUID, *, action: str = "") -> None:
    """Raise 403 (`details.reason == "conflicted_item"`) when `actor` holds a pending or approved claim on
    `item_id`. Withdrawn, rejected and closed claims no longer conflict. Call it before any lock is taken."""
    holds_claim = db.scalar(
        select(Claim.id)
        .where(
            Claim.item_id == item_id,
            Claim.claimant_user_id == actor.id,
            Claim.claim_status.in_(ACTIVE_CLAIM_STATUSES),
            Claim.deleted_at.is_(None),
        )
        .limit(1)
    )
    if holds_claim is None:
        return
    audit.record("conflicted_item_refused", actor.id, "item", item_id, operation=action or None)
    raise api_error(403, CONFLICTED_ITEM_MESSAGE, reason="conflicted_item", resource="item", resource_id=str(item_id))


def forbid_staff_conflict(db: Session, actor: User, claim: Claim, *, action: str = "") -> None:
    """Both rules for one claim: not the actor's own claim, and not an item on which the actor holds a claim."""
    forbid_own_claim(actor, claim, action=action)
    forbid_conflicted_item(db, actor, claim.item_id, action=action)
