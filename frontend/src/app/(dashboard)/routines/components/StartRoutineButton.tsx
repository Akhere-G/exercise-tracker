"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/src/components/ui/button";
import { track } from "@/src/features/analytics/utils";
import { useWorkout } from "@/src/features/workout/store";
import StartWorkoutDialog from "./StartWorkoutDialog";

/** Starts a workout from a routine, asking first if one is already in progress. */
export default function StartRoutineButton({
  routineId,
  variant = "default",
}: {
  routineId: number;
  variant?: "default" | "secondary";
}) {
  const [isOpen, setIsOpen] = useState(false);
  const { startedAt } = useWorkout();
  const router = useRouter();

  function startWorkout() {
    track("click_start_workout", { source: "routine" });
    if (!startedAt) {
      router.push(`/workouts/active?routineId=${routineId}`);
    } else {
      setIsOpen(true);
    }
  }

  return (
    <>
      <Button variant={variant} onClick={startWorkout}>
        Start
      </Button>
      <StartWorkoutDialog
        isOpen={isOpen}
        routineId={routineId}
        setIsOpen={setIsOpen}
      />
    </>
  );
}
