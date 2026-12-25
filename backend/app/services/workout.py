import logging
from datetime import date, datetime, time, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Exercise, ExerciseMuscle, Routine, Workout, WorkoutSet
from app.schemas.workout import MAX_NEW_WORKOUT_SECS, WorkoutCreate, WorkoutUpdate
from app.services import achievement as achievement_service
from app.services import milestones as milestones_service
from app.services import plan as plan_service

logger = logging.getLogger(__name__)

ONE_WEEK = timedelta(weeks=1)


def get_workouts(
    db: Session,
    user_id: int,
    routine_id: int | None = None,
    start: date | None = None,
    end: date | None = None,
):
    stmt = _filter_workouts(_workout_query(), user_id, routine_id)
    if start is not None:
        stmt = stmt.where(Workout.completed_at >= datetime.combine(start, time.min))
    if end is not None:
        stmt = stmt.where(
            Workout.completed_at < datetime.combine(end + timedelta(days=1), time.min)
        )
    rows = db.execute(stmt).all()

    workouts = []
    for workout, routine_name in rows:
        workout.routine_name = routine_name
        workouts.append(workout)

    return workouts


def get_workout(db: Session, user_id: int, workout_id: int):
    stmt = _workout_query().where(
        Workout.user_id == user_id,
        Workout.id == workout_id,
    )
    row = db.execute(stmt).one_or_none()
    if not row:
        return None

    workout, routine_name = row
    workout.routine_name = routine_name
    return workout


def get_previous_workouts(db: Session, user_id: int, exercise_id: int):
    latest_workout_id = (
        select(Workout.id)
        .join(WorkoutSet)
        .where(
            Workout.user_id == user_id,
            WorkoutSet.exercise_id == exercise_id,
        )
        .order_by(Workout.completed_at.desc())
        .limit(1)
        .scalar_subquery()
    )

    stmt = (
        select(WorkoutSet)
        .where(
            WorkoutSet.workout_id == latest_workout_id,
            WorkoutSet.exercise_id == exercise_id,
        )
        .order_by(WorkoutSet.set_index)
    )

    return db.execute(stmt).scalars().all()


def get_previous_sets_for_exercises(
    db: Session, user_id: int, exercise_ids: list[int]
) -> dict[int, list[WorkoutSet]]:
    """Sets from the latest workout containing each exercise, keyed by exercise."""
    if not exercise_ids:
        return {}

    ranked = (
        select(
            WorkoutSet.exercise_id,
            Workout.id.label("workout_id"),
            func.row_number()
            .over(
                partition_by=WorkoutSet.exercise_id,
                order_by=(Workout.completed_at.desc(), Workout.id.desc()),
            )
            .label("rn"),
        )
        .join(Workout, Workout.id == WorkoutSet.workout_id)
        .where(
            Workout.user_id == user_id,
            WorkoutSet.exercise_id.in_(exercise_ids),
        )
        .subquery()
    )
    latest_sq = (
        select(ranked.c.exercise_id, ranked.c.workout_id)
        .where(ranked.c.rn == 1)
        .subquery()
    )
    stmt = (
        select(WorkoutSet)
        .join(
            latest_sq,
            (WorkoutSet.workout_id == latest_sq.c.workout_id)
            & (WorkoutSet.exercise_id == latest_sq.c.exercise_id),
        )
        .order_by(WorkoutSet.exercise_id, WorkoutSet.set_index)
    )

    previous: dict[int, list[WorkoutSet]] = {}
    for workout_set in db.execute(stmt).scalars():
        previous.setdefault(workout_set.exercise_id, []).append(workout_set)
    return previous


def get_stats(db: Session, user_id: int, routine_id: int | None = None):
    count_stmt = _filter_workouts(
        select(func.count()).select_from(Workout), user_id, routine_id
    )
    workout_count = db.execute(count_stmt).scalar_one()

    week_counts = _recent_week_counts(db, user_id, routine_id)
    this_week = _week_start(date.today())
    weekly_streak = _current_streak(week_counts, 1, this_week)

    return {"workoutCount": workout_count, "weeklyStreak": weekly_streak}


def calculate_current_frequency_streaks(
    db: Session,
    user_id: int,
    routine_id: int | None = None,
    this_week: date | None = None,
) -> dict[int, int]:
    week_counts = _recent_week_counts(db, user_id, routine_id)
    if not this_week:
        this_week = _week_start(date.today())

    streaks = {}
    for frequency in achievement_service.FREQUENCIES:
        streaks[frequency] = _current_streak(week_counts, frequency, this_week)
    return streaks


def create_workout(db: Session, user_id: int, workout_in: WorkoutCreate):
    duration_capped = workout_in.duration > MAX_NEW_WORKOUT_SECS
    duration = min(workout_in.duration, MAX_NEW_WORKOUT_SECS)
    active_plan = plan_service.get_active_plan(db, user_id)
    try:
        workout = Workout(
            user_id=user_id,
            routine_id=workout_in.routine_id,
            plan_id=active_plan.id if active_plan is not None else None,
            completed_at=workout_in.completed_at,
            duration=duration,
            sets=[
                _build_set(set_data, position)
                for position, set_data in enumerate(workout_in.sets)
            ],
        )
        db.add(workout)
        db.commit()
        db.refresh(workout)
    except Exception:
        db.rollback()
        raise

    _award_achievements_safely(db, user_id, workout)
    # Transient response flag; not a column.
    workout.duration_capped = duration_capped
    return workout


def update_workout(
    db: Session, user_id: int, workout_id: int, workout_in: WorkoutUpdate
):
    try:
        workout = get_workout(db, user_id, workout_id)
        if not workout:
            return None

        exercises_before_edit = _exercise_ids(workout)

        for field, value in workout_in.model_dump(
            exclude_unset=True, exclude={"sets"}
        ).items():
            setattr(workout, field, value)

        if workout_in.sets is not None:
            workout.sets.clear()
            db.flush()
            workout.sets.extend(
                _build_set(s, position) for position, s in enumerate(workout_in.sets)
            )

        db.commit()
        db.refresh(workout)
    except Exception:
        db.rollback()
        raise

    _rebuild_prs_safely(db, user_id, exercises_before_edit | _exercise_ids(workout))
    _award_achievements_safely(db, user_id, workout)
    return workout


def delete_workout(db: Session, user_id: int, workout_id: int):
    try:
        workout = get_workout(db, user_id, workout_id)
        if not workout:
            return None

        exercises_in_workout = _exercise_ids(workout)
        db.delete(workout)
        db.commit()
    except Exception:
        db.rollback()
        raise

    _rebuild_prs_safely(db, user_id, exercises_in_workout)
    return workout_id


def _workout_query():
    return (
        select(Workout, Routine.name.label("routine_name"))
        .options(
            selectinload(Workout.sets)
            .selectinload(WorkoutSet.exercise)
            .selectinload(Exercise.muscles)
            .selectinload(ExerciseMuscle.muscle)
        )
        .outerjoin(Routine, Workout.routine_id == Routine.id)
    )


def _filter_workouts(stmt, user_id: int, routine_id: int | None):
    stmt = stmt.where(Workout.user_id == user_id)
    if routine_id is not None:
        stmt = stmt.where(Workout.routine_id == routine_id)
    return stmt


def _build_set(set_data, position: int) -> WorkoutSet:
    return WorkoutSet(
        exercise_id=set_data.exercise_id,
        set_index=set_data.set_index,
        position=position,
        reps=set_data.reps,
        weight=set_data.weight,
        duration_secs=set_data.duration_secs,
        distance_meters=set_data.distance_meters,
        set_type=set_data.set_type,
        rpe=set_data.rpe,
        rir=set_data.rir,
        superset_group=set_data.superset_group,
    )


def _exercise_ids(workout: Workout) -> set[int]:
    return {workout_set.exercise_id for workout_set in workout.sets}


def _rebuild_prs_safely(db: Session, user_id: int, exercise_ids: set[int]) -> None:
    """Drop records that no longer hold now that a workout changed or went away.

    The workout is already saved, so a failure here is logged, not raised.
    """
    try:
        achievement_service.rebuild_exercise_prs(db, user_id, exercise_ids)
        db.commit()
    except Exception:
        db.rollback()
        logger.exception(
            "Could not rebuild personal records for user %s (exercises %s)",
            user_id,
            sorted(exercise_ids),
        )


def _award_achievements(db: Session, user_id: int, workout: Workout) -> None:
    achievement_service.check_and_award_prs(db, user_id, workout.id, workout)
    achievement_service.check_and_award_frequency_streaks(db, user_id, workout.id)
    milestones_service.check_and_award_milestones(db, user_id, workout)


def _award_achievements_safely(db: Session, user_id: int, workout: Workout) -> None:
    try:
        _award_achievements(db, user_id, workout)
    except Exception:
        db.rollback()
        logger.exception(
            "Could not award achievements for workout %s (user %s)",
            workout.id,
            user_id,
        )
        db.refresh(workout)


def _week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def _recent_week_counts(
    db: Session, user_id: int, routine_id: int | None
) -> dict[date, int]:
    """Workouts per week for the latest unbroken run of active weeks.

    Reads only completed_at, newest first, and stops at the first week with no
    workouts, since older history can never join the current streak.
    """
    stmt = _filter_workouts(select(Workout.completed_at), user_id, routine_id)
    stmt = stmt.where(Workout.completed_at.is_not(None))
    stmt = stmt.order_by(Workout.completed_at.desc())

    oldest_useful_week = _week_start(date.today()) - ONE_WEEK
    week_counts = {}
    previous_week = None

    result = db.execute(stmt.execution_options(yield_per=100)).scalars()
    try:
        for completed_at in result:
            week = _week_start(completed_at.date())

            if previous_week is None and week < oldest_useful_week:
                break
            if previous_week is not None and previous_week - week > ONE_WEEK:
                break

            week_counts[week] = week_counts.get(week, 0) + 1
            previous_week = week
    finally:
        result.close()

    return week_counts


def _current_streak(
    week_counts: dict[date, int], frequency: int, this_week: date
) -> int:
    week = this_week
    if week_counts.get(week, 0) < frequency:
        week -= ONE_WEEK

    streak = 0
    while week_counts.get(week, 0) >= frequency:
        streak += 1
        week -= ONE_WEEK

    return streak
