import base64
import json
import logging
from datetime import UTC, datetime

from google.auth import default as google_default_credentials
from google.auth.transport.requests import AuthorizedSession, Request
from google.oauth2 import id_token

from app.config import settings

logger = logging.getLogger(__name__)

CLOUD_TASKS_API = "https://cloudtasks.googleapis.com/v2"
CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform"
REQUEST_TIMEOUT_SECS = 10
# Path of the route Cloud Tasks calls when the rest is over.
DELIVER_PATH = "/api/notifications/rest-alert/deliver"
BEARER_PREFIX = "Bearer "


def is_configured() -> bool:
    return bool(
        settings.cloud_tasks_queue
        and settings.cloud_tasks_service_account
        and settings.backend_public_url
    )


def deliver_url() -> str:
    return f"{(settings.backend_public_url or '').rstrip('/')}{DELIVER_PATH}"


def enqueue_rest_alert(token: str, fires_at: datetime) -> None:
    """Ask Cloud Tasks to call the deliver route at `fires_at` with this token.

    Raises on any failure; the caller decides what that means for the user.
    """
    credentials, _ = google_default_credentials(scopes=[CLOUD_PLATFORM_SCOPE])
    session = AuthorizedSession(credentials)
    schedule_time = fires_at.replace(tzinfo=UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = {
        "task": {
            "scheduleTime": schedule_time,
            "httpRequest": {
                "httpMethod": "POST",
                "url": deliver_url(),
                "headers": {"Content-Type": "application/json"},
                "body": _encode_body(token),
                "oidcToken": {
                    "serviceAccountEmail": settings.cloud_tasks_service_account,
                    "audience": deliver_url(),
                },
            },
        }
    }
    response = session.post(
        f"{CLOUD_TASKS_API}/{settings.cloud_tasks_queue}/tasks",
        json=body,
        timeout=REQUEST_TIMEOUT_SECS,
    )
    response.raise_for_status()


def _encode_body(token: str) -> str:
    return base64.b64encode(json.dumps({"token": token}).encode()).decode()


def is_request_from_cloud_tasks(authorization: str | None) -> bool:
    """True if the header carries a Google-signed token for our service account."""
    if not is_configured() or not authorization:
        return False
    if not authorization.startswith(BEARER_PREFIX):
        return False
    try:
        claims = id_token.verify_oauth2_token(
            authorization.removeprefix(BEARER_PREFIX),
            Request(),
            audience=deliver_url(),
        )
    except ValueError:
        return False
    return bool(
        claims.get("email_verified")
        and claims.get("email") == settings.cloud_tasks_service_account
    )
