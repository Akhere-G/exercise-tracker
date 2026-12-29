from datetime import date, timedelta

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import Plan, PlanProposal


def _plan(db, user):
    plan = Plan(
        user_id=user.id,
        name="Block",
        focus="strength",
        status="active",
        source="manual",
        start_date=date.today(),
        end_date=date.today() + timedelta(weeks=8),
        checkin_frequency="weekly",
        checkin_weekday=0,
    )
    db.add(plan)
    db.commit()
    return plan


def _proposal(plan, status):
    return PlanProposal(
        user_id=plan.user_id,
        plan_id=plan.id,
        request_text="Make it harder please.",
        rationale="",
        status=status,
        changes=[],
        skipped=[],
        applied_change_ids=[],
    )


def test_a_plan_has_at_most_one_pending_proposal(db, user):
    plan = _plan(db, user)
    db.add(_proposal(plan, "pending"))
    db.commit()

    db.add(_proposal(plan, "pending"))
    with pytest.raises(IntegrityError):
        db.commit()


def test_other_statuses_are_not_limited(db, user):
    plan = _plan(db, user)
    db.add_all(
        [
            _proposal(plan, "pending"),
            _proposal(plan, "superseded"),
            _proposal(plan, "superseded"),
            _proposal(plan, "applied"),
        ]
    )
    db.commit()


def test_deleting_a_plan_deletes_its_proposals(db, user):
    plan = _plan(db, user)
    db.add(_proposal(plan, "pending"))
    db.commit()

    db.delete(plan)
    db.commit()

    assert db.query(PlanProposal).count() == 0
