from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..limiter import limiter
from ..models import User
from ..schemas.notification import NotificationBase as Notification
from ..schemas.notification import (
    RestAlertDeliver,
    RestAlertSchedule,
    SubscriptionCreate,
)
from ..services import notification as notification_service
from ..services import rest_alert as rest_alert_service
from ..services import task_queue
from ..services import user as user_service

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])


@router.get("", response_model=list[Notification])
def get_notifications_route(
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    return notification_service.get_notifications(db, user.id)


@router.patch("/{notification_id}/read", response_model=Notification)
def read_notification(
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
    notification_id: int,
):
    notification = notification_service.read_notifications(db, user.id, notification_id)

    if not notification:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )

    return notification


@router.post("/subscribe", status_code=status.HTTP_201_CREATED)
def save_subscription_route(
    sub: SubscriptionCreate,
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    if user.is_demo:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Notifications are disabled in demo mode.",
        )

    notification_service.save_subscription(
        db=db,
        user_id=user.id,
        endpoint=sub.endpoint,
        p256dh=sub.keys.p256dh,
        auth=sub.keys.auth,
    )

    return {"status": "ok"}


def _refuse_demo_user(user: User) -> None:
    if user.is_demo:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Notifications are disabled in demo mode.",
        )


@router.put("/rest-alert")
@limiter.limit("60/minute")
def schedule_rest_alert_route(
    request: Request,
    body: RestAlertSchedule,
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    _refuse_demo_user(user)
    scheduled = rest_alert_service.schedule(
        db=db,
        user_id=user.id,
        endpoint=body.endpoint,
        remaining_secs=body.remaining_secs,
        rest_secs=body.rest_secs,
    )
    return {"scheduled": scheduled}


@router.delete("/rest-alert", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("60/minute")
def cancel_rest_alert_route(
    request: Request,
    user: Annotated[User, Depends(user_service.get_current_user)],
    db: Annotated[Session, Depends(get_db)],
):
    rest_alert_service.cancel(db, user.id)


@router.post("/rest-alert/deliver")
def deliver_rest_alert_route(
    body: RestAlertDeliver,
    db: Annotated[Session, Depends(get_db)],
    authorization: Annotated[str | None, Header()] = None,
):
    """Called by Cloud Tasks, not by a user: it proves who it is with a Google token."""
    if not task_queue.is_request_from_cloud_tasks(authorization):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not a call from the task queue.",
        )
    # Always answer 200: a retry minutes later would buzz a phone for a rest that
    # ended long ago.
    return {"sent": rest_alert_service.deliver(db, body.token)}
