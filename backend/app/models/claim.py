import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import ClaimStatus, sql_in
from app.models.user import _utcnow

ACTIVE_CLAIM_STATUSES = (ClaimStatus.PENDING_REVIEW, ClaimStatus.APPROVED)
_ACTIVE_CLAIM_WHERE = text(f"claim_status IN {sql_in(ACTIVE_CLAIM_STATUSES)} AND deleted_at IS NULL")


class Claim(Base):
    """Ownership claim on a canonical item (database-design.md §5.4)."""

    __tablename__ = "claims"
    __table_args__ = (
        CheckConstraint(f"claim_status IN {sql_in(ClaimStatus)}", name="chk_claim_status"),
        Index(
            "uq_active_claim_per_user",
            "item_id",
            "claimant_user_id",
            unique=True,
            postgresql_where=_ACTIVE_CLAIM_WHERE,
            sqlite_where=_ACTIVE_CLAIM_WHERE,
        ),
        Index("ix_claims_item_status_submitted", "item_id", "claim_status", "submitted_at"),
        Index("ix_claims_claimant_submitted", "claimant_user_id", "submitted_at"),
        # Target of the composite foreign key from pickup_pins, so a PIN's item is always the claim's item.
        Index("uq_claims_id_item", "id", "item_id", unique=True),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    item_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("items.id", ondelete="RESTRICT"), nullable=False)
    claimant_user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    claim_status: Mapped[str] = mapped_column(String(32), nullable=False, default=ClaimStatus.PENDING_REVIEW)
    claim_message: Mapped[str] = mapped_column(Text, nullable=False)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
