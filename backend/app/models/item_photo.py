import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import ALLOWED_IMAGE_MIME_TYPES, MAX_PHOTO_BYTES, sql_in
from app.models.user import _utcnow

_ITEM_PRIMARY_WHERE = text("is_primary = true AND item_id IS NOT NULL")
_REPORT_PRIMARY_WHERE = text("is_primary = true AND report_id IS NOT NULL")


class ItemPhoto(Base):
    """Storage object metadata (`s3_object_key` is the key inside the private Supabase Storage bucket; the column keeps its original name). Belongs to exactly one of a report or an item (database-design.md §5.7)."""

    __tablename__ = "item_photos"
    __table_args__ = (
        CheckConstraint(
            "(item_id IS NOT NULL AND report_id IS NULL) OR (item_id IS NULL AND report_id IS NOT NULL)",
            name="chk_photo_single_parent",
        ),
        CheckConstraint(f"file_size_bytes > 0 AND file_size_bytes <= {MAX_PHOTO_BYTES}", name="chk_photo_file_size"),
        CheckConstraint(f"mime_type IN {sql_in(ALLOWED_IMAGE_MIME_TYPES)}", name="chk_photo_mime_type"),
        Index(
            "uq_item_primary_photo",
            "item_id",
            unique=True,
            postgresql_where=_ITEM_PRIMARY_WHERE,
            sqlite_where=_ITEM_PRIMARY_WHERE,
        ),
        Index(
            "uq_report_primary_photo",
            "report_id",
            unique=True,
            postgresql_where=_REPORT_PRIMARY_WHERE,
            sqlite_where=_REPORT_PRIMARY_WHERE,
        ),
        Index("ix_item_photos_item_primary", "item_id", "is_primary"),
        Index("ix_item_photos_report", "report_id"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    item_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("items.id", ondelete="CASCADE"))
    report_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("item_reports.id", ondelete="CASCADE"))
    s3_object_key: Mapped[str] = mapped_column(String(512), nullable=False, unique=True)
    original_filename: Mapped[str | None] = mapped_column(String(255))
    mime_type: Mapped[str] = mapped_column(String(128), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
