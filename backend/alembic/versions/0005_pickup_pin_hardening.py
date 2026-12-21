"""Pickup PIN hardening (audit follow-up): a PIN's item must be its claim's item, and an index for
attempt-log retention.

Additive. `uq_claims_id_item` is trivially unique (id is already the primary key) and exists only so that
pickup_pins can reference (claims.id, claims.item_id). Existing pickup_pins rows already satisfy the new
foreign key because item_id was always copied from the claim.

Revision ID: 0005
Revises: 0004
Create Date: 2027-01-17
"""

from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("uq_claims_id_item", "claims", ["id", "item_id"], unique=True)
    with op.batch_alter_table("pickup_pins") as batch:
        batch.create_foreign_key("fk_pickup_pins_claim_item", "claims", ["claim_id", "item_id"], ["id", "item_id"], ondelete="CASCADE")
    op.create_index("ix_pickup_pin_attempts_created", "pickup_pin_attempts", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_pickup_pin_attempts_created", table_name="pickup_pin_attempts")
    with op.batch_alter_table("pickup_pins") as batch:
        batch.drop_constraint("fk_pickup_pins_claim_item", type_="foreignkey")
    op.drop_index("uq_claims_id_item", table_name="claims")
