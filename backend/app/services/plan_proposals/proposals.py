"""Ask the coach to recommend changes to a plan, and keep the draft.

The coach is slow, so no database transaction is held open while it thinks:
the context is read and the transaction ended before the call, and the plan
is read again afterwards to check the reply against it and save the draft.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date

from fastapi import HTTPException, status
from pydantic import ValidationError
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.exceptions import AIUnavailable
from app.models import Plan, PlanProposal
from app.models.plan import FINISHED
from app.models.plan_proposal import DISCARDED, PENDING, SUPERSEDED
from app.schemas.plan_proposal import CoachReply, change_adapter
from app.schemas.plan_proposal import PlanProposal as PlanProposalOut
from app.services import ai as ai_service
from app.services import plan as plan_service
from app.services import profile as profile_service
from app.services.deload import naive_utc_now

from .apply import apply_selected
from .context import (
    CatalogueEntry,
    build_catalogue,
    count_all_routine_workouts,
    find_candidates,
    profile_context,
    training_history,
)
from .prompt import build_prompt, build_system_prompt
from .schedule import UserClock
from .stale import is_stale
from .state import PlanState, exercise_ids_in_plan, load_plan_state
from .validate import DraftContext, draft_changes


@dataclass(frozen=True)
class CoachRequest:
    prompt: str
    system: str
    catalogue: dict[int, CatalogueEntry]
    weight_unit: str
    clock: UserClock


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found."
    )


def _conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def require_open_plan(plan: Plan) -> None:
    """A finished plan's recommendation can only be made into a new plan."""
    if plan.status == FINISHED:
        raise _conflict(
            "A finished plan cannot change. Create a new plan from this instead."
        )


def prepare_coach_request(
    db: Session, user_id: int, plan: Plan, request_text: str, today: date
) -> CoachRequest:
    profile = profile_service.get_or_create_profile(db, user_id)
    state = load_plan_state(db, plan)
    plan_exercise_ids = exercise_ids_in_plan(state)
    catalogue = build_catalogue(find_candidates(db, plan_exercise_ids))
    exercise_names = {
        exercise_id: entry.name for exercise_id, entry in catalogue.items()
    }
    history = training_history(
        db, user_id, state.routines, plan_exercise_ids, exercise_names, naive_utc_now()
    )
    about_user = profile_context(profile)
    return CoachRequest(
        prompt=build_prompt(request_text, state, about_user, history, catalogue, today),
        system=build_system_prompt(profile.coach_persona),
        catalogue=catalogue,
        weight_unit=about_user.weight_unit,
        clock=about_user.clock,
    )


def read_reply(raw: str) -> CoachReply:
    try:
        return CoachReply.model_validate(ai_service.extract_json(raw))
    except (ValueError, ValidationError) as error:
        raise AIUnavailable("The recommendation could not be read.") from error


def to_response(proposal: PlanProposal, state: PlanState | None) -> PlanProposalOut:
    """Changes are marked stale against the plan as it is now, while pending."""
    changes = []
    for record in proposal.changes:
        change = change_adapter.validate_python(record)
        if proposal.status == PENDING and state is not None:
            change.stale = is_stale(change, state)
        changes.append(change)
    return PlanProposalOut.model_validate(
        {
            "id": proposal.id,
            "plan_id": proposal.plan_id,
            "request": proposal.request_text,
            "rationale": proposal.rationale,
            "status": proposal.status,
            "changes": changes,
            "skipped": proposal.skipped,
            "applied_change_ids": proposal.applied_change_ids,
            "created_plan_id": proposal.created_plan_id,
            "created_at": proposal.created_at,
        }
    )


def save_draft(db: Session, proposal: PlanProposal) -> None:
    """The new draft replaces any pending one, in one transaction."""
    try:
        db.execute(
            update(PlanProposal)
            .where(
                PlanProposal.plan_id == proposal.plan_id,
                PlanProposal.status == PENDING,
            )
            .values(status=SUPERSEDED)
            .execution_options(synchronize_session=False)
        )
        db.add(proposal)
        db.commit()
        db.refresh(proposal)
    except IntegrityError as error:
        db.rollback()
        raise _conflict(
            "Another recommendation for this plan was just made. Try again."
        ) from error
    except Exception:
        db.rollback()
        raise


def create_proposal(
    db: Session, user_id: int, plan_id: int, request_text: str, today: date
) -> PlanProposalOut:
    plan = plan_service.get_plan_or_404(db, user_id, plan_id)
    coach_request = prepare_coach_request(db, user_id, plan, request_text, today)
    # Ends the read transaction (keeping a profile made on first use).
    db.commit()

    raw = ai_service.generate_text(coach_request.prompt, coach_request.system)
    reply = read_reply(raw)

    plan = plan_service.get_plan_or_404(db, user_id, plan_id)
    state = load_plan_state(db, plan)
    context = DraftContext(
        state=state,
        catalogue=coach_request.catalogue,
        weight_unit=coach_request.weight_unit,
        workout_counts=count_all_routine_workouts(db, user_id, state.routines),
        clock=coach_request.clock,
    )
    draft = draft_changes(reply, context)
    proposal = PlanProposal(
        user_id=user_id,
        plan_id=plan.id,
        request_text=request_text,
        rationale=draft.rationale,
        status=PENDING,
        changes=draft.changes,
        skipped=draft.skipped,
        applied_change_ids=[],
    )
    save_draft(db, proposal)
    return to_response(proposal, state)


def _get_proposal(
    db: Session, user_id: int, plan_id: int, proposal_id: int
) -> PlanProposal:
    statement = select(PlanProposal).where(
        PlanProposal.id == proposal_id,
        PlanProposal.plan_id == plan_id,
        PlanProposal.user_id == user_id,
    )
    proposal = db.execute(statement).scalar_one_or_none()
    if proposal is None:
        raise _not_found()
    return proposal


def list_proposals(db: Session, user_id: int, plan_id: int) -> list[PlanProposalOut]:
    """Newest first."""
    plan = plan_service.get_plan_or_404(db, user_id, plan_id)
    statement = (
        select(PlanProposal)
        .where(PlanProposal.plan_id == plan.id, PlanProposal.user_id == user_id)
        .order_by(PlanProposal.created_at.desc(), PlanProposal.id.desc())
    )
    proposals: Sequence[PlanProposal] = db.execute(statement).scalars().all()
    state = load_plan_state(db, plan)
    return [to_response(proposal, state) for proposal in proposals]


def get_proposal(
    db: Session, user_id: int, plan_id: int, proposal_id: int
) -> PlanProposalOut:
    plan = plan_service.get_plan_or_404(db, user_id, plan_id)
    proposal = _get_proposal(db, user_id, plan.id, proposal_id)
    return to_response(proposal, load_plan_state(db, plan))


def discard_proposal(
    db: Session, user_id: int, plan_id: int, proposal_id: int
) -> PlanProposalOut:
    plan = plan_service.get_plan_or_404(db, user_id, plan_id)
    proposal = _get_proposal(db, user_id, plan.id, proposal_id)
    try:
        claim_discard(db, proposal.id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(proposal)
    return to_response(proposal, None)


def claim_discard(db: Session, proposal_id: int) -> None:
    """Discard only if still pending, so a discard cannot undo an apply."""
    result = db.execute(
        update(PlanProposal)
        .where(PlanProposal.id == proposal_id, PlanProposal.status == PENDING)
        .values(status=DISCARDED)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise _conflict("Only a pending recommendation can be discarded.")


def apply_proposal(
    db: Session,
    user_id: int,
    plan_id: int,
    proposal_id: int,
    change_ids: Sequence[str],
) -> PlanProposalOut:
    plan = plan_service.get_plan_or_404(db, user_id, plan_id)
    proposal = _get_proposal(db, user_id, plan.id, proposal_id)
    if proposal.status != PENDING:
        raise _conflict("This recommendation is no longer pending.")
    require_open_plan(plan)
    apply_selected(db, plan, proposal, change_ids, load_plan_state(db, plan))
    db.refresh(proposal)
    return to_response(proposal, None)
