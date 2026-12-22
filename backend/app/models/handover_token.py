import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.user import _utcnow

_OPEN = text("redeemed_at IS NULL AND revoked_at IS NULL")
_REDEEMED = text("redeemed_at IS NOT NULL")


class HandoverToken(Base):
    """A signed QR handover code for one approved claim. The QR carries `handle` (random, unguessable) plus an
    expiry and an HMAC signature, and nothing else. Sending a new code revokes the open one, so a claim has at
    most one usable token. A token is redeemed once, by an administrator who confirmed the student's ID."""

    __tablename__ = "handover_tokens"
    __table_args__ = (
        Index("uq_handover_token_open_per_claim", "claim_id", unique=True, postgresql_where=_OPEN, sqlite_where=_OPEN),
        Index("uq_handover_token_redeemed_per_claim", "claim_id", unique=True, postgresql_where=_REDEEMED, sqlite_where=_REDEEMED),
        Index("ix_handover_tokens_claim_issued", "claim_id", "issued_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("claims.id", ondelete="CASCADE"), nullable=False)
    handle: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    issued_by_user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    redeemed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    redeemed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    id_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
