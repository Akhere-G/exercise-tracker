import { Routine } from "@/src/features/routines/types";
import { getDayStr } from "@/src/features/routines/utils";
import { Workout, WorkoutStats } from "@/src/features/workout/types";
import {
  getTotalTime,
  getTotalWorkoutsVolume,
} from "@/src/features/workout/utils";
import StatGrid from "@/src/components/StatGrid";
import React from "react";
import { WeightText } from "@/src/features/profile/components/Weight";
import RoutineItemCard from "../../../components/RoutineItemCard";
import BodyChart from "../../../workouts/summary/[workoutId]/components/BodyChart";
import { getMuscleMapData } from "@/src/features/exercises/utils";

export default function RoutineDetails({
  routine,
  workouts,
  stats,
}: {
  routine: Routine;
  workouts: Workout[];
  stats: WorkoutStats;
}) {
  const exercises = routine?.routineItems.map((r) => r.exercise) ?? [];

  const data = getMuscleMapData(exercises);

  return (
    <div className="page">
      <StatGrid
        items={[
          { label: "Workouts", value: workouts.length },
          {
            label: "Volume",
            value: <WeightText kg={getTotalWorkoutsVolume(workouts)} />,
          },
          { label: "Minutes", value: getTotalTime(workouts) },
          { label: "Streak", value: stats?.weeklyStreak ?? "0" },
        ]}
      />

      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {routine.routineItems.map((routineItem) => (
          <RoutineItemCard
            key={routineItem.exerciseId}
            routineItem={routineItem}
          />
        ))}
      </div>

      <div className="flex justify-center ">
        <BodyChart data={data} side="front" />
        <BodyChart data={data} side="back" />
      </div>
    </div>
  );
}
