from datetime import UTC, date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas.plan import Plan, PlanCreate, PlanEnd, PlanUpdate
from app.services import plan as plan_service
from app.services import user as user_service

router = APIRouter(prefix="/api/plans", tags=["Plans"])

CurrentUser = Annotated[User, Depends(user_service.get_current_user)]
Database = Annotated[Session, Depends(get_db)]


@router.get("", response_model=list[Plan])
def get_plans(user: CurrentUser, db: Database):
    return plan_service.get_plans(db, user.id)


@router.get("/current", response_model=Plan | None)
def get_current_plan(user: CurrentUser, db: Database):
    return plan_service.get_current_plan(db, user.id, date.today())


@router.get("/{plan_id}", response_model=Plan)
def get_plan(user: CurrentUser, db: Database, plan_id: int):
    return plan_service.get_plan_or_404(db, user.id, plan_id)


@router.post("", status_code=status.HTTP_201_CREATED, response_model=Plan)
def create_plan(user: CurrentUser, db: Database, plan: PlanCreate):
    return plan_service.create_plan(db, user.id, plan, date.today())


@router.patch("/{plan_id}", response_model=Plan)
def update_plan(user: CurrentUser, db: Database, plan_id: int, plan: PlanUpdate):
    return plan_service.update_plan(db, user.id, plan_id, plan)


@router.post("/{plan_id}/start", response_model=Plan)
def start_plan(user: CurrentUser, db: Database, plan_id: int):
    return plan_service.start_plan(db, user.id, plan_id, date.today())


@router.post("/{plan_id}/end", response_model=Plan)
def end_plan(user: CurrentUser, db: Database, plan_id: int, data: PlanEnd):
    return plan_service.end_plan(db, user.id, plan_id, data, datetime.now(UTC))


@router.delete("/{plan_id}")
def delete_plan(user: CurrentUser, db: Database, plan_id: int):
    return plan_service.delete_plan(db, user.id, plan_id)
