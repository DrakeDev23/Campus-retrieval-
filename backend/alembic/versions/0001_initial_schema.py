"""Initial schema: users, items, item_reports, claims, claim_messages, claim_status_history,
item_photos (database-design.md §5, §9).

Databases created by the old `Base.metadata.create_all` startup code already have a `users`
table with the same columns. This revision keeps that table instead of failing on it.

Revision ID: 0001
Revises:
Create Date: 2026-12-01
"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

ROLES = "('student', 'administrator')"
REPORT_TYPES = "('found', 'missing')"
REPORT_STATUSES = "('pending_review', 'approved', 'rejected', 'cancelled')"
ITEM_STATUSES = "('active', 'claimed', 'resolved', 'archived')"
CLAIM_STATUSES = "('pending_review', 'approved', 'rejected', 'closed', 'withdrawn')"
MIME_TYPES = "('image/jpeg', 'image/png', 'image/webp')"
MAX_PHOTO_BYTES = 5 * 1024 * 1024


def _ts(name: str, nullable: bool = False, default: bool = False) -> sa.Column:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=nullable,
        server_default=sa.func.now() if default else None,
    )


def upgrade() -> None:
    if not sa.inspect(op.get_bind()).has_table("users"):
        op.create_table(
            "users",
            sa.Column("id", sa.Uuid(), primary_key=True),
            sa.Column("clerk_user_id", sa.String(255), nullable=False),
            sa.Column("email", sa.String(320), nullable=False, unique=True),
            sa.Column("role", sa.String(32), nullable=False, server_default="student"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("first_name", sa.String(255)),
            sa.Column("last_name", sa.String(255)),
            sa.Column("student_id", sa.String(32), unique=True),
            _ts("created_at", default=True),
            _ts("updated_at", default=True),
            _ts("deleted_at", nullable=True),
            sa.CheckConstraint(f"role IN {ROLES}", name="ck_users_role"),
        )
        op.create_index("ix_users_clerk_user_id", "users", ["clerk_user_id"], unique=True)

    op.create_table(
        "items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("reported_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("category", sa.String(100), nullable=False),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("item_status", sa.String(32), nullable=False, server_default="active"),
        sa.Column("location_found_or_lost", sa.Text()),
        sa.Column("found_date", sa.Date()),
        sa.Column("lost_date", sa.Date()),
        _ts("created_at", default=True),
        _ts("updated_at", default=True),
        _ts("resolved_at", nullable=True),
        sa.Column("resolved_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        _ts("deleted_at", nullable=True),
        sa.CheckConstraint(f"item_status IN {ITEM_STATUSES}", name="chk_item_status"),
    )
    op.create_index("ix_items_category_status_created", "items", ["category", "item_status", "created_at"])
    op.create_index("ix_items_status_created", "items", ["item_status", "created_at"])
    op.create_index("ix_items_location", "items", ["location_found_or_lost"])

    op.create_table(
        "item_reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("item_id", sa.Uuid(), sa.ForeignKey("items.id", ondelete="SET NULL")),
        sa.Column("report_type", sa.String(32), nullable=False),
        sa.Column("report_status", sa.String(32), nullable=False, server_default="pending_review"),
        sa.Column("title", sa.String(255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("location", sa.Text(), nullable=False),
        sa.Column("reported_date", sa.Date(), nullable=False),
        sa.Column("category", sa.String(100)),
        _ts("created_at", default=True),
        sa.Column("reviewed_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        _ts("reviewed_at", nullable=True),
        sa.Column("review_note", sa.Text()),
        _ts("deleted_at", nullable=True),
        sa.CheckConstraint(f"report_type IN {REPORT_TYPES}", name="chk_report_type"),
        sa.CheckConstraint(f"report_status IN {REPORT_STATUSES}", name="chk_report_status"),
    )
    op.create_index("ix_item_reports_user_created", "item_reports", ["user_id", "created_at"])
    op.create_index("ix_item_reports_status_created", "item_reports", ["report_status", "created_at"])

    op.create_table(
        "claims",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("item_id", sa.Uuid(), sa.ForeignKey("items.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("claimant_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("claim_status", sa.String(32), nullable=False, server_default="pending_review"),
        sa.Column("claim_message", sa.Text(), nullable=False),
        _ts("submitted_at", default=True),
        sa.Column("reviewed_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        _ts("reviewed_at", nullable=True),
        sa.Column("review_note", sa.Text()),
        _ts("resolved_at", nullable=True),
        _ts("deleted_at", nullable=True),
        sa.CheckConstraint(f"claim_status IN {CLAIM_STATUSES}", name="chk_claim_status"),
    )
    op.create_index(
        "uq_active_claim_per_user",
        "claims",
        ["item_id", "claimant_user_id"],
        unique=True,
        postgresql_where=sa.text("claim_status IN ('pending_review', 'approved') AND deleted_at IS NULL"),
        sqlite_where=sa.text("claim_status IN ('pending_review', 'approved') AND deleted_at IS NULL"),
    )
    op.create_index("ix_claims_item_status_submitted", "claims", ["item_id", "claim_status", "submitted_at"])
    op.create_index("ix_claims_claimant_submitted", "claims", ["claimant_user_id", "submitted_at"])

    op.create_table(
        "claim_messages",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_id", sa.Uuid(), sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        _ts("created_at", default=True),
    )
    op.create_index("ix_claim_messages_claim_created", "claim_messages", ["claim_id", "created_at"])

    op.create_table(
        "claim_status_history",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_id", sa.Uuid(), sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False),
        sa.Column("previous_status", sa.String(32)),
        sa.Column("new_status", sa.String(32), nullable=False),
        sa.Column("changed_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        _ts("changed_at", default=True),
        sa.Column("note", sa.Text()),
    )
    op.create_index("ix_claim_status_history_claim_changed", "claim_status_history", ["claim_id", "changed_at"])

    op.create_table(
        "item_photos",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("item_id", sa.Uuid(), sa.ForeignKey("items.id", ondelete="CASCADE")),
        sa.Column("report_id", sa.Uuid(), sa.ForeignKey("item_reports.id", ondelete="CASCADE")),
        sa.Column("s3_object_key", sa.String(512), nullable=False, unique=True),
        sa.Column("original_filename", sa.String(255)),
        sa.Column("mime_type", sa.String(128), nullable=False),
        sa.Column("file_size_bytes", sa.BigInteger(), nullable=False),
        _ts("uploaded_at", default=True),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.CheckConstraint(
            "(item_id IS NOT NULL AND report_id IS NULL) OR (item_id IS NULL AND report_id IS NOT NULL)",
            name="chk_photo_single_parent",
        ),
        sa.CheckConstraint(f"file_size_bytes > 0 AND file_size_bytes <= {MAX_PHOTO_BYTES}", name="chk_photo_file_size"),
        sa.CheckConstraint(f"mime_type IN {MIME_TYPES}", name="chk_photo_mime_type"),
    )
    op.create_index(
        "uq_item_primary_photo",
        "item_photos",
        ["item_id"],
        unique=True,
        postgresql_where=sa.text("is_primary = true AND item_id IS NOT NULL"),
        sqlite_where=sa.text("is_primary = true AND item_id IS NOT NULL"),
    )
    op.create_index(
        "uq_report_primary_photo",
        "item_photos",
        ["report_id"],
        unique=True,
        postgresql_where=sa.text("is_primary = true AND report_id IS NOT NULL"),
        sqlite_where=sa.text("is_primary = true AND report_id IS NOT NULL"),
    )
    op.create_index("ix_item_photos_item_primary", "item_photos", ["item_id", "is_primary"])
    op.create_index("ix_item_photos_report", "item_photos", ["report_id"])


def downgrade() -> None:
    op.drop_table("item_photos")
    op.drop_table("claim_status_history")
    op.drop_table("claim_messages")
    op.drop_table("claims")
    op.drop_table("item_reports")
    op.drop_table("items")
    op.drop_table("users")
