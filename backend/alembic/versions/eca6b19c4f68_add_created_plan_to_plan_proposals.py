"""add created plan to plan proposals

Records the plan made from a proposal when it is applied as a new plan.
Cleared if that plan is deleted.

Revision ID: eca6b19c4f68
Revises: e4b1d7a2c9f3
Create Date: 2026-12-30 00:45:14.228608

"""
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = 'eca6b19c4f68'
down_revision: str | Sequence[str] | None = 'e4b1d7a2c9f3'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table('plan_proposals', schema=None) as batch_op:
        batch_op.add_column(sa.Column('created_plan_id', sa.Integer(), nullable=True))
        batch_op.create_foreign_key('fk_plan_proposals_created_plan_id', 'plans', ['created_plan_id'], ['id'], ondelete='SET NULL')


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('plan_proposals', schema=None) as batch_op:
        batch_op.drop_constraint('fk_plan_proposals_created_plan_id', type_='foreignkey')
        batch_op.drop_column('created_plan_id')
