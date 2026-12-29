"""add plan proposals

Creates the plan_proposals table: changes the coach drafted for a plan, kept
until the user applies or discards them. A plan has at most one pending
proposal.

Revision ID: e4b1d7a2c9f3
Revises: c569d17d9bbc
Create Date: 2026-12-29 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e4b1d7a2c9f3'
down_revision: Union[str, Sequence[str], None] = 'c569d17d9bbc'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'plan_proposals',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('plan_id', sa.Integer(), nullable=False),
        sa.Column('request_text', sa.Text(), nullable=False),
        sa.Column('rationale', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('schema_version', sa.Integer(), server_default='1', nullable=False),
        sa.Column('changes', sa.JSON(), nullable=False),
        sa.Column('skipped', sa.JSON(), nullable=False),
        sa.Column('applied_change_ids', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['plan_id'], ['plans.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'ix_plan_proposals_user_id', 'plan_proposals', ['user_id'], unique=False
    )
    op.create_index(
        'ix_plan_proposals_plan_id', 'plan_proposals', ['plan_id'], unique=False
    )
    op.create_index(
        'uq_plan_proposals_one_pending_per_plan',
        'plan_proposals',
        ['plan_id'],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
        sqlite_where=sa.text("status = 'pending'"),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        'uq_plan_proposals_one_pending_per_plan',
        table_name='plan_proposals',
        postgresql_where=sa.text("status = 'pending'"),
        sqlite_where=sa.text("status = 'pending'"),
    )
    op.drop_index('ix_plan_proposals_plan_id', table_name='plan_proposals')
    op.drop_index('ix_plan_proposals_user_id', table_name='plan_proposals')
    op.drop_table('plan_proposals')
