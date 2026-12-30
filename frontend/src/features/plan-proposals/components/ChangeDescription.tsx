"use client";
import { useWeightUnit } from "@/src/features/profile/components/ProfileProvider";
import { formatTarget } from "@/src/features/routines/utils";
import type { ProposalChange } from "../types";
import {
  changedItemKeys,
  formatItemValue,
  formatPlanValue,
  formatRoutineValue,
  itemValueLabel,
  planFieldLabel,
  routineFieldLabel,
} from "../format";
import LocalSchedule from "./LocalSchedule";

function OldToNew({ from, to }: { from: string; to: string }) {
  return (
    <span className="break-words">
      <span className="text-muted-foreground line-through">{from}</span>
      {" → "}
      <span className="font-medium">{to}</span>
    </span>
  );
}

/** What a change does, in words, with weights in the user's unit. */
export default function ChangeDescription({
  change,
  planFinished,
}: {
  change: ProposalChange;
  planFinished: boolean;
}) {
  const unit = useWeightUnit();

  switch (change.kind) {
    case "planField":
      return (
        <span>
          {planFieldLabel(change.field)}:{" "}
          <OldToNew
            from={formatPlanValue(change.field, change.oldValue)}
            to={formatPlanValue(change.field, change.newValue)}
          />
        </span>
      );
    case "routineField":
      if (change.oldSchedule && change.newSchedule) {
        return (
          <span className="break-words">
            Schedule:{" "}
            <span className="text-muted-foreground line-through">
              <LocalSchedule schedule={change.oldSchedule} />
            </span>
            {" → "}
            <span className="font-medium">
              <LocalSchedule schedule={change.newSchedule} />
            </span>
          </span>
        );
      }
      return (
        <span>
          {routineFieldLabel(change.field)}:{" "}
          <OldToNew
            from={formatRoutineValue(change.field, change.oldValue)}
            to={formatRoutineValue(change.field, change.newValue)}
          />
        </span>
      );
    case "addRoutine":
      return (
        <span className="flex flex-col gap-1">
          <span>
            Add <strong>{change.name}</strong> on{" "}
            <LocalSchedule
              schedule={{ day: change.day, startTime: change.startTime }}
            />
          </span>
          <ul className="flex flex-col gap-0.5 text-muted-foreground">
            {change.items.map((item) => (
              <li key={item.exerciseId}>
                {item.exerciseName}: {formatTarget(item, unit)}
              </li>
            ))}
          </ul>
        </span>
      );
    case "deleteRoutine":
      return (
        <span className="flex flex-col gap-0.5">
          {planFinished ? (
            <span>
              Leave <strong>{change.routineName}</strong> out of the new plan
            </span>
          ) : (
            <span>
              Delete <strong>{change.routineName}</strong>
            </span>
          )}
          <span className="text-muted-foreground">
            {change.workoutCount}{" "}
            {change.workoutCount === 1 ? "workout" : "workouts"} logged; history
            is kept
          </span>
        </span>
      );
    case "addItem":
      return (
        <span>
          Add <strong>{change.item.exerciseName}</strong>:{" "}
          {formatTarget(change.item, unit)}
        </span>
      );
    case "removeItem":
      return (
        <span>
          Remove <strong>{change.exerciseName}</strong> (
          {formatTarget(change.oldItem, unit)})
        </span>
      );
    case "updateItem":
      return (
        <span className="flex flex-col gap-0.5">
          <strong>{change.exerciseName}</strong>
          {changedItemKeys(change.newValues).map((key) => (
            <span key={key}>
              {itemValueLabel(key)}:{" "}
              <OldToNew
                from={formatItemValue(key, change.oldValues[key], unit)}
                to={formatItemValue(key, change.newValues[key], unit)}
              />
            </span>
          ))}
        </span>
      );
    case "swapItem":
      return (
        <span className="flex flex-col gap-0.5">
          <span>
            Swap{" "}
            <OldToNew
              from={change.fromExerciseName}
              to={change.toExerciseName}
            />
          </span>
          <span className="text-muted-foreground">
            {formatTarget(change.newItem, unit)}
          </span>
        </span>
      );
  }
}
