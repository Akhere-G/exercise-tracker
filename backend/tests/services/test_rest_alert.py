from datetime import UTC, datetime, timedelta

import pytest
import requests
from pywebpush import WebPushException

from app.models import NotificationSubscription, RestAlert
from app.services import push, rest_alert, task_queue

ENDPOINT = "https://fcm.googleapis.com/fcm/send/abc"


class FakeResponse:
    def __init__(self, status_code):
        self.status_code = status_code


@pytest.fixture
def configured(monkeypatch):
    monkeypatch.setattr(task_queue.settings, "cloud_tasks_queue", "projects/p/q")
    monkeypatch.setattr(task_queue.settings, "cloud_tasks_service_account", "sa@x")
    monkeypatch.setattr(task_queue.settings, "backend_public_url", "https://api.test")
    monkeypatch.setattr(push.settings, "vapid_private_key", "key")
    monkeypatch.setattr(push.settings, "vapid_contact", "me@example.com")


@pytest.fixture
def queued(configured, monkeypatch):
    tasks = []
    monkeypatch.setattr(
        task_queue,
        "enqueue_rest_alert",
        lambda token, fires_at: tasks.append((token, fires_at)),
    )
    return tasks


@pytest.fixture
def pushes(monkeypatch):
    sent = []
    monkeypatch.setattr(push, "webpush", lambda **kwargs: sent.append(kwargs))
    return sent


@pytest.fixture
def subscription(db, user):
    sub = NotificationSubscription(
        user_id=user.id, endpoint=ENDPOINT, p256dh="p", auth="a"
    )
    db.add(sub)
    db.commit()
    return sub


def _schedule(db, user, remaining=60, rest=90):
    return rest_alert.schedule(db, user.id, ENDPOINT, remaining, rest)


def _only_alert(db):
    db.expire_all()
    return db.query(RestAlert).one()


def test_nothing_is_queued_when_the_queue_is_not_configured(db, user, subscription):
    assert _schedule(db, user) is False
    assert db.query(RestAlert).count() == 0


def test_nothing_is_queued_for_a_device_with_no_subscription(db, user, queued):
    assert _schedule(db, user) is False
    assert queued == []


def test_another_users_subscription_cannot_be_used(
    db, user, subscription, queued, other_headers
):
    from app.models import User

    other = db.query(User).filter(User.email == "other@example.com").one()

    assert rest_alert.schedule(db, other.id, ENDPOINT, 60, 90) is False
    assert queued == []


def test_a_task_is_queued_just_after_the_rest_ends(db, user, subscription, queued):
    before = datetime.now(UTC).replace(tzinfo=None)

    assert _schedule(db, user, remaining=60) is True

    ((token, fires_at),) = queued
    expected = before + timedelta(seconds=60) + rest_alert.FIRE_GRACE
    assert abs(fires_at - expected) < timedelta(seconds=2)
    assert _only_alert(db).token == token


def test_changing_the_timer_replaces_the_pending_alert(db, user, subscription, queued):
    _schedule(db, user)
    _schedule(db, user, remaining=75)

    assert len(queued) == 2
    assert queued[0][0] != queued[1][0]
    assert db.query(RestAlert).count() == 1
    assert _only_alert(db).token == queued[1][0]


def test_a_failed_queue_call_leaves_nothing_pending(
    db, user, subscription, configured, monkeypatch
):
    def fail(token, fires_at):
        raise requests.ConnectionError("down")

    monkeypatch.setattr(task_queue, "enqueue_rest_alert", fail)

    assert _schedule(db, user) is False
    assert _only_alert(db).token is None


def test_the_push_says_which_rest_ended(db, user, subscription, queued, pushes):
    _schedule(db, user, rest=90)

    assert rest_alert.deliver(db, queued[0][0]) is True

    (sent,) = pushes
    assert "1:30" in sent["data"]
    assert sent["ttl"] == rest_alert.PUSH_TTL_SECS
    assert sent["headers"] == {"Urgency": "high"}
    assert sent["subscription_info"]["endpoint"] == ENDPOINT


def test_a_cancelled_alert_sends_nothing(db, user, subscription, queued, pushes):
    _schedule(db, user)
    rest_alert.cancel(db, user.id)

    assert rest_alert.deliver(db, queued[0][0]) is False
    assert pushes == []


def test_an_alert_replaced_by_a_newer_one_sends_nothing(
    db, user, subscription, queued, pushes
):
    _schedule(db, user)
    _schedule(db, user, remaining=75)

    assert rest_alert.deliver(db, queued[0][0]) is False
    assert pushes == []


def test_a_task_delivered_twice_sends_one_push(db, user, subscription, queued, pushes):
    _schedule(db, user)

    rest_alert.deliver(db, queued[0][0])
    rest_alert.deliver(db, queued[0][0])

    assert len(pushes) == 1


def test_an_unknown_token_sends_nothing(db, pushes):
    assert rest_alert.deliver(db, "nope") is False
    assert pushes == []


def test_a_second_push_inside_the_cooldown_is_dropped(
    db, user, subscription, queued, pushes
):
    _schedule(db, user)
    rest_alert.deliver(db, queued[0][0])
    _schedule(db, user)

    assert rest_alert.deliver(db, queued[1][0]) is False
    assert len(pushes) == 1


def test_a_push_after_the_cooldown_is_sent(db, user, subscription, queued, pushes):
    _schedule(db, user)
    rest_alert.deliver(db, queued[0][0])
    alert = _only_alert(db)
    alert.last_sent_at -= rest_alert.SEND_COOLDOWN + timedelta(seconds=1)
    db.commit()
    _schedule(db, user)

    assert rest_alert.deliver(db, queued[1][0]) is True
    assert len(pushes) == 2


def test_a_revoked_subscription_is_removed(db, user, subscription, queued, monkeypatch):
    def gone(**kwargs):
        raise WebPushException("gone", response=FakeResponse(410))

    monkeypatch.setattr(push, "webpush", gone)
    _schedule(db, user)

    assert rest_alert.deliver(db, queued[0][0]) is False
    db.expire_all()
    assert db.query(NotificationSubscription).count() == 0
    assert db.query(RestAlert).count() == 0


def test_a_failed_push_does_not_start_the_cooldown(
    db, user, subscription, queued, monkeypatch
):
    def fail(**kwargs):
        raise WebPushException("busy", response=FakeResponse(503))

    monkeypatch.setattr(push, "webpush", fail)
    _schedule(db, user)
    rest_alert.deliver(db, queued[0][0])

    assert _only_alert(db).last_sent_at is None


def test_nothing_is_sent_without_vapid_settings(
    db, user, subscription, queued, pushes, monkeypatch
):
    monkeypatch.setattr(push.settings, "vapid_private_key", None)
    _schedule(db, user)

    assert rest_alert.deliver(db, queued[0][0]) is False
    assert pushes == []


@pytest.mark.parametrize(
    "claims, expected",
    [
        ({"email": "sa@x", "email_verified": True}, True),
        ({"email": "someone@else", "email_verified": True}, False),
        ({"email": "sa@x", "email_verified": False}, False),
    ],
)
def test_only_our_service_account_passes_the_token_check(
    configured, monkeypatch, claims, expected
):
    monkeypatch.setattr(
        task_queue.id_token, "verify_oauth2_token", lambda *a, **k: claims
    )

    assert task_queue.is_request_from_cloud_tasks("Bearer abc") is expected


def test_a_bad_token_fails_the_check(configured, monkeypatch):
    def invalid(*args, **kwargs):
        raise ValueError("bad signature")

    monkeypatch.setattr(task_queue.id_token, "verify_oauth2_token", invalid)

    assert task_queue.is_request_from_cloud_tasks("Bearer abc") is False


@pytest.mark.parametrize("header", [None, "", "abc", "Basic abc"])
def test_a_missing_or_malformed_header_fails_the_check(configured, header):
    assert task_queue.is_request_from_cloud_tasks(header) is False


def test_the_check_fails_when_the_queue_is_not_configured():
    assert task_queue.is_request_from_cloud_tasks("Bearer abc") is False
