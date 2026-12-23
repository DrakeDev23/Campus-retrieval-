"""Account lifecycle: administrator deactivation / reactivation and self-service deletion.

Deactivation is reversible and keeps all data. Deletion is not: personal fields are anonymised
and the row is soft-deleted so claims and their audit history stay consistent. The Clerk
identity is deleted through the Clerk Backend API after the commit, on a best-effort basis. If
that call fails it is logged; the retained `clerk_user_id` still makes the local account unusable
and prevents re-provisioning.
"""

import logging
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import audit
from app.models.claim import Claim
from app.models.enums import ClaimStatus, ReportStatus
from app.models.item_photo import ItemPhoto
from app.models.item_report import ItemReport
from app.models.user import User
from app.services import administrators, claims, clerk_users, lost_items, storage
from app.services.common import conflict, forbidden, is_admin, lock_account, lock_row, not_found, utcnow

logger = logging.getLogger(__name__)

_DEACTIVATED_NOTE = "Account deactivated"
_DELETED_NOTE = "Account deleted by user"


def _cancel_pending_reports(db: Session, user: User) -> None:
    """Locks each report first: one that staff approve at this moment is either cancelled before their decision or
    left as they decided it, never overwritten."""
    for report in db.scalars(
        select(ItemReport).where(
            ItemReport.user_id == user.id, ItemReport.report_status == ReportStatus.PENDING_REVIEW, ItemReport.deleted_at.is_(None)
        ).order_by(ItemReport.id).with_for_update().execution_options(populate_existing=True)
    ):
        report.report_status = ReportStatus.CANCELLED


def set_active(db: Session, admin: User, user_id: uuid.UUID, active: bool) -> User:
    if admin.id == user_id:
        raise conflict("You cannot change your own account status.")
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise not_found("user", user_id)
    if is_admin(user) and not active:
        # Same rule and same locks as /admin/administrators: lock every active administrator, re-read the target
        # under the lock, and refuse (409) if this would remove the last active one.
        locked = administrators.lock_active_administrators(db)
    else:
        locked = None
    # Lock the account before its claims and reports, the same order as a submission (common.lock_account).
    user = lock_row(db, select(User).where(User.id == user_id).with_for_update(key_share=True).execution_options(populate_existing=True))
    if user is None or user.deleted_at is not None:
        db.rollback()
        raise not_found("user", user_id)
    if is_admin(user) and not active and user.is_active:
        if locked is None:  # promoted between the first read and the lock
            db.rollback()
            raise conflict("This account was just changed by someone else. Refresh and try again.")
        administrators.refuse_if_last_active(db, locked, user)
    if user.is_active == active:
        db.rollback()  # release any locks taken above; nothing changed
        return user
    was_admin = is_admin(user)
    user.is_active = active
    if not active:
        claims.withdraw_pending_for_user(db, user, admin, _DEACTIVATED_NOTE)
        _cancel_pending_reports(db, user)
    db.commit()
    kind = "admin" if was_admin else "user"
    audit.record(f"{kind}_{'reactivated' if active else 'deactivated'}", admin.id, "user", user.id, via="users_status")
    return user


def _refuse_with_approved_claim(db: Session, user: User) -> None:
    approved = db.scalar(
        select(Claim.id).where(
            Claim.claimant_user_id == user.id, Claim.claim_status == ClaimStatus.APPROVED, Claim.deleted_at.is_(None)
        ).limit(1)
    )
    if approved:
        db.rollback()
        raise conflict("You have an approved claim waiting for pickup. Collect the item or ask staff to close the claim first.")


def delete_account(db: Session, user: User) -> None:
    if is_admin(user):
        raise forbidden("account", user.id)
    user = lock_account(db, user.id)  # no new claim or report from here on
    _refuse_with_approved_claim(db, user)
    claims.withdraw_pending_for_user(db, user, user, _DELETED_NOTE)
    # Again: staff may have approved one while its lock was awaited. No pending claim is left, so none can follow.
    _refuse_with_approved_claim(db, user)
    _cancel_pending_reports(db, user)


    orphan_keys = []
    for photo in db.scalars(
        select(ItemPhoto).join(ItemReport, ItemPhoto.report_id == ItemReport.id).where(ItemReport.user_id == user.id)
    ):
        orphan_keys.append(photo.s3_object_key)
        db.delete(photo)
    orphan_keys.extend(lost_items.withdraw_for_deleted_user(db, user))

    clerk_user_id = user.clerk_user_id
    user.email = f"deleted-{user.id}@deleted.invalid"
    user.first_name = user.last_name = user.student_id = None
    user.student_id_verified_at = user.student_id_verified_by_user_id = None
    user.is_active = False
    user.deleted_at = utcnow()
    db.commit()
    for key in orphan_keys:
        storage.delete_object(key)
    clerk_deleted = clerk_users.delete_clerk_user(clerk_user_id)
    logger.info("account_deleted target=%s photos_removed=%d clerk_deleted=%s", user.id, len(orphan_keys), clerk_deleted)
