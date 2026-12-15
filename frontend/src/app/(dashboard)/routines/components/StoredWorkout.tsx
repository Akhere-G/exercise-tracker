"use client";

import {
  useWorkout,
  WorkoutState,
  workoutStorageKey,
} from "@/src/features/workout/store";
import { getTime } from "@/src/features/workout/utils";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function StoredWorkout() {
  const [routineName, setRoutineName] = useState<string | null>(null);
  const [routineId, setRoutineId] = useState<number | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const router = useRouter();
  const { setWorkoutData } = useWorkout();
  useEffect(() => {
    let timerInterval: ReturnType<typeof setInterval> | null = null;

    function getWorkoutData() {
      try {
        const workoutJson = localStorage.getItem(workoutStorageKey);
        if (!workoutJson) return;
        const workoutData: { state: WorkoutState } = JSON.parse(workoutJson);

        if (workoutData.state.routineName) {
          setRoutineName(workoutData.state.routineName);
        } else {
          setRoutineName("Standalone workout");
        }

        if (workoutData.state.startedAt) {
          const startDate = new Date(workoutData.state.startedAt);
          const duration = Math.floor(
            (new Date().getTime() - startDate.getTime()) / 1000,
          );
          setDuration(duration);

          timerInterval = setInterval(
            () => setDuration((prev) => (prev !== null ? prev + 1 : null)),
            1000,
          );
        }

        if (workoutData.state.routineId) {
          setRoutineId(workoutData.state.routineId);
        }

        setWorkoutData(workoutData.state);
      } catch {}
    }

    getWorkoutData();

    return () => {
      if (timerInterval) clearInterval(timerInterval);
    };
  }, []);

  if (!routineName) return null;

  return (
    <button
      type="button"
      aria-label={`Resume workout: ${routineName}`}
      className="flex min-h-14 w-full items-center justify-between gap-4 rounded-xl border border-primary/50 bg-primary/10 px-4 py-2 text-left"
      onClick={() =>
        router.push(
          routineId
            ? `/workouts/active?routineId=${routineId}`
            : "/workouts/active",
        )
      }
    >
      <span className="min-w-0">
        <span className="block text-xs text-muted-foreground">
          Workout in progress
        </span>
        <span className="block truncate font-medium">{routineName}</span>
      </span>
      <span className="flex items-center gap-2 text-primary">
        {duration !== null && (
          <span className="text-lg font-semibold tabular-nums">
            {getTime(duration)}
          </span>
        )}
        <span className="text-sm font-medium">Resume</span>
      </span>
    </button>
  );
}
