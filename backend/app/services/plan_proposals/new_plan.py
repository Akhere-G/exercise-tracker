"""Make a new plan from a proposal, leaving the original plan as a record.

Every routine of the original is copied into the new plan and the ticked
changes are made to the copies, so the original keeps its routines as they
were. The original is finished first (unless it already is), since a user has
at most one active plan. Everything happens in one transaction, or nothing does.
"""

from collections.abc import Sequence
from datetime import date, datetime

from fastapi import HTTPException, status
from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Plan, PlanProposal, Routine, RoutineItem
from app.models.plan import FINISHED, UPCOMING
from app.models.plan_proposal import PENDING
from app.schemas.plan_proposal import PlanProposal as PlanProposalOut
from app.schemas.plan_proposal import ProposalChange, ProposalNewPlan
from app.services import plan as plan_service

from .apply import (
    check_no_edits_in_deleted_routines,
    check_none_stale,
    check_routine_count,
    claim_proposal,
    select_changes,
    write_changes,
)
from .proposals import _get_proposal, to_response
from .state import ITEM_COLUMNS, PlanState, load_plan_routines, load_plan_state

# A plan made from a coach's recommendation.
AI_SOURCE = "ai"


def _conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def check_selection(
    proposal: PlanProposal, change_ids: Sequence[str], state: PlanState
) -> list[ProposalChange]:
    """The ticked changes, checked against the original plan as it is now."""
    selected = select_changes(proposal, change_ids)
    check_no_edits_in_deleted_routines(selected)
    check_none_stale(selected, state)
    check_routine_count(selected, state)
    return selected


def finish_original(original: Plan, now: datetime) -> None:
    """End an active or upcoming original now; a finished one stays as it was.

    Its routines stay on it. An upcoming plan never ran, so it ended early.
    """
    if original.status == FINISHED:
        return
    never_ran = original.status == UPCOMING
    plan_service.mark_finished(original, now)
    if never_ran:
        original.ended_early = True


def add_new_plan(db: Session, original: Plan, plan_status: str) -> Plan:
    """A copy of the original's settings; the ticked changes and the user's
    name and dates are set afterwards."""
    new_plan = Plan(
        user_id=original.user_id,
        name=original.name,
        focus=original.focus,
        status=plan_status,
        source=AI_SOURCE,
        start_date=original.start_date,
        end_date=original.end_date,
        checkin_frequency=original.checkin_frequency,
        checkin_weekday=original.checkin_weekday,
        previous_plan_id=original.id,
        notes=original.notes,
    )
    db.add(new_plan)
    db.flush()
    return new_plan


def copy_item(item: RoutineItem) -> RoutineItem:
    columns = {column: getattr(item, column) for column in ITEM_COLUMNS}
    return RoutineItem(exercise_id=item.exercise_id, **columns)


def copy_routines(db: Session, original: Plan, new_plan: Plan) -> dict[int, Routine]:
    """Copy every routine of the original into the new plan, keyed by the id of
    the routine each was copied from. Workouts stay with the original routines."""
    copies = {}
    for routine in load_plan_routines(db, original.id):
        copy = Routine(
            name=routine.name,
            user_id=routine.user_id,
            plan_id=new_plan.id,
            day=routine.day,
            start_time=routine.start_time,
        )
        ordered_items = sorted(routine.routine_items, key=lambda item: item.order)
        for item in ordered_items:
            copy.routine_items.append(copy_item(item))
        db.add(copy)
        copies[routine.id] = copy
    db.flush()
    return copies


def record_created_plan(db: Session, proposal_id: int, new_plan_id: int) -> None:
    db.execute(
        update(PlanProposal)
        .where(PlanProposal.id == proposal_id)
        .values(created_plan_id=new_plan_id)
        .execution_options(synchronize_session=False)
    )


def set_requested_details(new_plan: Plan, request: ProposalNewPlan) -> None:
    """The user's name and dates win over a ticked name or end date."""
    new_plan.name = request.name
    new_plan.start_date = request.start_date
    new_plan.end_date = request.end_date


def make_new_plan(
    db: Session,
    original: Plan,
    proposal: PlanProposal,
    request: ProposalNewPlan,
    now: datetime,
    today: date,
) -> None:
    selected = check_selection(
        proposal, request.change_ids, load_plan_state(db, original)
    )
    # Claimed before anything else is written, so a second request stops here.
    claim_proposal(db, proposal.id, [change.id for change in selected])
    finish_original(original, now)
    # The original must stop being active before another plan can be.
    db.flush()
    plan_status = plan_service.status_for_new_plan(
        db, original.user_id, request.start_date, today
    )
    new_plan = add_new_plan(db, original, plan_status)
    record_created_plan(db, proposal.id, new_plan.id)
    routine_copies = copy_routines(db, original, new_plan)
    write_changes(db, new_plan, selected, routine_copies)
    set_requested_details(new_plan, request)


def create_plan_from_proposal(
    db: Session,
    user_id: int,
    plan_id: int,
    proposal_id: int,
    request: ProposalNewPlan,
    now: datetime,
    today: date,
) -> PlanProposalOut:
    original = plan_service.get_plan_or_404(db, user_id, plan_id)
    proposal = _get_proposal(db, user_id, original.id, proposal_id)
    if proposal.status != PENDING:
        raise _conflict("This recommendation is no longer pending.")
    try:
        make_new_plan(db, original, proposal, request, now, today)
        db.commit()
    except IntegrityError as error:
        # Another plan became active meanwhile (one active plan per user).
        db.rollback()
        raise _conflict(plan_service.ACTIVE_PLAN_TAKEN) from error
    except Exception:
        db.rollback()
        raise
    db.refresh(proposal)
    return to_response(proposal, None)
