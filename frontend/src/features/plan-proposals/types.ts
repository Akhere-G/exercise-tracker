export type ProposalStatus = "pending" | "applied" | "discarded" | "superseded";

export type PlanField =
  | "name"
  | "focus"
  | "endDate"
  | "checkinFrequency"
  | "checkinWeekday"
  | "notes";

export type RoutineField = "name" | "day" | "startTime";

/** Weights are in kg, as routines store them. */
export interface ProposalItem {
  exerciseId: number;
  exerciseName: string;
  targetSets: number;
  targetReps: number | null;
  targetWeight: number | null;
  targetDurationSecs: number | null;
  targetDistanceMeters: number | null;
  restSecs: number | null;
  supersetGroup: number | null;
  order: number;
}

/** Only the values that change are present. Weights are in kg. */
export type ItemValues = Partial<
  Pick<
    ProposalItem,
    | "targetSets"
    | "targetReps"
    | "targetWeight"
    | "targetDurationSecs"
    | "targetDistanceMeters"
    | "restSecs"
    | "supersetGroup"
    | "order"
  >
>;

interface ChangeBase {
  id: string;
  reason: string;
  /** The plan no longer matches the value this change was made against. */
  stale: boolean;
}

interface RoutineChangeBase extends ChangeBase {
  routineId: number;
  routineName: string;
}

export type PlanValue = string | number | null;

export interface PlanFieldChange extends ChangeBase {
  kind: "planField";
  field: PlanField;
  oldValue: PlanValue;
  newValue: PlanValue;
}

export interface AddRoutineChange extends ChangeBase {
  kind: "addRoutine";
  name: string;
  day: number;
  startTime: string | null;
  items: ProposalItem[];
}

export interface DeleteRoutineChange extends RoutineChangeBase {
  kind: "deleteRoutine";
  workoutCount: number;
}

/** A routine's day and start time as stored: in UTC when there is a time. */
export interface RoutineSchedule {
  day: number;
  startTime: string | null;
}

export interface RoutineFieldChange extends RoutineChangeBase {
  kind: "routineField";
  field: RoutineField;
  oldValue: string | number | null;
  newValue: string | number | null;
  /** Set for a day or start time change: the two move together in UTC. */
  oldSchedule?: RoutineSchedule | null;
  newSchedule?: RoutineSchedule | null;
}

export interface AddItemChange extends RoutineChangeBase {
  kind: "addItem";
  item: ProposalItem;
}

export interface RemoveItemChange extends RoutineChangeBase {
  kind: "removeItem";
  exerciseId: number;
  exerciseName: string;
  oldItem: ProposalItem;
}

export interface UpdateItemChange extends RoutineChangeBase {
  kind: "updateItem";
  exerciseId: number;
  exerciseName: string;
  oldValues: ItemValues;
  newValues: ItemValues;
}

export interface SwapItemChange extends RoutineChangeBase {
  kind: "swapItem";
  fromExerciseId: number;
  fromExerciseName: string;
  toExerciseId: number;
  toExerciseName: string;
  oldItem: ProposalItem;
  newItem: ProposalItem;
}

export type ProposalChange =
  | PlanFieldChange
  | AddRoutineChange
  | DeleteRoutineChange
  | RoutineFieldChange
  | AddItemChange
  | RemoveItemChange
  | UpdateItemChange
  | SwapItemChange;

export interface SkippedChange {
  summary: string;
  reason: string;
}

export interface PlanProposal {
  id: number;
  planId: number;
  request: string;
  rationale: string;
  status: ProposalStatus;
  changes: ProposalChange[];
  skipped: SkippedChange[];
  appliedChangeIds: string[];
  /** The plan made from this recommendation; null unless one was. */
  createdPlanId: number | null;
  createdAt: string;
}
