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


def make_engine(url: str, **pool_options) -> Engine:
    url = _sqlalchemy_url(url)
    if not url.startswith("postgresql+psycopg://"):
        return create_engine(url, pool_pre_ping=True, hide_parameters=True)
    options = {
        "pool_size": settings.DB_POOL_SIZE,
        "max_overflow": settings.DB_MAX_OVERFLOW,
        "pool_timeout": settings.DB_POOL_TIMEOUT_SECONDS,
        "pool_recycle": settings.DB_POOL_RECYCLE_SECONDS,
        **pool_options,
    }
    # hide_parameters: a database error in the log must not carry the values (names, e-mails, messages) of the query.
    return create_engine(url, pool_pre_ping=True, hide_parameters=True, connect_args={"connect_timeout": settings.DB_CONNECT_TIMEOUT_SECONDS}, **options)


engine = make_engine(settings.DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

