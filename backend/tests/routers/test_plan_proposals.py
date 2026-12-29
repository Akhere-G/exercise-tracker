"""Recommend changes to a plan: the coach drafts a proposal, the user applies parts.

The coach is faked by replacing ``app.services.ai.generate_text``; the service
must call it through the module (``ai_service.generate_text``), as ai_builder does.
"""

import json
from datetime import UTC, date, datetime, timedelta

import pytest

from app.exceptions import AIUnavailable
from app.services import ai as ai_service
from app.services import plan_proposals
from app.services import profile as profile_service
from tests.helpers import (
    REPS_EXERCISE_ID,
    REPS_WEIGHT_EXERCISE_ID,
    item_payload,
    routine_payload,
    workout_payload,
)

REQUEST = "Make my push day harder and add a leg day."
KG_PER_LB = 0.45359237


# --- fixtures and helpers -------------------------------------------------


@pytest.fixture
def reply(monkeypatch):
    """Set what the coach says; the prompt it was given is kept on `reply.prompt`."""

    def set_reply(text):
        set_reply.calls = 0

        def fake_generate(prompt, system, providers=None):
            set_reply.calls += 1
            set_reply.prompt, set_reply.system = prompt, system
            if isinstance(text, Exception):
                raise text
            return text

        monkeypatch.setattr(ai_service, "generate_text", fake_generate)

    return set_reply


def coach(*changes, rationale="Because."):
    return json.dumps({"rationale": rationale, "changes": list(changes)})


def _plan_payload(**overrides):
    today = date.today()
    return {
        "name": "Strength block",
        "focus": "strength",
        "startDate": today.isoformat(),
        "endDate": (today + timedelta(weeks=8)).isoformat(),
        **overrides,
    }


def create_plan(client, headers, **overrides):
    response = client.post(
        "/api/plans", json=_plan_payload(**overrides), headers=headers
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_routine(client, headers, plan_id, **overrides):
    payload = routine_payload(planId=plan_id, **overrides)
    response = client.post("/api/routines", json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def plan(client, auth_headers):
    return create_plan(client, auth_headers)


@pytest.fixture
def push(client, auth_headers, plan):
    """A routine in the plan with one reps+weight exercise."""
    return create_routine(
        client,
        auth_headers,
        plan["id"],
        name="Push",
        routineItems=[
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, targetWeight=40)
        ],
    )


@pytest.fixture
def known_id(db, push):
    """An exercise the coach is offered that is not already in the plan."""
    in_plan = {REPS_WEIGHT_EXERCISE_ID}
    for exercise in plan_proposals.find_candidates(db, in_plan):
        if exercise.id not in in_plan and exercise.metrics == "reps+weight":
            return exercise.id
    raise AssertionError("no candidate exercise")


def propose(client, headers, plan_id, text=REQUEST):
    return client.post(
        f"/api/plans/{plan_id}/proposals", json={"request": text}, headers=headers
    )


def proposed(client, headers, plan_id, text=REQUEST):
    response = propose(client, headers, plan_id, text)
    assert response.status_code == 201, response.text
    return response.json()


def apply(client, headers, plan_id, proposal_id, change_ids):
    return client.post(
        f"/api/plans/{plan_id}/proposals/{proposal_id}/apply",
        json={"changeIds": change_ids},
        headers=headers,
    )


def get_proposal(client, headers, plan_id, proposal_id):
    response = client.get(
        f"/api/plans/{plan_id}/proposals/{proposal_id}", headers=headers
    )
    assert response.status_code == 200, response.text
    return response.json()


def get_routine(client, headers, routine_id):
    return client.get(f"/api/routines/{routine_id}", headers=headers)


def ids(proposal):
    return [change["id"] for change in proposal["changes"]]


def coach_item(exercise_id, **overrides):
    return {
        "exerciseId": exercise_id,
        "sets": 3,
        "reps": 10,
        "restSecs": 90,
        "supersetGroup": None,
        **overrides,
    }


# --- creating a proposal --------------------------------------------------


def test_a_proposal_is_saved_with_each_change_and_its_reason(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "name",
                "value": "Heavy push",
                "reason": "It is your heavy day.",
            },
            rationale="Your push day needs more load.",
        )
    )

    proposal = proposed(client, auth_headers, plan["id"])

    assert proposal["status"] == "pending"
    assert proposal["planId"] == plan["id"]
    assert proposal["request"] == REQUEST
    assert proposal["rationale"] == "Your push day needs more load."
    [change] = proposal["changes"]
    assert change["kind"] == "routineField"
    assert change["routineId"] == push["id"]
    assert change["routineName"] == "Push"
    assert change["oldValue"] == "Push"
    assert change["newValue"] == "Heavy push"
    assert change["reason"] == "It is your heavy day."
    assert change["stale"] is False
    assert change["id"]
    assert proposal["skipped"] == []
    assert proposal["appliedChangeIds"] == []


def test_every_change_gets_its_own_id(client, auth_headers, plan, push, reply):
    reply(
        coach(
            {"kind": "planField", "field": "name", "value": "A", "reason": "r"},
            {"kind": "planField", "field": "notes", "value": "B", "reason": "r"},
        )
    )

    proposal = proposed(client, auth_headers, plan["id"])

    assert len(set(ids(proposal))) == 2


def test_no_suggested_changes_is_saved_with_the_reason(
    client, auth_headers, plan, push, reply
):
    reply(coach(rationale="Your plan already fits what you asked for."))

    proposal = proposed(client, auth_headers, plan["id"])

    assert proposal["changes"] == []
    assert proposal["rationale"] == "Your plan already fits what you asked for."


def test_a_new_proposal_supersedes_the_pending_one(
    client, auth_headers, plan, push, reply
):
    reply(coach(rationale="First."))
    first = proposed(client, auth_headers, plan["id"])
    reply(coach(rationale="Second."))
    second = proposed(client, auth_headers, plan["id"])

    listed = client.get(
        f"/api/plans/{plan['id']}/proposals", headers=auth_headers
    ).json()

    assert [p["id"] for p in listed] == [second["id"], first["id"]]
    assert [p["status"] for p in listed] == ["pending", "superseded"]


def test_an_upcoming_plan_can_get_a_proposal(client, auth_headers, reply):
    start = date.today() + timedelta(days=10)
    upcoming = create_plan(
        client,
        auth_headers,
        startDate=start.isoformat(),
        endDate=(start + timedelta(weeks=6)).isoformat(),
    )
    reply(coach())

    assert propose(client, auth_headers, upcoming["id"]).status_code == 201


def test_a_finished_plan_cannot_get_a_proposal(client, auth_headers, plan, reply):
    client.post(f"/api/plans/{plan['id']}/end", json={}, headers=auth_headers)
    reply(coach())

    assert propose(client, auth_headers, plan["id"]).status_code == 409
    assert reply.calls == 0


@pytest.mark.parametrize("text", ["too short", "x" * 1001, "   " + "a" * 5 + "   "])
def test_the_request_must_be_10_to_1000_characters(
    client, auth_headers, plan, reply, text
):
    reply(coach())

    assert propose(client, auth_headers, plan["id"], text).status_code == 422


def test_demo_users_cannot_ask_the_coach(client, auth_headers, db, plan, reply):
    from app.models import User

    db.query(User).update({"is_demo": True})
    db.commit()
    reply(coach())

    assert propose(client, auth_headers, plan["id"]).status_code == 403


def test_a_coach_failure_is_503_and_saves_nothing(
    client, auth_headers, plan, push, reply
):
    reply(AIUnavailable())

    response = propose(client, auth_headers, plan["id"])
    listed = client.get(f"/api/plans/{plan['id']}/proposals", headers=auth_headers)

    assert response.status_code == 503
    assert listed.json() == []


def test_an_unreadable_reply_is_503(client, auth_headers, plan, push, reply):
    reply("not json at all")

    assert propose(client, auth_headers, plan["id"]).status_code == 503


def test_another_users_plan_is_not_found(
    client, auth_headers, other_headers, plan, reply
):
    reply(coach())
    mine = proposed(client, auth_headers, plan["id"])

    assert propose(client, other_headers, plan["id"]).status_code == 404
    for method, path, body in (
        ("get", f"/api/plans/{plan['id']}/proposals", None),
        ("get", f"/api/plans/{plan['id']}/proposals/{mine['id']}", None),
        ("post", f"/api/plans/{plan['id']}/proposals/{mine['id']}/discard", {}),
        (
            "post",
            f"/api/plans/{plan['id']}/proposals/{mine['id']}/apply",
            {"changeIds": []},
        ),
    ):
        response = client.request(method, path, json=body, headers=other_headers)
        assert response.status_code == 404, (method, path)


def test_a_proposal_from_another_plan_is_not_found(client, auth_headers, plan, reply):
    reply(coach())
    proposal = proposed(client, auth_headers, plan["id"])
    start = date.today() + timedelta(days=60)
    other_plan = create_plan(
        client,
        auth_headers,
        startDate=start.isoformat(),
        endDate=(start + timedelta(weeks=6)).isoformat(),
    )

    response = client.get(
        f"/api/plans/{other_plan['id']}/proposals/{proposal['id']}",
        headers=auth_headers,
    )

    assert response.status_code == 404


def test_proposals_are_limited_per_user_per_hour(
    client, auth_headers, other_headers, plan, monkeypatch, reply
):
    from app.limiter import limiter

    monkeypatch.setattr(limiter, "enabled", True)
    reply(coach())
    other_plan = create_plan(client, other_headers)

    for _ in range(10):
        assert propose(client, auth_headers, plan["id"]).status_code == 201

    assert propose(client, auth_headers, plan["id"]).status_code == 429
    # Counted per user, not per address: the other user is unaffected.
    assert propose(client, other_headers, other_plan["id"]).status_code == 201


# --- what the coach is told -----------------------------------------------


def test_the_prompt_has_the_request_plan_and_routines(
    client, auth_headers, plan, push, reply
):
    reply(coach())

    proposed(client, auth_headers, plan["id"])

    assert REQUEST in reply.prompt
    assert plan["name"] in reply.prompt
    assert "Push" in reply.prompt
    assert f"{push['id']}" in reply.prompt
    assert f"{REPS_WEIGHT_EXERCISE_ID}" in reply.prompt


def test_the_prompt_never_has_the_users_email(
    client, auth_headers, user, plan, push, reply
):
    reply(coach())

    proposed(client, auth_headers, plan["id"])

    assert user.email not in reply.prompt
    assert user.email not in reply.system


def test_the_prompt_says_when_there_is_no_recent_history(
    client, auth_headers, plan, push, reply
):
    reply(coach())

    proposed(client, auth_headers, plan["id"])

    assert "no workouts" in reply.prompt.lower()


def test_the_prompt_has_recent_weights_in_the_users_unit(
    client, auth_headers, db, user, plan, push, reply
):
    profile = profile_service.get_or_create_profile(db, user.id)
    profile.weight_unit = "lb"
    db.commit()
    completed_at = (datetime.now(UTC) - timedelta(days=3)).isoformat()
    workout = workout_payload(
        routineId=push["id"],
        completedAt=completed_at,
        sets=[
            {
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
                "setIndex": 1,
                "reps": 5,
                "weight": 225 * KG_PER_LB,
            }
        ],
    )
    client.post("/api/workouts", json=workout, headers=auth_headers)
    reply(coach())

    proposed(client, auth_headers, plan["id"])

    assert "no workouts" not in reply.prompt.lower()
    assert "225" in reply.prompt
    assert "lb" in reply.prompt


def test_the_users_coach_persona_is_the_system_prompt(
    client, auth_headers, plan, push, reply
):
    from app.constants.personas import get_persona

    reply(coach())

    proposed(client, auth_headers, plan["id"])

    assert get_persona("hype").system_prompt in reply.system


# --- checking what the coach said ------------------------------------------


def test_an_unknown_exercise_is_skipped_with_a_reason(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "addItem",
                "routineId": push["id"],
                "item": coach_item(999_999),
                "reason": "r",
            }
        )
    )

    proposal = proposed(client, auth_headers, plan["id"])

    assert proposal["changes"] == []
    [skipped] = proposal["skipped"]
    assert skipped["summary"]
    assert skipped["reason"]


def test_a_routine_outside_the_plan_is_skipped(client, auth_headers, plan, push, reply):
    loose = create_routine(client, auth_headers, None, name="Loose")
    reply(
        coach(
            {"kind": "deleteRoutine", "routineId": loose["id"], "reason": "r"},
        )
    )

    proposal = proposed(client, auth_headers, plan["id"])

    assert proposal["changes"] == []
    assert len(proposal["skipped"]) == 1


def test_adding_an_exercise_already_in_the_routine_is_skipped(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "addItem",
                "routineId": push["id"],
                "item": coach_item(REPS_WEIGHT_EXERCISE_ID),
                "reason": "r",
            }
        )
    )

    proposal = proposed(client, auth_headers, plan["id"])

    assert proposal["changes"] == []
    assert len(proposal["skipped"]) == 1


def test_swapping_to_an_exercise_already_in_the_routine_is_skipped(
    client, auth_headers, plan, reply, known_id
):
    routine = create_routine(
        client,
        auth_headers,
        plan["id"],
        routineItems=[
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, order=1),
            item_payload(exerciseId=known_id, order=2),
        ],
    )
    reply(
        coach(
            {
                "kind": "swapItem",
                "routineId": routine["id"],
                "fromExerciseId": REPS_WEIGHT_EXERCISE_ID,
                "toExerciseId": known_id,
                "reason": "r",
            }
        )
    )

    proposal = proposed(client, auth_headers, plan["id"])

    assert proposal["changes"] == []
    assert len(proposal["skipped"]) == 1


def test_an_end_date_that_breaks_the_plan_length_is_skipped(
    client, auth_headers, plan, push, reply
):
    too_soon = (date.today() + timedelta(days=2)).isoformat()
    reply(coach({"kind": "planField", "field": "endDate", "value": too_soon}))

    proposal = proposed(client, auth_headers, plan["id"])

    assert proposal["changes"] == []
    assert len(proposal["skipped"]) == 1


def test_a_plan_cannot_grow_past_14_routines(
    client, auth_headers, plan, push, reply, known_id
):
    new_routines = [
        {
            "kind": "addRoutine",
            "name": f"Day {n}",
            "day": n % 7,
            "items": [coach_item(known_id)],
            "reason": "r",
        }
        for n in range(14)
    ]
    reply(coach(*new_routines))

    proposal = proposed(client, auth_headers, plan["id"])

    # The plan already has one routine, so 13 more fit.
    assert len(proposal["changes"]) == 13
    assert len(proposal["skipped"]) == 1


def test_out_of_range_values_are_clamped(client, auth_headers, plan, push, reply):
    reply(
        coach(
            {
                "kind": "updateItem",
                "routineId": push["id"],
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
                "values": {"sets": 50, "reps": 500, "restSecs": 99_999},
                "reason": "r",
            }
        )
    )

    [change] = proposed(client, auth_headers, plan["id"])["changes"]

    assert change["newValues"]["targetSets"] == 10
    assert change["newValues"]["targetReps"] == 30
    assert change["newValues"]["restSecs"] == 600


def test_long_reasons_and_rationale_are_cut(client, auth_headers, plan, push, reply):
    reply(
        coach(
            {"kind": "planField", "field": "notes", "value": "n", "reason": "r" * 900},
            rationale="x" * 5000,
        )
    )

    proposal = proposed(client, auth_headers, plan["id"])

    assert len(proposal["changes"][0]["reason"]) <= 300
    assert len(proposal["rationale"]) <= 1000


def test_weights_from_the_coach_are_stored_in_kg(
    client, auth_headers, db, user, plan, push, reply
):
    profile = profile_service.get_or_create_profile(db, user.id)
    profile.weight_unit = "lb"
    db.commit()
    reply(
        coach(
            {
                "kind": "updateItem",
                "routineId": push["id"],
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
                "values": {"targetWeight": 225},
                "reason": "r",
            }
        )
    )

    [change] = proposed(client, auth_headers, plan["id"])["changes"]

    assert change["newValues"]["targetWeight"] == pytest.approx(225 * KG_PER_LB)
    assert change["oldValues"]["targetWeight"] == pytest.approx(40)


# --- out of date ------------------------------------------------------------


def test_a_change_goes_out_of_date_when_the_routine_is_edited(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "name",
                "value": "Heavy push",
                "reason": "r",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    client.patch(
        f"/api/routines/{push['id']}", json={"name": "Renamed"}, headers=auth_headers
    )

    reread = get_proposal(client, auth_headers, plan["id"], proposal["id"])
    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert reread["changes"][0]["stale"] is True
    assert response.status_code == 409
    assert get_routine(client, auth_headers, push["id"]).json()["name"] == "Renamed"


def test_an_item_change_goes_out_of_date_when_its_sets_change(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "updateItem",
                "routineId": push["id"],
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
                "values": {"sets": 5},
                "reason": "r",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    client.patch(
        f"/api/routines/{push['id']}",
        json={"routineItems": [item_payload(targetSets=4, targetWeight=40)]},
        headers=auth_headers,
    )

    reread = get_proposal(client, auth_headers, plan["id"], proposal["id"])

    assert reread["changes"][0]["stale"] is True


def test_a_plan_field_change_goes_out_of_date(client, auth_headers, plan, reply):
    reply(coach({"kind": "planField", "field": "name", "value": "New", "reason": "r"}))
    proposal = proposed(client, auth_headers, plan["id"])
    client.patch(
        f"/api/plans/{plan['id']}", json={"name": "Edited"}, headers=auth_headers
    )

    reread = get_proposal(client, auth_headers, plan["id"], proposal["id"])

    assert reread["changes"][0]["stale"] is True


def test_an_untouched_change_still_applies_beside_a_stale_one(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "name",
                "value": "Heavy push",
                "reason": "r",
            },
            {"kind": "planField", "field": "notes", "value": "Go hard", "reason": "r"},
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    client.patch(
        f"/api/routines/{push['id']}", json={"name": "Renamed"}, headers=auth_headers
    )
    fresh = [c["id"] for c in proposal["changes"] if c["kind"] == "planField"]

    response = apply(client, auth_headers, plan["id"], proposal["id"], fresh)

    assert response.status_code == 200, response.text
    updated = client.get(f"/api/plans/{plan['id']}", headers=auth_headers).json()
    assert updated["notes"] == "Go hard"


# --- applying ---------------------------------------------------------------


def test_plan_fields_are_applied(client, auth_headers, plan, reply):
    new_end = (date.today() + timedelta(weeks=12)).isoformat()
    reply(
        coach(
            {"kind": "planField", "field": "endDate", "value": new_end, "reason": "r"},
            {"kind": "planField", "field": "focus", "value": "hypertrophy"},
            {"kind": "planField", "field": "checkinFrequency", "value": "fortnightly"},
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 200, response.text
    updated = client.get(f"/api/plans/{plan['id']}", headers=auth_headers).json()
    assert updated["endDate"] == new_end
    assert updated["focus"] == "hypertrophy"
    assert updated["checkinFrequency"] == "fortnightly"
    assert updated["source"] == "manual"


def test_an_added_routine_joins_the_plan(
    client, auth_headers, plan, push, reply, known_id
):
    reply(
        coach(
            {
                "kind": "addRoutine",
                "name": "Legs",
                "day": 3,
                "items": [coach_item(known_id, sets=4, reps=8)],
                "reason": "You asked for a leg day.",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    [change] = proposal["changes"]
    assert change["items"][0]["exerciseName"]

    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    routines = client.get("/api/routines", headers=auth_headers).json()
    legs = next(r for r in routines if r["name"] == "Legs")
    assert legs["planId"] == plan["id"]
    assert legs["day"] == 3
    [only] = legs["routineItems"]
    assert only["exerciseId"] == known_id
    assert only["targetSets"] == 4
    assert only["targetReps"] == 8


def test_a_deleted_routine_keeps_its_workouts(
    client, auth_headers, db, plan, push, reply
):
    from app.models import Workout

    completed_at = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    logged = client.post(
        "/api/workouts",
        json=workout_payload(routineId=push["id"], completedAt=completed_at),
        headers=auth_headers,
    ).json()
    reply(coach({"kind": "deleteRoutine", "routineId": push["id"], "reason": "r"}))
    proposal = proposed(client, auth_headers, plan["id"])
    assert proposal["changes"][0]["workoutCount"] == 1

    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert get_routine(client, auth_headers, push["id"]).status_code == 404
    workout = db.get(Workout, logged["id"])
    assert workout is not None
    assert workout.routine_id is None


def test_routine_fields_are_applied(client, auth_headers, plan, push, reply):
    reply(
        coach(
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "day",
                "value": 5,
                "reason": "r",
            },
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "startTime",
                "value": "07:30:00Z",
                "reason": "r",
            },
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    routine = get_routine(client, auth_headers, push["id"]).json()
    assert routine["day"] == 5
    assert routine["startTime"].startswith("07:30")


def test_item_changes_are_applied_and_others_kept(
    client, auth_headers, plan, reply, known_id
):
    routine = create_routine(
        client,
        auth_headers,
        plan["id"],
        routineItems=[
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, order=1, targetWeight=40),
            item_payload(exerciseId=REPS_EXERCISE_ID, order=2),
        ],
    )
    reply(
        coach(
            {
                "kind": "updateItem",
                "routineId": routine["id"],
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
                "values": {"sets": 5, "reps": 3, "targetWeight": 50},
                "reason": "r",
            },
            {
                "kind": "addItem",
                "routineId": routine["id"],
                "item": coach_item(known_id),
                "reason": "r",
            },
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    items = {
        i["exerciseId"]: i
        for i in get_routine(client, auth_headers, routine["id"]).json()["routineItems"]
    }
    assert set(items) == {REPS_WEIGHT_EXERCISE_ID, REPS_EXERCISE_ID, known_id}
    assert items[REPS_WEIGHT_EXERCISE_ID]["targetSets"] == 5
    assert items[REPS_WEIGHT_EXERCISE_ID]["targetReps"] == 3
    assert items[REPS_WEIGHT_EXERCISE_ID]["targetWeight"] == pytest.approx(50)
    assert items[REPS_EXERCISE_ID]["targetSets"] == 3


def test_a_removed_item_is_gone(client, auth_headers, plan, reply):
    routine = create_routine(
        client,
        auth_headers,
        plan["id"],
        routineItems=[
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, order=1),
            item_payload(exerciseId=REPS_EXERCISE_ID, order=2),
        ],
    )
    reply(
        coach(
            {
                "kind": "removeItem",
                "routineId": routine["id"],
                "exerciseId": REPS_EXERCISE_ID,
                "reason": "r",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    assert proposal["changes"][0]["exerciseName"]

    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    items = get_routine(client, auth_headers, routine["id"]).json()["routineItems"]
    assert [i["exerciseId"] for i in items] == [REPS_WEIGHT_EXERCISE_ID]


def test_a_swap_replaces_the_exercise_in_place(
    client, auth_headers, plan, reply, known_id
):
    routine = create_routine(
        client,
        auth_headers,
        plan["id"],
        routineItems=[
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, order=1, targetSets=4),
            item_payload(exerciseId=REPS_EXERCISE_ID, order=2),
        ],
    )
    reply(
        coach(
            {
                "kind": "swapItem",
                "routineId": routine["id"],
                "fromExerciseId": REPS_WEIGHT_EXERCISE_ID,
                "toExerciseId": known_id,
                "reason": "r",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    [change] = proposal["changes"]
    assert change["fromExerciseName"]
    assert change["toExerciseName"]

    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    items = get_routine(client, auth_headers, routine["id"]).json()["routineItems"]
    ordered = sorted(items, key=lambda i: i["order"])
    assert [i["exerciseId"] for i in ordered] == [known_id, REPS_EXERCISE_ID]
    assert ordered[0]["targetSets"] == 4


def test_applied_weights_are_saved_in_kg(
    client, auth_headers, db, user, plan, push, reply
):
    profile = profile_service.get_or_create_profile(db, user.id)
    profile.weight_unit = "lb"
    db.commit()
    reply(
        coach(
            {
                "kind": "updateItem",
                "routineId": push["id"],
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
                "values": {"targetWeight": 225},
                "reason": "r",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 200, response.text
    [item] = get_routine(client, auth_headers, push["id"]).json()["routineItems"]
    assert item["targetWeight"] == pytest.approx(225 * KG_PER_LB, abs=0.01)


def test_only_ticked_changes_are_applied_and_recorded(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {"kind": "planField", "field": "name", "value": "Ticked", "reason": "r"},
            {"kind": "planField", "field": "notes", "value": "Unticked"},
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    ticked = proposal["changes"][0]["id"]

    response = apply(client, auth_headers, plan["id"], proposal["id"], [ticked])

    assert response.json()["status"] == "applied"
    assert response.json()["appliedChangeIds"] == [ticked]
    updated = client.get(f"/api/plans/{plan['id']}", headers=auth_headers).json()
    assert updated["name"] == "Ticked"
    assert updated["notes"] is None


def test_a_proposal_cannot_be_applied_twice(client, auth_headers, plan, reply):
    reply(coach({"kind": "planField", "field": "name", "value": "New", "reason": "r"}))
    proposal = proposed(client, auth_headers, plan["id"])

    first = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))
    second = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert first.status_code == 200
    assert second.status_code == 409


def test_a_discarded_proposal_cannot_be_applied(client, auth_headers, plan, reply):
    reply(coach({"kind": "planField", "field": "name", "value": "New", "reason": "r"}))
    proposal = proposed(client, auth_headers, plan["id"])

    discarded = client.post(
        f"/api/plans/{plan['id']}/proposals/{proposal['id']}/discard",
        json={},
        headers=auth_headers,
    )
    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert discarded.json()["status"] == "discarded"
    assert response.status_code == 409


def test_an_unknown_change_id_is_rejected(client, auth_headers, plan, reply):
    reply(coach({"kind": "planField", "field": "name", "value": "New", "reason": "r"}))
    proposal = proposed(client, auth_headers, plan["id"])

    response = apply(client, auth_headers, plan["id"], proposal["id"], ["nope"])

    assert response.status_code == 422


def test_editing_inside_a_routine_being_deleted_is_rejected(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {"kind": "deleteRoutine", "routineId": push["id"], "reason": "r"},
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "name",
                "value": "Renamed",
                "reason": "r",
            },
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 422
    assert get_routine(client, auth_headers, push["id"]).status_code == 200


def test_a_failed_apply_changes_nothing(client, auth_headers, plan, push, reply):
    reply(
        coach(
            {"kind": "planField", "field": "name", "value": "New", "reason": "r"},
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "name",
                "value": "Heavy",
                "reason": "r",
            },
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    client.patch(
        f"/api/routines/{push['id']}", json={"name": "Renamed"}, headers=auth_headers
    )

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 409
    unchanged = client.get(f"/api/plans/{plan['id']}", headers=auth_headers).json()
    assert unchanged["name"] == plan["name"]
    reread = get_proposal(client, auth_headers, plan["id"], proposal["id"])
    assert reread["status"] == "pending"


def test_a_day_and_time_move_is_one_change_with_both_reasons(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "day",
                "value": 4,
                "reason": "You asked for Friday.",
            },
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "startTime",
                "value": "18:00",
                "reason": "You asked for 6pm.",
            },
        )
    )

    [change] = proposed(client, auth_headers, plan["id"])["changes"]

    assert change["reason"] == "You asked for Friday. You asked for 6pm."
