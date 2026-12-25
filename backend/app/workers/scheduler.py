import logging
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import Notification, NotificationSubscription, Plan, Routine, User
from app.models.plan import FINISHED
from app.services import push

logger = logging.getLogger(__name__)

# How far ahead of a routine's start time its reminder goes out.
REMINDER_LEAD = timedelta(hours=1)
# A routine is weekly, so one reminder per routine within this period is enough.
# It also stops an hourly job and a manual re-run from sending the same one twice.
REMINDER_COOLDOWN = timedelta(hours=12)

START_OF_DAY = time.min.replace(tzinfo=UTC)
END_OF_DAY = time.max.replace(tzinfo=UTC)


@dataclass(frozen=True)
class ReminderWindow:
    """Routines on this weekday starting between these two UTC times get a reminder."""

    weekday: int
    earliest: time
    latest: time


def find_reminder_windows(now: datetime) -> list[ReminderWindow]:
    """The span from now to one lead time ahead, split where it crosses midnight."""
    window_end = now + REMINDER_LEAD
    if window_end.date() == now.date():
        return [ReminderWindow(now.weekday(), now.timetz(), window_end.timetz())]
    return [
        ReminderWindow(now.weekday(), now.timetz(), END_OF_DAY),
        ReminderWindow(window_end.weekday(), START_OF_DAY, window_end.timetz()),
    ]


def send_push_to_user_subscriptions(
    db: Session,
    user_id: int,
    title: str,
    message: str,
) -> int:
    """Push a reminder to every device the user subscribed. Returns how many got it."""
    if push.build_vapid_claims() is None:
        logger.warning("VAPID_PRIVATE_KEY or VAPID_CONTACT is not set; not sending.")
        return 0

    statement = select(NotificationSubscription).where(
        NotificationSubscription.user_id == user_id,
    )
    subscriptions = db.execute(statement).scalars().all()
    if not subscriptions:
        return 0

    db.add(Notification(user_id=user_id, title=title, message=message))
    db.commit()

    payload = {"title": title, "message": message}
    delivered = 0
    for subscription in subscriptions:
        if push.send_push(db, subscription, payload):
            delivered += 1
    return delivered


def find_routines_to_remind(db: Session, now: datetime):
    window_filters = [
        and_(
            Routine.day == window.weekday,
            Routine.start_time >= window.earliest,
            Routine.start_time <= window.latest,
        )
        for window in find_reminder_windows(now)
    ]
    reminded_before = now.replace(tzinfo=None) - REMINDER_COOLDOWN
    statement = (
        select(Routine)
        .join(User, User.id == Routine.user_id)
        .outerjoin(Plan, Plan.id == Routine.plan_id)
        .where(
            User.is_demo.is_(False),
            # Routines put away with a finished plan are no longer trained.
            or_(Plan.id.is_(None), Plan.status != FINISHED),
            or_(*window_filters),
            or_(
                Routine.last_reminded_at.is_(None),
                Routine.last_reminded_at < reminded_before,
            ),
        )
    )
    return db.execute(statement).scalars().all()


def check_routine_reminders() -> None:
    db = SessionLocal()
    try:
        now = datetime.now(UTC)
        routines = find_routines_to_remind(db, now)
        logger.info("%s routine(s) due a reminder at %s UTC", len(routines), now)

        delivered_total = 0
        for routine in routines:
            delivered = send_push_to_user_subscriptions(
                db=db,
                user_id=routine.user_id,
                title="Time for Gains",
                message=f"It is time to start {routine.name}",
            )
            if delivered > 0:
                routine.last_reminded_at = now.replace(tzinfo=None)
                db.commit()
            delivered_total += delivered
        logger.info("Sent %s notification(s)", delivered_total)
    finally:
        db.close()
