"""Check what the coach suggested and turn it into stored change records.

A change that breaks a rule is skipped, with a reason the user can read.
Values are clamped to what a routine accepts and weights converted to kg.
Each record keeps a snapshot of what it changes, to tell later if it is stale.
"""

import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, time
from typing import Any, get_args

from pydantic import ValidationError

from app.constants.metrics import TARGET_FIELDS
from app.schemas.plan import MAX_PLAN_NOTES, CheckinFrequency, check_plan_length
from app.schemas.plan_proposal import (
    CoachAddItem,
    CoachAddRoutine,
    CoachDeleteRoutine,
    CoachItem,
    CoachItemValues,
    CoachPlanField,
    CoachRemoveItem,
    CoachReply,
    CoachRoutineField,
    CoachSwapItem,
    CoachUpdateItem,
)
from app.schemas.profile import Goal
from app.schemas.routine import MAX_ROUTINE_ITEMS
from app.services import targets as targets_service
from app.services.ai_builder import (
    REPS_RANGE,
    REST_RANGE,
    SETS_RANGE,
    SUPERSET_GROUP_RANGE,
)

from .context import CatalogueEntry, to_kg
from .schedule import Schedule, UserClock, to_local, to_utc
from .state import (
    ITEM_COLUMNS,
    MAX_PLAN_ROUTINES,
    PLAN_FIELD_COLUMNS,
    ROUTINE_FIELD_COLUMNS,
    ItemState,
    PlanState,
    PlanValue,
    RoutineState,
)

# Longer than this is more than a user reads beside a tick box.
MAX_REASON_LENGTH = 300
# Longer than this is more than a user reads above the changes.
MAX_RATIONALE_LENGTH = 1000
MAX_NAME_LENGTH = 255
WEEKDAY_RANGE = (0, 6)
# The ranges a saved routine item accepts.
ORDER_RANGE = (0, 1000)
WEIGHT_RANGE_KG = (0.0, 10_000.0)
DURATION_RANGE_SECS = (0, 24 * 60 * 60)
DISTANCE_RANGE_METERS = (0.0, 1_000_000.0)

COLUMN_RANGES: dict[str, tuple[float, float]] = {
    "target_sets": SETS_RANGE,
    "target_reps": REPS_RANGE,
    "target_weight": WEIGHT_RANGE_KG,
    "target_duration_secs": DURATION_RANGE_SECS,
    "target_distance_meters": DISTANCE_RANGE_METERS,
    "rest_secs": REST_RANGE,
    "superset_group": SUPERSET_GROUP_RANGE,
    "order": ORDER_RANGE,
}
INTEGER_COLUMNS = {
    "target_sets",
    "target_reps",
    "target_duration_secs",
    "rest_secs",
    "superset_group",
    "order",
}
# The coach's names for item values, and the columns they set.
VALUE_COLUMNS = {
    "sets": "target_sets",
    "reps": "target_reps",
    "target_weight": "target_weight",
    "target_duration_secs": "target_duration_secs",
    "target_distance_meters": "target_distance_meters",
    "rest_secs": "rest_secs",
    "superset_group": "superset_group",
    "order": "order",
}

UNREADABLE = "The coach's suggestion was not in a form the app understands."
UNKNOWN_EXERCISE = "That exercise is not in the exercise list."
NOT_IN_PLAN = "That routine is not in this plan."
NOT_IN_ROUTINE = "That exercise is not in the routine."
ALREADY_IN_ROUTINE = "That exercise is already in the routine."
ALREADY_CHANGED = "Another suggested change already edits this."
NOTHING_CHANGES = "It would not change anything."
PLAN_FULL = f"A plan can have at most {MAX_PLAN_ROUTINES} routines."


class SkipChange(Exception):
    """A suggested change breaks a rule; the message says which."""


@dataclass(frozen=True)
class DraftContext:
    state: PlanState
    catalogue: dict[int, CatalogueEntry]
    weight_unit: str
    # Every workout ever logged from each routine in the plan.
    workout_counts: dict[int, int]
    clock: UserClock


@dataclass
class DraftTracker:
    """What earlier changes in the same reply have already claimed."""

    routine_count: int
    exercises_by_routine: dict[int, set[int]]
    claimed: set[tuple[Any, ...]] = field(default_factory=set)
    # The order the next exercise added to each routine takes.
    next_orders: dict[int, int] = field(default_factory=dict)

    def claim(self, key: tuple[Any, ...]) -> None:
        if key in self.claimed:
            raise SkipChange(ALREADY_CHANGED)
        self.claimed.add(key)

    def take_order(self, routine: RoutineState) -> int:
        order = self.next_orders.get(routine.id, routine.next_order())
        self.next_orders[routine.id] = order + 1
        return min(order, ORDER_RANGE[1])


@dataclass(frozen=True)
class Draft:
    rationale: str
    changes: list[dict[str, Any]]
    skipped: list[dict[str, str]]


def new_tracker(state: PlanState) -> DraftTracker:
    exercises_by_routine = {}
    for routine_id, routine in state.routines.items():
        exercises_by_routine[routine_id] = set(routine.items)
    return DraftTracker(len(state.routines), exercises_by_routine)


# --- values -------------------------------------------------------------------


def clamp(value: float, bounds: tuple[float, float]) -> float:
    return max(bounds[0], min(bounds[1], value))


def convert_value(column: str, value: float | None, unit: str) -> float | None:
    """Clamped to what a routine item accepts; weights from the user's unit."""
    if value is None:
        return None
    if column == "target_weight":
        value = to_kg(value, unit)
    clamped = clamp(value, COLUMN_RANGES[column])
    if column in INTEGER_COLUMNS:
        return round(clamped)
    return clamped


def fit_targets(columns: dict[str, Any], metrics: str) -> dict[str, Any]:
    """Targets as the routine would store them, or a skip saying what is wrong."""
    targets = {target: columns.get(target) for target in TARGET_FIELDS}
    fitted = {**columns, **targets_service.stored_targets(metrics, targets)}
    problems = targets_service.find_target_problems(metrics, fitted)
    if problems:
        raise SkipChange(f"The exercise {'; '.join(problems)}.")
    return fitted


def require_exercise(ctx: DraftContext, exercise_id: int) -> CatalogueEntry:
    entry = ctx.catalogue.get(exercise_id)
    if entry is None:
        raise SkipChange(UNKNOWN_EXERCISE)
    return entry


def require_routine(ctx: DraftContext, routine_id: int) -> RoutineState:
    routine = ctx.state.routines.get(routine_id)
    if routine is None:
        raise SkipChange(NOT_IN_PLAN)
    return routine


def require_item(routine: RoutineState, exercise_id: int) -> ItemState:
    item = routine.items.get(exercise_id)
    if item is None:
        raise SkipChange(NOT_IN_ROUTINE)
    return item


def require_not_in_routine(
    tracker: DraftTracker, routine_id: int, exercise_id: int
) -> None:
    if exercise_id in tracker.exercises_by_routine[routine_id]:
        raise SkipChange(ALREADY_IN_ROUTINE)


def build_item(ctx: DraftContext, coach_item: CoachItem, order: int) -> dict[str, Any]:
    entry = require_exercise(ctx, coach_item.exercise_id)
    unit = ctx.weight_unit
    columns = {
        "target_sets": convert_value("target_sets", coach_item.sets, unit),
        "target_reps": convert_value("target_reps", coach_item.reps, unit),
        "target_weight": convert_value("target_weight", coach_item.target_weight, unit),
        "target_duration_secs": convert_value(
            "target_duration_secs", coach_item.target_duration_secs, unit
        ),
        "target_distance_meters": convert_value(
            "target_distance_meters", coach_item.target_distance_meters, unit
        ),
        "rest_secs": convert_value("rest_secs", coach_item.rest_secs, unit),
        "superset_group": convert_value(
            "superset_group", coach_item.superset_group, unit
        ),
        "order": order,
    }
    columns = fit_targets(columns, entry.metrics)
    return {
        "exercise_id": coach_item.exercise_id,
        "exercise_name": entry.name,
        **columns,
    }


def convert_values(values: CoachItemValues, unit: str) -> dict[str, Any]:
    """The item columns the coach sets, in the user's unit converted to kg."""
    columns = {}
    for value_name, column in VALUE_COLUMNS.items():
        if value_name not in values.model_fields_set:
            continue
        converted = convert_value(column, getattr(values, value_name), unit)
        if converted is None and column in {"target_sets", "order"}:
            continue
        columns[column] = converted
    return columns


# --- plan and routine fields ------------------------------------------------------


def check_name(value: PlanValue) -> str:
    if not isinstance(value, str) or not value.strip():
        raise SkipChange("A name cannot be empty.")
    name = value.strip()
    if len(name) > MAX_NAME_LENGTH:
        raise SkipChange(f"A name can be at most {MAX_NAME_LENGTH} characters.")
    return name


def check_weekday(value: PlanValue) -> int:
    is_whole_number = isinstance(value, int) and not isinstance(value, bool)
    if not is_whole_number or not WEEKDAY_RANGE[0] <= value <= WEEKDAY_RANGE[1]:
        raise SkipChange("A day must be 0 (Monday) to 6 (Sunday).")
    return value


def check_choice(value: PlanValue, choices: tuple[str, ...]) -> str:
    if value not in choices:
        raise SkipChange(f"It must be one of {', '.join(choices)}.")
    return str(value)


def check_end_date(value: PlanValue, state: PlanState) -> str:
    try:
        end_date = date.fromisoformat(str(value))
        check_plan_length(state.start_date, end_date)
    except ValueError as error:
        raise SkipChange(f"The end date does not work: {error}") from error
    return end_date.isoformat()


def check_notes(value: PlanValue) -> str | None:
    if value is None:
        return None
    notes = str(value).strip()
    if len(notes) > MAX_PLAN_NOTES:
        raise SkipChange(f"Notes can be at most {MAX_PLAN_NOTES} characters.")
    return notes or None


def check_local_time(value: PlanValue) -> str | None:
    """A time on the user's clock such as 07:30, as the coach is told to send."""
    if value is None:
        return None
    try:
        parsed = time.fromisoformat(str(value).removesuffix("Z"))
    except ValueError as error:
        raise SkipChange("A start time must look like 07:30.") from error
    return parsed.strftime("%H:%M")


def check_plan_value(field_name: str, value: PlanValue, state: PlanState) -> PlanValue:
    if field_name == "name":
        return check_name(value)
    if field_name == "focus":
        return check_choice(value, get_args(Goal))
    if field_name == "endDate":
        return check_end_date(value, state)
    if field_name == "checkinFrequency":
        return check_choice(value, get_args(CheckinFrequency))
    if field_name == "checkinWeekday":
        return check_weekday(value)
    return check_notes(value)


# A routine's day and start time, stored together in UTC.
SCHEDULE_FIELDS = ("day", "startTime")


def move_schedule(field_name: str, value: PlanValue, current: Schedule) -> Schedule:
    """The routine's schedule on the user's clock with one part changed."""
    if field_name == "day":
        return Schedule(check_weekday(value), current.start_time)
    return Schedule(current.day, check_local_time(value))


def new_local_schedule(change: CoachRoutineField, current: Schedule) -> Schedule:
    moves = change.schedule_moves or {change.field: change.value}
    schedule = current
    for field_name, value in moves.items():
        schedule = move_schedule(field_name, value, schedule)
    return schedule


# --- one function per kind of change -----------------------------------------------


def draft_plan_field(
    change: CoachPlanField, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    if change.field not in PLAN_FIELD_COLUMNS:
        raise SkipChange(f"A plan's {change.field} cannot be changed.")
    new_value = check_plan_value(change.field, change.value, ctx.state)
    old_value = ctx.state.fields[change.field]
    if new_value == old_value:
        raise SkipChange(NOTHING_CHANGES)
    tracker.claim(("plan", change.field))
    return {"field": change.field, "old_value": old_value, "new_value": new_value}


def draft_add_routine(
    change: CoachAddRoutine, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    if tracker.routine_count >= MAX_PLAN_ROUTINES:
        raise SkipChange(PLAN_FULL)
    name = check_name(change.name)
    local = Schedule(check_weekday(change.day), check_local_time(change.start_time))
    stored = to_utc(local, ctx.clock)
    if len(change.items) > MAX_ROUTINE_ITEMS:
        raise SkipChange(f"A routine can have at most {MAX_ROUTINE_ITEMS} exercises.")

    items = []
    seen_exercise_ids = set()
    for order, coach_item in enumerate(change.items):
        if coach_item.exercise_id in seen_exercise_ids:
            raise SkipChange("The new routine has the same exercise twice.")
        seen_exercise_ids.add(coach_item.exercise_id)
        items.append(build_item(ctx, coach_item, order))
    tracker.routine_count += 1
    return {
        "name": name,
        "day": stored.day,
        "start_time": stored.start_time,
        "items": items,
    }


def draft_delete_routine(
    change: CoachDeleteRoutine, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    routine = require_routine(ctx, change.routine_id)
    tracker.claim(("delete", routine.id))
    return {
        "routine_id": routine.id,
        "routine_name": routine.name,
        "workout_count": ctx.workout_counts.get(routine.id, 0),
    }


def draft_routine_field(
    change: CoachRoutineField, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    routine = require_routine(ctx, change.routine_id)
    if change.field not in ROUTINE_FIELD_COLUMNS:
        raise SkipChange(f"A routine's {change.field} cannot be changed.")
    if change.field == "name":
        return draft_routine_name(change, routine, tracker)
    return draft_routine_schedule(change, routine, ctx, tracker)


def draft_routine_name(
    change: CoachRoutineField, routine: RoutineState, tracker: DraftTracker
) -> dict[str, Any]:
    new_name = check_name(change.value)
    if new_name == routine.name:
        raise SkipChange(NOTHING_CHANGES)
    tracker.claim(("routine", routine.id, "name"))
    return {
        "routine_id": routine.id,
        "routine_name": routine.name,
        "field": "name",
        "old_value": routine.name,
        "new_value": new_name,
    }


def draft_routine_schedule(
    change: CoachRoutineField,
    routine: RoutineState,
    ctx: DraftContext,
    tracker: DraftTracker,
) -> dict[str, Any]:
    """The coach works on the user's clock; day and time are stored in UTC
    together, since moving the time can move the UTC day."""
    old = Schedule(routine.day, routine.start_time)
    local = new_local_schedule(change, to_local(old, ctx.clock))
    new = to_utc(local, ctx.clock)
    if new == old:
        raise SkipChange(NOTHING_CHANGES)
    tracker.claim(("routine", routine.id, "schedule"))
    new_value = new.day if change.field == "day" else new.start_time
    return {
        "routine_id": routine.id,
        "routine_name": routine.name,
        "field": change.field,
        "old_value": routine.field_value(change.field),
        "new_value": new_value,
        "old_schedule": {"day": old.day, "start_time": old.start_time},
        "new_schedule": {"day": new.day, "start_time": new.start_time},
    }


def draft_add_item(
    change: CoachAddItem, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    routine = require_routine(ctx, change.routine_id)
    require_not_in_routine(tracker, routine.id, change.item.exercise_id)
    claimed = tracker.exercises_by_routine[routine.id]
    if len(claimed) >= MAX_ROUTINE_ITEMS:
        raise SkipChange(f"A routine can have at most {MAX_ROUTINE_ITEMS} exercises.")
    item = build_item(ctx, change.item, tracker.take_order(routine))
    claimed.add(change.item.exercise_id)
    return {"routine_id": routine.id, "routine_name": routine.name, "item": item}


def draft_remove_item(
    change: CoachRemoveItem, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    routine = require_routine(ctx, change.routine_id)
    item = require_item(routine, change.exercise_id)
    tracker.claim(("item", routine.id, item.exercise_id))
    return {
        "routine_id": routine.id,
        "routine_name": routine.name,
        "exercise_id": item.exercise_id,
        "exercise_name": item.exercise_name,
        "old_item": item.as_record(),
    }


def draft_update_item(
    change: CoachUpdateItem, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    routine = require_routine(ctx, change.routine_id)
    item = require_item(routine, change.exercise_id)
    old_columns = item.columns()
    merged = {**old_columns, **convert_values(change.values, ctx.weight_unit)}
    merged = fit_targets(merged, require_exercise(ctx, item.exercise_id).metrics)

    new_values = {}
    old_values = {}
    for column in ITEM_COLUMNS:
        if merged[column] != old_columns[column]:
            new_values[column] = merged[column]
            old_values[column] = old_columns[column]
    if not new_values:
        raise SkipChange(NOTHING_CHANGES)
    tracker.claim(("item", routine.id, item.exercise_id))
    return {
        "routine_id": routine.id,
        "routine_name": routine.name,
        "exercise_id": item.exercise_id,
        "exercise_name": item.exercise_name,
        "old_values": old_values,
        "new_values": new_values,
    }


def draft_swap_item(
    change: CoachSwapItem, ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    routine = require_routine(ctx, change.routine_id)
    old_item = require_item(routine, change.from_exercise_id)
    new_entry = require_exercise(ctx, change.to_exercise_id)
    require_not_in_routine(tracker, routine.id, change.to_exercise_id)

    columns = old_item.columns()
    if change.values is not None:
        columns.update(convert_values(change.values, ctx.weight_unit))
    columns = fit_targets(columns, new_entry.metrics)
    tracker.claim(("item", routine.id, old_item.exercise_id))
    tracker.exercises_by_routine[routine.id].add(change.to_exercise_id)
    new_item = {
        "exercise_id": change.to_exercise_id,
        "exercise_name": new_entry.name,
        **columns,
    }
    return {
        "routine_id": routine.id,
        "routine_name": routine.name,
        "from_exercise_id": old_item.exercise_id,
        "from_exercise_name": old_item.exercise_name,
        "to_exercise_id": change.to_exercise_id,
        "to_exercise_name": new_entry.name,
        "old_item": old_item.as_record(),
        "new_item": new_item,
    }


@dataclass(frozen=True)
class ChangeKind:
    model: type
    draft: Callable[[Any, DraftContext, DraftTracker], dict[str, Any]]
    summary: str


CHANGE_KINDS: dict[str, ChangeKind] = {
    "planField": ChangeKind(CoachPlanField, draft_plan_field, "Change the plan"),
    "addRoutine": ChangeKind(CoachAddRoutine, draft_add_routine, "Add a routine"),
    "deleteRoutine": ChangeKind(
        CoachDeleteRoutine, draft_delete_routine, "Delete a routine"
    ),
    "routineField": ChangeKind(
        CoachRoutineField, draft_routine_field, "Change a routine"
    ),
    "addItem": ChangeKind(CoachAddItem, draft_add_item, "Add an exercise"),
    "removeItem": ChangeKind(CoachRemoveItem, draft_remove_item, "Remove an exercise"),
    "updateItem": ChangeKind(CoachUpdateItem, draft_update_item, "Edit an exercise"),
    "swapItem": ChangeKind(CoachSwapItem, draft_swap_item, "Swap an exercise"),
}


# --- the whole reply -----------------------------------------------------------------


def summarize(raw: dict[str, Any], ctx: DraftContext) -> str:
    """A short line naming the skipped change, from whatever the coach sent."""
    kind = CHANGE_KINDS.get(str(raw.get("kind")))
    summary = kind.summary if kind else "A change the app does not know"
    routine_id = raw.get("routineId")
    routine = None
    if isinstance(routine_id, int):
        routine = ctx.state.routines.get(routine_id)
    if routine is not None:
        return f"{summary} in {routine.name}"
    if isinstance(raw.get("name"), str):
        return f"{summary}: {raw['name'][:MAX_NAME_LENGTH]}"
    if isinstance(raw.get("field"), str):
        return f"{summary}: {raw['field']}"
    return summary


def draft_change(
    raw: dict[str, Any], ctx: DraftContext, tracker: DraftTracker
) -> dict[str, Any]:
    kind = CHANGE_KINDS.get(str(raw.get("kind")))
    if kind is None:
        raise SkipChange("The app cannot make that kind of change.")
    try:
        change = kind.model.model_validate(raw)
    except ValidationError as error:
        raise SkipChange(UNREADABLE) from error
    record = kind.draft(change, ctx, tracker)
    return {
        "id": uuid.uuid4().hex,
        "kind": raw["kind"],
        "reason": change.reason.strip()[:MAX_REASON_LENGTH],
        **record,
    }


def is_schedule_move(raw: dict[str, Any]) -> bool:
    return raw.get("kind") == "routineField" and raw.get("field") in SCHEDULE_FIELDS


def gather_schedule_moves(raw_changes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One change per routine for its day and start time, where the first was.

    The merged change keeps every reason the coach gave, in order.
    """
    gathered = []
    merged_by_routine: dict[Any, dict[str, Any]] = {}
    for raw in raw_changes:
        if not is_schedule_move(raw):
            gathered.append(raw)
            continue
        routine_id = raw.get("routineId")
        merged = merged_by_routine.get(routine_id)
        if merged is None:
            merged = {**raw, "scheduleMoves": {}, "reason": ""}
            merged_by_routine[routine_id] = merged
            gathered.append(merged)
        merged["scheduleMoves"][raw["field"]] = raw.get("value")
        merged["reason"] = _join_reasons(merged["reason"], raw.get("reason"))
    return gathered


def _join_reasons(earlier: str, later: object) -> str:
    """Two reasons as one sentence pair, leaving out a missing or repeated one."""
    later_text = later.strip() if isinstance(later, str) else ""
    if not later_text or later_text == earlier:
        return earlier
    if not earlier:
        return later_text
    return f"{earlier} {later_text}"


def draft_changes(reply: CoachReply, ctx: DraftContext) -> Draft:
    tracker = new_tracker(ctx.state)
    changes = []
    skipped = []
    for raw in gather_schedule_moves(reply.changes):
        try:
            changes.append(draft_change(raw, ctx, tracker))
        except SkipChange as skip:
            skipped.append({"summary": summarize(raw, ctx), "reason": str(skip)})
    return Draft(
        rationale=reply.rationale.strip()[:MAX_RATIONALE_LENGTH],
        changes=changes,
        skipped=skipped,
    )
