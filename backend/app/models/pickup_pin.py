import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, ForeignKeyConstraint, Index, Integer, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import PinAttemptOutcome, sql_in
from app.models.user import _utcnow

_OPEN_PIN_WHERE = text("redeemed_at IS NULL AND superseded_at IS NULL")
_REDEEMED_PIN_WHERE = text("redeemed_at IS NOT NULL")


class PickupPin(Base):
    """Counter PIN issued to the claimant of an approved claim (product-manager-specification.md DEV-106/108).

    Only a salted scrypt digest is stored (`pin_hash`); the PIN itself is shown to the claimant once
    when it is issued. A claim has at most one open PIN (issuing a new one sets `superseded_at` on the
    old row) and at most one redeemed PIN, so a handover cannot be recorded twice."""

    __tablename__ = "pickup_pins"
    __table_args__ = (
        CheckConstraint("failed_attempts >= 0", name="chk_pickup_pin_failed_attempts"),
        Index("uq_pickup_pin_open_per_claim", "claim_id", unique=True, postgresql_where=_OPEN_PIN_WHERE, sqlite_where=_OPEN_PIN_WHERE),
        Index("uq_pickup_pin_redeemed_per_claim", "claim_id", unique=True, postgresql_where=_REDEEMED_PIN_WHERE, sqlite_where=_REDEEMED_PIN_WHERE),
        Index("ix_pickup_pins_item", "item_id"),
        ForeignKeyConstraint(["claim_id", "item_id"], ["claims.id", "claims.item_id"], ondelete="CASCADE", name="fk_pickup_pins_claim_item"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("claims.id", ondelete="CASCADE"), nullable=False)
    item_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("items.id", ondelete="RESTRICT"), nullable=False)
    pin_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    issued_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    failed_attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    superseded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    redeemed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    redeemed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))


class PickupPinAttempt(Base):
    """Append-only log of every verification attempt. Never contains the submitted PIN."""

    __tablename__ = "pickup_pin_attempts"
    __table_args__ = (
        CheckConstraint(f"outcome IN {sql_in(PinAttemptOutcome)}", name="chk_pickup_pin_attempt_outcome"),
        Index("ix_pickup_pin_attempts_claim_created", "claim_id", "created_at"),
        Index("ix_pickup_pin_attempts_created", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("claims.id", ondelete="CASCADE"), nullable=False)
    pickup_pin_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("pickup_pins.id", ondelete="SET NULL"))
    admin_user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    outcome: Mapped[str] = mapped_column(String(32), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
