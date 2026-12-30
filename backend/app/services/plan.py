"""Training plans: dated blocks of training that group a user's routines.

A user has at most one active plan. Routines may belong to a plan or to none,
and a workout records the plan that was active when it was saved.
"""

from collections.abc import Sequence
from datetime import UTC, date, datetime

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Plan, Routine
from app.models.plan import ACTIVE, FINISHED, UPCOMING
from app.schemas.plan import PlanCreate, PlanEnd, PlanUpdate, check_plan_length

MANUAL_SOURCE = "manual"
ACTIVE_PLAN_TAKEN = "You already have an active plan. End it before starting another."


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail="Plan not found."
    )


def _conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=detail
    )


def get_plans(db: Session, user_id: int) -> Sequence[Plan]:
    statement = (
        select(Plan)
        .where(Plan.user_id == user_id)
        .order_by(Plan.start_date.desc(), Plan.id.desc())
    )
    return db.execute(statement).scalars().all()


def get_plan(db: Session, user_id: int, plan_id: int) -> Plan | None:
    statement = select(Plan).where(Plan.user_id == user_id, Plan.id == plan_id)
    return db.execute(statement).scalar_one_or_none()


def get_plan_or_404(db: Session, user_id: int, plan_id: int) -> Plan:
    plan = get_plan(db, user_id, plan_id)
    if plan is None:
        raise _not_found()
    return plan


def get_active_plan(db: Session, user_id: int) -> Plan | None:
    statement = select(Plan).where(Plan.user_id == user_id, Plan.status == ACTIVE)
    return db.execute(statement).scalar_one_or_none()


def _first_due_upcoming_plan(db: Session, user_id: int, today: date) -> Plan | None:
    statement = (
        select(Plan)
        .where(
            Plan.user_id == user_id,
            Plan.status == UPCOMING,
            Plan.start_date <= today,
        )
        .order_by(Plan.start_date, Plan.id)
        .limit(1)
    )
    return db.execute(statement).scalar_one_or_none()


def get_current_plan(db: Session, user_id: int, today: date) -> Plan | None:
    """The active plan, first starting an upcoming plan whose start date has come.

    An upcoming plan waits while another plan is still active.
    """
    active_plan = get_active_plan(db, user_id)
    if active_plan is not None:
        return active_plan

    due_plan = _first_due_upcoming_plan(db, user_id, today)
    if due_plan is None:
        return None
    try:
        due_plan.status = ACTIVE
        db.commit()
        db.refresh(due_plan)
    except Exception:
        db.rollback()
        raise
    return due_plan


def status_for_new_plan(
    db: Session, user_id: int, start_date: date, today: date
) -> str:
    """A new plan starting by today is active, so no other plan may be."""
    starts_now = start_date <= today
    if starts_now and get_active_plan(db, user_id) is not None:
        raise _conflict(ACTIVE_PLAN_TAKEN)
    return ACTIVE if starts_now else UPCOMING


def create_plan(db: Session, user_id: int, data: PlanCreate, today: date) -> Plan:
    plan_status = status_for_new_plan(db, user_id, data.start_date, today)

    try:
        plan = Plan(
            user_id=user_id,
            name=data.name,
            focus=data.focus,
            status=plan_status,
            source=MANUAL_SOURCE,
            start_date=data.start_date,
            end_date=data.end_date,
            checkin_frequency=data.checkin_frequency,
            checkin_weekday=data.checkin_weekday,
            notes=data.notes,
        )
        db.add(plan)
        db.commit()
        db.refresh(plan)
    except Exception:
        db.rollback()
        raise
    return plan


def update_plan(db: Session, user_id: int, plan_id: int, data: PlanUpdate) -> Plan:
    plan = get_plan_or_404(db, user_id, plan_id)
    changes = data.model_dump(exclude_unset=True)

    if "end_date" in changes:
        if plan.status == FINISHED:
            raise _conflict("A finished plan's end date cannot change.")
        try:
            check_plan_length(plan.start_date, changes["end_date"])
        except ValueError as error:
            raise _unprocessable(str(error)) from error

    try:
        for field_name, value in changes.items():
            setattr(plan, field_name, value)
        db.commit()
        db.refresh(plan)
    except Exception:
        db.rollback()
        raise
    return plan


def start_plan(db: Session, user_id: int, plan_id: int, today: date) -> Plan:
    """Start an upcoming plan today, keeping its length."""
    plan = get_plan_or_404(db, user_id, plan_id)
    if plan.status != UPCOMING:
        raise _conflict("Only an upcoming plan can be started.")
    if get_active_plan(db, user_id) is not None:
        raise _conflict(ACTIVE_PLAN_TAKEN)

    try:
        if plan.end_date is not None:
            plan.end_date = today + (plan.end_date - plan.start_date)
        plan.start_date = today
        plan.status = ACTIVE
        db.commit()
        db.refresh(plan)
    except Exception:
        db.rollback()
        raise
    return plan


def _detach_routines(db: Session, plan_id: int) -> None:
    db.execute(
        update(Routine)
        .where(Routine.plan_id == plan_id)
        .values(plan_id=None)
        .execution_options(synchronize_session=False)
    )


def mark_finished(plan: Plan, now: datetime) -> None:
    """Finish the plan now; it ended early if that is before its end date."""
    plan.status = FINISHED
    plan.ended_at = now.astimezone(UTC).replace(tzinfo=None)
    plan.ended_early = plan.end_date is not None and now.date() < plan.end_date


def end_plan(
    db: Session, user_id: int, plan_id: int, data: PlanEnd, now: datetime
) -> Plan:
    plan = get_plan_or_404(db, user_id, plan_id)
    if plan.status != ACTIVE:
        raise _conflict("Only the active plan can be ended.")

    try:
        mark_finished(plan, now)
        if data.keep_routines:
            _detach_routines(db, plan.id)
        db.commit()
        db.refresh(plan)
    except Exception:
        db.rollback()
        raise
    return plan


def delete_plan(db: Session, user_id: int, plan_id: int) -> int:
    """Delete a plan. Its routines and workouts stay, without a plan."""
    plan = get_plan_or_404(db, user_id, plan_id)
    try:
        _detach_routines(db, plan.id)
        db.delete(plan)
        db.commit()
    except Exception:
        db.rollback()
        raise
    return plan_id


def ensure_plan_belongs_to_user(db: Session, user_id: int, plan_id: int) -> None:
    """A routine can only be put in one of its owner's plans."""
    if get_plan(db, user_id, plan_id) is None:
        raise _unprocessable(f"Plan {plan_id} does not exist.")


def plan_id_for_new_routine(
    db: Session, user_id: int, plan_id_was_sent: bool, plan_id: int | None
) -> int | None:
    """A routine goes in the plan it names, or the active plan when it names none.

    Sending planId as null keeps the routine out of every plan.
    """
    if plan_id_was_sent:
        if plan_id is not None:
            ensure_plan_belongs_to_user(db, user_id, plan_id)
        return plan_id

    active_plan = get_active_plan(db, user_id)
    if active_plan is None:
        return None
    return active_plan.id
