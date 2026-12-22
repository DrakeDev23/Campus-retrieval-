"""lost_items and lost_item_messages: the Lost Items reporting workflow.

Additive only. Two new tables that nothing else reads or writes yet, so the previous release keeps running
unchanged while this is applied. No existing table, column, constraint or row is touched, and no data is
backfilled. Reports of type `missing` in `item_reports` stay where they are.

Downgrade drops both tables. That deletes every lost-item report and message, so back up first. Photo objects in
the storage bucket under `lost-items/` are not removed by a downgrade.

Revision ID: 0008
Revises: 0007
Create Date: 2027-01-28
"""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "lost_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("category", sa.String(100), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("last_known_location", sa.Text(), nullable=False),
        sa.Column("date_lost", sa.Date(), nullable=False),
        sa.Column("identifying_details", sa.Text()),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("matched_item_id", sa.Uuid(), sa.ForeignKey("items.id", ondelete="SET NULL")),
        sa.Column("status_note", sa.Text()),
        sa.Column("status_changed_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("status_changed_at", sa.DateTime(timezone=True)),
        sa.Column("recovered_at", sa.DateTime(timezone=True)),
        sa.Column("closed_at", sa.DateTime(timezone=True)),
        sa.Column("photo_object_key", sa.String(512), unique=True),
        sa.Column("photo_mime_type", sa.String(128)),
        sa.Column("photo_size_bytes", sa.BigInteger()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("status IN ('open', 'potential_match', 'recovered', 'closed')", name="chk_lost_item_status"),
    )
    op.create_index("ix_lost_items_user_created", "lost_items", ["user_id", "created_at"])
    op.create_index("ix_lost_items_status_created", "lost_items", ["status", "created_at"])

    op.create_table(
        "lost_item_messages",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("lost_item_id", sa.Uuid(), sa.ForeignKey("lost_items.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_lost_item_messages_item_created", "lost_item_messages", ["lost_item_id", "created_at"])


def downgrade() -> None:
    op.drop_index("ix_lost_item_messages_item_created", table_name="lost_item_messages")
    op.drop_table("lost_item_messages")
    op.drop_index("ix_lost_items_status_created", table_name="lost_items")
    op.drop_index("ix_lost_items_user_created", table_name="lost_items")
    op.drop_table("lost_items")
