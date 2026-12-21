"""Alembic environment. Uses the same URL rewrite as the app (postgresql:// -> psycopg 3)."""

from logging.config import fileConfig

from alembic import context
from sqlalchemy import create_engine, pool, text

from app.core.config import settings
from app.core.database import Base, _sqlalchemy_url
from app import models  # noqa: F401  (registers every table on Base.metadata; `alembic check` and autogenerate need it)

config = context.config
if config.config_file_name is not None:
    # disable_existing_loggers=False: the default would silence every logger that already exists in
    # this process (the app's audit and error loggers) whenever migrations run in-process, e.g. in tests.
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata
_MIGRATION_LOCK_KEY = 0x436C6631


def _url() -> str:
    return config.attributes.get("database_url") or settings.DATABASE_URL


def run_migrations_offline() -> None:
    context.configure(
        url=_sqlalchemy_url(_url()),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = config.attributes.get("connection")
    if connectable is not None:
        context.configure(connection=connectable, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
        return

    engine = create_engine(_sqlalchemy_url(_url()), poolclass=pool.NullPool)
    with engine.connect() as connection:



        if connection.dialect.name == "postgresql":
            connection.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": _MIGRATION_LOCK_KEY})
        context.configure(connection=connection, target_metadata=target_metadata)
        with context.begin_transaction():
            context.run_migrations()
        if connection.in_transaction():
            connection.commit()
    engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
