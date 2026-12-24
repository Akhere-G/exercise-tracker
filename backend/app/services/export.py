import csv
import io
import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    BodyWeight,
    Exercise,
    Routine,
    RoutineItem,
    Workout,
    WorkoutSet,
)

WORKOUT_COLUMNS = [
    "Date",
    "Workout Name",
    "Duration (min)",
    "Exercise Name",
    "Set Order",
    "Set Type",
    "Weight (kg)",
    "Reps",
    "RPE",
    "RIR",
    "Distance (m)",
    "Seconds",
]
BODY_WEIGHT_COLUMNS = ["Date", "Weight (kg)"]
ROUTINE_COLUMNS = [
    "Routine Name",
    "Day",
    "Start Time (UTC)",
    "Order",
    "Exercise Name",
    "Metrics",
    "Target",
    "Sets",
    "Reps",
    "Weight (kg)",
    "Duration (s)",
    "Distance (m)",
    "Rest (s)",
    "Superset Group",
]

# Routine.day is 0-6 with Monday first, matching the frontend.
DAY_NAMES = (
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
    "Sunday",
)

# Which targets each exercise `metrics` value records; the others are left blank.
METRIC_TARGETS = {
    "reps": {"reps"},
    "reps+weight": {"reps", "weight"},
    "duration": {"duration"},
    "duration+distance": {"duration", "distance"},
}

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _safe(value: Any) -> Any:
    """Stops spreadsheet apps running user text as a formula."""
    if isinstance(value, str) and value.startswith(_FORMULA_PREFIXES):
        return "'" + value
    return "" if value is None else value


def _to_csv(columns: list[str], rows: Iterable[list[Any]]) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(columns)
    for row in rows:
        writer.writerow([_safe(cell) for cell in row])
    return buffer.getvalue()


def workouts_csv(db: Session, user_id: int) -> str:
    stmt = (
        select(Workout, WorkoutSet, Exercise.name, Routine.name)
        .join(WorkoutSet, WorkoutSet.workout_id == Workout.id)
        .join(Exercise, Exercise.id == WorkoutSet.exercise_id)
        .outerjoin(Routine, Routine.id == Workout.routine_id)
        .where(Workout.user_id == user_id)
        .order_by(Workout.completed_at, Workout.id, WorkoutSet.id)
    )

    rows = [
        [
            workout.completed_at.isoformat(sep=" ", timespec="seconds"),
            routine_name or "Workout",
            round(workout.duration / 60, 1),
            exercise_name,
            workout_set.set_index,
            workout_set.set_type,
            workout_set.weight,
            workout_set.reps,
            workout_set.rpe,
            workout_set.rir,
            workout_set.distance_meters,
            workout_set.duration_secs,
        ]
        for workout, workout_set, exercise_name, routine_name in db.execute(stmt)
    ]
    return _to_csv(WORKOUT_COLUMNS, rows)


def body_weights_csv(db: Session, user_id: int) -> str:
    stmt = (
        select(BodyWeight)
        .where(BodyWeight.user_id == user_id)
        .order_by(BodyWeight.measured_on)
    )
    rows = [
        [entry.measured_on.isoformat(), entry.weight_kg]
        for entry in db.execute(stmt).scalars()
    ]
    return _to_csv(BODY_WEIGHT_COLUMNS, rows)


@dataclass
class RoutineTargets:
    """The targets of one routine item that apply to its exercise's metrics."""

    reps: int | None
    weight: float | None
    duration_secs: int | None
    distance_meters: float | None


def _routine_targets(item: RoutineItem, metrics: str) -> RoutineTargets:
    recorded = METRIC_TARGETS.get(metrics, set())
    return RoutineTargets(
        reps=item.target_reps if "reps" in recorded else None,
        weight=item.target_weight if "weight" in recorded else None,
        duration_secs=item.target_duration_secs if "duration" in recorded else None,
        distance_meters=(
            item.target_distance_meters if "distance" in recorded else None
        ),
    )


METERS_PER_KM = 1000
SECS_PER_MINUTE = 60


def _format_number(value: float) -> str:
    """60.0 reads as "60" and 62.5 stays "62.5"."""
    return f"{value:g}"


def _format_clock(total_secs: int) -> str:
    minutes, seconds = divmod(total_secs, SECS_PER_MINUTE)
    return f"{minutes:02d}:{seconds:02d}"


def _format_meters(meters: float) -> str:
    if meters >= METERS_PER_KM:
        return f"{_format_number(round(meters / METERS_PER_KM, 2))} km"
    return f"{round(meters)} m"


def _target_summary(sets: int, targets: RoutineTargets) -> str:
    """The target in the app's own words: "3 x 10 @ 60 kg", "2 km in 12:00"."""
    if targets.duration_secs and targets.distance_meters:
        distance = _format_meters(targets.distance_meters)
        return f"{distance} in {_format_clock(targets.duration_secs)}"
    if targets.reps:
        reps = f"{sets} x {targets.reps}"
        if targets.weight:
            return f"{reps} @ {_format_number(targets.weight)} kg"
        return reps
    if targets.duration_secs:
        return f"{sets} x {_format_clock(targets.duration_secs)}"
    return f"{sets} sets"


def _routine_cells(routine: Routine) -> list[Any]:
    day_name = DAY_NAMES[routine.day] if 0 <= routine.day < len(DAY_NAMES) else ""
    start_time = (
        routine.start_time.strftime("%H:%M") if routine.start_time is not None else None
    )
    return [routine.name, day_name, start_time]


def _item_cells(item: RoutineItem, exercise_name: str, metrics: str) -> list[Any]:
    targets = _routine_targets(item, metrics)
    return [
        item.order,
        exercise_name,
        metrics,
        _target_summary(item.target_sets, targets),
        item.target_sets,
        targets.reps,
        targets.weight,
        targets.duration_secs,
        targets.distance_meters,
        item.rest_secs,
        item.superset_group,
    ]


def _owned_routine_name(db: Session, user_id: int, routine_id: int) -> str:
    stmt = select(Routine.name).where(
        Routine.id == routine_id, Routine.user_id == user_id
    )
    name = db.execute(stmt).scalar_one_or_none()
    if name is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Routine not found."
        )
    return name


def routine_csv_filename(db: Session, user_id: int, routine_id: int) -> str:
    """Names the file after the routine: "Push Day" gives gains-push-day.csv."""
    name = _owned_routine_name(db, user_id, routine_id)
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name.lower()).strip("-")
    return f"gains-{slug or 'routine'}.csv"


def routines_csv(db: Session, user_id: int, routine_id: int | None = None) -> str:
    """One row per exercise in each routine; a routine with none gets one row."""
    if routine_id is not None:
        _owned_routine_name(db, user_id, routine_id)

    stmt = (
        select(Routine, RoutineItem, Exercise.name, Exercise.metrics)
        .outerjoin(RoutineItem, RoutineItem.routine_id == Routine.id)
        .outerjoin(Exercise, Exercise.id == RoutineItem.exercise_id)
        .where(Routine.user_id == user_id)
        .order_by(Routine.day, Routine.name, Routine.id, RoutineItem.order)
    )
    if routine_id is not None:
        stmt = stmt.where(Routine.id == routine_id)

    empty_item_cells = [None] * (len(ROUTINE_COLUMNS) - 3)
    rows: list[list[Any]] = []
    for routine, item, exercise_name, metrics in db.execute(stmt):
        if item is None:
            rows.append(_routine_cells(routine) + empty_item_cells)
        else:
            rows.append(
                _routine_cells(routine) + _item_cells(item, exercise_name, metrics)
            )
    return _to_csv(ROUTINE_COLUMNS, rows)
