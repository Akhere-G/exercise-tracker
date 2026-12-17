import { describe, expect, it } from "vitest";
import { summariseSeries } from "./chartSummary";

describe("summariseSeries", () => {
  it("states the span and the first and latest values with their unit", () => {
    const points = [
      { x: "3 Nov", y: 70 },
      { x: "10 Nov", y: 72.5 },
    ];

    expect(summariseSeries("Body weight", points, "kg")).toBe(
      "Body weight, 3 Nov to 10 Nov. Started at 70 kg, latest 72.5 kg.",
    );
  });

  it("says when there is nothing to show", () => {
    expect(summariseSeries("Volume", [])).toBe("Volume: no data");
  });
});
