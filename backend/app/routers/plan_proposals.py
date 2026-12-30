from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.exceptions import AIUnavailable
from app.limiter import limiter, user_or_client_ip
from app.models import User
from app.schemas.plan_proposal import (
    PlanProposal,
    ProposalApply,
    ProposalCreate,
    ProposalNewPlan,
)
from app.services import plan_proposals as proposal_service
from app.services import user as user_service

router = APIRouter(prefix="/api/plans/{plan_id}/proposals", tags=["Plan proposals"])

CurrentUser = Annotated[User, Depends(user_service.get_current_user)]
Database = Annotated[Session, Depends(get_db)]


@router.post("", status_code=status.HTTP_201_CREATED, response_model=PlanProposal)
@limiter.limit("10/hour", key_func=user_or_client_ip)
def create_proposal(
    request: Request,
    user: CurrentUser,
    db: Database,
    plan_id: int,
    proposal_in: ProposalCreate,
):
    if user.is_demo:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Demo accounts cannot use the AI coach. Create an account to continue."
            ),
        )
    try:
        return proposal_service.create_proposal(
            db, user.id, plan_id, proposal_in.request, date.today()
        )
    except AIUnavailable as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The coach is unavailable right now. Try again in a moment.",
        ) from error


@router.get("", response_model=list[PlanProposal])
def list_proposals(user: CurrentUser, db: Database, plan_id: int):
    return proposal_service.list_proposals(db, user.id, plan_id)


@router.get("/{proposal_id}", response_model=PlanProposal)
def get_proposal(user: CurrentUser, db: Database, plan_id: int, proposal_id: int):
    return proposal_service.get_proposal(db, user.id, plan_id, proposal_id)


@router.post("/{proposal_id}/discard", response_model=PlanProposal)
def discard_proposal(user: CurrentUser, db: Database, plan_id: int, proposal_id: int):
    return proposal_service.discard_proposal(db, user.id, plan_id, proposal_id)


@router.post("/{proposal_id}/apply", response_model=PlanProposal)
def apply_proposal(
    user: CurrentUser,
    db: Database,
    plan_id: int,
    proposal_id: int,
    selection: ProposalApply,
):
    return proposal_service.apply_proposal(
        db, user.id, plan_id, proposal_id, selection.change_ids
    )


@router.post(
    "/{proposal_id}/create-plan",
    status_code=status.HTTP_201_CREATED,
    response_model=PlanProposal,
)
def create_plan_from_proposal(
    user: CurrentUser,
    db: Database,
    plan_id: int,
    proposal_id: int,
    request: ProposalNewPlan,
):
    return proposal_service.create_plan_from_proposal(
        db, user.id, plan_id, proposal_id, request, datetime.now(UTC), date.today()
    )
