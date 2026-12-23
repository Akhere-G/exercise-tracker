import json
import logging
from typing import Any

from pywebpush import WebPushException, webpush
from sqlalchemy.orm import Session

from app.config import settings
from app.models import NotificationSubscription

logger = logging.getLogger(__name__)

# Push services answer 404 or 410 when a subscription has been revoked.
GONE_STATUS_CODES = (404, 410)


def build_vapid_claims() -> dict[str, str] | None:
    if not settings.vapid_private_key or not settings.vapid_contact:
        return None
    contact = settings.vapid_contact
    if contact.startswith(("mailto:", "https://")):
        return {"sub": contact}
    return {"sub": f"mailto:{contact}"}


def send_push(
    db: Session,
    subscription: NotificationSubscription,
    payload: dict[str, Any],
    ttl_secs: int = 0,
    urgency: str | None = None,
) -> bool:
    """Push one message to one device. Returns True if the push service took it.

    A subscription the push service reports as gone is deleted.
    `ttl_secs` is how long the push service may hold the message for a device
    that is offline; 0 drops it if the device cannot be reached right away.
    """
    vapid_claims = build_vapid_claims()
    if vapid_claims is None:
        logger.warning("VAPID_PRIVATE_KEY or VAPID_CONTACT is not set; not sending.")
        return False

    headers = {"Urgency": urgency} if urgency else None
    try:
        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=json.dumps(payload),
            vapid_private_key=settings.vapid_private_key,
            vapid_claims=vapid_claims,
            ttl=ttl_secs,
            headers=headers,
        )
    except WebPushException as error:
        logger.warning("Could not push to subscription %s: %s", subscription.id, error)
        if (
            error.response is not None
            and error.response.status_code in GONE_STATUS_CODES
        ):
            db.delete(subscription)
            db.commit()
        return False
    return True
