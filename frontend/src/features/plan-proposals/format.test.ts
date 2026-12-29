import { describe, expect, it } from "vitest";
import {
  changedItemKeys,
  formatItemValue,
  formatPlanValue,
  formatRoutineValue,
  formatSchedule,
  itemValueLabel,
  planFieldLabel,
  routineFieldLabel,
} from "./format";

// vitest.config.mts runs the tests in Asia/Kolkata (UTC+05:30).

describe("formatPlanValue", () => {
  it("shows an empty value as None", () => {
    expect(formatPlanValue("notes", null)).toBe("None");
    expect(formatPlanValue("notes", "")).toBe("None");
  });

  it("names the goal and check-in frequency", () => {
    expect(formatPlanValue("focus", "hypertrophy")).toBe("Muscle");
    expect(formatPlanValue("checkinFrequency", "fortnightly")).toBe(
      "Every 2 weeks",
    );
  });

  it("names the check-in day", () => {
    expect(formatPlanValue("checkinWeekday", 0)).toBe("Monday");
  });

  it("shows the end date as day and month", () => {
    expect(formatPlanValue("endDate", "2027-03-05")).toBe("5 Mar");
  });

  it("shows other values as they are", () => {
    expect(formatPlanValue("name", "Block")).toBe("Block");
  });
});

describe("formatRoutineValue", () => {
  it("shows an empty value as None", () => {
    expect(formatRoutineValue("name", null)).toBe("None");
  });

  it("names the day", () => {
    expect(formatRoutineValue("day", 4)).toBe("Friday");
  });

  it("shows a name as it is", () => {
    expect(formatRoutineValue("name", "Push")).toBe("Push");
  });
});

describe("formatSchedule", () => {
  it("shows a day without a time as it is stored", () => {
    expect(formatSchedule({ day: 2, startTime: null })).toBe("Wednesday");
  });

  it("shifts a UTC time onto the user's clock", () => {
    expect(formatSchedule({ day: 0, startTime: "07:30:00Z" })).toBe(
      "Monday 13:00",
    );
  });

  it("moves the day with the time across midnight", () => {
    expect(formatSchedule({ day: 0, startTime: "20:00:00Z" })).toBe(
      "Tuesday 01:30",
    );
  });

  it("wraps from Sunday to Monday", () => {
    expect(formatSchedule({ day: 6, startTime: "22:00:00Z" })).toBe(
      "Monday 03:30",
    );
  });
});

describe("formatItemValue", () => {
  it("shows a missing value as None", () => {
    expect(formatItemValue("targetReps", null, "kg")).toBe("None");
    expect(formatItemValue("targetReps", undefined, "kg")).toBe("None");
  });

  it("shows weight in the user's unit", () => {
    expect(formatItemValue("targetWeight", 100, "kg")).toBe("100 kg");
    expect(formatItemValue("targetWeight", 100, "lb")).toMatch(/ lb$/);
  });

  it("shows times in seconds and distance in metres", () => {
    expect(formatItemValue("restSecs", 90, "kg")).toBe("90s");
    expect(formatItemValue("targetDurationSecs", 30, "kg")).toBe("30s");
    expect(formatItemValue("targetDistanceMeters", 400, "kg")).toBe("400 m");
  });

  it("shows the position counted from one", () => {
    expect(formatItemValue("order", 0, "kg")).toBe("#1");
  });

  it("shows other values as they are", () => {
    expect(formatItemValue("targetSets", 4, "kg")).toBe("4");
  });
});

describe("labels", () => {
  it("names plan, routine and item fields", () => {
    expect(planFieldLabel("focus")).toBe("Goal");
    expect(routineFieldLabel("startTime")).toBe("Start time");
    expect(itemValueLabel("targetSets")).toBe("Sets");
  });
});

describe("changedItemKeys", () => {
  it("lists the set keys in a fixed order", () => {
    expect(changedItemKeys({ restSecs: 60, targetSets: 4 })).toEqual([
      "targetSets",
      "restSecs",
    ]);
  });

  it("lists nothing for no values", () => {
    expect(changedItemKeys({})).toEqual([]);
  });
});
