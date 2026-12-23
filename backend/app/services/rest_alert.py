import logging
import secrets
from datetime import UTC, datetime, timedelta

import requests
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import NotificationSubscription, RestAlert
from app.services import push, task_queue

logger = logging.getLogger(__name__)

# The task fires this long after the rest ends. An app still open on screen
# cancels the alert in this gap and uses its own in-app alert instead.
FIRE_GRACE = timedelta(seconds=3)
# Least time between two rest pushes to one user, so a retry or a quick restart
# cannot buzz the phone twice.
SEND_COOLDOWN = timedelta(seconds=10)
# A rest alert that cannot be delivered within this long is no use any more.
PUSH_TTL_SECS = 120
SECS_PER_MINUTE = 60
TOKEN_BYTES = 24


def _now() -> datetime:
    """Naive UTC, which is how the database stores times."""
    return datetime.now(UTC).replace(tzinfo=None)


def format_rest(rest_secs: int) -> str:
    minutes, seconds = divmod(rest_secs, SECS_PER_MINUTE)
    return f"{minutes}:{seconds:02d}"


def schedule(
    db: Session,
    user_id: int,
    endpoint: str,
    remaining_secs: int,
    rest_secs: int,
) -> bool:
    """Replace the user's pending rest alert. Returns False if nothing was queued.

    Nothing is queued when the queue is not configured or the device has no saved
    push subscription, because there would be nobody to tell.
    """
    if not task_queue.is_configured():
        return False

    subscription = db.execute(
        select(NotificationSubscription).where(
            NotificationSubscription.user_id == user_id,
            NotificationSubscription.endpoint == endpoint,
        )
    ).scalar_one_or_none()
    if subscription is None:
        return False

    token = secrets.token_urlsafe(TOKEN_BYTES)
    fires_at = _now() + timedelta(seconds=remaining_secs) + FIRE_GRACE

    alert = db.execute(
        select(RestAlert).where(RestAlert.user_id == user_id)
    ).scalar_one_or_none()
    if alert is None:
        alert = RestAlert(user_id=user_id, subscription_id=subscription.id)
        db.add(alert)
    alert.subscription_id = subscription.id
    alert.token = token
    alert.rest_secs = rest_secs
    alert.fires_at = fires_at
    db.commit()

    try:
        task_queue.enqueue_rest_alert(token, fires_at)
    except (requests.RequestException, OSError):
        logger.exception("Could not queue the rest alert for user %s", user_id)
        cancel(db, user_id)
        return False
    return True


def cancel(db: Session, user_id: int) -> None:
    """Forget the pending alert; a task already queued for it will do nothing."""
    db.execute(
        update(RestAlert)
        .where(RestAlert.user_id == user_id)
        .values(token=None)
        .execution_options(synchronize_session=False)
    )
    db.commit()


def deliver(db: Session, token: str) -> bool:
    """Send the push for this token, once. Returns True if a push went out."""
    alert = db.execute(
        select(RestAlert).where(RestAlert.token == token)
    ).scalar_one_or_none()
    if alert is None:
        return False

    # Clearing the token is the claim: if the task is delivered twice at once,
    # only one of the two updates changes a row.
    claimed = db.execute(
        update(RestAlert)
        .where(RestAlert.id == alert.id, RestAlert.token == token)
        .values(token=None)
        .execution_options(synchronize_session=False)
    )
    db.commit()
    if claimed.rowcount != 1:
        return False

    db.refresh(alert)
    now = _now()
    if alert.last_sent_at is not None and now - alert.last_sent_at < SEND_COOLDOWN:
        return False

    subscription = db.get(NotificationSubscription, alert.subscription_id)
    if subscription is None:
        return False

    payload = {
        "title": "Rest is over",
        "message": f"Your {format_rest(alert.rest_secs)} rest is over. "
        "Time for your next set.",
        "kind": "rest",
    }
    delivered = push.send_push(
        db, subscription, payload, ttl_secs=PUSH_TTL_SECS, urgency="high"
    )
    if delivered:
        alert.last_sent_at = now
        db.commit()
    return delivered
