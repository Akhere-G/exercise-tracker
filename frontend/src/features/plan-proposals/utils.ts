import type { ProposalChange } from "./types";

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
