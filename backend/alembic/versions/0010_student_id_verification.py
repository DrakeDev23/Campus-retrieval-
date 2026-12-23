"""Record when, and by whom, a student ID was checked against the physical card.

Additive: two nullable columns. Every existing account starts as not verified.

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-23
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("student_id_verified_at", sa.DateTime(timezone=True)))
    op.add_column("users", sa.Column("student_id_verified_by_user_id", sa.Uuid()))
    op.create_foreign_key("fk_users_student_id_verified_by", "users", "users", ["student_id_verified_by_user_id"], ["id"], ondelete="SET NULL")


def downgrade() -> None:
    op.drop_constraint("fk_users_student_id_verified_by", "users", type_="foreignkey")
    op.drop_column("users", "student_id_verified_by_user_id")
    op.drop_column("users", "student_id_verified_at")
