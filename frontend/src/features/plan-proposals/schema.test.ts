import { describe, expect, it } from "vitest";
import { recommendSchema } from "./schema";

describe("recommendSchema", () => {
  it("accepts a request of 10 to 1000 characters", () => {
    expect(recommendSchema.isValidSync({ request: "x".repeat(10) })).toBe(true);
    expect(recommendSchema.isValidSync({ request: "x".repeat(1000) })).toBe(
      true,
    );
  });

  it("rejects a request that is too short once trimmed, or too long", () => {
    expect(recommendSchema.isValidSync({ request: "" })).toBe(false);
    expect(recommendSchema.isValidSync({ request: "   short   " })).toBe(false);
    expect(recommendSchema.isValidSync({ request: "x".repeat(1001) })).toBe(
      false,
    );
  });
});
