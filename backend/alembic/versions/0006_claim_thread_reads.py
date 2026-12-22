"""Per-user read position in claim message threads, for unread-message notifications.

Additive. Existing messages are marked as read for the claimant and for every administrator, so the
first deploy does not raise a notification for each historic message.

Revision ID: 0006
Revises: 0005
Create Date: 2027-01-20
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "claim_thread_reads",
        sa.Column("claim_id", sa.Uuid(), sa.ForeignKey("claims.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("last_read_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.execute(
        """
        INSERT INTO claim_thread_reads (claim_id, user_id, last_read_at)
        SELECT c.id, u.id, CURRENT_TIMESTAMP
        FROM claims c JOIN users u ON u.id = c.claimant_user_id OR u.role = 'administrator'
        """
    )


def downgrade() -> None:
    op.drop_table("claim_thread_reads")
