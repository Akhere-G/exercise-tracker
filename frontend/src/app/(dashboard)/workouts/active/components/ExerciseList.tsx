import { Button } from "@/src/components/ui/button";
import { Exercise, useWorkout } from "@/src/features/workout/store";
import { useRef, useState } from "react";
import { ExercisePickerModal } from "../../../routines/components/ExercisePickerModal";
import { Exercise as BaseExercise } from "@/src/features/exercises/types";
import { Check, Plus } from "lucide-react";
import {
  getActiveSupersetGroup,
  getDefaultSets,
  isExerciseCompleted,
} from "@/src/features/workout/utils";
import { ExerciseImage } from "../../components/ExerciseImage";
import { useRouter } from "next/navigation";
import { useEnsurePreviousSets } from "@/src/features/workout/components/WorkoutContext";
import { SortableItem, SortableList } from "@/src/components/SortableList";
import { moveItem } from "@/src/lib/reorder";

const SUPERSET_COLOURS = ["bg-primary", "bg-warning", "bg-info"];
const TOUCH_REORDER_DELAY_MS = 200;
// A double-click fires click, click, dblclick: open the details once, not three times.
const DUPLICATE_OPEN_WINDOW_MS = 600;

export default function ExerciseList() {
  const [isOpen, setIsOpen] = useState(false);

  const { currentExerciseId, setWorkoutData, exercises } = useWorkout();
  const router = useRouter();
  const ensurePreviousSets = useEnsurePreviousSets();
  const lastOpened = useRef<{ id: number; at: number } | null>(null);

  const openDetails = (exerciseId: number, eventTime: number) => {
    const last = lastOpened.current;
    if (
      last &&
      last.id === exerciseId &&
      eventTime - last.at < DUPLICATE_OPEN_WINDOW_MS
    ) {
      return;
    }
    lastOpened.current = { id: exerciseId, at: eventTime };
    router.push(`/exercises/${exerciseId}`);
  };

  // Tap switches to the exercise. Tapping the one already selected opens its details.
  const onClick = (exerciseId: number, event: MouseEvent) => {
    if (event.detail > 1) return; // the double-click handler takes over
    if (exerciseId === currentExerciseId) {
      openDetails(exerciseId, event.timeStamp);
    } else {
      setWorkoutData({ currentExerciseId: exerciseId });
    }
  };

  // Double-click (or double-tap) opens the details of any exercise.
  const onDoubleClick = (exerciseId: number, event: MouseEvent) => {
    setWorkoutData({ currentExerciseId: exerciseId });
    openDetails(exerciseId, event.timeStamp);
  };

  const handleMoveExercise = (fromIndex: number, toIndex: number) => {
    setWorkoutData({ exercises: moveItem(exercises, fromIndex, toIndex) });
  };

  async function addExercises(newExercises: BaseExercise[]) {
    const previous = await ensurePreviousSets(newExercises.map((e) => e.id));

    // Read the store again: it may have changed while the sets were loading.
    const {
      exercises: latest,
      currentExerciseId: latestCurrentId,
      startedAt: latestStartedAt,
    } = useWorkout.getState();
    const exisitingExerciseLookup = new Set(latest.map((e) => e.id));

    const exercisesToAdd: Exercise[] = newExercises
      .filter((e) => !exisitingExerciseLookup.has(e.id))
      .map((e) => ({
        ...e,
        sets: getDefaultSets(e, undefined, { previousSets: previous[e.id] }),
      }));

    if (exercisesToAdd.length > 0) {
      setWorkoutData({
        exercises: [...latest, ...exercisesToAdd],
        currentExerciseId:
          latest.length === 0 ? exercisesToAdd[0].id : latestCurrentId,
        // An empty workout starts when its first exercise is added.
        startedAt: latestStartedAt ?? new Date(),
      });
    }

    setIsOpen(false);
  }

  const { totalSets, completedSets } = exercises.reduce(
    (acc, exercise) => {
      acc.totalSets += exercise.sets.length;
      acc.completedSets += exercise.sets.filter(
        (set) => set.isCompleted,
      ).length;
      return acc;
    },
    { totalSets: 0, completedSets: 0 },
  );

  const noExercises = exercises.length === 0;
  return (
    <div className="flex flex-col">
      <div className="px-2 py-4 bg-secondary overflow-x-scroll">
        <div className="flex gap-2 w-max">
          <SortableList
            ids={exercises.map((item) => item.id)}
            onMove={handleMoveExercise}
            direction="horizontal"
            touchDelayMs={TOUCH_REORDER_DELAY_MS}
          >
            {!!exercises.length &&
              exercises.map((item) => {
                const group = getActiveSupersetGroup(exercises, item);
                return (
                  <SortableItem key={item.id} id={item.id}>
                    {(handle) => (
                      <button
                        type="button"
                        ref={handle.setActivatorNodeRef}
                        {...handle.attributes}
                        {...handle.listeners}
                        aria-label={item.name}
                        aria-current={
                          currentExerciseId === item.id ? "step" : undefined
                        }
                        className={`relative block rounded-lg transition-opacity duration-200 ${currentExerciseId === item.id ? "cursor-pointer ring-2 ring-primary ring-offset-2 ring-offset-secondary" : "opacity-50 hover:opacity-80"}`}
                        title="Tap to switch, double-click for details, hold and drag to reorder"
                        onClick={(event) => onClick(item.id, event.nativeEvent)}
                        onDoubleClick={(event) =>
                          onDoubleClick(item.id, event.nativeEvent)
                        }
                      >
                        <ExerciseImage exercise={item} />
                        {isExerciseCompleted(item) && (
                          <Check className="absolute right-1 bottom-1 bg-white w-5 h-5 rounded-full text-success " />
                        )}
                        {group !== null && (
                          <span
                            title={`Superset ${group}`}
                            className={`absolute -bottom-2 left-0 right-0 h-1 rounded-full ${SUPERSET_COLOURS[(group - 1) % SUPERSET_COLOURS.length]}`}
                          />
                        )}
                      </button>
                    )}
                  </SortableItem>
                );
              })}
            <Button
              className={`h-12 ${noExercises ? "" : "w-17"}`}
              onClick={() => setIsOpen(true)}
            >
              {noExercises && "Add Exercise"}

              <Plus />
            </Button>
          </SortableList>
        </div>
      </div>
      <progress
        className="progress-bar"
        value={completedSets}
        max={totalSets}
      />
      <ExercisePickerModal
        isOpen={isOpen}
        addedExercises={exercises}
        onClose={() => setIsOpen(false)}
        onSelect={addExercises}
      />
    </div>
  );
}
