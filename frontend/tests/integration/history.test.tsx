import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MonthWorkoutList from "@/src/app/(dashboard)/components/MonthWorkoutList";
import WorkoutSummary from "@/src/app/(dashboard)/workouts/summary/[workoutId]/page";
import { getWorkout } from "@/src/features/workout/queries";
import { benchPress, makeWorkoutSet, makeWorkout } from "@/tests/factories";
import { renderWithProviders } from "@/tests/render";

vi.mock("next/navigation", () => import("@/tests/navigation"));
vi.mock("@/src/features/workout/queries", () => ({
  getWorkout: vi.fn(),
  getWorkoutStats: vi.fn(),
}));
vi.mock("@/src/features/profile/queries", () => ({ getWeightUnit: vi.fn() }));
vi.mock("@/src/features/routines/queries", () => ({
  getRoutineById: vi.fn(),
}));
vi.mock("@/src/features/achievements/actions", () => ({
  getUserAchievementsForWorkout: vi.fn(),
}));
vi.mock("@/src/features/workout/actions", () => ({ deleteWorkout: vi.fn() }));

const summary = () =>
  WorkoutSummary({
    params: Promise.resolve({ workoutId: "5" }),
    searchParams: Promise.resolve({ first: "" }),
  });

describe("month workout list", () => {
  it("lists the newest workout first, with its exercises and set count", () => {
    renderWithProviders(
      <MonthWorkoutList
        workouts={[
          makeWorkout([makeWorkoutSet(benchPress)], {
            id: 1,
            completedAt: new Date("2026-11-02T10:00:00Z"),
          }),
          makeWorkout([makeWorkoutSet(benchPress), makeWorkoutSet(benchPress)], {
            id: 2,
            completedAt: new Date("2026-11-09T10:00:00Z"),
          }),
        ]}
      />,
    );

    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/workouts/summary/2",
      "/workouts/summary/1",
    ]);
    expect(links[0]).toHaveTextContent("Bench Press");
    expect(links[0]).toHaveTextContent("2 sets");
  });

  it("says so when the month has no workouts", () => {
    renderWithProviders(<MonthWorkoutList workouts={[]} />);

    expect(screen.getByText("No workouts this month")).toBeInTheDocument();
  });
});

describe("workout summary that cannot be shown", () => {
  it("says the workout is gone, with a way back", async () => {
    vi.mocked(getWorkout).mockResolvedValue({ success: false, status: 404 });

    renderWithProviders(await summary());

    expect(screen.getByText("Workout not found")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to history" }),
    ).toHaveAttribute("href", "/workouts");
  });

  it("offers a retry when loading failed for another reason", async () => {
    vi.mocked(getWorkout).mockResolvedValue({ success: false, status: 500 });

    renderWithProviders(await summary());

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load this workout",
    );
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });
});
