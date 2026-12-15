import { Suspense } from "react";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import AchievementList from "./AchievementList";
import { UserAchievement } from "../types";

vi.mock("@/src/features/analytics/utils", () => ({ track: vi.fn() }));

function achievement(
  id: number,
  type: string,
  name: string,
  value = 0,
): UserAchievement {
  return {
    id,
    userId: 1,
    achievementId: id,
    value,
    exerciseId: null,
    workout_id: 1,
    unlocked_at: "2026-11-02T10:00:00Z",
    achievement: {
      id,
      name,
      description: "",
      type,
      icon: "trophy",
      criteria: `${name} criteria`,
    },
  };
}

async function renderList(data: UserAchievement[]) {
  const promise = Promise.resolve({ success: true as const, data });
  await act(async () => {
    render(
      <Suspense fallback="loading">
        <AchievementList achievementsPromise={promise} />
      </Suspense>,
    );
  });
}

describe("AchievementList", () => {
  it("explains an empty list instead of showing 'None'", async () => {
    const promise = Promise.resolve({ success: true as const, data: [] });
    await act(async () => {
      render(
        <Suspense fallback="loading">
          <AchievementList achievementsPromise={promise} />
        </Suspense>,
      );
    });
    expect(await screen.findByText("No achievements yet")).toBeInTheDocument();
  });

  it("groups achievements and filters by type with pressed state", async () => {
    await renderList([
      achievement(1, "pr_weight", "Max Weight", 70),
      achievement(2, "first_workout", "First Workout"),
    ]);
    const user = userEvent.setup();
    expect(
      screen.getByRole("heading", { name: "Personal records" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Milestones" }),
    ).toBeInTheDocument();

    const filters = screen.getByRole("group", { name: "Filter achievements" });
    expect(
      within(filters).getByRole("button", { name: "All 2" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(
      within(filters).getByRole("button", { name: "Milestones 1" }),
    );

    expect(
      within(filters).getByRole("button", { name: "Milestones 1" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      within(filters).getByRole("button", { name: "All 2" }),
    ).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.queryByRole("heading", { name: "Personal records" }),
    ).not.toBeInTheDocument();
  });
});
