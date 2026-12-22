"""Inbox of claim message threads (one conversation per claim).

The claim thread (`claim_messages`) stays the only message store and `claim_thread_reads` the only
read state. Visibility follows the thread rules: a student sees threads of their own claims; an
administrator sees threads of other people's claims (reading a claim is open to every administrator,
and the administrator's own claims are left out so they never act as staff on them).

"Incoming" is what counts as unread: for a student, any message they did not write (staff replies);
for an administrator, messages written by the claimant. Notifications and the inbox both come from
`list_conversations`, so their counts cannot disagree.
"""

from sqlalchemy import Integer, case, func, select
from sqlalchemy.orm import Session

from app.models.claim import Claim
from app.models.claim_message import ClaimMessage
from app.models.claim_thread_read import ClaimThreadRead
from app.models.item import Item
from app.models.user import User
from app.schemas.conversation import ConversationSummary
from app.schemas.user import UserSummary
from app.services import privacy
from app.services.common import is_admin, users_by_id

PREVIEW_CHARS = 120


def _preview(content: str) -> str:
    flat = " ".join(content.split())
    return flat if len(flat) <= PREVIEW_CHARS else flat[: PREVIEW_CHARS - 1].rstrip() + "…"


def _threads_stmt(viewer: User):
    """Aggregate per claim: unread count and newest message time, limited to threads the viewer may see."""
    # A user with no marker has read nothing since their account existed.
    read_up_to = func.coalesce(ClaimThreadRead.last_read_at, viewer.created_at)
    if is_admin(viewer):
        incoming = ClaimMessage.sender_user_id == Claim.claimant_user_id
        visible = Claim.claimant_user_id != viewer.id
    else:
        incoming = ClaimMessage.sender_user_id != viewer.id
        visible = Claim.claimant_user_id == viewer.id
    unread = func.coalesce(func.sum(case((incoming & (ClaimMessage.created_at > read_up_to), 1), else_=0)), 0).cast(Integer)
    return (
        select(Claim.id.label("claim_id"), Claim.item_id, Claim.claim_status, Claim.claimant_user_id, unread.label("unread"), func.max(ClaimMessage.created_at).label("last_at"))
        .join(ClaimMessage, ClaimMessage.claim_id == Claim.id)
        .outerjoin(ClaimThreadRead, (ClaimThreadRead.claim_id == Claim.id) & (ClaimThreadRead.user_id == viewer.id))
        .where(Claim.deleted_at.is_(None), visible)
        .group_by(Claim.id, Claim.item_id, Claim.claim_status, Claim.claimant_user_id)
    )


def list_conversations(db: Session, viewer: User, *, page: int = 1, page_size: int = 20, unread_only: bool = False) -> tuple[list[ConversationSummary], int, int]:
    """Returns (conversations on this page, number of conversations, unread messages across all of them).
    Unread conversations come first, then the most recent activity."""
    threads = _threads_stmt(viewer).subquery()
    # The totals are window functions over the same rows, so the thread aggregation runs once. This is polled by every
    # open tab. Threads without unread messages add 0 to the sum, so filtering them out does not change it.
    stmt = select(threads, func.count().over().label("total"), func.sum(threads.c.unread).over().label("unread_total"))
    if unread_only:
        stmt = stmt.where(threads.c.unread > 0)
    ordered = stmt.order_by((threads.c.unread > 0).desc(), threads.c.last_at.desc(), threads.c.claim_id)
    rows = db.execute(ordered.offset((page - 1) * page_size).limit(page_size)).all()
    if not rows:
        first = db.execute(ordered.limit(1)).first() if page > 1 else None  # past the last page: the totals still count
        return ([], first.total, int(first.unread_total)) if first else ([], 0, 0)
    total, unread_total = rows[0].total, rows[0].unread_total

    claim_ids = [r.claim_id for r in rows]
    newest = (
        select(
            ClaimMessage.claim_id,
            ClaimMessage.content,
            ClaimMessage.sender_user_id,
            func.row_number().over(partition_by=ClaimMessage.claim_id, order_by=(ClaimMessage.created_at.desc(), ClaimMessage.id.desc())).label("rn"),
        )
        .where(ClaimMessage.claim_id.in_(claim_ids))
        .subquery()
    )
    last = {r.claim_id: r for r in db.execute(select(newest).where(newest.c.rn == 1))}
    items = {i.id: i for i in db.scalars(select(Item).where(Item.id.in_({r.item_id for r in rows})))}
    claimants = users_by_id(db, (r.claimant_user_id for r in rows)) if is_admin(viewer) else {}

    conversations = []
    for r in rows:
        message = last[r.claim_id]
        item = items.get(r.item_id)
        claimant = claimants.get(r.claimant_user_id)
        conversations.append(
            ConversationSummary(
                claim_id=r.claim_id,
                item_id=r.item_id,
                item_title=privacy.display_title(item, viewer) if item else "",
                claim_status=r.claim_status,
                unread_count=int(r.unread),
                last_message_at=r.last_at,
                last_message_preview=_preview(message.content),
                last_message_from_me=message.sender_user_id == viewer.id,
                claimant=UserSummary.model_validate(claimant) if claimant else None,
            )
        )
    return conversations, total, int(unread_total)
