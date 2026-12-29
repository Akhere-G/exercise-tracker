"""Edge cases of plan proposals: time zones, stale changes, races and limits.

Builds on the helpers of test_plan_proposals; the coach is faked the same way.
"""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from fastapi import HTTPException

from app.models import Plan, PlanProposal
from app.models.plan_proposal import PENDING
from app.schemas.plan import MAX_PLAN_DAYS
from app.services import ai as ai_service
from app.services import plan_proposals
from app.services import profile as profile_service
from app.services.plan_proposals import apply as apply_module
from app.services.plan_proposals.proposals import save_draft
from tests.helpers import REPS_EXERCISE_ID, REPS_WEIGHT_EXERCISE_ID, item_payload
from tests.routers.test_plan_proposals import (
    apply,
    coach,
    coach_item,
    create_plan,
    create_routine,
    get_proposal,
    get_routine,
    ids,
    proposed,
)

SYDNEY = "Australia/Sydney"
MINUTES_PER_DAY = 24 * 60
MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY
PLAN_ROUTINE_LIMIT = 14


@pytest.fixture
def reply(monkeypatch):
    def set_reply(text):
        def fake_generate(prompt, system, providers=None):
            set_reply.prompt = prompt
            return text

        monkeypatch.setattr(ai_service, "generate_text", fake_generate)

    return set_reply


@pytest.fixture
def plan(client, auth_headers):
    return create_plan(client, auth_headers)


@pytest.fixture
def push(client, auth_headers, plan):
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
    in_plan = {REPS_WEIGHT_EXERCISE_ID}
    for exercise in plan_proposals.find_candidates(db, in_plan):
        if exercise.id not in in_plan and exercise.metrics == "reps+weight":
            return exercise.id
    raise AssertionError("no candidate exercise")


def set_timezone(db, user, timezone_name):
    profile = profile_service.get_or_create_profile(db, user.id)
    profile.timezone = timezone_name
    db.commit()


def sydney_offset_minutes() -> int:
    offset = datetime.now(ZoneInfo(SYDNEY)).utcoffset()
    return round(offset.total_seconds() / 60)


def shift(day: int, hour: int, minute: int, offset_minutes: int) -> tuple[int, str]:
    minute_of_week = day * MINUTES_PER_DAY + hour * 60 + minute + offset_minutes
    minute_of_week %= MINUTES_PER_WEEK
    minute_of_day = minute_of_week % MINUTES_PER_DAY
    clock = f"{minute_of_day // 60:02d}:{minute_of_day % 60:02d}"
    return minute_of_week // MINUTES_PER_DAY, clock


def discard(client, headers, plan_id, proposal_id):
    return client.post(
        f"/api/plans/{plan_id}/proposals/{proposal_id}/discard",
        json={},
        headers=headers,
    )


def set_items(client, headers, routine_id, items):
    response = client.patch(
        f"/api/routines/{routine_id}",
        json={"routineItems": items},
        headers=headers,
    )
    assert response.status_code == 200, response.text


def new_routine(name, exercise_id):
    return {
        "kind": "addRoutine",
        "name": name,
        "day": 3,
        "items": [coach_item(exercise_id)],
    }


def only_change(client, headers, plan_id, proposal_id):
    [change] = get_proposal(client, headers, plan_id, proposal_id)["changes"]
    return change


# --- time zones -------------------------------------------------------------------


def test_the_prompt_shows_the_schedule_on_the_users_clock(
    client, auth_headers, db, user, plan, reply
):
    set_timezone(db, user, SYDNEY)
    # Sunday 20:00 UTC is Monday morning in Sydney.
    routine = create_routine(
        client, auth_headers, plan["id"], name="Early", day=6, startTime="20:00:00Z"
    )
    reply(coach())

    proposed(client, auth_headers, plan["id"])

    local_day, local_time = shift(6, 20, 0, sydney_offset_minutes())
    assert local_day == 0
    assert f"Routine {routine['id']}: Early, Monday (day 0), {local_time}" in (
        reply.prompt
    )
    assert SYDNEY in reply.prompt


def test_the_prompt_says_utc_when_the_user_has_no_time_zone(
    client, auth_headers, plan, push, reply
):
    reply(coach())

    proposed(client, auth_headers, plan["id"])

    assert "UTC" in reply.prompt


def test_a_local_day_and_time_from_the_coach_are_stored_in_utc(
    client, auth_headers, db, user, plan, push, reply
):
    set_timezone(db, user, SYDNEY)
    reply(
        coach(
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "day",
                "value": 0,
            },
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "startTime",
                "value": "06:00",
            },
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    # The day and time move together, so they are one change.
    assert len(proposal["changes"]) == 1

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 200, response.text
    utc_day, utc_time = shift(0, 6, 0, -sydney_offset_minutes())
    routine = get_routine(client, auth_headers, push["id"]).json()
    assert routine["day"] == utc_day
    assert routine["startTime"].startswith(utc_time)


def test_a_new_routine_from_the_coach_is_stored_in_utc(
    client, auth_headers, db, user, plan, push, reply, known_id
):
    set_timezone(db, user, SYDNEY)
    reply(
        coach(
            {
                "kind": "addRoutine",
                "name": "Legs",
                "day": 0,
                "startTime": "06:00",
                "items": [coach_item(known_id)],
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    utc_day, utc_time = shift(0, 6, 0, -sydney_offset_minutes())
    routines = client.get("/api/routines", headers=auth_headers).json()
    legs = next(routine for routine in routines if routine["name"] == "Legs")
    assert legs["day"] == utc_day
    assert legs["startTime"].startswith(utc_time)


# --- changes that go out of date --------------------------------------------------


def test_deleting_a_routine_already_deleted_is_stale(
    client, auth_headers, plan, push, reply
):
    reply(coach({"kind": "deleteRoutine", "routineId": push["id"]}))
    proposal = proposed(client, auth_headers, plan["id"])
    client.delete(f"/api/routines/{push['id']}", headers=auth_headers)

    change = only_change(client, auth_headers, plan["id"], proposal["id"])
    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert change["stale"] is True
    assert response.status_code == 409


def test_editing_a_deleted_routine_is_stale(client, auth_headers, plan, push, reply):
    reply(
        coach(
            {
                "kind": "routineField",
                "routineId": push["id"],
                "field": "name",
                "value": "Heavy",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    client.delete(f"/api/routines/{push['id']}", headers=auth_headers)

    assert only_change(client, auth_headers, plan["id"], proposal["id"])["stale"]


def test_adding_a_routine_to_a_plan_now_full_is_stale(
    client, auth_headers, plan, push, reply, known_id
):
    reply(
        coach(
            {
                "kind": "addRoutine",
                "name": "Legs",
                "day": 3,
                "items": [coach_item(known_id)],
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    for number in range(PLAN_ROUTINE_LIMIT - 1):
        create_routine(client, auth_headers, plan["id"], name=f"Day {number}")

    assert only_change(client, auth_headers, plan["id"], proposal["id"])["stale"]


def test_adding_an_exercise_now_in_the_routine_is_stale(
    client, auth_headers, plan, push, reply, known_id
):
    reply(
        coach(
            {"kind": "addItem", "routineId": push["id"], "item": coach_item(known_id)}
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    set_items(
        client,
        auth_headers,
        push["id"],
        [
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, targetWeight=40),
            item_payload(exerciseId=known_id, order=2),
        ],
    )

    assert only_change(client, auth_headers, plan["id"], proposal["id"])["stale"]


def test_removing_an_exercise_already_gone_is_stale(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "removeItem",
                "routineId": push["id"],
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    set_items(client, auth_headers, push["id"], [item_payload(exerciseId=1)])

    assert only_change(client, auth_headers, plan["id"], proposal["id"])["stale"]


def test_swapping_to_an_exercise_now_in_the_routine_is_stale(
    client, auth_headers, plan, push, reply, known_id
):
    reply(
        coach(
            {
                "kind": "swapItem",
                "routineId": push["id"],
                "fromExerciseId": REPS_WEIGHT_EXERCISE_ID,
                "toExerciseId": known_id,
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    set_items(
        client,
        auth_headers,
        push["id"],
        [
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, targetWeight=40),
            item_payload(exerciseId=known_id, order=2),
        ],
    )

    assert only_change(client, auth_headers, plan["id"], proposal["id"])["stale"]


# --- checks when applying ---------------------------------------------------------


def test_an_added_exercise_goes_after_the_routines_current_last(
    client, auth_headers, plan, push, reply, known_id
):
    reply(
        coach(
            {"kind": "addItem", "routineId": push["id"], "item": coach_item(known_id)}
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    set_items(
        client,
        auth_headers,
        push["id"],
        [
            item_payload(exerciseId=REPS_WEIGHT_EXERCISE_ID, targetWeight=40),
            item_payload(exerciseId=REPS_EXERCISE_ID, order=7),
        ],
    )

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 200, response.text
    routine = get_routine(client, auth_headers, push["id"]).json()
    orders = {item["exerciseId"]: item["order"] for item in routine["routineItems"]}
    assert orders[known_id] == 8


def test_a_routine_cannot_pass_the_exercise_limit_on_apply(
    client, auth_headers, plan, push, reply, known_id, monkeypatch
):
    reply(
        coach(
            {"kind": "addItem", "routineId": push["id"], "item": coach_item(known_id)}
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    monkeypatch.setattr(apply_module, "MAX_ROUTINE_ITEMS", 1)

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 422
    assert "1 exercises" in response.json()["detail"]


def test_the_routine_limit_is_checked_again_on_apply(
    client, auth_headers, plan, push, reply, known_id
):
    new_routines = [
        new_routine(f"New {number}", known_id)
        for number in range(PLAN_ROUTINE_LIMIT - 1)
    ]
    reply(coach(*new_routines))
    proposal = proposed(client, auth_headers, plan["id"])
    # One more routine of the user's own: each change alone still fits.
    create_routine(client, auth_headers, plan["id"], name="Mine")

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 409
    assert "14 routines" in response.json()["detail"]


def test_the_end_date_is_checked_again_on_apply(client, auth_headers, db, plan, reply):
    longest_end = date.today() + timedelta(days=MAX_PLAN_DAYS)
    reply(
        coach(
            {"kind": "planField", "field": "endDate", "value": longest_end.isoformat()}
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    stored_plan = db.get(Plan, plan["id"])
    stored_plan.start_date = date.today() - timedelta(days=7)
    db.commit()

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 422
    reread = get_proposal(client, auth_headers, plan["id"], proposal["id"])
    assert reread["status"] == "pending"


def test_a_change_ticked_twice_is_applied_once(client, auth_headers, plan, reply):
    reply(coach({"kind": "planField", "field": "name", "value": "New"}))
    proposal = proposed(client, auth_headers, plan["id"])
    [change_id] = ids(proposal)

    response = apply(
        client, auth_headers, plan["id"], proposal["id"], [change_id, change_id]
    )

    assert response.status_code == 200, response.text
    assert response.json()["appliedChangeIds"] == [change_id]


# --- discarding -------------------------------------------------------------------


def test_an_applied_proposal_cannot_be_discarded(client, auth_headers, plan, reply):
    reply(coach({"kind": "planField", "field": "name", "value": "New"}))
    proposal = proposed(client, auth_headers, plan["id"])
    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    response = discard(client, auth_headers, plan["id"], proposal["id"])

    assert response.status_code == 409
    reread = get_proposal(client, auth_headers, plan["id"], proposal["id"])
    assert reread["status"] == "applied"


# --- two proposals at once --------------------------------------------------------


def pending_proposal(user_id: int, plan_id: int) -> PlanProposal:
    return PlanProposal(
        user_id=user_id,
        plan_id=plan_id,
        request_text="A request",
        rationale="",
        status=PENDING,
        changes=[],
        skipped=[],
    )


def test_a_proposal_saved_at_the_same_moment_as_another_is_409(
    db, user, client, auth_headers, plan
):
    original_execute = db.execute

    def execute_then_race(statement, *args, **kwargs):
        # After the pending proposal is superseded, another request saves one.
        result = original_execute(statement, *args, **kwargs)
        db.add(pending_proposal(user.id, plan["id"]))
        db.flush()
        return result

    db.execute = execute_then_race

    with pytest.raises(HTTPException) as raised:
        save_draft(db, pending_proposal(user.id, plan["id"]))

    db.execute = original_execute
    assert raised.value.status_code == 409
    # The session is usable again after the rollback.
    assert db.get(Plan, plan["id"]) is not None
