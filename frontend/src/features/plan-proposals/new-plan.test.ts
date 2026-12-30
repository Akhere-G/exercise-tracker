import { describe, expect, it } from "vitest";
import type { Plan } from "../plans/types";
import { newPlanSchema } from "./schema";
import type { ProposalChange } from "./types";
import { newPlanDefaults } from "./utils";

const TODAY = new Date(2026, 11, 30); // 30 Dec 2026, local time

const plan = (overrides: Partial<Plan> = {}): Plan => ({
  id: 1,
  name: "Strength block",
  focus: "strength",
  status: "active",
  source: "manual",
  programSlug: null,
  startDate: "2026-12-01",
  endDate: "2027-01-26", // 8 weeks
  checkinFrequency: "weekly",
  checkinWeekday: 0,
  endedEarly: false,
  endedAt: null,
  previousPlanId: null,
  notes: null,
  ...overrides,
});

const planChange = (
  field: "name" | "endDate",
  newValue: string,
): ProposalChange => ({
  id: `p-${field}`,
  kind: "planField",
  field,
  oldValue: null,
  newValue,
  reason: "r",
  stale: false,
});

describe("newPlanDefaults", () => {
  it("names the plan after the original, marked revised", () => {
    const defaults = newPlanDefaults({
      original: plan(),
      activePlan: plan(),
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.name).toBe("Strength block (revised)");
  });

  it("does not mark an already revised plan revised twice", () => {
    const revised = plan({ name: "Strength block (revised)" });
    const defaults = newPlanDefaults({
      original: revised,
      activePlan: revised,
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.name).toBe("Strength block (revised)");
  });

  it("uses a ticked name change for the name", () => {
    const defaults = newPlanDefaults({
      original: plan(),
      activePlan: plan(),
      selectedChanges: [planChange("name", "Heavy block")],
      today: TODAY,
    });
    expect(defaults.name).toBe("Heavy block");
  });

  it("starts today and keeps the original end date for an active original", () => {
    const defaults = newPlanDefaults({
      original: plan(),
      activePlan: plan(),
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.startDate).toBe("2026-12-30");
    expect(defaults.endDate).toBe("2027-01-26");
  });

  it("keeps the original's length when its end date is under a week away", () => {
    const defaults = newPlanDefaults({
      original: plan({ endDate: "2027-01-02" }),
      activePlan: plan({ endDate: "2027-01-02" }),
      selectedChanges: [],
      today: TODAY,
    });
    // 1 Dec to 2 Jan is 32 days.
    expect(defaults.startDate).toBe("2026-12-30");
    expect(defaults.endDate).toBe("2027-01-31");
  });

  it("uses a ticked end date change when it fits", () => {
    const defaults = newPlanDefaults({
      original: plan(),
      activePlan: plan(),
      selectedChanges: [planChange("endDate", "2027-02-23")],
      today: TODAY,
    });
    expect(defaults.endDate).toBe("2027-02-23");
  });

  it("keeps an upcoming original's start date", () => {
    const upcoming = plan({
      status: "upcoming",
      startDate: "2027-01-10",
      endDate: "2027-02-21",
    });
    const defaults = newPlanDefaults({
      original: upcoming,
      activePlan: null,
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.startDate).toBe("2027-01-10");
    expect(defaults.endDate).toBe("2027-02-21");
  });

  it("starts a finished original's revision today, for the same length", () => {
    const finished = plan({
      status: "finished",
      startDate: "2026-09-01",
      endDate: "2026-10-27", // 8 weeks
    });
    const defaults = newPlanDefaults({
      original: finished,
      activePlan: null,
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.startDate).toBe("2026-12-30");
    expect(defaults.endDate).toBe("2027-02-24");
  });

  it("waits for another active plan to end", () => {
    const finished = plan({
      id: 2,
      status: "finished",
      startDate: "2026-09-01",
      endDate: "2026-10-27",
    });
    const other = plan({ id: 3, endDate: "2027-01-20" });
    const defaults = newPlanDefaults({
      original: finished,
      activePlan: other,
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.startDate).toBe("2027-01-21");
    expect(defaults.endDate).toBe("2027-03-18");
  });

  it("starts tomorrow when another active plan is already past its end", () => {
    const upcoming = plan({
      id: 2,
      status: "upcoming",
      startDate: "2026-12-20",
      endDate: "2027-01-31",
    });
    const other = plan({ id: 3, endDate: "2026-12-25" });
    const defaults = newPlanDefaults({
      original: upcoming,
      activePlan: other,
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.startDate).toBe("2026-12-31");
  });

  it("starts tomorrow when another active plan has no end date", () => {
    const defaults = newPlanDefaults({
      original: plan({ id: 2, status: "finished" }),
      activePlan: plan({ id: 3, endDate: null }),
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.startDate).toBe("2026-12-31");
  });

  it("lasts 8 weeks when the original has no end date", () => {
    const defaults = newPlanDefaults({
      original: plan({ endDate: null }),
      activePlan: plan({ endDate: null }),
      selectedChanges: [],
      today: TODAY,
    });
    expect(defaults.endDate).toBe("2027-02-24");
  });
});

describe("newPlanSchema", () => {
  const valid = {
    name: "Strength block (revised)",
    startDate: "2026-12-30",
    endDate: "2027-02-24",
  };

  it("accepts a named plan of 1 to 52 weeks", () => {
    expect(newPlanSchema.isValidSync(valid)).toBe(true);
    expect(newPlanSchema.isValidSync({ ...valid, endDate: "2027-01-06" })).toBe(
      true,
    );
    expect(newPlanSchema.isValidSync({ ...valid, endDate: "2027-12-29" })).toBe(
      true,
    );
  });

  it("rejects a blank or over-long name", () => {
    expect(newPlanSchema.isValidSync({ ...valid, name: "   " })).toBe(false);
    expect(newPlanSchema.isValidSync({ ...valid, name: "x".repeat(256) })).toBe(
      false,
    );
  });

  it("rejects a plan under a week or over 52 weeks", () => {
    expect(newPlanSchema.isValidSync({ ...valid, endDate: "2027-01-05" })).toBe(
      false,
    );
    expect(newPlanSchema.isValidSync({ ...valid, endDate: "2027-12-30" })).toBe(
      false,
    );
  });

  it("rejects a missing date", () => {
    expect(newPlanSchema.isValidSync({ ...valid, startDate: "" })).toBe(false);
    expect(newPlanSchema.isValidSync({ ...valid, endDate: "" })).toBe(false);
  });
});
