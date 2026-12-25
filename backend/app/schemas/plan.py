from datetime import date, timedelta
from typing import Literal

from pydantic import Field, model_validator

from .base import BaseModel, UtcDatetime, not_nullable
from .profile import Goal

PlanStatus = Literal["upcoming", "active", "finished"]
PlanSource = Literal["manual", "program", "ai", "onboarding", "migrated"]
CheckinFrequency = Literal["weekly", "fortnightly", "none"]

# A plan shorter than a week has no room for a check-in.
MIN_PLAN_DAYS = 7
# A year is the longest block of training worth planning ahead.
MAX_PLAN_DAYS = 52 * 7
MAX_PLAN_NOTES = 2000


def check_plan_length(start_date: date, end_date: date) -> None:
    """Also used by the service, which checks a new end date against the start."""
    if end_date < start_date + timedelta(days=MIN_PLAN_DAYS):
        raise ValueError(f"A plan must last at least {MIN_PLAN_DAYS} days.")
    if end_date > start_date + timedelta(days=MAX_PLAN_DAYS):
        raise ValueError(f"A plan can last at most {MAX_PLAN_DAYS // 7} weeks.")


class PlanCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    focus: Goal
    start_date: date
    end_date: date
    checkin_frequency: CheckinFrequency = "weekly"
    checkin_weekday: int = Field(default=0, ge=0, le=6)
    notes: str | None = Field(default=None, max_length=MAX_PLAN_NOTES)

    @model_validator(mode="after")
    def validate_length(self) -> "PlanCreate":
        check_plan_length(self.start_date, self.end_date)
        return self


class PlanUpdate(BaseModel):
    """The start date is fixed once a plan exists; only its end can move."""

    name: str | None = Field(default=None, min_length=1, max_length=255)
    focus: Goal | None = None
    end_date: date | None = None
    checkin_frequency: CheckinFrequency | None = None
    checkin_weekday: int | None = Field(default=None, ge=0, le=6)
    notes: str | None = Field(default=None, max_length=MAX_PLAN_NOTES)

    _no_nulls = not_nullable(
        "name", "focus", "end_date", "checkin_frequency", "checkin_weekday"
    )


class PlanEnd(BaseModel):
    """keep_routines leaves the plan's routines in use as routines without a plan."""

    keep_routines: bool = True


class Plan(BaseModel):
    id: int
    name: str
    focus: Goal
    status: PlanStatus
    source: PlanSource
    program_slug: str | None = None
    start_date: date
    end_date: date | None = None
    checkin_frequency: CheckinFrequency
    checkin_weekday: int
    ended_early: bool
    ended_at: UtcDatetime | None = None
    previous_plan_id: int | None = None
    notes: str | None = None
