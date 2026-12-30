import type { Routine } from "../routines/types";
import type { CheckinFrequency, Plan, PlanFocus } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

export const FOCUS_LABELS: Record<PlanFocus, string> = {
  strength: "Strength",
  hypertrophy: "Muscle",
  fat_loss: "Fat loss",
  general: "General fitness",
  endurance: "Endurance",
};

export const CHECKIN_LABELS: Record<CheckinFrequency, string> = {
  weekly: "Weekly",
  fortnightly: "Every 2 weeks",
  none: "No check-ins",
};

/** A YYYY-MM-DD date read as midnight on the user's own calendar. */
export function parseDate(isoDate: string): Date {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/** The user's local calendar date as YYYY-MM-DD. */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addDays(isoDate: string, days: number): string {
  const date = parseDate(isoDate);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}

export function planEndDate(startDate: string, weeks: number): string {
  return addDays(startDate, weeks * 7);
}

/** Whole days from one YYYY-MM-DD date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (parseDate(to).getTime() - parseDate(from).getTime()) / DAY_MS,
  );
}

export interface PlanProgress {
  /** 1-based week of the plan that today falls in, capped at the plan's length. */
  week: number;
  totalWeeks: number | null;
  /** 0 to 1 through the plan's dates, or null without an end date. */
  fraction: number | null;
  /** The end date has passed but the plan has not been ended. */
  isOverdue: boolean;
}

export function getPlanProgress(plan: Plan, today: Date): PlanProgress {
  const todayIso = toIsoDate(today);
  const daysIn = Math.max(daysBetween(plan.startDate, todayIso), 0);
  const week = Math.floor(daysIn / 7) + 1;
  if (!plan.endDate) {
    return { week, totalWeeks: null, fraction: null, isOverdue: false };
  }
  const totalDays = daysBetween(plan.startDate, plan.endDate);
  const totalWeeks = Math.ceil(totalDays / 7);
  return {
    week: Math.min(week, totalWeeks),
    totalWeeks,
    fraction: Math.min(daysIn / totalDays, 1),
    isOverdue: todayIso > plan.endDate,
  };
}

export function formatPlanDate(isoDate: string): string {
  // A fixed locale, so the server and the browser render the same text.
  return parseDate(isoDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

export function describePlanDates(plan: Plan): string {
  const start = formatPlanDate(plan.startDate);
  if (plan.status === "finished" && plan.endedAt) {
    const endedOn = toIsoDate(new Date(plan.endedAt));
    // Ended before its start: an upcoming plan replaced before it began.
    if (endedOn < plan.startDate) {
      if (!plan.endDate) return `Never started · was from ${start}`;
      return `Never started · was ${start} – ${formatPlanDate(plan.endDate)}`;
    }
    // A finished plan shows the day it really ended, early or late.
    return `${start} – ${formatPlanDate(endedOn)}`;
  }
  if (!plan.endDate) return `Since ${start}`;
  return `${start} – ${formatPlanDate(plan.endDate)}`;
}

/** Monday 00:00 of the week that contains the date, on the user's clock. */
export function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysSinceMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - daysSinceMonday);
  return start;
}

export function isDoneThisWeek(routine: Routine, now: Date): boolean {
  if (!routine.lastCompletedAt) return false;
  return new Date(routine.lastCompletedAt) >= startOfWeek(now);
}

export interface RoutineGroups {
  inPlan: Routine[];
  other: Routine[];
}

/**
 * The active plan's routines and the routines in no plan. Routines in other
 * plans (upcoming, or put away with a finished plan) stay off the routines page.
 */
export function groupRoutinesByPlan(
  routines: Routine[],
  activePlan: Plan | null,
): RoutineGroups {
  const inPlan: Routine[] = [];
  const other: Routine[] = [];
  for (const routine of routines) {
    if (activePlan && routine.planId === activePlan.id) inPlan.push(routine);
    else if (routine.planId === null) other.push(routine);
  }
  return { inPlan, other };
}
