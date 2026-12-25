import os
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.models import Routine, User, UserProfile, Workout

BACKEND = Path(__file__).resolve().parents[2]
PLANS_REVISION = "c569d17d9bbc"


def _alembic(url: str, *args: str) -> None:
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND,
        env={**os.environ, "DATABASE_URL": url},
        capture_output=True,
        check=False,
        text=True,
    )
    assert result.returncode == 0, result.stderr


def _add_user(session, name: str, goal: str | None = None) -> User:
    user = User(username=name, email=f"{name}@example.com", password_hash="x")
    session.add(user)
    session.flush()
    if goal is not None:
        session.add(UserProfile(user_id=user.id, goal=goal))
    return user


def _add_routine(session, user: User, created_at: datetime) -> None:
    session.add(Routine(name="Push", user_id=user.id, day=0, created_at=created_at))


def _add_workout(session, user: User, completed_at: datetime) -> None:
    session.add(Workout(user_id=user.id, completed_at=completed_at, duration=60))


@pytest.mark.slow
def test_existing_routines_are_grouped_into_one_plan_per_user(tmp_path):
    url = f"sqlite:///{tmp_path / 'plans.db'}"
    engine = create_engine(url)
    Base.metadata.create_all(engine)
    with sessionmaker(bind=engine)() as session:
        lifter = _add_user(session, "lifter", goal="strength")
        _add_routine(session, lifter, datetime(2026, 3, 2, 9))
        _add_routine(session, lifter, datetime(2026, 4, 1, 9))
        _add_workout(session, lifter, datetime(2026, 1, 5, 9))
        _add_workout(session, lifter, datetime(2026, 3, 9, 9))
        no_profile = _add_user(session, "noprofile")
        _add_routine(session, no_profile, datetime(2026, 6, 1, 9))
        _add_user(session, "norutines", goal="fat_loss")
        session.commit()

    _alembic(url, "stamp", PLANS_REVISION)
    _alembic(url, "downgrade", "-1")
    _alembic(url, "upgrade", PLANS_REVISION)

    with engine.connect() as connection:
        plans = connection.execute(
            text(
                "SELECT users.username, plans.name, plans.focus, plans.status, "
                "plans.source, plans.start_date, plans.end_date, plans.id "
                "FROM plans JOIN users ON users.id = plans.user_id "
                "ORDER BY users.username"
            )
        ).all()
        assert [row[:7] for row in plans] == [
            ("lifter", "My plan", "strength", "active", "migrated", "2026-03-02", None),
            (
                "noprofile",
                "My plan",
                "general",
                "active",
                "migrated",
                "2026-06-01",
                None,
            ),
        ]

        lifter_plan_id = plans[0][7]
        routine_plans = connection.execute(
            text("SELECT plan_id FROM routines WHERE user_id = 1")
        ).scalars()
        assert set(routine_plans) == {lifter_plan_id}

        workout_plans = connection.execute(
            text("SELECT plan_id FROM workouts ORDER BY completed_at")
        ).scalars()
        # Only workouts from the plan's start onward count toward it.
        assert list(workout_plans) == [None, lifter_plan_id]
