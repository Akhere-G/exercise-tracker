"""What the coach is told about the user: profile, recent training, exercises.

Each signal is gathered by its own function into its own result type.
"""

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta

from sqlalchemy import Row, func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Exercise, ExerciseMuscle, UserProfile, Workout
from app.services import deload
from app.services.progression import KG_PER_LB

from .schedule import UserClock, user_clock

# The coach is offered the most popular exercises, plus every one already in
# the plan, to choose from.
MAX_CANDIDATES = 150
# How far back the coach looks at the user's training.
HISTORY_WEEKS = 8

# Working sets as deload.fetch_working_sets returns them: exercise_id,
# workout_id, completed_at, reps, weight and rpe.
WorkingSets = Sequence[Row]


def to_user_unit(weight_kg: float, unit: str) -> float:
    if unit == "lb":
        return weight_kg / KG_PER_LB
    return weight_kg


def to_kg(weight: float, unit: str) -> float:
    if unit == "lb":
        return weight * KG_PER_LB
    return weight


def format_weight(weight_kg: float, unit: str) -> str:
    return f"{round(to_user_unit(weight_kg, unit), 1):g} {unit}"


@dataclass(frozen=True)
class CatalogueEntry:
    name: str
    metrics: str
    primary_muscles: str


@dataclass(frozen=True)
class ProfileContext:
    goal: str | None
    experience: str | None
    weight_unit: str
    clock: UserClock


@dataclass(frozen=True)
class RoutineHistory:
    workout_count: int
    last_done: datetime | None


@dataclass(frozen=True)
class StalledLiftNote:
    explanation: str


@dataclass(frozen=True)
class LastWorkingSet:
    exercise_id: int
    reps: int | None
    weight_kg: float | None


@dataclass(frozen=True)
class TrainingHistory:
    workout_count: int
    by_routine: dict[int, RoutineHistory]
    stalled_lifts: list[StalledLiftNote]
    high_average_rpe: float | None
    last_sets: list[LastWorkingSet]


def find_candidates(
    db: Session, exercise_ids_in_plan: Collection[int]
) -> list[Exercise]:
    """Every exercise in the plan, then the most popular others."""
    with_muscles = selectinload(Exercise.muscles).selectinload(ExerciseMuscle.muscle)
    in_plan_statement = (
        select(Exercise)
        .where(Exercise.id.in_(list(exercise_ids_in_plan)))
        .options(with_muscles)
        .order_by(Exercise.id)
    )
    popular_statement = (
        select(Exercise)
        .options(with_muscles)
        .order_by(Exercise.priority.asc(), Exercise.id)
        .limit(MAX_CANDIDATES)
    )
    candidates = list(db.execute(in_plan_statement).scalars())
    seen_ids = {exercise.id for exercise in candidates}
    for exercise in db.execute(popular_statement).scalars():
        if exercise.id not in seen_ids:
            candidates.append(exercise)
            seen_ids.add(exercise.id)
    return candidates


def primary_muscles(exercise: Exercise) -> str:
    names = [
        link.muscle.name
        for link in exercise.muscles
        if link.contribution_type == "primary"
    ]
    return ", ".join(names)


def build_catalogue(candidates: Sequence[Exercise]) -> dict[int, CatalogueEntry]:
    catalogue = {}
    for exercise in candidates:
        catalogue[exercise.id] = CatalogueEntry(
            name=exercise.name,
            metrics=exercise.metrics,
            primary_muscles=primary_muscles(exercise),
        )
    return catalogue


def profile_context(profile: UserProfile) -> ProfileContext:
    """Only what helps plan training; never the user's name or email."""
    return ProfileContext(
        goal=profile.goal,
        experience=profile.experience,
        weight_unit=profile.weight_unit,
        clock=user_clock(profile.timezone),
    )


def history_start(now: datetime) -> datetime:
    return now - timedelta(weeks=HISTORY_WEEKS)


def count_routine_workouts(
    db: Session, user_id: int, routine_ids: Collection[int], since: datetime
) -> dict[int, RoutineHistory]:
    statement = (
        select(
            Workout.routine_id, func.count(Workout.id), func.max(Workout.completed_at)
        )
        .where(
            Workout.user_id == user_id,
            Workout.routine_id.in_(list(routine_ids)),
            Workout.completed_at >= since,
        )
        .group_by(Workout.routine_id)
    )
    history = {}
    for routine_id, workout_count, last_done in db.execute(statement).all():
        history[routine_id] = RoutineHistory(workout_count, last_done)
    return history


def count_all_routine_workouts(
    db: Session, user_id: int, routine_ids: Collection[int]
) -> dict[int, int]:
    """Every workout ever logged from each routine, kept if the routine goes."""
    statement = (
        select(Workout.routine_id, func.count(Workout.id))
        .where(Workout.user_id == user_id, Workout.routine_id.in_(list(routine_ids)))
        .group_by(Workout.routine_id)
    )
    return dict(db.execute(statement).all())


def count_workouts(working_sets: WorkingSets) -> int:
    return len({working_set.workout_id for working_set in working_sets})


def find_stalled_lifts(
    working_sets: WorkingSets, exercise_names: dict[int, str]
) -> list[StalledLiftNote]:
    """Empty when there is too little history to judge, as deload decides."""
    notes = []
    for lift in deload.find_plateaued_lifts(working_sets):
        name = exercise_names.get(lift.exercise_id, f"Exercise {lift.exercise_id}")
        notes.append(StalledLiftNote(deload.explain_plateau(lift, name)))
    return notes


def find_last_working_sets(
    working_sets: WorkingSets, exercise_ids: Collection[int]
) -> list[LastWorkingSet]:
    """The latest working set of each plan exercise; sets come oldest first."""
    latest_by_exercise: dict[int, LastWorkingSet] = {}
    for working_set in working_sets:
        if working_set.exercise_id not in exercise_ids:
            continue
        latest_by_exercise[working_set.exercise_id] = LastWorkingSet(
            exercise_id=working_set.exercise_id,
            reps=working_set.reps,
            weight_kg=working_set.weight,
        )
    return list(latest_by_exercise.values())


def training_history(
    db: Session,
    user_id: int,
    routine_ids: Collection[int],
    plan_exercise_ids: Collection[int],
    exercise_names: dict[int, str],
    now: datetime,
) -> TrainingHistory:
    since = history_start(now)
    working_sets = deload.fetch_working_sets(db, user_id, since)
    return TrainingHistory(
        workout_count=count_workouts(working_sets),
        by_routine=count_routine_workouts(db, user_id, routine_ids, since),
        stalled_lifts=find_stalled_lifts(working_sets, exercise_names),
        high_average_rpe=deload.find_high_average_rpe(working_sets, now),
        last_sets=find_last_working_sets(working_sets, plan_exercise_ids),
    )
