from sqlalchemy import BigInteger, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class RateLimitCounter(Base):
    """Hits per key and 60-second window, shared by all workers when RATE_LIMIT_BACKEND=database
    (core/rate_limit.py). Disposable: rows are purged after two windows and the table is UNLOGGED on PostgreSQL."""

    __tablename__ = "rate_limit_counters"

    key: Mapped[str] = mapped_column(String(320), primary_key=True)
    window_start: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=False)
    hits: Mapped[int] = mapped_column(Integer, nullable=False)
