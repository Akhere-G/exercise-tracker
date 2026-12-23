"""add rest_alerts

Revision ID: b7e2c9d41a58
Revises: a3c81d5e9f20
Create Date: 2026-12-23 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b7e2c9d41a58'
down_revision: Union[str, Sequence[str], None] = 'a3c81d5e9f20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'rest_alerts',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('subscription_id', sa.Integer(), nullable=False),
        sa.Column('token', sa.String(length=64), nullable=True),
        sa.Column('rest_secs', sa.Integer(), nullable=False),
        sa.Column('fires_at', sa.DateTime(), nullable=False),
        sa.Column('last_sent_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(
            ['subscription_id'],
            ['notification_subscriptions.id'],
            ondelete='CASCADE',
        ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id'),
    )
    op.create_index(
        op.f('ix_rest_alerts_subscription_id'),
        'rest_alerts',
        ['subscription_id'],
        unique=False,
    )
    op.create_index(op.f('ix_rest_alerts_token'), 'rest_alerts', ['token'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_rest_alerts_token'), table_name='rest_alerts')
    op.drop_index(op.f('ix_rest_alerts_subscription_id'), table_name='rest_alerts')
    op.drop_table('rest_alerts')
