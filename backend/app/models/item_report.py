import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.enums import ReportStatus, ReportType, sql_in
from app.models.user import _utcnow


class ItemReport(Base):
    """A user's found or missing submission (database-design.md §5.3).

    `category` is an addition to §5.3: items.category is NOT NULL, and api-design.md §8.2
    sends a category with the report, so the value is kept until promotion.
    """

    __tablename__ = "item_reports"
    __table_args__ = (
        CheckConstraint(f"report_type IN {sql_in(ReportType)}", name="chk_report_type"),
        CheckConstraint(f"report_status IN {sql_in(ReportStatus)}", name="chk_report_status"),
        Index("ix_item_reports_user_created", "user_id", "created_at"),
        Index("ix_item_reports_status_created", "report_status", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    item_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("items.id", ondelete="SET NULL"))
    report_type: Mapped[str] = mapped_column(String(32), nullable=False)
    report_status: Mapped[str] = mapped_column(String(32), nullable=False, default=ReportStatus.PENDING_REVIEW)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    location: Mapped[str] = mapped_column(Text, nullable=False)
    reported_date: Mapped[date] = mapped_column(Date, nullable=False)
    category: Mapped[str | None] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
    reviewed_by_user_id: Mapped[uuid.UUID | None] = mapped_column(Uuid, ForeignKey("users.id", ondelete="SET NULL"))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_note: Mapped[str | None] = mapped_column(Text)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
