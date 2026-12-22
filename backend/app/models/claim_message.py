import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.user import _utcnow


class ClaimMessage(Base):
    """Private message between the claimant and staff (database-design.md §5.5)."""

    __tablename__ = "claim_messages"
    __table_args__ = (
        Index("ix_claim_messages_claim_created", "claim_id", "created_at"),
        CheckConstraint("kind IN ('text', 'handover_qr')", name="chk_claim_message_kind"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("claims.id", ondelete="CASCADE"), nullable=False)
    sender_user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    # 'handover_qr' marks the message staff send with a pickup QR code. Its content is fixed text; the code itself
    # is never stored in a message and is fetched from /claims/{id}/handover by the claimant only.
    kind: Mapped[str] = mapped_column(String(32), nullable=False, default="text", server_default="text")
    handover_token_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("handover_tokens.id", ondelete="SET NULL"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
