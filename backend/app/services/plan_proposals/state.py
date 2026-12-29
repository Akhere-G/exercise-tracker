"""A plain snapshot of a plan and its routines, read from the database.

Changes are checked against a snapshot when they are drafted, and again when
they are shown or applied, to tell whether the plan has moved on since.
"""

from dataclasses import asdict, dataclass
from datetime import date, time

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models import Plan, Routine, RoutineItem

# The plan fields a proposal can change, by their API name, and their columns.
PLAN_FIELD_COLUMNS = {
    "name": "name",
    "focus": "focus",
    "endDate": "end_date",
    "checkinFrequency": "checkin_frequency",
    "checkinWeekday": "checkin_weekday",
    "notes": "notes",
}

# The routine fields a proposal can change, by their API name, and their columns.
ROUTINE_FIELD_COLUMNS = {
    "name": "name",
    "day": "day",
    "startTime": "start_time",
}

# The columns of a routine item a proposal records and compares.
ITEM_COLUMNS = (
    "target_sets",
    "target_reps",
    "target_weight",
    "target_duration_secs",
    "target_distance_meters",
    "rest_secs",
    "superset_group",
    "order",
)

PlanValue = str | int | None

# A plan holds at most this many routines: two a day, every day of the week.
MAX_PLAN_ROUTINES = 14


def format_start_time(value: time | None) -> str | None:
    """Start times are UTC; written as the API writes them, e.g. 07:30:00Z."""
    if value is None:
        return None
    return value.strftime("%H:%M:%S") + "Z"


def format_date(value: date | None) -> str | None:
    if value is None:
        return None
    return value.isoformat()


@dataclass(frozen=True)
class ItemState:
    exercise_id: int
    exercise_name: str
    target_sets: int
    target_reps: int | None
    target_weight: float | None
    target_duration_secs: int | None
    target_distance_meters: float | None
    rest_secs: int | None
    superset_group: int | None
    order: int

    def as_record(self) -> dict:
        return asdict(self)

    def columns(self) -> dict:
        record = self.as_record()
        return {column: record[column] for column in ITEM_COLUMNS}


@dataclass(frozen=True)
class RoutineState:
    id: int
    name: str
    day: int
    start_time: str | None
    # Keyed by exercise id, in the routine's order.
    items: dict[int, ItemState]

    def field_value(self, field: str) -> PlanValue:
        return {"name": self.name, "day": self.day, "startTime": self.start_time}[field]

    def next_order(self) -> int:
        highest = -1
        for item in self.items.values():
            highest = max(highest, item.order)
        return highest + 1


@dataclass(frozen=True)
class PlanState:
    id: int
    name: str
    status: str
    start_date: date
    # Keyed by the API names in PLAN_FIELD_COLUMNS.
    fields: dict[str, PlanValue]
    routines: dict[int, RoutineState]


def item_state(item: RoutineItem) -> ItemState:
    return ItemState(
        exercise_id=item.exercise_id,
        exercise_name=item.exercise.name,
        target_sets=item.target_sets,
        target_reps=item.target_reps,
        target_weight=item.target_weight,
        target_duration_secs=item.target_duration_secs,
        target_distance_meters=item.target_distance_meters,
        rest_secs=item.rest_secs,
        superset_group=item.superset_group,
        order=item.order,
    )


def routine_state(routine: Routine) -> RoutineState:
    ordered_items = sorted(routine.routine_items, key=lambda item: item.order)
    items = {}
    for item in ordered_items:
        items[item.exercise_id] = item_state(item)
    return RoutineState(
        id=routine.id,
        name=routine.name,
        day=routine.day,
        start_time=format_start_time(routine.start_time),
        items=items,
    )


def plan_field_values(plan: Plan) -> dict[str, PlanValue]:
    return {
        "name": plan.name,
        "focus": plan.focus,
        "endDate": format_date(plan.end_date),
        "checkinFrequency": plan.checkin_frequency,
        "checkinWeekday": plan.checkin_weekday,
        "notes": plan.notes,
    }


def load_plan_routines(db: Session, plan_id: int) -> list[Routine]:
    statement = (
        select(Routine)
        .where(Routine.plan_id == plan_id)
        .options(selectinload(Routine.routine_items).selectinload(RoutineItem.exercise))
        .order_by(Routine.day, Routine.id)
    )
    return list(db.execute(statement).scalars())


def load_plan_state(db: Session, plan: Plan) -> PlanState:
    routines = {}
    for routine in load_plan_routines(db, plan.id):
        routines[routine.id] = routine_state(routine)
    return PlanState(
        id=plan.id,
        name=plan.name,
        status=plan.status,
        start_date=plan.start_date,
        fields=plan_field_values(plan),
        routines=routines,
    )


def exercise_ids_in_plan(state: PlanState) -> set[int]:
    exercise_ids = set()
    for routine in state.routines.values():
        exercise_ids.update(routine.items)
    return exercise_ids
