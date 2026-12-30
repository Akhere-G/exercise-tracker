import { describe, expect, it } from "vitest";
import { makeRoutine } from "@/tests/factories";
import type { Plan } from "./types";
import {
  addDays,
  describePlanDates,
  getPlanProgress,
  groupRoutinesByPlan,
  isDoneThisWeek,
  planEndDate,
  startOfWeek,
} from "./utils";

function makePlan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: 1,
    name: "Strength block",
    focus: "strength",
    status: "active",
    source: "manual",
    programSlug: null,
    startDate: "2026-01-05",
    endDate: "2026-03-02",
    checkinFrequency: "weekly",
    checkinWeekday: 0,
    endedEarly: false,
    endedAt: null,
    previousPlanId: null,
    notes: null,
    ...overrides,
  };
}

describe("plan dates", () => {
  it("adds weeks across a month end", () => {
    expect(planEndDate("2026-01-26", 2)).toBe("2026-02-09");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("counts the week of the plan today falls in", () => {
    const progress = getPlanProgress(makePlan(), new Date(2026, 0, 20));
    expect(progress).toEqual({
      week: 3,
      totalWeeks: 8,
      fraction: 15 / 56,
      isOverdue: false,
    });
  });

  it("says a plan past its end date is overdue", () => {
    const progress = getPlanProgress(makePlan(), new Date(2026, 2, 10));
    expect(progress.week).toBe(8);
    expect(progress.fraction).toBe(1);
    expect(progress.isOverdue).toBe(true);
  });

  it("has no length for the plan made from existing routines", () => {
    const progress = getPlanProgress(
      makePlan({ endDate: null }),
      new Date(2026, 0, 20),
    );
    expect(progress.totalWeeks).toBeNull();
    expect(progress.fraction).toBeNull();
  });
});

describe("describing plan dates", () => {
  it("shows the start and planned end", () => {
    expect(describePlanDates(makePlan())).toBe("5 Jan – 2 Mar");
  });

  it("shows when a plan with no end date began", () => {
    expect(describePlanDates(makePlan({ endDate: null }))).toBe("Since 5 Jan");
  });

  it("shows the day a finished plan really ended", () => {
    const finished = makePlan({
      status: "finished",
      endDate: null,
      endedAt: new Date(2026, 1, 10, 12).toISOString(),
    });
    expect(describePlanDates(finished)).toBe("5 Jan – 10 Feb");
  });

  it("shows a plan that ended before its start as never started", () => {
    const replaced = makePlan({
      status: "finished",
      endedEarly: true,
      endedAt: new Date(2026, 0, 2, 12).toISOString(),
    });
    expect(describePlanDates(replaced)).toBe(
      "Never started · was 5 Jan – 2 Mar",
    );
    expect(describePlanDates({ ...replaced, endDate: null })).toBe(
      "Never started · was from 5 Jan",
    );
  });

  it("shows a plan that ended on its start day as ended that day", () => {
    const finished = makePlan({
      status: "finished",
      endedAt: new Date(2026, 0, 5, 12).toISOString(),
    });
    expect(describePlanDates(finished)).toBe("5 Jan – 5 Jan");
  });
});

describe("done this week", () => {
  it("starts the week on Monday", () => {
    expect(startOfWeek(new Date(2026, 9, 25, 15))).toEqual(
      new Date(2026, 9, 19),
    );
    expect(startOfWeek(new Date(2026, 9, 19, 0, 30))).toEqual(
      new Date(2026, 9, 19),
    );
  });

  it("marks a routine done since Monday", () => {
    const now = new Date(2026, 9, 22, 12);
    const doneMonday = makeRoutine({
      lastCompletedAt: new Date(2026, 9, 19, 9).toISOString(),
    });
    const doneLastWeek = makeRoutine({
      lastCompletedAt: new Date(2026, 9, 18, 23).toISOString(),
    });
    expect(isDoneThisWeek(doneMonday, now)).toBe(true);
    expect(isDoneThisWeek(doneLastWeek, now)).toBe(false);
    expect(isDoneThisWeek(makeRoutine({ lastCompletedAt: null }), now)).toBe(
      false,
    );
  });
});

describe("grouping routines", () => {
  it("splits the active plan's routines from routines in no plan", () => {
    const inPlan = makeRoutine({ id: 1, planId: 1 });
    const loose = makeRoutine({ id: 2, planId: null });
    const putAway = makeRoutine({ id: 3, planId: 9 });

    expect(groupRoutinesByPlan([inPlan, loose, putAway], makePlan())).toEqual({
      inPlan: [inPlan],
      other: [loose],
    });
  });

  it("shows every routine in no plan when there is no active plan", () => {
    const loose = makeRoutine({ id: 2, planId: null });
    const putAway = makeRoutine({ id: 3, planId: 9 });

    expect(groupRoutinesByPlan([loose, putAway], null)).toEqual({
      inPlan: [],
      other: [loose],
    });
  });
});
