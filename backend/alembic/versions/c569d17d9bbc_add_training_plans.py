"""add training plans

Creates the plans table and links routines and workouts to a plan. Every user
who has a routine gets one active "My plan" holding all their routines, with no
end date, and the workouts they logged since it started count toward it.

Revision ID: c569d17d9bbc
Revises: b7e2c9d41a58
Create Date: 2026-12-25 10:00:00.000000

"""
from datetime import UTC, date, datetime
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c569d17d9bbc'
down_revision: Union[str, Sequence[str], None] = 'b7e2c9d41a58'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

MIGRATED_PLAN_NAME = "My plan"
DEFAULT_FOCUS = "general"


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'plans',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sa.String(length=255), nullable=False),
        sa.Column('focus', sa.String(length=20), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('source', sa.String(length=20), nullable=False),
        sa.Column('program_slug', sa.String(length=100), nullable=True),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=True),
        sa.Column('checkin_frequency', sa.String(length=20), nullable=False),
        sa.Column('checkin_weekday', sa.Integer(), nullable=False),
        sa.Column('ended_early', sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column('ended_at', sa.DateTime(), nullable=True),
        sa.Column('previous_plan_id', sa.Integer(), nullable=True),
        sa.Column('notes', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['previous_plan_id'], ['plans.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_plans_user_id_status', 'plans', ['user_id', 'status'], unique=False)
    op.create_index(
        'uq_plans_one_active_per_user',
        'plans',
        ['user_id'],
        unique=True,
        postgresql_where=sa.text("status = 'active'"),
        sqlite_where=sa.text("status = 'active'"),
    )

    with op.batch_alter_table('routines', schema=None) as batch_op:
        batch_op.add_column(sa.Column('plan_id', sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f('ix_routines_plan_id'), ['plan_id'], unique=False)
        batch_op.create_foreign_key(
            'fk_routines_plan_id', 'plans', ['plan_id'], ['id'], ondelete='SET NULL'
        )

    with op.batch_alter_table('workouts', schema=None) as batch_op:
        batch_op.add_column(sa.Column('plan_id', sa.Integer(), nullable=True))
        batch_op.create_index(batch_op.f('ix_workouts_plan_id'), ['plan_id'], unique=False)
        batch_op.create_foreign_key(
            'fk_workouts_plan_id', 'plans', ['plan_id'], ['id'], ondelete='SET NULL'
        )

    _group_existing_routines()


def _as_date(value) -> date:
    """SQLite returns timestamps as strings, PostgreSQL as datetimes."""
    if value is None:
        return datetime.now(UTC).date()
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return datetime.fromisoformat(str(value)).date()


def _group_existing_routines() -> None:
    """One active plan per user who has routines, holding all of them."""
    bind = op.get_bind()
    owners = bind.execute(
        sa.text(
            "SELECT routines.user_id, MIN(routines.created_at), user_profiles.goal "
            "FROM routines "
            "LEFT JOIN user_profiles ON user_profiles.user_id = routines.user_id "
            "GROUP BY routines.user_id, user_profiles.goal"
        )
    ).all()

    now = datetime.now(UTC).replace(tzinfo=None)
    for user_id, first_routine_at, goal in owners:
        start_date = _as_date(first_routine_at)
        plan_id = bind.execute(
            sa.text(
                "INSERT INTO plans (user_id, name, focus, status, source, start_date, "
                "end_date, checkin_frequency, checkin_weekday, ended_early, "
                "created_at, updated_at) "
                "VALUES (:user_id, :name, :focus, 'active', 'migrated', :start_date, "
                "NULL, 'weekly', :weekday, :ended_early, :now, :now) "
                "RETURNING id"
            ),
            {
                "user_id": user_id,
                "name": MIGRATED_PLAN_NAME,
                "focus": goal or DEFAULT_FOCUS,
                "start_date": start_date,
                "weekday": start_date.weekday(),
                "ended_early": False,
                "now": now,
            },
        ).scalar_one()
        bind.execute(
            sa.text("UPDATE routines SET plan_id = :plan_id WHERE user_id = :user_id"),
            {"plan_id": plan_id, "user_id": user_id},
        )
        bind.execute(
            sa.text(
                "UPDATE workouts SET plan_id = :plan_id "
                "WHERE user_id = :user_id AND completed_at >= :start"
            ),
            {
                "plan_id": plan_id,
                "user_id": user_id,
                "start": datetime.combine(start_date, datetime.min.time()),
            },
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('workouts', schema=None) as batch_op:
        batch_op.drop_constraint('fk_workouts_plan_id', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_workouts_plan_id'))
        batch_op.drop_column('plan_id')

    with op.batch_alter_table('routines', schema=None) as batch_op:
        batch_op.drop_constraint('fk_routines_plan_id', type_='foreignkey')
        batch_op.drop_index(batch_op.f('ix_routines_plan_id'))
        batch_op.drop_column('plan_id')

    op.drop_index(
        'uq_plans_one_active_per_user',
        table_name='plans',
        postgresql_where=sa.text("status = 'active'"),
        sqlite_where=sa.text("status = 'active'"),
    )
    op.drop_index('ix_plans_user_id_status', table_name='plans')
    op.drop_table('plans')
