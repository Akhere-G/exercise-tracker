"use client";
import { Card } from "@/src/components/card";
import StartRoutineButton from "./StartRoutineButton";
import { Routine } from "@/src/features/routines/types";
import Image from "next/image";
import RoutineModal from "../RoutineModal";
import { Check } from "lucide-react";
import type { Plan } from "@/src/features/plans/types";
import { isDoneThisWeek } from "@/src/features/plans/utils";
import { useSyncExternalStore } from "react";

import { getImageUrl } from "@/src/features/exercises/utils";

const subscribe = () => () => {};

export default function RoutineCard({
  routine,
  plans,
}: {
  routine: Routine;
  plans: Plan[];
}) {
  const { id, name, routineItems } = routine;
  // The week starts on the user's own Monday, so this is read in the browser.
  // A routine done this week can still be started again.
  const doneThisWeek = useSyncExternalStore(
    subscribe,
    () => isDoneThisWeek(routine, new Date()),
    () => false,
  );
  const maxExercisesShown = 3;

  return (
    <Card className="p-4">
      <header className="flex items-center gap-2 justify-between w-full">
        <div className="flex min-w-0 flex-col">
          <h3 className="truncate">{name}</h3>
          {doneThisWeek && (
            <span className="flex items-center gap-1 text-xs text-primary">
              <Check size={12} aria-hidden />
              Done this week
            </span>
          )}
        </div>

        <RoutineModal routine={routine} plans={plans} />
      </header>

      <div className="flex gap-2">
        {routineItems.slice(0, maxExercisesShown).map((item) => (
          <div
            key={item.exerciseId}
            className="relative w-17 h-12 overflow-hidden bg-white rounded-md"
          >
            <Image
              src={getImageUrl(item.exercise.imageUrl)}
              alt={item.exercise.name}
              fill
              className="object-scale-down"
              sizes="68px"
            />
          </div>
        ))}
        {routineItems.length > maxExercisesShown && (
          <div className="flex justify-center items-center">
            <p className="text-lg font-medium text-muted-foreground">
              +{routineItems.length - maxExercisesShown}
            </p>
          </div>
        )}
      </div>
      <StartRoutineButton
        routineId={id}
        variant={doneThisWeek ? "secondary" : "default"}
      />
    </Card>
  );
}
