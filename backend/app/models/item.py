import re
import uuid
from datetime import date, datetime

from sqlalchemy import Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text, Uuid, false
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import ItemStatus, sql_in
from app.models.user import _utcnow


_SENSITIVE_CATEGORIES = frozenset(
    {"ids_wallets", "ids", "id", "id_cards", "student_ids", "wallets", "wallet", "cards", "documents"}
)


def is_sensitive_category(category: str | None) -> bool:
    """Items that can carry personal identity data (PM spec §4.2 Privacy Shield, DEV-104)."""
    normalized = re.sub(r"[^a-z0-9]+", "_", (category or "").lower()).strip("_")
    return normalized in _SENSITIVE_CATEGORIES


class Item(Base):
    """Canonical catalog record for a physical found item (database-design.md §5.2)."""

    __tablename__ = "items"
    __table_args__ = (
        CheckConstraint(f"item_status IN {sql_in(ItemStatus)}", name="chk_item_status"),
        Index("ix_items_category_status_created", "category", "item_status", "created_at"),
        Index("ix_items_status_created", "item_status", "created_at"),
        Index("ix_items_location", "location_found_or_lost"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    reported_by_user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    item_status: Mapped[str] = mapped_column(String(32), nullable=False, default=ItemStatus.ACTIVE)
    location_found_or_lost: Mapped[str | None] = mapped_column(Text)
    found_date: Mapped[date | None] = mapped_column(Date)
    lost_date: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_sensitive: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default=false())
    """Derived from `category` by is_sensitive_category() whenever the category is set."""
