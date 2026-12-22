"""Concurrency guards, masked search text, catalog index and shared rate-limit counters.

- `items.search_text`, `lost_items.search_text`: masked, lower-cased text that students' keywords match. Before this,
  their keywords matched the stored text, so partial queries could recover a phone number or e-mail address that every
  response hides. Backfilled here; kept up to date by the application afterwards.
- `uq_lost_item_recovered_match`: a found item can be the recovered belonging of one lost report only.
- `ix_items_status_updated`: the default catalog order.
- `rate_limit_counters` (UNLOGGED): used only with RATE_LIMIT_BACKEND=database.

Additive. The previous image keeps running against this schema; items it creates or edits have no (or an old)
`search_text` until they are saved again by the new image, so students may not find them by keyword.

If two lost reports were already marked recovered with the same found item, the upgrade stops before changing anything
and lists them: decide which report is right first (it is a data question, not something to guess here).

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-23
"""

import sqlalchemy as sa
from alembic import op

from app.core.masking import public_search_text
from app.models.item import is_sensitive_category

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None

_RECOVERED_MATCH = sa.text("status = 'recovered' AND matched_item_id IS NOT NULL")
_BATCH = 500


def _refuse_duplicate_recoveries(conn) -> None:
    rows = conn.execute(
        sa.text(
            "SELECT matched_item_id, count(*) FROM lost_items WHERE status = 'recovered' AND matched_item_id IS NOT NULL "
            "GROUP BY matched_item_id HAVING count(*) > 1"
        )
    ).all()
    if rows:
        listed = ", ".join(f"{item_id} ({count} reports)" for item_id, count in rows)
        raise RuntimeError(f"Migration 0009 stopped: found items recovered by more than one lost report: {listed}. Clear matched_item_id on the wrong ones, then run it again.")


def _backfill(conn, table: str, location: str, sensitive) -> None:
    rows = conn.execute(sa.text(f"SELECT id, title, description, {location} AS location, category{sensitive[0]} FROM {table}")).mappings().all()  # noqa: S608
    update = sa.text(f"UPDATE {table} SET search_text = :search_text WHERE id = :id")  # noqa: S608
    values = [
        {"id": r["id"], "search_text": public_search_text(r["title"], r["description"], r["location"], sensitive=sensitive[1](r))} for r in rows
    ]
    for start in range(0, len(values), _BATCH):
        conn.execute(update, values[start : start + _BATCH])


def upgrade() -> None:
    conn = op.get_bind()
    _refuse_duplicate_recoveries(conn)
    op.add_column("items", sa.Column("search_text", sa.Text()))
    op.add_column("lost_items", sa.Column("search_text", sa.Text()))
    _backfill(conn, "items", "location_found_or_lost", (", is_sensitive", lambda r: bool(r["is_sensitive"]) or is_sensitive_category(r["category"])))
    _backfill(conn, "lost_items", "last_known_location", ("", lambda r: is_sensitive_category(r["category"])))
    op.create_index("ix_items_status_updated", "items", ["item_status", "updated_at"])
    op.create_index(
        "uq_lost_item_recovered_match", "lost_items", ["matched_item_id"], unique=True,
        postgresql_where=_RECOVERED_MATCH, sqlite_where=_RECOVERED_MATCH,
    )
    op.create_table(
        "rate_limit_counters",
        sa.Column("key", sa.String(320), primary_key=True),
        sa.Column("window_start", sa.BigInteger(), primary_key=True, autoincrement=False),
        sa.Column("hits", sa.Integer(), nullable=False),
    )
    if conn.dialect.name == "postgresql":
        op.execute("ALTER TABLE rate_limit_counters SET UNLOGGED")


def downgrade() -> None:
    op.drop_table("rate_limit_counters")
    op.drop_index("uq_lost_item_recovered_match", table_name="lost_items")
    op.drop_index("ix_items_status_updated", table_name="items")
    op.drop_column("lost_items", "search_text")
    op.drop_column("items", "search_text")
