import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import { Workout } from "@/src/features/workout/types";
import { getTime } from "@/src/features/workout/utils";

/** The month's workouts as readable rows, newest first. */
export default function MonthWorkoutList({
  workouts,
}: {
  workouts: Workout[];
}) {
  if (workouts.length === 0) {
    return <EmptyState title="No workouts this month" />;
  }

  const newestFirst = [...workouts].sort(
    (a, b) =>
      new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
  );

  return (
    <ul className="divide-y divide-border border-y border-border">
      {newestFirst.map((workout) => {
        const names = [
          ...new Set(workout.sets.map((set) => set.exercise.name)),
        ].join(", ");
        const date = new Date(workout.completedAt).toLocaleDateString("en-GB", {
          weekday: "short",
          day: "numeric",
          month: "short",
        });

        return (
          <li key={workout.id}>
            <Link
              href={`/workouts/summary/${workout.id}`}
              className="flex min-h-14 items-center justify-between gap-4 py-2"
            >
              <span className="min-w-0">
                <span className="block font-medium">{date}</span>
                <span className="block truncate text-sm text-muted-foreground">
                  {names}
                </span>
              </span>
              <span className="shrink-0 text-right text-sm tabular-nums text-muted-foreground">
                {workout.sets.length}{" "}
                {workout.sets.length === 1 ? "set" : "sets"}
                <span className="block">{getTime(workout.duration)}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
