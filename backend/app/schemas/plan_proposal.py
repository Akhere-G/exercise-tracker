"""Proposals: changes the coach drafts for a plan, and the coach's raw reply.

Weights in a stored proposal are in kg, as routines store them. The coach is
told weights in the user's unit and replies in it; the service converts.
"""

from datetime import date
from typing import Annotated, Any, Literal

from pydantic import (
    Field,
    SerializationInfo,
    SerializerFunctionWrapHandler,
    StringConstraints,
    TypeAdapter,
    model_serializer,
    model_validator,
)
from pydantic.alias_generators import to_camel

from .base import BaseModel, UtcDatetime
from .plan import check_plan_length

MIN_REQUEST_LENGTH = 10
MAX_REQUEST_LENGTH = 1000
# More ids than any proposal could hold is a malformed request.
MAX_APPLIED_CHANGE_IDS = 500

ProposalStatus = Literal["pending", "applied", "discarded", "superseded"]
PlanValue = str | int | None


class ProposalCreate(BaseModel):
    request: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True,
            min_length=MIN_REQUEST_LENGTH,
            max_length=MAX_REQUEST_LENGTH,
        ),
    ]


class ProposalApply(BaseModel):
    change_ids: list[str] = Field(max_length=MAX_APPLIED_CHANGE_IDS)


class ProposalNewPlan(ProposalApply):
    """Apply the ticked changes to a copy of the plan, as a new plan.

    The name and dates are the user's and win over any ticked name or end date.
    """

    name: str = Field(min_length=1, max_length=255)
    start_date: date
    end_date: date

    @model_validator(mode="after")
    def validate_length(self) -> "ProposalNewPlan":
        check_plan_length(self.start_date, self.end_date)
        return self


# --- what the API returns -----------------------------------------------------


class ProposalItem(BaseModel):
    exercise_id: int
    exercise_name: str
    target_sets: int
    target_reps: int | None = None
    target_weight: float | None = None
    target_duration_secs: int | None = None
    target_distance_meters: float | None = None
    rest_secs: int | None = None
    superset_group: int | None = None
    order: int


class ItemValues(BaseModel):
    """Only the values that change; the others are left out of the JSON."""

    target_sets: int | None = None
    target_reps: int | None = None
    target_weight: float | None = None
    target_duration_secs: int | None = None
    target_distance_meters: float | None = None
    rest_secs: int | None = None
    superset_group: int | None = None
    order: int | None = None

    @model_serializer(mode="wrap")
    def _only_given_values(
        self, handler: SerializerFunctionWrapHandler, info: SerializationInfo
    ) -> dict[str, Any]:
        serialized = handler(self)
        given_keys = set()
        for field_name in self.model_fields_set:
            given_keys.add(to_camel(field_name) if info.by_alias else field_name)
        return {key: value for key, value in serialized.items() if key in given_keys}


class _ChangeBase(BaseModel):
    id: str
    reason: str
    stale: bool = False


class _RoutineChangeBase(_ChangeBase):
    routine_id: int
    routine_name: str


class PlanFieldChange(_ChangeBase):
    kind: Literal["planField"]
    field: str
    old_value: PlanValue
    new_value: PlanValue


class AddRoutineChange(_ChangeBase):
    kind: Literal["addRoutine"]
    name: str
    # In UTC when there is a start time, as routines store them.
    day: int
    start_time: str | None = None
    items: list[ProposalItem]


class DeleteRoutineChange(_RoutineChangeBase):
    kind: Literal["deleteRoutine"]
    workout_count: int


class RoutineSchedule(BaseModel):
    """A routine's day and start time as stored: in UTC when there is a time."""

    day: int
    start_time: str | None = None


class RoutineFieldChange(_RoutineChangeBase):
    kind: Literal["routineField"]
    field: str
    old_value: PlanValue
    new_value: PlanValue
    # Set for a day or start time change, which moves both together in UTC.
    old_schedule: RoutineSchedule | None = None
    new_schedule: RoutineSchedule | None = None


class AddItemChange(_RoutineChangeBase):
    kind: Literal["addItem"]
    item: ProposalItem


class RemoveItemChange(_RoutineChangeBase):
    kind: Literal["removeItem"]
    exercise_id: int
    exercise_name: str
    old_item: ProposalItem


class UpdateItemChange(_RoutineChangeBase):
    kind: Literal["updateItem"]
    exercise_id: int
    exercise_name: str
    old_values: ItemValues
    new_values: ItemValues


class SwapItemChange(_RoutineChangeBase):
    kind: Literal["swapItem"]
    from_exercise_id: int
    from_exercise_name: str
    to_exercise_id: int
    to_exercise_name: str
    old_item: ProposalItem
    new_item: ProposalItem


ProposalChange = Annotated[
    PlanFieldChange
    | AddRoutineChange
    | DeleteRoutineChange
    | RoutineFieldChange
    | AddItemChange
    | RemoveItemChange
    | UpdateItemChange
    | SwapItemChange,
    Field(discriminator="kind"),
]


# Reads a stored change record into its typed model.
change_adapter = TypeAdapter(ProposalChange)


class SkippedChange(BaseModel):
    summary: str
    reason: str


class PlanProposal(BaseModel):
    id: int
    plan_id: int
    request: str
    rationale: str
    status: ProposalStatus
    changes: list[ProposalChange]
    skipped: list[SkippedChange]
    applied_change_ids: list[str]
    # The plan made from this proposal; null unless it was applied as a new plan.
    created_plan_id: int | None = None
    created_at: UtcDatetime


# --- what the coach replies -----------------------------------------------------


class CoachReply(BaseModel):
    """The reply as a whole; each change is read on its own so one bad change
    does not lose the rest."""

    rationale: str = ""
    changes: list[dict[str, Any]] = []


class CoachItem(BaseModel):
    exercise_id: int
    sets: int
    reps: int | None = None
    rest_secs: int | None = None
    superset_group: int | None = None
    target_weight: float | None = Field(default=None, allow_inf_nan=False)
    target_duration_secs: int | None = None
    target_distance_meters: float | None = Field(default=None, allow_inf_nan=False)


class CoachItemValues(BaseModel):
    sets: int | None = None
    reps: int | None = None
    rest_secs: int | None = None
    superset_group: int | None = None
    order: int | None = None
    target_weight: float | None = Field(default=None, allow_inf_nan=False)
    target_duration_secs: int | None = None
    target_distance_meters: float | None = Field(default=None, allow_inf_nan=False)


class _CoachChangeBase(BaseModel):
    reason: str = ""


class CoachPlanField(_CoachChangeBase):
    field: str
    value: PlanValue


class CoachAddRoutine(_CoachChangeBase):
    name: str
    day: int
    start_time: str | None = None
    items: list[CoachItem] = []


class CoachDeleteRoutine(_CoachChangeBase):
    routine_id: int


class CoachRoutineField(_CoachChangeBase):
    routine_id: int
    field: str
    value: PlanValue = None
    # A day and a start time for one routine, gathered into one change, since
    # they are stored together in UTC.
    schedule_moves: dict[str, PlanValue] = Field(default_factory=dict)


class CoachAddItem(_CoachChangeBase):
    routine_id: int
    item: CoachItem


class CoachRemoveItem(_CoachChangeBase):
    routine_id: int
    exercise_id: int


class CoachUpdateItem(_CoachChangeBase):
    routine_id: int
    exercise_id: int
    values: CoachItemValues


class CoachSwapItem(_CoachChangeBase):
    routine_id: int
    from_exercise_id: int
    to_exercise_id: int
    values: CoachItemValues | None = None
