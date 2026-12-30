"""Apply the changes a user ticked in a proposal, all of them or none."""

from collections.abc import Sequence
from datetime import date, time
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.constants.metrics import TARGET_FIELDS
from app.models import Exercise, Plan, PlanProposal, Routine, RoutineItem
from app.models.plan_proposal import APPLIED, PENDING
from app.schemas.plan import check_plan_length
from app.schemas.plan_proposal import (
    AddItemChange,
    AddRoutineChange,
    DeleteRoutineChange,
    PlanFieldChange,
    ProposalChange,
    ProposalItem,
    RemoveItemChange,
    RoutineFieldChange,
    SwapItemChange,
    UpdateItemChange,
    change_adapter,
)
from app.schemas.routine import MAX_ROUTINE_ITEMS
from app.services import targets as targets_service

from .stale import is_stale
from .state import (
    ITEM_COLUMNS,
    MAX_PLAN_ROUTINES,
    PLAN_FIELD_COLUMNS,
    ROUTINE_FIELD_COLUMNS,
    PlanState,
    load_plan_routines,
)

ItemChange = AddItemChange | RemoveItemChange | UpdateItemChange | SwapItemChange
ITEM_CHANGES = (AddItemChange, RemoveItemChange, UpdateItemChange, SwapItemChange)
# Columns of one routine item, keyed by exercise id while a routine is rebuilt.
ItemColumns = dict[str, Any]


def _conflict(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def _unprocessable(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=detail
    )


# --- checks before anything is written ---------------------------------------------


def select_changes(
    proposal: PlanProposal, change_ids: Sequence[str]
) -> list[ProposalChange]:
    """The ticked changes, in the order they were ticked, each once."""
    records_by_id = {record["id"]: record for record in proposal.changes}
    selected = []
    seen_ids = set()
    for change_id in change_ids:
        if change_id not in records_by_id:
            raise _unprocessable(f"Change {change_id} is not in this recommendation.")
        if change_id in seen_ids:
            continue
        seen_ids.add(change_id)
        selected.append(change_adapter.validate_python(records_by_id[change_id]))
    return selected


def check_no_edits_in_deleted_routines(selected: Sequence[ProposalChange]) -> None:
    deleted_routine_ids = set()
    for change in selected:
        if isinstance(change, DeleteRoutineChange):
            deleted_routine_ids.add(change.routine_id)
    for change in selected:
        is_edit = isinstance(change, (RoutineFieldChange, *ITEM_CHANGES))
        if is_edit and change.routine_id in deleted_routine_ids:
            raise _unprocessable(
                f"{change.routine_name} cannot be both deleted and edited."
            )


def check_none_stale(selected: Sequence[ProposalChange], state: PlanState) -> None:
    for change in selected:
        if is_stale(change, state):
            raise _conflict(
                "The plan has changed since this was recommended. "
                "Untick the out-of-date changes and try again."
            )


def check_routine_count(selected: Sequence[ProposalChange], state: PlanState) -> None:
    routine_count = len(state.routines)
    for change in selected:
        if isinstance(change, AddRoutineChange):
            routine_count += 1
        elif isinstance(change, DeleteRoutineChange):
            routine_count -= 1
    if routine_count > MAX_PLAN_ROUTINES:
        raise _conflict(f"A plan can have at most {MAX_PLAN_ROUTINES} routines.")


def claim_proposal(
    db: Session, proposal_id: int, applied_change_ids: list[str]
) -> None:
    """Mark the proposal applied only if it is still pending, so it applies once."""
    result = db.execute(
        update(PlanProposal)
        .where(PlanProposal.id == proposal_id, PlanProposal.status == PENDING)
        .values(status=APPLIED, applied_change_ids=applied_change_ids)
        .execution_options(synchronize_session=False)
    )
    if result.rowcount != 1:
        raise _conflict("This recommendation is no longer pending.")


# --- writing the changes ------------------------------------------------------------


def parse_start_time(value: str | None) -> time | None:
    if value is None:
        return None
    return time.fromisoformat(value)


def apply_plan_field(plan: Plan, change: PlanFieldChange) -> None:
    value: Any = change.new_value
    if change.field == "endDate":
        value = date.fromisoformat(str(value))
        try:
            check_plan_length(plan.start_date, value)
        except ValueError as error:
            raise _unprocessable(str(error)) from error
    setattr(plan, PLAN_FIELD_COLUMNS[change.field], value)


def apply_routine_field(routine: Routine, change: RoutineFieldChange) -> None:
    if change.new_schedule is not None:
        routine.day = change.new_schedule.day
        routine.start_time = parse_start_time(change.new_schedule.start_time)
        return
    setattr(routine, ROUTINE_FIELD_COLUMNS[change.field], change.new_value)


def item_columns(item: ProposalItem) -> ItemColumns:
    return item.model_dump(include={"exercise_id", *ITEM_COLUMNS})


def current_items(routine: Routine) -> dict[int, ItemColumns]:
    items = {}
    for item in sorted(routine.routine_items, key=lambda each: each.order):
        columns = {"exercise_id": item.exercise_id}
        for column in ITEM_COLUMNS:
            columns[column] = getattr(item, column)
        items[item.exercise_id] = columns
    return items


def next_order(items: dict[int, ItemColumns]) -> int:
    highest = -1
    for columns in items.values():
        highest = max(highest, columns["order"])
    return highest + 1


def swap_in_place(
    items: dict[int, ItemColumns], change: SwapItemChange
) -> dict[int, ItemColumns]:
    swapped = {}
    for exercise_id, columns in items.items():
        if exercise_id == change.from_exercise_id:
            swapped[change.to_exercise_id] = item_columns(change.new_item)
        else:
            swapped[exercise_id] = columns
    return swapped


def edited_items(
    routine: Routine, item_changes: Sequence[ItemChange]
) -> list[ItemColumns]:
    items = current_items(routine)
    for change in item_changes:
        if isinstance(change, AddItemChange):
            # Goes last in the routine as it is now, not as it was drafted.
            added = {**item_columns(change.item), "order": next_order(items)}
            items[change.item.exercise_id] = added
        elif isinstance(change, RemoveItemChange):
            items.pop(change.exercise_id)
        elif isinstance(change, UpdateItemChange):
            items[change.exercise_id].update(change.new_values.model_dump())
        else:
            items = swap_in_place(items, change)
    if len(items) > MAX_ROUTINE_ITEMS:
        raise _unprocessable(
            f"{routine.name} would have more than {MAX_ROUTINE_ITEMS} exercises."
        )
    return list(items.values())


def load_metrics(db: Session, exercise_ids: set[int]) -> dict[int, str]:
    statement = select(Exercise.id, Exercise.metrics).where(
        Exercise.id.in_(exercise_ids)
    )
    return dict(db.execute(statement).all())


def fitted_columns(columns: ItemColumns, metrics: str) -> ItemColumns:
    targets = {target: columns.get(target) for target in TARGET_FIELDS}
    return {**columns, **targets_service.stored_targets(metrics, targets)}


def replace_items(db: Session, routine: Routine, items: Sequence[ItemColumns]) -> None:
    """Rebuild the routine's item list, as editing a routine does."""
    metrics = load_metrics(db, {item["exercise_id"] for item in items})
    routine.routine_items.clear()
    db.flush()
    for item in items:
        columns = fitted_columns(item, metrics[item["exercise_id"]])
        routine.routine_items.append(RoutineItem(routine_id=routine.id, **columns))


def add_routine(db: Session, plan: Plan, change: AddRoutineChange) -> None:
    routine = Routine(
        name=change.name,
        user_id=plan.user_id,
        plan_id=plan.id,
        day=change.day,
        start_time=parse_start_time(change.start_time),
    )
    db.add(routine)
    db.flush()
    replace_items(db, routine, [item_columns(item) for item in change.items])


def group_item_changes(
    selected: Sequence[ProposalChange],
) -> dict[int, list[ItemChange]]:
    by_routine: dict[int, list[ItemChange]] = {}
    for change in selected:
        if isinstance(change, ITEM_CHANGES):
            by_routine.setdefault(change.routine_id, []).append(change)
    return by_routine


def write_changes(
    db: Session,
    plan: Plan,
    selected: Sequence[ProposalChange],
    routines: dict[int, Routine],
) -> None:
    """Make the changes to the plan and to the routines, keyed by the id each
    change names (the plan's own routines, or copies of them)."""
    for change in selected:
        if isinstance(change, PlanFieldChange):
            apply_plan_field(plan, change)
        elif isinstance(change, RoutineFieldChange):
            apply_routine_field(routines[change.routine_id], change)
        elif isinstance(change, AddRoutineChange):
            add_routine(db, plan, change)
        elif isinstance(change, DeleteRoutineChange):
            db.delete(routines[change.routine_id])
    for routine_id, item_changes in group_item_changes(selected).items():
        routine = routines[routine_id]
        replace_items(db, routine, edited_items(routine, item_changes))


def apply_selected(
    db: Session,
    plan: Plan,
    proposal: PlanProposal,
    change_ids: Sequence[str],
    state: PlanState,
) -> None:
    """Every check passes and every change is written, or nothing changes."""
    try:
        selected = select_changes(proposal, change_ids)
        check_no_edits_in_deleted_routines(selected)
        check_none_stale(selected, state)
        check_routine_count(selected, state)
        claim_proposal(db, proposal.id, [change.id for change in selected])
        routines = {routine.id: routine for routine in load_plan_routines(db, plan.id)}
        write_changes(db, plan, selected, routines)
        db.commit()
    except Exception:
        db.rollback()
        raise
