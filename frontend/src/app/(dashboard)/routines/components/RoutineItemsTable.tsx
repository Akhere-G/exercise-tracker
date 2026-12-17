"use client";

import EmptyState from "@/src/components/EmptyState";
import { Button } from "@/src/components/ui/button";
import { UseFormRegister, FieldErrors, Control } from "react-hook-form";
import {
  RoutineItemSchema,
  RoutineSchema,
} from "@/src/features/routines/schema";
import { Input } from "@/src/components/ui/input";
import TimeInput from "@/src/components/ui/timeInput";
import { ArrowDown, ArrowUp, Link2, Link2Off, Trash2 } from "lucide-react";
import {
  isCardioExercise,
  isDurationExercise,
  isRepsExercise,
  isWeightsExercise,
} from "@/src/features/exercises/utils";
import { useWeightUnit } from "@/src/features/profile/components/ProfileProvider";
import { toDisplayWeight, toKg } from "@/src/lib/units";
import { TargetNumberInput } from "./TargetNumberInput";
import { Exercise } from "@/src/features/exercises/types";
import { Controller } from "react-hook-form";
import {
  DragHandle,
  SortableItem,
  SortableList,
} from "@/src/components/SortableList";

interface RoutineItemsTableProps {
  fields: (RoutineItemSchema & { id: string })[];
  register: UseFormRegister<RoutineSchema>;
  remove: (index: number) => void;
  errors: FieldErrors<RoutineSchema>;
  control: Control<RoutineSchema>;
  /** Current form values, so superset links reflect edits straight away. */
  items: RoutineItemSchema[];
  onToggleSuperset: (index: number) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
}

export function RoutineItemsTable({
  fields,
  register,
  remove,
  errors,
  control,
  items,
  onToggleSuperset,
  onMove,
}: RoutineItemsTableProps) {
  const weightUnit = useWeightUnit();

  return (
    <div>
      {fields.length === 0 ? (
        <EmptyState
          title="No exercises yet"
          description="Add the exercises this routine is made of."
        />
      ) : (
        <SortableList ids={fields.map((field) => field.id)} onMove={onMove}>
          <div className="flex flex-col gap-4 my-4">
            {fields.map((field, index) => {
              const exercise = field.exercise;
              const hasReps = exercise
                ? isRepsExercise(exercise as Exercise)
                : false;

              const hasDuration = exercise
                ? isDurationExercise(exercise as Exercise)
                : false;

              const hasWeight = exercise
                ? isWeightsExercise(exercise as Exercise)
                : false;

              const hasDistance = exercise
                ? isCardioExercise(exercise as Exercise)
                : false;

              const group = items[index]?.supersetGroup ?? null;
              const nextGroup = items[index + 1]?.supersetGroup ?? null;
              const isLinkedToNext = group !== null && group === nextGroup;
              const hasNext = index < fields.length - 1;

              return (
                <SortableItem key={field.id} id={field.id}>
                  {(handle) => (
                    <div
                      role="group"
                      aria-label={exercise?.name || "Unknown"}
                      className="card-custom p-4 bg-muted/20 rounded-lg flex flex-col gap-3"
                    >
                      <div className="flex justify-between items-start gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <DragHandle
                            handle={handle}
                            label={`Reorder ${exercise?.name || "exercise"}`}
                          />
                          <span className="font-mono text-xs text-muted-foreground bg-muted/50 px-2 py-0.5 rounded mt-0.5">
                            {index + 1}
                          </span>
                          <span className="font-semibold text-sm line-clamp-2">
                            {exercise?.name || "Unknown"}
                          </span>
                          {group !== null && (
                            <span className="text-xs uppercase tracking-wide text-primary bg-primary/10 px-1.5 py-0.5 rounded mt-0.5">
                              Superset {group}
                            </span>
                          )}
                        </div>
                        <div className="flex shrink-0">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Move ${exercise?.name || "exercise"} up`}
                            disabled={index === 0}
                            onClick={() => onMove(index, index - 1)}
                          >
                            <ArrowUp size={16} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Move ${exercise?.name || "exercise"} down`}
                            disabled={!hasNext}
                            onClick={() => onMove(index, index + 1)}
                          >
                            <ArrowDown size={16} />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${exercise?.name || "exercise"}`}
                            onClick={() => remove(index)}
                          >
                            <Trash2 size={16} className="text-destructive" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-center items-center pt-2 border-t border-border/50">
                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`routine-item-${index}-sets`}
                            className="text-xs uppercase text-muted-foreground"
                          >
                            Sets
                          </label>
                          <Input
                            id={`routine-item-${index}-sets`}
                            type="number"
                            className={`text-center ${
                              errors.routineItems?.[index]?.targetSets?.message
                                ? "border border-error!"
                                : ""
                            }`}
                            {...register(`routineItems.${index}.targetSets`)}
                          />
                        </div>

                        {hasReps && (
                          <div className="flex flex-col gap-1">
                            <label
                              htmlFor={`routine-item-${index}-reps`}
                              className="text-xs uppercase text-muted-foreground"
                            >
                              Reps
                            </label>
                            <Input
                              id={`routine-item-${index}-reps`}
                              type="number"
                              className={`text-center ${
                                errors.routineItems?.[index]?.targetReps
                                  ?.message
                                  ? "border border-error!"
                                  : ""
                              }`}
                              {...register(`routineItems.${index}.targetReps`)}
                            />
                          </div>
                        )}

                        {hasWeight && (
                          <div className="flex flex-col gap-1">
                            <label className="text-xs uppercase text-muted-foreground">
                              Weight ({weightUnit})
                            </label>
                            <Controller
                              name={`routineItems.${index}.targetWeight`}
                              control={control}
                              render={({ field }) => (
                                <TargetNumberInput
                                  aria-label="Target weight"
                                  step={weightUnit === "lb" ? 5 : 2.5}
                                  hasError={
                                    !!errors.routineItems?.[index]?.targetWeight
                                      ?.message
                                  }
                                  value={
                                    field.value == null
                                      ? null
                                      : toDisplayWeight(field.value, weightUnit)
                                  }
                                  onChange={(typed) =>
                                    field.onChange(
                                      typed == null
                                        ? null
                                        : toKg(typed, weightUnit),
                                    )
                                  }
                                />
                              )}
                            />
                          </div>
                        )}

                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`routine-item-${index}-rest`}
                            className="text-xs uppercase text-muted-foreground"
                          >
                            Rest (s)
                          </label>
                          <Input
                            id={`routine-item-${index}-rest`}
                            type="number"
                            min={0}
                            max={3600}
                            placeholder="Default"
                            className="text-center"
                            {...register(`routineItems.${index}.restSecs`)}
                          />
                        </div>

                        {hasDuration && (
                          <div className="flex flex-col gap-1">
                            <label className="text-xs uppercase text-muted-foreground">
                              Mins
                            </label>
                            <Controller
                              name={`routineItems.${index}.targetDuration`}
                              control={control}
                              render={({ field }) => (
                                <TimeInput
                                  aria-label="Mins"
                                  value={field.value ?? ""}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                          </div>
                        )}

                        {hasDistance && (
                          <div className="flex flex-col gap-1">
                            <label className="text-xs uppercase text-muted-foreground">
                              Distance (m)
                            </label>
                            <Controller
                              name={`routineItems.${index}.targetDistanceMeters`}
                              control={control}
                              render={({ field }) => (
                                <TargetNumberInput
                                  aria-label="Target distance"
                                  step={100}
                                  hasError={
                                    !!errors.routineItems?.[index]
                                      ?.targetDistanceMeters?.message
                                  }
                                  value={field.value}
                                  onChange={field.onChange}
                                />
                              )}
                            />
                          </div>
                        )}
                      </div>

                      {hasNext && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="self-start"
                          onClick={() => onToggleSuperset(index)}
                        >
                          {isLinkedToNext ? (
                            <>
                              <Link2Off size={14} /> Unlink from next
                            </>
                          ) : (
                            <>
                              <Link2 size={14} /> Superset with next
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  )}
                </SortableItem>
              );
            })}
          </div>
        </SortableList>
      )}
    </div>
  );
}
