"""Create a new plan from a proposal (phase 2).

Every routine of the original plan is copied into the new plan with the ticked
changes made to the copies; the original keeps its own routines as a record.
What happens to the original depends on its status:

- active: it is ended now (ended early if before its end date); routines stay.
- upcoming: it is marked finished, ended early, since it never ran.
- finished: it is left as it was.

The coach is faked as in test_plan_proposals.
"""

from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import object_session

from app.models import Plan, PlanProposal, Routine, Workout
from app.services import ai as ai_service
from app.services import plan as plan_service
from app.services import plan_proposals
from tests.helpers import (
    DURATION_DISTANCE_EXERCISE_ID,
    REPS_EXERCISE_ID,
    REPS_WEIGHT_EXERCISE_ID,
    item_payload,
    workout_payload,
)
from tests.routers.test_plan_proposals import (
    apply,
    coach,
    coach_item,
    create_plan,
    create_routine,
    get_proposal,
    ids,
    propose,
    proposed,
)

TODAY = date.today()


@pytest.fixture
def reply(monkeypatch):
    def set_reply(text):
        def fake_generate(prompt, system, providers=None):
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


# --- helpers ----------------------------------------------------------------------


def count(db, model):
    return db.execute(select(func.count()).select_from(model)).scalar_one()


def new_plan_payload(change_ids, **overrides):
    return {
        "changeIds": change_ids,
        "name": "Strength block (revised)",
        "startDate": TODAY.isoformat(),
        "endDate": (TODAY + timedelta(weeks=8)).isoformat(),
        **overrides,
    }


def create_new_plan(client, headers, plan_id, proposal_id, change_ids, **overrides):
    return client.post(
        f"/api/plans/{plan_id}/proposals/{proposal_id}/create-plan",
        json=new_plan_payload(change_ids, **overrides),
        headers=headers,
    )


def created(client, headers, plan_id, proposal_id, change_ids, **overrides):
    response = create_new_plan(
        client, headers, plan_id, proposal_id, change_ids, **overrides
    )
    assert response.status_code == 201, response.text
    return response.json()


def get_plan(client, headers, plan_id):
    response = client.get(f"/api/plans/{plan_id}", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def routines_in(client, headers, plan_id):
    routines = client.get("/api/routines", headers=headers).json()
    return [routine for routine in routines if routine["planId"] == plan_id]


def end(client, headers, plan_id, **body):
    response = client.post(f"/api/plans/{plan_id}/end", json=body, headers=headers)
    assert response.status_code == 200, response.text


def upcoming_plan(client, headers, starts_in_days=10, **overrides):
    start = TODAY + timedelta(days=starts_in_days)
    return create_plan(
        client,
        headers,
        name="Next block",
        startDate=start.isoformat(),
        endDate=(start + timedelta(weeks=6)).isoformat(),
        **overrides,
    )


def rename_push(push_routine):
    return {
        "kind": "routineField",
        "routineId": push_routine["id"],
        "field": "name",
        "value": "Heavy push",
        "reason": "It is your heavy day.",
    }


# --- the new plan -----------------------------------------------------------------


def test_the_new_plan_is_made_by_the_coach_and_links_to_the_original(
    client, auth_headers, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["name"] == "Strength block (revised)"
    assert new_plan["source"] == "ai"
    assert new_plan["previousPlanId"] == plan["id"]
    assert new_plan["startDate"] == TODAY.isoformat()
    assert new_plan["endDate"] == (TODAY + timedelta(weeks=8)).isoformat()


def test_the_proposal_is_applied_and_records_the_new_plan(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            rename_push(push),
            {"kind": "planField", "field": "notes", "value": "Go", "reason": "r"},
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    first_id = ids(proposal)[0]

    result = created(client, auth_headers, plan["id"], proposal["id"], [first_id])

    assert result["status"] == "applied"
    assert result["appliedChangeIds"] == [first_id]
    assert result["createdPlanId"] is not None
    again = get_proposal(client, auth_headers, plan["id"], proposal["id"])
    assert again["createdPlanId"] == result["createdPlanId"]


def test_a_proposal_applied_to_its_own_plan_has_no_new_plan(
    client, auth_headers, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.json()["createdPlanId"] is None


def test_every_routine_is_copied_with_the_ticked_changes(
    client, auth_headers, plan, push, reply
):
    legs = create_routine(
        client,
        auth_headers,
        plan["id"],
        name="Legs",
        day=4,
        routineItems=[item_payload(exerciseId=REPS_EXERCISE_ID, targetSets=5)],
    )
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    copies = routines_in(client, auth_headers, result["createdPlanId"])
    names = sorted(routine["name"] for routine in copies)
    assert names == ["Heavy push", "Legs"]
    legs_copy = next(routine for routine in copies if routine["name"] == "Legs")
    assert legs_copy["id"] != legs["id"]
    assert legs_copy["day"] == 4
    [item] = legs_copy["routineItems"]
    assert item["exerciseId"] == REPS_EXERCISE_ID
    assert item["targetSets"] == 5


def test_the_original_keeps_its_routines_unchanged(
    client, auth_headers, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    [original_push] = routines_in(client, auth_headers, plan["id"])
    assert original_push["id"] == push["id"]
    assert original_push["name"] == "Push"


def test_unticked_changes_are_not_made_to_the_copies(
    client, auth_headers, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], [])

    [copy] = routines_in(client, auth_headers, result["createdPlanId"])
    assert copy["name"] == "Push"
    assert result["appliedChangeIds"] == []


def test_a_deleted_routine_is_not_copied_but_stays_in_the_original(
    client, auth_headers, plan, push, reply
):
    reply(coach({"kind": "deleteRoutine", "routineId": push["id"], "reason": "r"}))
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert routines_in(client, auth_headers, result["createdPlanId"]) == []
    [kept] = routines_in(client, auth_headers, plan["id"])
    assert kept["id"] == push["id"]


def test_an_added_routine_goes_only_in_the_new_plan(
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

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    new_names = sorted(
        r["name"] for r in routines_in(client, auth_headers, result["createdPlanId"])
    )
    assert new_names == ["Legs", "Push"]
    old_names = [r["name"] for r in routines_in(client, auth_headers, plan["id"])]
    assert old_names == ["Push"]


def test_item_changes_are_made_to_the_copy_in_kg(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {
                "kind": "updateItem",
                "routineId": push["id"],
                "exerciseId": REPS_WEIGHT_EXERCISE_ID,
                "values": {"sets": 5, "reps": 3, "targetWeight": 50},
                "reason": "r",
            }
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    [copy] = routines_in(client, auth_headers, result["createdPlanId"])
    [item] = copy["routineItems"]
    assert item["targetSets"] == 5
    assert item["targetReps"] == 3
    assert item["targetWeight"] == pytest.approx(50)
    [original] = routines_in(client, auth_headers, plan["id"])
    assert original["routineItems"][0]["targetWeight"] == pytest.approx(40)


def test_the_copies_have_no_workout_history(
    client, auth_headers, db, plan, push, reply
):
    completed_at = (datetime.now(UTC) - timedelta(days=2)).isoformat()
    logged = client.post(
        "/api/workouts",
        json=workout_payload(routineId=push["id"], completedAt=completed_at),
        headers=auth_headers,
    ).json()
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    workout = db.get(Workout, logged["id"])
    assert workout.routine_id == push["id"]


def test_ticked_plan_settings_go_to_the_new_plan_only(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {"kind": "planField", "field": "focus", "value": "hypertrophy"},
            {"kind": "planField", "field": "checkinFrequency", "value": "fortnightly"},
            {"kind": "planField", "field": "notes", "value": "Go hard", "reason": "r"},
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["focus"] == "hypertrophy"
    assert new_plan["checkinFrequency"] == "fortnightly"
    assert new_plan["notes"] == "Go hard"
    original = get_plan(client, auth_headers, plan["id"])
    assert original["focus"] == "strength"
    assert original["notes"] is None


def test_unticked_plan_settings_are_copied_from_the_original(
    client, auth_headers, reply
):
    original = create_plan(
        client,
        auth_headers,
        focus="endurance",
        checkinFrequency="none",
        checkinWeekday=3,
        notes="Base phase",
    )
    reply(coach())
    proposal = proposed(client, auth_headers, original["id"])

    result = created(client, auth_headers, original["id"], proposal["id"], [])

    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["focus"] == "endurance"
    assert new_plan["checkinFrequency"] == "none"
    assert new_plan["checkinWeekday"] == 3
    assert new_plan["notes"] == "Base phase"


def test_the_form_name_and_dates_win_over_ticked_ones(
    client, auth_headers, plan, push, reply
):
    coach_end = (TODAY + timedelta(weeks=12)).isoformat()
    reply(
        coach(
            {"kind": "planField", "field": "name", "value": "Coach name"},
            {"kind": "planField", "field": "endDate", "value": coach_end},
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])
    form_end = (TODAY + timedelta(weeks=10)).isoformat()

    result = created(
        client,
        auth_headers,
        plan["id"],
        proposal["id"],
        ids(proposal),
        name="My name",
        endDate=form_end,
    )

    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["name"] == "My name"
    assert new_plan["endDate"] == form_end


# --- what happens to the original -------------------------------------------------


def test_an_active_original_ends_and_the_new_plan_becomes_active(
    client, auth_headers, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    original = get_plan(client, auth_headers, plan["id"])
    assert original["status"] == "finished"
    assert original["endedEarly"] is True
    assert original["endedAt"] is not None
    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["status"] == "active"


def test_an_active_original_with_a_later_start_leaves_the_new_plan_upcoming(
    client, auth_headers, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])
    start = TODAY + timedelta(days=3)

    result = created(
        client,
        auth_headers,
        plan["id"],
        proposal["id"],
        ids(proposal),
        startDate=start.isoformat(),
        endDate=(start + timedelta(weeks=8)).isoformat(),
    )

    assert get_plan(client, auth_headers, plan["id"])["status"] == "finished"
    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["status"] == "upcoming"


def test_an_upcoming_original_is_marked_finished(client, auth_headers, plan, reply):
    upcoming = upcoming_plan(client, auth_headers)
    end(client, auth_headers, plan["id"])
    reply(coach())
    proposal = proposed(client, auth_headers, upcoming["id"])

    result = created(client, auth_headers, upcoming["id"], proposal["id"], [])

    original = get_plan(client, auth_headers, upcoming["id"])
    assert original["status"] == "finished"
    assert original["endedEarly"] is True
    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["status"] == "active"


def test_a_finished_original_is_left_as_it_was(client, auth_headers, plan, reply):
    end(client, auth_headers, plan["id"])
    before = get_plan(client, auth_headers, plan["id"])
    reply(coach())
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], [])

    assert get_plan(client, auth_headers, plan["id"]) == before
    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["status"] == "active"


def test_another_active_plan_is_left_alone_and_the_new_plan_waits(
    client, auth_headers, plan, reply
):
    upcoming = upcoming_plan(client, auth_headers, starts_in_days=60)
    reply(coach())
    proposal = proposed(client, auth_headers, upcoming["id"])
    start = TODAY + timedelta(days=60)

    result = created(
        client,
        auth_headers,
        upcoming["id"],
        proposal["id"],
        [],
        startDate=start.isoformat(),
        endDate=(start + timedelta(weeks=6)).isoformat(),
    )

    assert get_plan(client, auth_headers, plan["id"])["status"] == "active"
    new_plan = get_plan(client, auth_headers, result["createdPlanId"])
    assert new_plan["status"] == "upcoming"


def test_starting_today_while_another_plan_is_active_is_refused(
    client, auth_headers, db, plan, reply
):
    upcoming = upcoming_plan(client, auth_headers)
    reply(coach())
    proposal = proposed(client, auth_headers, upcoming["id"])

    response = create_new_plan(client, auth_headers, upcoming["id"], proposal["id"], [])

    assert response.status_code == 409
    assert get_plan(client, auth_headers, upcoming["id"])["status"] == "upcoming"
    assert (
        get_proposal(client, auth_headers, upcoming["id"], proposal["id"])["status"]
        == "pending"
    )


# --- finished plans ---------------------------------------------------------------


def test_a_finished_plan_can_get_a_proposal(client, auth_headers, plan, reply):
    end(client, auth_headers, plan["id"])
    reply(coach())

    assert propose(client, auth_headers, plan["id"]).status_code == 201


def test_a_finished_plans_proposal_cannot_be_applied_to_it(
    client, auth_headers, plan, push, reply
):
    end(client, auth_headers, plan["id"])
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    response = apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    assert response.status_code == 409


def test_a_finished_plans_routines_are_copied(client, auth_headers, plan, push, reply):
    # Ending a plan detaches its routines unless they are not kept in use.
    end(client, auth_headers, plan["id"], keepRoutines=False)
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    [copy] = routines_in(client, auth_headers, result["createdPlanId"])
    assert copy["name"] == "Heavy push"


# --- refusals: nothing changes ----------------------------------------------------


@pytest.mark.parametrize("weeks", [0, 53])
def test_the_new_plans_length_is_checked(
    client, auth_headers, plan, push, reply, weeks
):
    reply(coach())
    proposal = proposed(client, auth_headers, plan["id"])
    end_date = TODAY + timedelta(weeks=weeks, days=1)

    response = create_new_plan(
        client,
        auth_headers,
        plan["id"],
        proposal["id"],
        [],
        endDate=end_date.isoformat(),
    )

    assert response.status_code == 422
    assert get_plan(client, auth_headers, plan["id"])["status"] == "active"


@pytest.mark.parametrize("name", ["", "x" * 256])
def test_the_new_plans_name_is_checked(client, auth_headers, plan, reply, name):
    reply(coach())
    proposal = proposed(client, auth_headers, plan["id"])

    response = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], [], name=name
    )

    assert response.status_code == 422


def test_a_stale_change_is_refused_and_nothing_changes(
    client, auth_headers, db, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])
    client.patch(
        f"/api/routines/{push['id']}", json={"name": "Edited"}, headers=auth_headers
    )
    plan_count = count(db, Plan)

    response = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], ids(proposal)
    )

    assert response.status_code == 409
    assert count(db, Plan) == plan_count
    assert get_plan(client, auth_headers, plan["id"])["status"] == "active"
    assert (
        get_proposal(client, auth_headers, plan["id"], proposal["id"])["status"]
        == "pending"
    )


def test_a_proposal_cannot_make_two_plans(client, auth_headers, plan, push, reply):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])
    created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    again = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], ids(proposal)
    )

    assert again.status_code == 409


def test_an_applied_proposal_cannot_make_a_plan(
    client, auth_headers, plan, push, reply
):
    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])
    apply(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    response = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], ids(proposal)
    )

    assert response.status_code == 409


def test_an_unknown_change_id_is_rejected(client, auth_headers, plan, reply):
    reply(coach())
    proposal = proposed(client, auth_headers, plan["id"])

    response = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], ["nope"]
    )

    assert response.status_code == 422


def test_editing_inside_a_deleted_routine_is_rejected(
    client, auth_headers, plan, push, reply
):
    reply(
        coach(
            {"kind": "deleteRoutine", "routineId": push["id"], "reason": "r"},
            rename_push(push),
        )
    )
    proposal = proposed(client, auth_headers, plan["id"])

    response = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], ids(proposal)
    )

    assert response.status_code == 422


def test_another_users_proposal_is_not_found(
    client, auth_headers, other_headers, plan, reply
):
    reply(coach())
    proposal = proposed(client, auth_headers, plan["id"])

    response = create_new_plan(client, other_headers, plan["id"], proposal["id"], [])

    assert response.status_code == 404


def test_a_failure_while_copying_changes_nothing(
    client, auth_headers, db, plan, push, reply, monkeypatch
):
    from app.services.plan_proposals import new_plan as new_plan_module

    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])
    plan_count = count(db, Plan)
    routine_count = count(db, Routine)

    def broken_copy(*args, **kwargs):
        raise RuntimeError("copy failed")

    monkeypatch.setattr(new_plan_module, "copy_routines", broken_copy)

    with pytest.raises(RuntimeError):
        create_new_plan(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    db.expire_all()
    assert count(db, Plan) == plan_count
    assert count(db, Routine) == routine_count
    assert db.get(Plan, plan["id"]).status == "active"
    assert db.get(PlanProposal, proposal["id"]).status == "pending"


def test_the_proposal_is_claimed_only_while_still_pending(
    client, auth_headers, db, plan, push, reply, monkeypatch
):
    from app.services.plan_proposals import new_plan as new_plan_module

    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])
    plan_count = count(db, Plan)
    check_selection = new_plan_module.check_selection

    def applied_meanwhile(stored_proposal, change_ids, state):
        selected = check_selection(stored_proposal, change_ids, state)
        # Another request applies it after this one checked it was pending.
        object_session(stored_proposal).execute(
            update(PlanProposal)
            .where(PlanProposal.id == stored_proposal.id)
            .values(status="applied")
        )
        return selected

    monkeypatch.setattr(new_plan_module, "check_selection", applied_meanwhile)

    response = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], ids(proposal)
    )

    assert response.status_code == 409
    assert count(db, Plan) == plan_count
    assert get_plan(client, auth_headers, plan["id"])["status"] == "active"


def test_a_clash_over_the_active_plan_is_a_conflict_and_changes_nothing(
    client, auth_headers, db, plan, push, reply, monkeypatch
):
    from app.services.plan_proposals import new_plan as new_plan_module

    reply(coach(rename_push(push)))
    proposal = proposed(client, auth_headers, plan["id"])
    plan_count = count(db, Plan)
    routine_count = count(db, Routine)

    def clashing_plan(*args, **kwargs):
        raise IntegrityError("INSERT INTO plans", {}, Exception("unique"))

    monkeypatch.setattr(new_plan_module, "add_new_plan", clashing_plan)

    response = create_new_plan(
        client, auth_headers, plan["id"], proposal["id"], ids(proposal)
    )

    assert response.status_code == 409
    assert response.json()["detail"] == plan_service.ACTIVE_PLAN_TAKEN
    db.expire_all()
    assert count(db, Plan) == plan_count
    assert count(db, Routine) == routine_count
    assert db.get(Plan, plan["id"]).status == "active"
    assert db.get(PlanProposal, proposal["id"]).status == "pending"


def test_every_field_of_a_routine_and_its_items_is_copied(
    client, auth_headers, plan, reply
):
    routine = create_routine(
        client,
        auth_headers,
        plan["id"],
        name="Full body",
        day=2,
        startTime="07:30:00Z",
        routineItems=[
            item_payload(
                exerciseId=REPS_WEIGHT_EXERCISE_ID,
                targetSets=4,
                targetReps=6,
                targetWeight=62.5,
                restSecs=120,
                supersetGroup=1,
                order=1,
            ),
            item_payload(
                exerciseId=REPS_EXERCISE_ID,
                targetSets=3,
                targetReps=15,
                restSecs=60,
                supersetGroup=1,
                order=2,
            ),
            item_payload(
                exerciseId=DURATION_DISTANCE_EXERCISE_ID,
                targetSets=1,
                targetReps=None,
                targetDurationSecs=1200,
                targetDistanceMeters=3000,
                restSecs=None,
                order=3,
            ),
        ],
    )
    reply(coach())
    proposal = proposed(client, auth_headers, plan["id"])

    result = created(client, auth_headers, plan["id"], proposal["id"], [])

    [copy] = routines_in(client, auth_headers, result["createdPlanId"])
    assert copy["id"] != routine["id"]
    for field in ("name", "day", "startTime"):
        assert copy[field] == routine[field]
    item_fields = (
        "exerciseId",
        "targetSets",
        "targetReps",
        "targetWeight",
        "targetDurationSecs",
        "targetDistanceMeters",
        "restSecs",
        "supersetGroup",
        "order",
    )
    original_items = sorted(routine["routineItems"], key=lambda item: item["order"])
    copied_items = sorted(copy["routineItems"], key=lambda item: item["order"])
    assert len(copied_items) == len(original_items) == 3
    for original_item, copied_item in zip(original_items, copied_items, strict=True):
        for field in item_fields:
            assert copied_item[field] == original_item[field], field


def test_a_plan_ended_the_default_way_gives_only_added_routines(
    client, auth_headers, plan, push, reply, known_id
):
    end(client, auth_headers, plan["id"])
    assert routines_in(client, auth_headers, plan["id"]) == []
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

    result = created(client, auth_headers, plan["id"], proposal["id"], ids(proposal))

    names = [
        r["name"] for r in routines_in(client, auth_headers, result["createdPlanId"])
    ]
    assert names == ["Legs"]
