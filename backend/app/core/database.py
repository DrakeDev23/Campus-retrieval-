"""SQLAlchemy engine and session dependency.

DATABASE_URL in config.py is a plain `postgresql://` URL. SQLAlchemy maps that scheme to
psycopg2, but this project installs psycopg 3, so the scheme is rewritten to
`postgresql+psycopg://`. Other URLs (e.g. sqlite:// in tests) are used unchanged.
"""

from collections.abc import Iterator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings


class Base(DeclarativeBase):
    pass


def _sqlalchemy_url(url: str) -> str:
    for prefix in ("postgresql://", "postgres://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def make_engine(url: str) -> Engine:
    url = _sqlalchemy_url(url)
    connect_args = {"connect_timeout": settings.DB_CONNECT_TIMEOUT_SECONDS} if url.startswith("postgresql+psycopg://") else {}
    return create_engine(url, pool_pre_ping=True, connect_args=connect_args)


engine = make_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

