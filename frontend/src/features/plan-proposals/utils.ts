import {
  DEFAULT_PLAN_DAYS,
  MAX_PLAN_DAYS,
  MIN_PLAN_DAYS,
} from "../plans/schema";
import type { Plan } from "../plans/types";
import { addDays, daysBetween, toIsoDate } from "../plans/utils";
import type { PlanField, ProposalChange } from "./types";

/** The page where the user asks the coach to recommend changes to a plan. */
export const recommendPath = (planId: number) => `/plans/recommend/${planId}`;

export interface ChangeGroup {
  key: string;
  title: string;
  changes: ProposalChange[];
}

const routineIdOf = (change: ProposalChange): number | null =>
  "routineId" in change ? change.routineId : null;

/** A change made inside a routine, other than deleting the routine itself. */
const isEditInRoutine = (change: ProposalChange, routineId: number) =>
  change.kind !== "deleteRoutine" && routineIdOf(change) === routineId;

const routinesBeingDeleted = (
  changes: ProposalChange[],
  selected: Set<string>,
): Set<number> => {
  const routineIds = new Set<number>();
  for (const change of changes) {
    if (change.kind === "deleteRoutine" && selected.has(change.id)) {
      routineIds.add(change.routineId);
    }
  }
  return routineIds;
};

/**
 * Changes that cannot be ticked: out-of-date ones, and edits inside a routine
 * whose deletion is ticked.
 */
export function blockedChangeIds(
  changes: ProposalChange[],
  selected: Set<string>,
): Set<string> {
  const deleting = routinesBeingDeleted(changes, selected);
  const blocked = new Set<string>();
  for (const change of changes) {
    const routineId = routineIdOf(change);
    const insideDeleted =
      routineId !== null &&
      deleting.has(routineId) &&
      isEditInRoutine(change, routineId);
    if (change.stale || insideDeleted) {
      blocked.add(change.id);
    }
  }
  return blocked;
}

/**
 * The ticked changes that can still be applied. A change ticked earlier may
 * since have gone out of date, or sit inside a routine now being deleted.
 */
export function applicableSelection(
  changes: ProposalChange[],
  selected: Set<string>,
): Set<string> {
  const blocked = blockedChangeIds(changes, selected);
  const applicable = new Set<string>();
  for (const id of selected) {
    if (!blocked.has(id)) applicable.add(id);
  }
  return applicable;
}

/** Every change that can be applied, ticked to start with. */
export function initialSelection(changes: ProposalChange[]): Set<string> {
  const selected = new Set<string>();
  for (const change of changes) {
    if (!change.stale) selected.add(change.id);
  }
  for (const id of blockedChangeIds(changes, selected)) {
    selected.delete(id);
  }
  return selected;
}

/** Tick or untick a change; ticking a deletion unticks edits inside it. */
export function toggleChange(
  changes: ProposalChange[],
  selected: Set<string>,
  changeId: string,
): Set<string> {
  const next = new Set(selected);
  if (next.has(changeId)) {
    next.delete(changeId);
    return next;
  }
  const change = changes.find((candidate) => candidate.id === changeId);
  if (!change || blockedChangeIds(changes, selected).has(changeId)) {
    return next;
  }
  next.add(changeId);
  if (change.kind === "deleteRoutine") {
    for (const other of changes) {
      if (isEditInRoutine(other, change.routineId)) next.delete(other.id);
    }
  }
  return next;
}

/** Plan changes first, then each routine in the order seen, then new routines. */
export function groupChanges(changes: ProposalChange[]): ChangeGroup[] {
  const plan: ChangeGroup = { key: "plan", title: "Plan", changes: [] };
  const added: ChangeGroup = {
    key: "new-routines",
    title: "New routines",
    changes: [],
  };
  const routines = new Map<number, ChangeGroup>();

  for (const change of changes) {
    if (change.kind === "planField") {
      plan.changes.push(change);
    } else if (change.kind === "addRoutine") {
      added.changes.push(change);
    } else {
      let group = routines.get(change.routineId);
      if (!group) {
        group = {
          key: `routine-${change.routineId}`,
          title: change.routineName,
          changes: [],
        };
        routines.set(change.routineId, group);
      }
      group.changes.push(change);
    }
  }

  return [plan, ...routines.values(), added].filter(
    (group) => group.changes.length > 0,
  );
}

export interface NewPlanDetails {
  name: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  endDate: string;
}

/** The new value of a ticked change to a plan field, when it is a string. */
function tickedPlanValue(
  selectedChanges: ProposalChange[],
  field: PlanField,
): string | null {
  for (const change of selectedChanges) {
    const isThatField = change.kind === "planField" && change.field === field;
    if (isThatField && typeof change.newValue === "string") {
      return change.newValue;
    }
  }
  return null;
}

/** The latest of some YYYY-MM-DD dates, which sort as text. */
function latestDate(dates: string[]): string {
  let latest = dates[0];
  for (const date of dates) {
    if (date > latest) latest = date;
  }
  return latest;
}

/**
 * The new plan starts once another active plan has ended (and not before an
 * upcoming original was due); otherwise today, or an upcoming original's day.
 */
function newPlanStart(
  original: Plan,
  activePlan: Plan | null,
  todayIso: string,
): string {
  const otherActivePlan =
    activePlan && activePlan.id !== original.id ? activePlan : null;
  if (otherActivePlan) {
    const earliestStarts = [addDays(todayIso, 1)];
    if (otherActivePlan.endDate) {
      earliestStarts.push(addDays(otherActivePlan.endDate, 1));
    }
    if (original.status === "upcoming") earliestStarts.push(original.startDate);
    return latestDate(earliestStarts);
  }
  if (original.status === "upcoming") {
    return latestDate([original.startDate, todayIso]);
  }
  return todayIso;
}

/** The original's length in days, kept within what a plan may last. */
function originalLength(original: Plan): number {
  if (!original.endDate) return DEFAULT_PLAN_DAYS;
  const days = daysBetween(original.startDate, original.endDate);
  return Math.min(Math.max(days, MIN_PLAN_DAYS), MAX_PLAN_DAYS);
}

/** A ticked end date, else the original's, if it fits; else the original's length. */
function newPlanEnd(
  original: Plan,
  selectedChanges: ProposalChange[],
  startDate: string,
): string {
  const target =
    tickedPlanValue(selectedChanges, "endDate") ?? original.endDate;
  const fits =
    target !== null &&
    target >= addDays(startDate, MIN_PLAN_DAYS) &&
    target <= addDays(startDate, MAX_PLAN_DAYS);
  if (fits) return target;
  return addDays(startDate, originalLength(original));
}

const REVISED_SUFFIX = " (revised)";

/** "<name> (revised)", without stacking the suffix on a plan already revised. */
const revisedName = (name: string): string =>
  name.endsWith(REVISED_SUFFIX) ? name : `${name}${REVISED_SUFFIX}`;

/** What the new plan form starts with, from the original and the ticked changes. */
export function newPlanDefaults({
  original,
  activePlan,
  selectedChanges,
  today,
}: {
  original: Plan;
  activePlan: Plan | null;
  selectedChanges: ProposalChange[];
  today: Date;
}): NewPlanDetails {
  const startDate = newPlanStart(original, activePlan, toIsoDate(today));
  return {
    name:
      tickedPlanValue(selectedChanges, "name") ?? revisedName(original.name),
    startDate,
    endDate: newPlanEnd(original, selectedChanges, startDate),
  };
}
