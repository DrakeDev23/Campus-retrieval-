"""pickup_pins and pickup_pin_attempts: PIN handover verification (DEV-106 / DEV-108).

Additive only: no existing table or column changes, so existing claims keep working. A claim
approved before this revision simply has no PIN until its claimant asks for one.

Revision ID: 0004
Revises: 0003
Create Date: 2027-01-10
"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None

_OPEN = sa.text("redeemed_at IS NULL AND superseded_at IS NULL")
_REDEEMED = sa.text("redeemed_at IS NOT NULL")
OUTCOMES = "('success', 'invalid_pin', 'locked', 'expired', 'already_redeemed', 'not_issued', 'not_eligible')"


def upgrade() -> None:
    op.create_table(
        "pickup_pins",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_id", sa.Uuid(), sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False),
        sa.Column("item_id", sa.Uuid(), sa.ForeignKey("items.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("pin_hash", sa.String(255), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("locked_until", sa.DateTime(timezone=True)),
        sa.Column("superseded_at", sa.DateTime(timezone=True)),
        sa.Column("redeemed_at", sa.DateTime(timezone=True)),
        sa.Column("redeemed_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.CheckConstraint("failed_attempts >= 0", name="chk_pickup_pin_failed_attempts"),
    )
    op.create_index("uq_pickup_pin_open_per_claim", "pickup_pins", ["claim_id"], unique=True, postgresql_where=_OPEN, sqlite_where=_OPEN)
    op.create_index(
        "uq_pickup_pin_redeemed_per_claim", "pickup_pins", ["claim_id"], unique=True, postgresql_where=_REDEEMED, sqlite_where=_REDEEMED
    )
    op.create_index("ix_pickup_pins_item", "pickup_pins", ["item_id"])

    op.create_table(
        "pickup_pin_attempts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_id", sa.Uuid(), sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False),
        sa.Column("pickup_pin_id", sa.Uuid(), sa.ForeignKey("pickup_pins.id", ondelete="SET NULL")),
        sa.Column("admin_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("outcome", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(f"outcome IN {OUTCOMES}", name="chk_pickup_pin_attempt_outcome"),
    )
    op.create_index("ix_pickup_pin_attempts_claim_created", "pickup_pin_attempts", ["claim_id", "created_at"])


def downgrade() -> None:
    op.drop_table("pickup_pin_attempts")
    op.drop_table("pickup_pins")
