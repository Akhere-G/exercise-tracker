import { describe, expect, it } from "vitest";
import type { ProposalChange, ProposalItem } from "./types";
import {
  applicableSelection,
  blockedChangeIds,
  groupChanges,
  initialSelection,
  toggleChange,
} from "./utils";

const item: ProposalItem = {
  exerciseId: 1,
  exerciseName: "Squat",
  targetSets: 3,
  targetReps: 5,
  targetWeight: 100,
  targetDurationSecs: null,
  targetDistanceMeters: null,
  restSecs: 120,
  supersetGroup: null,
  order: 0,
};

const planName: ProposalChange = {
  id: "p1",
  kind: "planField",
  field: "name",
  oldValue: "Old",
  newValue: "New",
  reason: "r",
  stale: false,
};

const deletePush: ProposalChange = {
  id: "d1",
  kind: "deleteRoutine",
  routineId: 7,
  routineName: "Push",
  workoutCount: 3,
  reason: "r",
  stale: false,
};

const renamePush: ProposalChange = {
  id: "r1",
  kind: "routineField",
  routineId: 7,
  routineName: "Push",
  field: "name",
  oldValue: "Push",
  newValue: "Heavy push",
  reason: "r",
  stale: false,
};

const addToPull: ProposalChange = {
  id: "a1",
  kind: "addItem",
  routineId: 8,
  routineName: "Pull",
  item,
  reason: "r",
  stale: false,
};

const staleSwap: ProposalChange = {
  id: "s1",
  kind: "swapItem",
  routineId: 8,
  routineName: "Pull",
  fromExerciseId: 1,
  fromExerciseName: "Squat",
  toExerciseId: 2,
  toExerciseName: "Lunge",
  oldItem: item,
  newItem: { ...item, exerciseId: 2, exerciseName: "Lunge" },
  reason: "r",
  stale: true,
};

const newLegs: ProposalChange = {
  id: "n1",
  kind: "addRoutine",
  name: "Legs",
  day: 3,
  startTime: null,
  items: [item],
  reason: "r",
  stale: false,
};

const changes = [
  planName,
  deletePush,
  renamePush,
  addToPull,
  staleSwap,
  newLegs,
];

describe("initialSelection", () => {
  it("ticks every change that is not out of date", () => {
    // r1 is an edit inside Push, whose deletion (d1) is ticked.
    expect(initialSelection(changes)).toEqual(
      new Set(["p1", "d1", "a1", "n1"]),
    );
  });

  it("never ticks both a routine's deletion and an edit inside it", () => {
    const selected = initialSelection(changes);
    const blocked = blockedChangeIds(changes, selected);

    for (const id of blocked) {
      expect(selected.has(id)).toBe(false);
    }
  });
});

describe("blockedChangeIds", () => {
  it("blocks edits inside a routine whose deletion is ticked", () => {
    // s1 is out of date, so it stays blocked too.
    expect(blockedChangeIds(changes, new Set(["d1"]))).toEqual(
      new Set(["r1", "s1"]),
    );
  });

  it("always blocks out-of-date changes", () => {
    expect(blockedChangeIds(changes, new Set())).toEqual(new Set(["s1"]));
  });
});

describe("toggleChange", () => {
  it("ticking a deletion unticks the edits inside that routine", () => {
    const next = toggleChange(changes, new Set(["r1", "p1"]), "d1");

    expect(next).toEqual(new Set(["p1", "d1"]));
  });

  it("does not tick an out-of-date change", () => {
    expect(toggleChange(changes, new Set(), "s1")).toEqual(new Set());
  });

  it("unticks a ticked change", () => {
    expect(toggleChange(changes, new Set(["p1"]), "p1")).toEqual(new Set());
  });
});

describe("groupChanges", () => {
  it("puts plan changes first, then each routine, then new routines", () => {
    const groups = groupChanges(changes);

    expect(groups.map((group) => group.title)).toEqual([
      "Plan",
      "Push",
      "Pull",
      "New routines",
    ]);
    expect(groups[1].changes.map((change) => change.id)).toEqual(["d1", "r1"]);
    expect(groups[2].changes.map((change) => change.id)).toEqual(["a1", "s1"]);
  });
});

describe("applicableSelection", () => {
  it("drops a ticked change once it is out of date", () => {
    // Ticked before a refresh marked the swap out of date.
    const ticked = new Set(["p1", "s1"]);

    expect(applicableSelection(changes, ticked)).toEqual(new Set(["p1"]));
  });

  it("drops edits inside a routine whose deletion is ticked", () => {
    expect(applicableSelection(changes, new Set(["d1", "r1"]))).toEqual(
      new Set(["d1"]),
    );
  });
});
