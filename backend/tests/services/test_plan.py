from datetime import UTC, date, datetime, time

import pytest
from fastapi import HTTPException

from app.models import Plan, Routine
from app.schemas.plan import PlanCreate, PlanEnd, PlanUpdate
from app.services import plan as plan_service
from app.workers import scheduler

TODAY = date(2026, 10, 21)


def _plan_data(**overrides) -> PlanCreate:
    values = {
        "name": "Strength block",
        "focus": "strength",
        "start_date": TODAY,
        "end_date": date(2026, 12, 16),
        **overrides,
    }
    return PlanCreate(**values)


def _create(db, user, **overrides) -> Plan:
    return plan_service.create_plan(db, user.id, _plan_data(**overrides), TODAY)


def _add_routine(db, user, plan: Plan | None, **columns) -> Routine:
    routine = Routine(
        name="Push",
        user_id=user.id,
        day=0,
        plan_id=plan.id if plan else None,
        **columns,
    )
    db.add(routine)
    db.commit()
    return routine


def test_a_plan_starting_today_is_active(db, user):
    assert _create(db, user).status == "active"


def test_a_plan_starting_later_is_upcoming(db, user):
    plan = _create(db, user, start_date=date(2026, 11, 2), end_date=date(2026, 12, 28))

    assert plan.status == "upcoming"
    assert plan_service.get_active_plan(db, user.id) is None


def test_a_second_active_plan_is_refused(db, user):
    _create(db, user)

    with pytest.raises(HTTPException) as error:
        _create(db, user, name="Another")

    assert error.value.status_code == 409


def test_an_upcoming_plan_can_wait_behind_the_active_plan(db, user):
    _create(db, user)

    later = _create(db, user, start_date=date(2027, 1, 4), end_date=date(2027, 3, 1))

    assert later.status == "upcoming"


def test_an_upcoming_plan_becomes_current_on_its_start_date(db, user):
    plan = _create(db, user, start_date=date(2026, 11, 2), end_date=date(2026, 12, 28))

    assert plan_service.get_current_plan(db, user.id, date(2026, 11, 1)) is None
    current = plan_service.get_current_plan(db, user.id, date(2026, 11, 2))

    assert current is not None
    assert current.id == plan.id
    assert current.status == "active"


def test_a_due_upcoming_plan_waits_while_another_plan_is_active(db, user):
    active = _create(db, user)
    _create(db, user, start_date=date(2026, 11, 2), end_date=date(2026, 12, 28))

    current = plan_service.get_current_plan(db, user.id, date(2026, 11, 9))

    assert current is not None
    assert current.id == active.id


def test_starting_an_upcoming_plan_early_keeps_its_length(db, user):
    plan = _create(db, user, start_date=date(2026, 11, 2), end_date=date(2026, 12, 28))

    started = plan_service.start_plan(db, user.id, plan.id, TODAY)

    assert started.status == "active"
    assert started.start_date == TODAY
    assert started.end_date == date(2026, 12, 16)


def test_only_an_upcoming_plan_can_be_started(db, user):
    plan = _create(db, user)

    with pytest.raises(HTTPException) as error:
        plan_service.start_plan(db, user.id, plan.id, TODAY)

    assert error.value.status_code == 409


def test_ending_early_keeps_the_routines_in_use_without_a_plan(db, user):
    plan = _create(db, user)
    routine = _add_routine(db, user, plan)
    now = datetime(2026, 11, 4, 12, tzinfo=UTC)

    ended = plan_service.end_plan(db, user.id, plan.id, PlanEnd(), now)

    db.refresh(routine)
    assert ended.status == "finished"
    assert ended.ended_early is True
    assert ended.ended_at == datetime(2026, 11, 4, 12)
    assert routine.plan_id is None


def test_ending_on_time_can_put_the_routines_away_with_the_plan(db, user):
    plan = _create(db, user)
    routine = _add_routine(db, user, plan)
    now = datetime(2026, 12, 16, 12, tzinfo=UTC)

    ended = plan_service.end_plan(
        db, user.id, plan.id, PlanEnd(keep_routines=False), now
    )

    db.refresh(routine)
    assert ended.ended_early is False
    assert routine.plan_id == plan.id


def test_only_the_active_plan_can_be_ended(db, user):
    plan = _create(db, user, start_date=date(2026, 11, 2), end_date=date(2026, 12, 28))

    with pytest.raises(HTTPException) as error:
        plan_service.end_plan(db, user.id, plan.id, PlanEnd(), datetime.now(UTC))

    assert error.value.status_code == 409


def test_an_end_date_too_close_to_the_start_is_refused(db, user):
    plan = _create(db, user)

    with pytest.raises(HTTPException) as error:
        plan_service.update_plan(
            db, user.id, plan.id, PlanUpdate(end_date=date(2026, 10, 25))
        )

    assert error.value.status_code == 422


def test_a_finished_plans_end_date_cannot_change(db, user):
    plan = _create(db, user)
    plan_service.end_plan(db, user.id, plan.id, PlanEnd(), datetime.now(UTC))

    with pytest.raises(HTTPException) as error:
        plan_service.update_plan(
            db, user.id, plan.id, PlanUpdate(end_date=date(2027, 1, 6))
        )

    assert error.value.status_code == 409


def test_deleting_a_plan_keeps_its_routines(db, user):
    plan = _create(db, user)
    routine = _add_routine(db, user, plan)

    plan_service.delete_plan(db, user.id, plan.id)

    db.refresh(routine)
    assert routine.plan_id is None
    assert plan_service.get_plans(db, user.id) == []


def test_a_new_routine_joins_the_active_plan_unless_told_otherwise(db, user):
    plan = _create(db, user)

    assert plan_service.plan_id_for_new_routine(db, user.id, False, None) == plan.id
    assert plan_service.plan_id_for_new_routine(db, user.id, True, None) is None


def test_a_new_routine_has_no_plan_when_none_is_active(db, user):
    assert plan_service.plan_id_for_new_routine(db, user.id, False, None) is None


def test_routines_put_away_with_a_finished_plan_are_not_reminded(db, user):
    plan = _create(db, user)
    reminder_columns = {"start_time": time(7, 0, tzinfo=UTC)}
    _add_routine(db, user, plan, **reminder_columns)
    plan_service.end_plan(
        db, user.id, plan.id, PlanEnd(keep_routines=False), datetime.now(UTC)
    )
    _add_routine(db, user, None, **reminder_columns)
    monday_morning = datetime(2026, 10, 19, 6, 30, tzinfo=UTC)

    due = scheduler.find_routines_to_remind(db, monday_morning)

    assert [routine.plan_id for routine in due] == [None]
