"use client";
import { Button } from "@/src/components/ui/button";
import { useWorkout, workoutStorageKey } from "@/src/features/workout/store";
import { useRouter } from "next/navigation";
import StartWorkoutDialog from "../routines/components/StartWorkoutDialog";
import { useState } from "react";
import { track } from "@/src/features/analytics/utils";

export default function StartEmptyWorkoutButton() {
  const [isWorkoutDialogOpen, setIsWorkoutDialogOpen] = useState(false);
  const { startedAt, resetState } = useWorkout();
  const router = useRouter();

  const handleClick = () => {
    track("click_start_workout", { source: "empty" });
    if (!startedAt) {
      resetState();
      localStorage.removeItem(workoutStorageKey);
      router.push("/workouts/active");
    } else {
      setIsWorkoutDialogOpen(true);
    }
  };
  return (
    <>
      <Button
        variant="link"
        className="h-auto p-0 text-sm"
        onClick={handleClick}
      >
        Start quick workout
      </Button>
      <StartWorkoutDialog
        isOpen={isWorkoutDialogOpen}
        setIsOpen={setIsWorkoutDialogOpen}
      />
    </>
  );
}
