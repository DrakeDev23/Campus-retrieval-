"""items.is_sensitive: privacy shield for ID, wallet and document items (PM spec DEV-104).

Existing rows are backfilled from their category with the same rule the application uses
(app.models.item.is_sensitive_category).

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-02
"""

import re

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


_SENSITIVE = {"ids_wallets", "ids", "id", "id_cards", "student_ids", "wallets", "wallet", "cards", "documents"}


def upgrade() -> None:
    op.add_column("items", sa.Column("is_sensitive", sa.Boolean(), nullable=False, server_default=sa.false()))
    bind = op.get_bind()
    items = sa.table("items", sa.column("id", sa.Uuid()), sa.column("category", sa.String()), sa.column("is_sensitive", sa.Boolean()))
    for item_id, category in bind.execute(sa.select(items.c.id, items.c.category)).all():
        if re.sub(r"[^a-z0-9]+", "_", (category or "").lower()).strip("_") in _SENSITIVE:
            bind.execute(items.update().where(items.c.id == item_id).values(is_sensitive=True))


def downgrade() -> None:
    op.drop_column("items", "is_sensitive")
