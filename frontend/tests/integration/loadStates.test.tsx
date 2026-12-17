import { Suspense } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import WorkoutsCalendar from "@/src/app/(dashboard)/components/WorkoutCalendar";
import RoutineData from "@/src/app/(dashboard)/routines/[routineId]/page";
import ActiveWorkout from "@/src/app/(dashboard)/workouts/active/page";
import AchievementList from "@/src/features/achievements/components/AchievementList";
import { getRoutineById } from "@/src/features/routines/queries";
import { getExerciseSettings } from "@/src/features/profile/queries";
import { getWorkouts, getWorkoutStats } from "@/src/features/workout/queries";
import { getWorkoutsInRange } from "@/src/features/workout/actions";
import { UserAchievement } from "@/src/features/achievements/types";
import { ActionResponse } from "@/src/lib/apiTypes";
import { renderWithProviders } from "@/tests/render";

vi.mock("next/navigation", () => import("@/tests/navigation"));
vi.mock("@/src/features/analytics/utils", () => ({ track: vi.fn() }));
vi.mock("@/src/features/routines/queries", () => ({
  getRoutineById: vi.fn(),
}));
vi.mock("@/src/features/profile/queries", () => ({
  getExerciseSettings: vi.fn(),
}));
vi.mock("@/src/features/workout/queries", () => ({
  getWorkouts: vi.fn(),
  getWorkoutStats: vi.fn(),
}));
vi.mock("@/src/features/workout/actions", () => ({
  getWorkoutsInRange: vi.fn(),
  getPreviousSetsForExercises: vi.fn(),
}));
vi.mock(
  "@/src/app/(dashboard)/workouts/active/components/WorkoutClientProvider",
  () => ({ default: () => null }),
);

beforeEach(() => {
  vi.mocked(getExerciseSettings).mockResolvedValue({
    success: true,
    data: [],
  });
});

describe("history month list", () => {
  it("shows placeholders while the month loads, then the list", async () => {
    let finishLoading: (workouts: []) => void = () => {};
    vi.mocked(getWorkoutsInRange).mockReturnValue(
      new Promise((resolve) => {
        finishLoading = (data) => resolve({ success: true, data });
      }),
    );

    renderWithProviders(<WorkoutsCalendar />);

    expect(screen.getByText("Loading workouts")).toBeInTheDocument();
    await act(async () => finishLoading([]));
    expect(await screen.findByText("No workouts this month")).toBeVisible();
    expect(screen.queryByText("Loading workouts")).not.toBeInTheDocument();
  });

  it("shows an error with a retry instead of an empty month", async () => {
    vi.mocked(getWorkoutsInRange)
      .mockResolvedValueOnce({ success: false, error: "offline" })
      .mockResolvedValueOnce({ success: true, data: [] });
    const user = userEvent.setup();

    renderWithProviders(<WorkoutsCalendar />);

    expect(
      await screen.findByText("Could not load this month's workouts"),
    ).toBeVisible();
    expect(
      screen.queryByText("No workouts this month"),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("No workouts this month")).toBeVisible();
    expect(getWorkoutsInRange).toHaveBeenCalledTimes(2);
  });
});

describe("achievements list", () => {
  async function renderList(response: ActionResponse<UserAchievement[]>) {
    await act(async () => {
      render(
        <Suspense fallback="loading">
          <AchievementList achievementsPromise={Promise.resolve(response)} />
        </Suspense>,
      );
    });
  }

  it("offers a retry when loading failed, not an empty list", async () => {
    await renderList({ success: false, error: "offline" });

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load achievements",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByText("No achievements yet")).not.toBeInTheDocument();
  });

  it("points an empty list at where workouts start", async () => {
    await renderList({ success: true, data: [] });

    expect(
      screen.getByRole("link", { name: "Go to routines" }),
    ).toHaveAttribute("href", "/routines");
  });
});

describe("routine page that cannot be shown", () => {
  const routineParams = { params: Promise.resolve({ routineId: "3" }) };

  beforeEach(() => {
    vi.mocked(getWorkouts).mockResolvedValue({ success: true, data: [] });
  });

  it("says the routine is gone when the server says it does not exist", async () => {
    vi.mocked(getRoutineById).mockResolvedValue({
      success: false,
      status: 404,
    });
    vi.mocked(getWorkoutStats).mockResolvedValue({
      success: false,
      status: 404,
    });

    renderWithProviders(await RoutineData(routineParams));

    expect(screen.getByText("Routine not found")).toBeInTheDocument();
  });

  it("does not call a failed load 'not found'", async () => {
    vi.mocked(getRoutineById).mockResolvedValue({
      success: false,
      status: 500,
    });
    vi.mocked(getWorkoutStats).mockResolvedValue({
      success: false,
      status: 500,
    });

    renderWithProviders(await RoutineData(routineParams));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load this routine",
    );
    expect(screen.queryByText("Routine not found")).not.toBeInTheDocument();
  });
});

describe("active workout from a routine", () => {
  it("does not start an empty workout when the routine failed to load", async () => {
    vi.mocked(getRoutineById).mockResolvedValue({
      success: false,
      status: 500,
    });

    renderWithProviders(
      await ActiveWorkout({ searchParams: Promise.resolve({ routineId: 3 }) }),
    );

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not load this routine",
      ),
    );
  });

  it("still falls back to an empty workout when the routine no longer exists", async () => {
    vi.mocked(getRoutineById).mockResolvedValue({
      success: false,
      status: 404,
    });

    renderWithProviders(
      await ActiveWorkout({ searchParams: Promise.resolve({ routineId: 3 }) }),
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
