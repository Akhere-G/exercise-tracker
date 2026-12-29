import {
  CHECKIN_LABELS,
  FOCUS_LABELS,
  formatPlanDate,
} from "@/src/features/plans/utils";
import type { CheckinFrequency, PlanFocus } from "@/src/features/plans/types";
import { getDayStr, toLocalSchedule } from "@/src/features/routines/utils";
import { formatWeight, type WeightUnit } from "@/src/lib/units";
import type {
  ItemValues,
  PlanField,
  PlanValue,
  RoutineField,
  RoutineSchedule,
} from "./types";

const PLAN_FIELD_LABELS: Record<PlanField, string> = {
  name: "Name",
  focus: "Goal",
  endDate: "End date",
  checkinFrequency: "Check-ins",
  checkinWeekday: "Check-in day",
  notes: "Notes",
};

const ROUTINE_FIELD_LABELS: Record<RoutineField, string> = {
  name: "Name",
  day: "Day",
  startTime: "Start time",
};

const ITEM_VALUE_LABELS: Record<keyof ItemValues, string> = {
  targetSets: "Sets",
  targetReps: "Reps",
  targetWeight: "Weight",
  targetDurationSecs: "Time",
  targetDistanceMeters: "Distance",
  restSecs: "Rest",
  supersetGroup: "Superset",
  order: "Position",
};

const NONE = "None";

export const planFieldLabel = (field: PlanField) => PLAN_FIELD_LABELS[field];
export const routineFieldLabel = (field: RoutineField) =>
  ROUTINE_FIELD_LABELS[field];

export function formatPlanValue(field: PlanField, value: PlanValue): string {
  if (value === null || value === "") return NONE;
  switch (field) {
    case "focus":
      return FOCUS_LABELS[value as PlanFocus] ?? String(value);
    case "checkinFrequency":
      return CHECKIN_LABELS[value as CheckinFrequency] ?? String(value);
    case "checkinWeekday":
      return getDayStr(Number(value)) ?? String(value);
    case "endDate":
      return formatPlanDate(String(value));
    default:
      return String(value);
  }
}

export function formatRoutineValue(
  field: RoutineField,
  value: string | number | null,
): string {
  if (value === null || value === "") return NONE;
  if (field === "day") return getDayStr(Number(value)) ?? String(value);
  return String(value);
}

/**
 * A stored schedule on the user's clock. The day and time are shifted together,
 * since moving the time across midnight moves the day. It reads the browser's
 * time zone, so render it only after mount.
 */
export function formatSchedule(schedule: RoutineSchedule): string {
  if (!schedule.startTime) return getDayStr(schedule.day) ?? NONE;
  const local = toLocalSchedule(schedule.day, schedule.startTime);
  return `${getDayStr(local.day)} ${local.time}`;
}

export function formatItemValue(
  key: keyof ItemValues,
  value: number | null | undefined,
  unit: WeightUnit,
): string {
  if (value === null || value === undefined) return NONE;
  switch (key) {
    case "targetWeight":
      return formatWeight(value, unit);
    case "targetDurationSecs":
    case "restSecs":
      return `${value}s`;
    case "targetDistanceMeters":
      return `${value} m`;
    case "order":
      return `#${value + 1}`;
    default:
      return String(value);
  }
}

export const itemValueLabel = (key: keyof ItemValues) => ITEM_VALUE_LABELS[key];

/** The keys of the values that change, in a fixed order. */
export const changedItemKeys = (values: ItemValues) =>
  (Object.keys(ITEM_VALUE_LABELS) as (keyof ItemValues)[]).filter(
    (key) => key in values,
  );
