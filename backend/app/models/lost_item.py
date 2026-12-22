import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text, Uuid, event, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.core.masking import public_search_text
from app.models.enums import LostItemStatus, sql_in
from app.models.item import is_sensitive_category
from app.models.user import _utcnow

ACTIVE_LOST_ITEM_STATUSES = (LostItemStatus.OPEN, LostItemStatus.POTENTIAL_MATCH)
FINAL_LOST_ITEM_STATUSES = (LostItemStatus.RECOVERED, LostItemStatus.CLOSED)
_RECOVERED_MATCH = text("status = 'recovered' AND matched_item_id IS NOT NULL")


class LostItem(Base):
    """A student's report of a belonging they lost. Separate from `item_reports` and `items`: a lost report never
    creates a found item or a claim. `matched_item_id` is only a pointer staff set while they verify ownership."""

    __tablename__ = "lost_items"
    __table_args__ = (
        CheckConstraint(f"status IN {sql_in(LostItemStatus)}", name="chk_lost_item_status"),
        Index("ix_lost_items_user_created", "user_id", "created_at"),
        Index("ix_lost_items_status_created", "status", "created_at"),
        # One found item can be the recovered belonging of one report only.
        Index("uq_lost_item_recovered_match", "matched_item_id", unique=True, postgresql_where=_RECOVERED_MATCH, sqlite_where=_RECOVERED_MATCH),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    last_known_location: Mapped[str] = mapped_column(Text, nullable=False)
    date_lost: Mapped[date] = mapped_column(Date, nullable=False)
    identifying_details: Mapped[str | None] = mapped_column(Text)  # private: owner and administrators only
    status: Mapped[str] = mapped_column(String(32), nullable=False, default=LostItemStatus.OPEN)
    matched_item_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("items.id", ondelete="SET NULL"))
    status_note: Mapped[str | None] = mapped_column(Text)  # staff note (verification note for `recovered`); never public
    status_changed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    status_changed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    recovered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    photo_object_key: Mapped[str | None] = mapped_column(String(512), unique=True)  # key in the private storage bucket
    photo_mime_type: Mapped[str | None] = mapped_column(String(128))
    photo_size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    search_text: Mapped[str | None] = mapped_column(Text)
    """Masked, lower-cased text that other students' keywords match. Kept up to date by `_set_search_text`."""


@event.listens_for(LostItem, "before_insert")
@event.listens_for(LostItem, "before_update")
def _set_search_text(_mapper, _connection, report: LostItem) -> None:
    report.search_text = public_search_text(
        report.title, report.description, report.last_known_location, sensitive=is_sensitive_category(report.category)
    )
