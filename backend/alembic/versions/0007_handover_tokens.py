"""handover_tokens and claim_messages.kind: QR handover through the claim message thread.

Additive only, and safe to apply while the previous release is still running:
- `handover_tokens` is a new table nothing else reads yet.
- `claim_messages.kind` is NOT NULL with a server default of 'text', so every existing row and every insert from
  the previous release becomes an ordinary text message. `handover_token_id` is nullable.
- Nothing is dropped or rewritten. The pickup PIN tables are untouched (their removal is a separate, later
  migration that needs its own approval).

Revision ID: 0007
Revises: 0006
Create Date: 2027-01-24
"""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

_OPEN = sa.text("redeemed_at IS NULL AND revoked_at IS NULL")
_REDEEMED = sa.text("redeemed_at IS NOT NULL")


def upgrade() -> None:
    op.create_table(
        "handover_tokens",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_id", sa.Uuid(), sa.ForeignKey("claims.id", ondelete="CASCADE"), nullable=False),
        sa.Column("handle", sa.String(64), nullable=False, unique=True),
        sa.Column("issued_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.Column("revoked_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("redeemed_at", sa.DateTime(timezone=True)),
        sa.Column("redeemed_by_user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="SET NULL")),
        sa.Column("id_verified_at", sa.DateTime(timezone=True)),
    )
    op.create_index("uq_handover_token_open_per_claim", "handover_tokens", ["claim_id"], unique=True, postgresql_where=_OPEN, sqlite_where=_OPEN)
    op.create_index("uq_handover_token_redeemed_per_claim", "handover_tokens", ["claim_id"], unique=True, postgresql_where=_REDEEMED, sqlite_where=_REDEEMED)
    op.create_index("ix_handover_tokens_claim_issued", "handover_tokens", ["claim_id", "issued_at"])

    with op.batch_alter_table("claim_messages") as batch:
        batch.add_column(sa.Column("kind", sa.String(32), nullable=False, server_default="text"))
        batch.add_column(sa.Column("handover_token_id", sa.Uuid(), nullable=True))
        batch.create_foreign_key("fk_claim_messages_handover_token", "handover_tokens", ["handover_token_id"], ["id"], ondelete="SET NULL")
        batch.create_check_constraint("chk_claim_message_kind", "kind IN ('text', 'handover_qr')")


def downgrade() -> None:
    with op.batch_alter_table("claim_messages") as batch:
        batch.drop_constraint("chk_claim_message_kind", type_="check")
        batch.drop_constraint("fk_claim_messages_handover_token", type_="foreignkey")
        batch.drop_column("handover_token_id")
        batch.drop_column("kind")
    op.drop_table("handover_tokens")
