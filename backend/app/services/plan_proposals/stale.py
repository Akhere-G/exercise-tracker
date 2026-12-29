"""Whether a drafted change still fits the plan as it is now.

A change is stale once the plan, routine or exercise it was drafted against
has been edited, so applying it would overwrite the user's own edit.
"""

from collections.abc import Callable
from typing import Any

from app.schemas.plan_proposal import (
    AddItemChange,
    AddRoutineChange,
    DeleteRoutineChange,
    ItemValues,
    PlanFieldChange,
    ProposalChange,
    ProposalItem,
    RemoveItemChange,
    RoutineFieldChange,
    SwapItemChange,
    UpdateItemChange,
)

from .state import ITEM_COLUMNS, MAX_PLAN_ROUTINES, PlanState, RoutineState


def item_differs(routine: RoutineState, old_item: ProposalItem) -> bool:
    current = routine.items.get(old_item.exercise_id)
    if current is None:
        return True
    current_columns = current.columns()
    return any(
        current_columns[column] != getattr(old_item, column) for column in ITEM_COLUMNS
    )


def values_differ(
    routine: RoutineState, exercise_id: int, old_values: ItemValues
) -> bool:
    current = routine.items.get(exercise_id)
    if current is None:
        return True
    current_columns = current.columns()
    for column, old_value in old_values.model_dump().items():
        if current_columns[column] != old_value:
            return True
    return False


def plan_field_is_stale(change: PlanFieldChange, state: PlanState) -> bool:
    return state.fields[change.field] != change.old_value


def add_routine_is_stale(change: AddRoutineChange, state: PlanState) -> bool:
    return len(state.routines) >= MAX_PLAN_ROUTINES


def delete_routine_is_stale(change: DeleteRoutineChange, state: PlanState) -> bool:
    return change.routine_id not in state.routines


def routine_field_is_stale(change: RoutineFieldChange, state: PlanState) -> bool:
    routine = state.routines.get(change.routine_id)
    if routine is None:
        return True
    if change.old_schedule is not None:
        old = change.old_schedule
        return (routine.day, routine.start_time) != (old.day, old.start_time)
    return routine.field_value(change.field) != change.old_value


def add_item_is_stale(change: AddItemChange, state: PlanState) -> bool:
    routine = state.routines.get(change.routine_id)
    if routine is None:
        return True
    return change.item.exercise_id in routine.items


def remove_item_is_stale(change: RemoveItemChange, state: PlanState) -> bool:
    routine = state.routines.get(change.routine_id)
    if routine is None:
        return True
    return item_differs(routine, change.old_item)


def update_item_is_stale(change: UpdateItemChange, state: PlanState) -> bool:
    routine = state.routines.get(change.routine_id)
    if routine is None:
        return True
    return values_differ(routine, change.exercise_id, change.old_values)


def swap_item_is_stale(change: SwapItemChange, state: PlanState) -> bool:
    routine = state.routines.get(change.routine_id)
    if routine is None:
        return True
    if change.to_exercise_id in routine.items:
        return True
    return item_differs(routine, change.old_item)


STALE_CHECKS: dict[str, Callable[[Any, PlanState], bool]] = {
    "planField": plan_field_is_stale,
    "addRoutine": add_routine_is_stale,
    "deleteRoutine": delete_routine_is_stale,
    "routineField": routine_field_is_stale,
    "addItem": add_item_is_stale,
    "removeItem": remove_item_is_stale,
    "updateItem": update_item_is_stale,
    "swapItem": swap_item_is_stale,
}


def is_stale(change: ProposalChange, state: PlanState) -> bool:
    return STALE_CHECKS[change.kind](change, state)
