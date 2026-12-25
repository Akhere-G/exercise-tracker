from datetime import date, timedelta

from tests.helpers import routine_payload, workout_payload


def _plan_payload(**overrides):
    today = date.today()
    return {
        "name": "Strength block",
        "focus": "strength",
        "startDate": today.isoformat(),
        "endDate": (today + timedelta(weeks=8)).isoformat(),
        **overrides,
    }


def _create_plan(client, headers, **overrides):
    response = client.post(
        "/api/plans", json=_plan_payload(**overrides), headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_a_plan_is_created_and_becomes_current(client, auth_headers):
    plan = _create_plan(client, auth_headers)

    current = client.get("/api/plans/current", headers=auth_headers)

    assert plan["status"] == "active"
    assert plan["checkinFrequency"] == "weekly"
    assert current.json()["id"] == plan["id"]


def test_there_is_no_current_plan_at_first(client, auth_headers):
    response = client.get("/api/plans/current", headers=auth_headers)

    assert response.status_code == 200
    assert response.json() is None


def test_a_plan_shorter_than_a_week_is_rejected(client, auth_headers):
    tomorrow = (date.today() + timedelta(days=1)).isoformat()

    response = client.post(
        "/api/plans", json=_plan_payload(endDate=tomorrow), headers=auth_headers
    )

    assert response.status_code == 422


def test_another_users_plan_is_not_found(client, auth_headers, other_headers):
    plan = _create_plan(client, auth_headers)

    for method, path in (
        ("get", f"/api/plans/{plan['id']}"),
        ("patch", f"/api/plans/{plan['id']}"),
        ("post", f"/api/plans/{plan['id']}/end"),
        ("delete", f"/api/plans/{plan['id']}"),
    ):
        response = client.request(method, path, json={}, headers=other_headers)
        assert response.status_code == 404, (method, path)


def test_a_new_routine_joins_the_active_plan(client, auth_headers):
    plan = _create_plan(client, auth_headers)

    in_plan = client.post("/api/routines", json=routine_payload(), headers=auth_headers)
    outside = client.post(
        "/api/routines",
        json=routine_payload(name="Run", planId=None),
        headers=auth_headers,
    )

    assert in_plan.json()["planId"] == plan["id"]
    assert outside.json()["planId"] is None


def test_a_routine_moves_between_plans(client, auth_headers):
    plan = _create_plan(client, auth_headers)
    routine = client.post(
        "/api/routines", json=routine_payload(planId=None), headers=auth_headers
    ).json()

    moved = client.patch(
        f"/api/routines/{routine['id']}",
        json={"planId": plan["id"]},
        headers=auth_headers,
    )
    removed = client.patch(
        f"/api/routines/{routine['id']}", json={"planId": None}, headers=auth_headers
    )

    assert moved.json()["planId"] == plan["id"]
    assert removed.json()["planId"] is None


def test_a_routine_cannot_join_another_users_plan(client, auth_headers, other_headers):
    others_plan = _create_plan(client, other_headers)
    routine = client.post(
        "/api/routines", json=routine_payload(), headers=auth_headers
    ).json()

    response = client.patch(
        f"/api/routines/{routine['id']}",
        json={"planId": others_plan["id"]},
        headers=auth_headers,
    )

    assert response.status_code == 422


def test_a_saved_workout_counts_toward_the_active_plan(client, db, auth_headers):
    from app.models import Workout

    before = client.post("/api/workouts", json=workout_payload(), headers=auth_headers)
    plan = _create_plan(client, auth_headers)
    during = client.post("/api/workouts", json=workout_payload(), headers=auth_headers)

    assert db.get(Workout, before.json()["id"]).plan_id is None
    assert db.get(Workout, during.json()["id"]).plan_id == plan["id"]


def test_ending_a_plan_lets_a_new_one_start(client, auth_headers):
    first = _create_plan(client, auth_headers)
    refused = client.post("/api/plans", json=_plan_payload(), headers=auth_headers)

    ended = client.post(
        f"/api/plans/{first['id']}/end",
        json={"keepRoutines": True},
        headers=auth_headers,
    )
    second = client.post("/api/plans", json=_plan_payload(), headers=auth_headers)

    assert refused.status_code == 409
    assert ended.json()["status"] == "finished"
    assert ended.json()["endedEarly"] is True
    assert second.status_code == 201
    listed = client.get("/api/plans", headers=auth_headers).json()
    assert {p["id"] for p in listed} == {first["id"], second.json()["id"]}


def test_the_routine_list_says_when_each_routine_was_last_done(client, auth_headers):
    done = client.post("/api/routines", json=routine_payload(), headers=auth_headers)
    client.post(
        "/api/routines", json=routine_payload(name="Pull"), headers=auth_headers
    )
    for completed_at in ("2026-10-12T09:00:00Z", "2026-10-20T09:00:00Z"):
        client.post(
            "/api/workouts",
            json=workout_payload(routineId=done.json()["id"], completedAt=completed_at),
            headers=auth_headers,
        )

    routines = client.get("/api/routines", headers=auth_headers).json()

    last_done = {r["name"]: r["lastCompletedAt"] for r in routines}
    assert last_done == {"Push": "2026-10-20T09:00:00Z", "Pull": None}
