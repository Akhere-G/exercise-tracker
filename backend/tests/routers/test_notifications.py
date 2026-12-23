import pytest

KEYS = {"p256dh": "p", "auth": "a"}


@pytest.mark.parametrize(
    "endpoint",
    [
        "https://fcm.googleapis.com/fcm/send/abc",
        "https://updates.push.services.mozilla.com/wpush/v2/abc",
        "https://web.push.apple.com/abc",
        "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ],
)
def test_a_browser_push_endpoint_is_accepted(client, auth_headers, endpoint):
    response = client.post(
        "/api/notifications/subscribe",
        json={"endpoint": endpoint, "keys": KEYS},
        headers=auth_headers,
    )

    assert response.status_code == 201


@pytest.mark.parametrize(
    "endpoint",
    [
        "http://169.254.169.254/latest/meta-data",
        "https://169.254.169.254/latest",
        "http://fcm.googleapis.com/fcm/send/abc",
        "https://fcm.googleapis.com.evil.example/send",
        "https://evilfcm.googleapis.com@127.0.0.1/",
        "https://fcm.googleapis.com:8443/fcm/send/abc",
        "not a url",
    ],
)
def test_an_endpoint_that_is_not_a_push_service_is_refused(
    client, auth_headers, endpoint
):
    response = client.post(
        "/api/notifications/subscribe",
        json={"endpoint": endpoint, "keys": KEYS},
        headers=auth_headers,
    )

    assert response.status_code == 422


REST_ALERT = {
    "endpoint": "https://fcm.googleapis.com/fcm/send/abc",
    "remainingSecs": 60,
    "restSecs": 90,
}


def test_a_rest_alert_is_not_scheduled_when_the_queue_is_not_configured(
    client, auth_headers
):
    response = client.put(
        "/api/notifications/rest-alert", json=REST_ALERT, headers=auth_headers
    )

    assert response.status_code == 200
    assert response.json() == {"scheduled": False}


@pytest.mark.parametrize(
    "change",
    [{"remainingSecs": -1}, {"remainingSecs": 3601}, {"restSecs": 0}],
)
def test_a_rest_alert_with_out_of_range_times_is_refused(client, auth_headers, change):
    response = client.put(
        "/api/notifications/rest-alert",
        json={**REST_ALERT, **change},
        headers=auth_headers,
    )

    assert response.status_code == 422


def test_a_rest_alert_can_be_cancelled(client, auth_headers):
    response = client.delete("/api/notifications/rest-alert", headers=auth_headers)

    assert response.status_code == 204


def test_the_demo_user_cannot_schedule_a_rest_alert(client, db, auth_headers, user):
    user.is_demo = True
    db.commit()

    response = client.put(
        "/api/notifications/rest-alert", json=REST_ALERT, headers=auth_headers
    )

    assert response.status_code == 403


def test_the_deliver_route_refuses_a_caller_without_a_google_token(client):
    response = client.post("/api/notifications/rest-alert/deliver", json={"token": "x"})

    assert response.status_code == 401


def test_the_deliver_route_sends_for_a_verified_caller(client, monkeypatch):
    from app.services import rest_alert, task_queue

    monkeypatch.setattr(task_queue, "is_request_from_cloud_tasks", lambda header: True)
    monkeypatch.setattr(rest_alert, "deliver", lambda db, token: token == "good")

    response = client.post(
        "/api/notifications/rest-alert/deliver",
        json={"token": "good"},
        headers={"Authorization": "Bearer t"},
    )

    assert response.status_code == 200
    assert response.json() == {"sent": True}
