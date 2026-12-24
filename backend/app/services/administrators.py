"""Administrator management: invite or promote, deactivate, reactivate, demote (admin-only).

Rules
- At least one active administrator must remain. Every change that could remove one first locks
  the active administrator rows (`FOR UPDATE`), so two simultaneous requests cannot both succeed.
- Administrators never need a student ID. Students still do (enforced when the account is created,
  `auth._provision`).
- An invitation only records an address. The role is granted when that address, verified by Clerk,
  first signs in; the role is never read from Clerk.
- Every promote, demote, deactivate and reactivate writes an `app.audit` line (actor, target).
"""

import logging
import uuid
from datetime import timedelta

from sqlalchemy import ColumnElement, delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core import audit
from app.core.config import settings
from app.core.errors import api_error
from app.models.admin_invitation import AdminInvitation
from app.models.claim import ACTIVE_CLAIM_STATUSES, Claim
from app.models.enums import Role
from app.models.user import User
from app.schemas.administrators import (
    AdministratorAction,
    AdministratorInvite,
    AdministratorList,
    AdministratorResponse,
    InvitationResponse,
    InviteResult,
)
from app.services import clerk_users
from app.services.common import conflict, limit_lock_wait, lock_row, not_found, utcnow

logger = logging.getLogger(__name__)

LAST_ADMIN_MESSAGE = "This would leave the system without an active administrator. Add or reactivate another administrator first."
_INVITE_PATH = "/admin/accept-invite"


def lock_active_administrators(db: Session) -> list[User]:
    """Lock every active administrator row (ordered by id, so concurrent callers cannot deadlock) and
    return them. Anything that could remove an active administrator calls this first and counts the
    result, so two simultaneous requests cannot both remove "the other one"."""
    limit_lock_wait(db)
    return list(
        db.scalars(
            select(User)
            .where(User.role == Role.ADMINISTRATOR, User.is_active.is_(True), User.deleted_at.is_(None))
            .order_by(User.id)
            .with_for_update(key_share=True)  # does not block other rows that only reference an administrator
            .execution_options(populate_existing=True)
        )
    )


def refuse_if_last_active(db: Session, active: list[User], target: User) -> None:
    """409 (and roll back, releasing the locks) if removing `target` would leave no active administrator."""
    if target.role == Role.ADMINISTRATOR and target.is_active and len(active) <= 1:
        db.rollback()
        raise conflict(LAST_ADMIN_MESSAGE)


def open_claim_count(db: Session, user_id: uuid.UUID) -> int:
    """Pending and approved claims of this user. Recorded when the user is promoted: promotion is allowed, and
    the separation-of-duties guard (services/authz.py) keeps them from acting on those claims."""
    return db.scalar(
        select(func.count()).select_from(Claim).where(
            Claim.claimant_user_id == user_id, Claim.claim_status.in_(ACTIVE_CLAIM_STATUSES), Claim.deleted_at.is_(None)
        )
    ) or 0


def _pending(email: str | None = None):
    stmt = select(AdminInvitation).where(AdminInvitation.accepted_at.is_(None), AdminInvitation.expires_at > utcnow())
    return stmt.where(AdminInvitation.email == email) if email else stmt


def _find_pending(db: Session, email: str) -> AdminInvitation | None:
    """The unexpired, unused invitation for a verified address, if any, not locked. Trimmed and lower-cased
    on both sides, so stored padding or case can never make a valid invitation miss."""
    wanted = email.strip().lower()
    # The table of pending invitations is tiny, so compare in Python with exactly the same
    # normalization as everywhere else (SQL trim() would only strip spaces, not tabs).
    for invitation in db.scalars(_pending().order_by(AdminInvitation.created_at)):
        if invitation.email.strip().lower() == wanted:
            return invitation
    return None


def _lock_unused(db: Session, *conditions: ColumnElement[bool]) -> AdminInvitation | None:
    """Lock one unused invitation and return it freshly read, or None if it was accepted or revoked meanwhile.
    Accepting and revoking both take this lock first, so exactly one of them wins."""
    return lock_row(
        db,
        select(AdminInvitation)
        .where(AdminInvitation.accepted_at.is_(None), *conditions)
        .with_for_update()
        .execution_options(populate_existing=True),
    )


def _lock_pending(db: Session, invitation_id: uuid.UUID) -> AdminInvitation | None:
    return _lock_unused(db, AdminInvitation.id == invitation_id, AdminInvitation.expires_at > utcnow())


def pending_invitation(db: Session, email: str) -> AdminInvitation | None:
    """The pending invitation for a verified address, locked until the caller commits or rolls back."""
    found = _find_pending(db, email)
    return _lock_pending(db, found.id) if found is not None else None


def mark_accepted(invitation: AdminInvitation, user: User) -> None:
    """Record that `user` used the invitation. Call it in the same transaction that grants the role,
    so an invitation is never used up without the role being granted."""
    invitation.accepted_at = utcnow()
    invitation.accepted_user = user


def promote_if_invited(db: Session, user: User) -> bool:
    """An existing active student whose verified address has a pending invitation becomes an
    administrator, and the invitation is used, in one transaction. Covers a student row that was
    created before (or without) the invitation being matched. Returns whether the role changed."""
    if user.role != Role.STUDENT or not user.is_active or user.deleted_at is not None:
        return False
    found = _find_pending(db, user.email)  # no lock: this runs on every student request
    if found is None:
        return False
    invitation = _lock_pending(db, found.id)
    if invitation is None:
        db.refresh(user)  # revoked, or used by a parallel request of the same person who is now an administrator
        return False
    user.role = Role.ADMINISTRATOR
    mark_accepted(invitation, user)
    open_claims = open_claim_count(db, user.id)
    db.commit()
    audit.record("admin_promoted", user.id, "user", user.id, via="invitation_existing_account", open_claims=open_claims)
    return True

def list_all(db: Session) -> AdministratorList:
    admins = db.scalars(
        select(User).where(User.role == Role.ADMINISTRATOR, User.deleted_at.is_(None)).order_by(User.created_at, User.id)
    )
    invitations = db.scalars(_pending().order_by(AdminInvitation.created_at, AdminInvitation.id))
    return AdministratorList(
        administrators=[AdministratorResponse.model_validate(u) for u in admins],
        invitations=[InvitationResponse.model_validate(i) for i in invitations],
    )


def invite_or_promote(db: Session, actor: User | None, body: AdministratorInvite, *, send_email: bool = True) -> InviteResult:
    """Promote the existing account with this address, or record an invitation for it.

    `actor` is the administrator making the change, or None for the command line (`app.cli`), which
    is audited as actor "cli". `send_email=False` records the invitation without asking Clerk to
    e-mail anyone: for a person who already exists in Clerk and only needs to sign in."""
    actor_id = actor.id if actor is not None else "cli"
    existing = lock_row(
        db, select(User).where(User.email == body.email, User.deleted_at.is_(None)).with_for_update(key_share=True).execution_options(populate_existing=True)
    )
    if existing is not None:
        if existing.role == Role.ADMINISTRATOR:
            raise conflict("This person is already an administrator.")
        existing.role = Role.ADMINISTRATOR
        open_claims = open_claim_count(db, existing.id)
        db.commit()
        audit.record("admin_promoted", actor_id, "user", existing.id, via="existing_account", open_claims=open_claims)
        return InviteResult(outcome="promoted", administrator=AdministratorResponse.model_validate(existing))

    # An expired, unused invitation must not block a new one (one pending row per address).
    db.execute(delete(AdminInvitation).where(AdminInvitation.email == body.email, AdminInvitation.accepted_at.is_(None), AdminInvitation.expires_at <= utcnow()))
    if db.scalar(_pending(body.email)) is not None:
        db.rollback()
        raise conflict("This address already has a pending invitation. Revoke it first to send a new one.")

    if send_email:
        try:
            sent = clerk_users.create_invitation(body.email, f"{settings.frontend_base_url}{_INVITE_PATH}" if settings.frontend_base_url else "")
        except clerk_users.ClerkUnavailable as exc:
            db.rollback()
            logger.error("Clerk invitation failed: %s", exc)
            raise api_error(503, "The invitation could not be created with Clerk. Check the Clerk configuration and try again.") from None
    else:
        sent = clerk_users.ClerkInvitation(None, False)

    invitation = AdminInvitation(
        email=body.email,
        first_name=body.first_name,
        last_name=body.last_name,
        clerk_invitation_id=sent.clerk_invitation_id,
        invited_by_user_id=actor.id if actor is not None else None,
        expires_at=utcnow() + timedelta(days=settings.ADMIN_INVITE_TTL_DAYS),
    )
    db.add(invitation)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        if sent.clerk_invitation_id:
            clerk_users.revoke_invitation(sent.clerk_invitation_id)
        raise conflict("This address already has a pending invitation.") from None
    audit.record("admin_invited", actor_id, "invitation", invitation.id, email_sent=sent.email_sent)
    return InviteResult(outcome="invited", email_sent=sent.email_sent, invitation=InvitationResponse.model_validate(invitation))


def revoke_invitation(db: Session, actor: User | None, invitation_id: uuid.UUID) -> bool | None:
    """Delete an unused invitation (expired or not), then ask Clerk to revoke its e-mailed link.

    `actor` is None for the command line, audited as "cli". Returns whether Clerk confirmed the revocation,
    or None when no Clerk invitation is linked. The row is locked, so an invitation that is being accepted
    at the same moment is not deleted."""
    actor_id = actor.id if actor is not None else "cli"
    invitation = _lock_unused(db, AdminInvitation.id == invitation_id)
    if invitation is None:
        raise not_found("invitation", invitation_id)
    clerk_id = invitation.clerk_invitation_id
    db.delete(invitation)
    db.commit()
    clerk_revoked = clerk_users.revoke_invitation(clerk_id) if clerk_id else None
    audit.record(
        "admin_invite_revoked", actor_id, "invitation", invitation_id,
        clerk_revoked="not_linked" if clerk_revoked is None else clerk_revoked,
    )
    return clerk_revoked


def act(db: Session, actor: User, user_id: uuid.UUID, body: AdministratorAction) -> AdministratorResponse:
    # Lock every active administrator first: the count below must not change under us.
    active = lock_active_administrators(db)
    target = db.scalar(select(User).where(User.id == user_id).with_for_update(key_share=True).execution_options(populate_existing=True))
    if target is None or target.deleted_at is not None or target.role != Role.ADMINISTRATOR:
        db.rollback()
        raise not_found("administrator", user_id)

    if body.action == "reactivate":
        if not target.is_active:
            target.is_active = True
            db.commit()
            audit.record("admin_reactivated", actor.id, "user", target.id)
        return AdministratorResponse.model_validate(target)

    if body.action == "deactivate" and not target.is_active:
        db.rollback()
        return AdministratorResponse.model_validate(target)

    refuse_if_last_active(db, active, target)

    if body.action == "deactivate":
        target.is_active = False
        action = "admin_deactivated"
    else:
        target.role = Role.STUDENT
        action = "admin_demoted"
    db.commit()
    audit.record(action, actor.id, "user", target.id, self_action=actor.id == target.id)
    return AdministratorResponse.model_validate(target)
