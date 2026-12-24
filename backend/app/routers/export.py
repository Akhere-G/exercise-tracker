from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.services import export as export_service
from app.services import user as user_service

router = APIRouter(prefix="/api/export", tags=["Export"])


def _csv_response(content: str, filename: str) -> Response:
    return Response(
        content=content,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/workouts.csv")
def export_workouts(
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    return _csv_response(export_service.workouts_csv(db, user.id), "gains-workouts.csv")


@router.get("/body-weight.csv")
def export_body_weights(
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    return _csv_response(
        export_service.body_weights_csv(db, user.id), "gains-body-weight.csv"
    )


@router.get("/routines.csv")
def export_routines(
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    routine_id: Annotated[int | None, Query(alias="routineId")] = None,
):
    filename = (
        "gains-routines.csv"
        if routine_id is None
        else export_service.routine_csv_filename(db, user.id, routine_id)
    )
    return _csv_response(export_service.routines_csv(db, user.id, routine_id), filename)
