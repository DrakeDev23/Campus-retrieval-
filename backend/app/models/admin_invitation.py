import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.user import _utcnow

_PENDING_WHERE = text("accepted_at IS NULL")


class AdminInvitation(Base):
    """An address that becomes administrator when its owner first signs in (database-design.md §5.8).

    Matching is on the verified Clerk email at provisioning time (`auth._provision`). The role is
    never taken from Clerk. Revoking deletes the row. One pending invitation per address.
    """

    __tablename__ = "admin_invitations"
    __table_args__ = (
        Index(
            "uq_admin_invitation_pending",
            "email",
            unique=True,
            postgresql_where=_PENDING_WHERE,
            sqlite_where=_PENDING_WHERE,
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), nullable=False)
    first_name: Mapped[str | None] = mapped_column(String(255))
    last_name: Mapped[str | None] = mapped_column(String(255))
    clerk_invitation_id: Mapped[str | None] = mapped_column(String(255))
    invited_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accepted_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))

    # Set through this relationship (not the raw ID) so the unit of work inserts a new user row
    # before it updates this row: the foreign key is enforced on PostgreSQL.
    accepted_user = relationship("User", foreign_keys=[accepted_user_id])
