import { getWorkout, getWorkoutStats } from "@/src/features/workout/queries";
import { formatWeight } from "@/src/lib/units";
import { getWeightUnit } from "@/src/features/profile/queries";
import RepeatWorkoutButton from "@/src/features/workout/components/RepeatWorkoutButton";
import ShareWorkoutButton from "@/src/features/share/components/ShareWorkoutButton";
import { WorkoutShareData } from "@/src/features/share/components/WorkoutShareCard";
import {
  getSetVolume,
  getGreyShadeCSS,
  getOrdinalSuffix,
  getTime,
  getTotalVolume,
  mapToTargetMuscle,
} from "@/src/features/workout/utils";
import { Pencil } from "lucide-react";
import { ExtendedBodyPart, Slug } from "react-muscle-highlighter";
import BodyChart from "./components/BodyChart";
import { Exercise } from "@/src/features/workout/store";
import ConffettiEffect from "./components/ConffettiEffect";
import WorkoutDeleteModal from "./components/WorkoutDeleteModal";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import PageHeader from "@/src/components/PageHeader";
import StatGrid from "@/src/components/StatGrid";
import { getRoutineById } from "@/src/features/routines/queries";
import ExerciseCard from "../../../components/ExerciseCard";
import { WeightText } from "@/src/features/profile/components/Weight";
import Link from "next/link";
import { Button } from "@/src/components/ui/button";
import { getUserAchievementsForWorkout } from "@/src/features/achievements/actions";
import AchievementList from "@/src/features/achievements/components/AchievementList";
import { Suspense } from "react";
import AchievementSkeleton from "@/src/features/achievements/components/AchievementSkeleton";

export default async function WorkoutSummary({
  params,
  searchParams,
}: {
  params: Promise<{ workoutId: string }>;
  searchParams: Promise<{ first: string }>;
}) {
  const { workoutId } = await params;
  const { first } = await searchParams;

  const response = await getWorkout(Number(workoutId));
  if (!response.success) {
    return (
      <div className="flex justify-center w-full">
        <div className="page">
          {response.status === 404 ? (
            <EmptyState
              title="Workout not found"
              description="It may have been deleted."
              action={
                <Button asChild>
                  <Link href="/workouts">Back to history</Link>
                </Button>
              }
            />
          ) : (
            <ErrorState title="Could not load this workout" />
          )}
        </div>
      </div>
    );
  }
  const workout = response.data;

  console.log({ workout });
  const achievementsPromise = getUserAchievementsForWorkout(workout.id);
  const routineResponse = workout.routineId
    ? await getRoutineById(workout.routineId)
    : null;
  const routineName = routineResponse?.success
    ? routineResponse.data.name
    : null;

  const muscles: Record<string, number> = {};
  const exercises: Record<number, Exercise> = {};

  const statsResponse = await getWorkoutStats(workout.routineId);
  const stats = statsResponse.success ? statsResponse.data : null;

  workout.sets.forEach((s) => {
    s.exercise.muscles.forEach((m) => {
      const contribution = m.contributionType === "primary" ? 5 : 3;
      const name = mapToTargetMuscle(m.name);
      if (name) {
        muscles[name] = (muscles[name] ?? 0) + contribution;
      }
    });

    if (!exercises[s.exerciseId]) {
      exercises[s.exerciseId] = { ...s.exercise, sets: [] };
    }
    exercises[s.exerciseId].sets.push(s);
  });

  const data: ExtendedBodyPart[] = Object.entries(muscles).map(
    ([slug, intensity]) => ({
      slug: slug.toLowerCase() as Slug,
      intensity,
      color: getGreyShadeCSS(intensity),
    }),
  );

  const exercisesList = Object.values(exercises);
  const weightUnit = await getWeightUnit();

  const shareData: WorkoutShareData = {
    date: new Date(workout.completedAt).toDateString(),
    duration: getTime(workout.duration ?? 0),
    volume: formatWeight(getTotalVolume(exercisesList), weightUnit),
    sets: workout.sets.length,
    topLifts: exercisesList.slice(0, 5).flatMap((exercise) => {
      const working = exercise.sets.filter((s) => s.setType !== "warmup");
      const best = [...(working.length ? working : exercise.sets)].sort(
        (a, b) =>
          (b.weight ?? 0) - (a.weight ?? 0) || (b.reps ?? 0) - (a.reps ?? 0),
      )[0];
      return best
        ? [
            {
              name: exercise.name,
              best: getSetVolume(exercise, best, weightUnit),
            },
          ]
        : [];
    }),
  };

  const completedDate = new Date(workout.completedAt).toDateString();
  const title = first ? "Workout complete" : completedDate;
  return (
    <div className="flex justify-center w-full">
      <div className="page">
        <PageHeader
          title={
            <span className="flex flex-wrap gap-2 justify-between w-full">
              <span>{title}</span>
              <span className="flex-1 min-w-max">{routineName}</span>
            </span>
          }
          actions={
            <div className="flex flex-wrap gap-2">
              <ShareWorkoutButton data={shareData} />
              <RepeatWorkoutButton
                workout={workout}
                routineName={routineName}
              />
              {!first && (
                <>
                  <Button variant="outline" size="sm" className="gap-2" asChild>
                    <Link href={`/workouts/edit/${workoutId}`}>
                      <Pencil size={14} />
                      Edit
                    </Link>
                  </Button>
                  <WorkoutDeleteModal workoutId={Number(workoutId)} />
                </>
              )}
            </div>
          }
        />
        {first && (
          <span className="text-center block w-full text-2xl p-12 pt-8">
            {stats?.workoutCount}
            {getOrdinalSuffix(stats?.workoutCount ?? -1)} workout
          </span>
        )}
        <div className="mt-4">
          <StatGrid
            items={[
              {
                label: "Volume",
                value: <WeightText kg={getTotalVolume(exercisesList)} />,
              },
              { label: "Minutes", value: getTime(workout.duration ?? 0) },
              { label: "Week streak", value: stats?.weeklyStreak ?? 0 },
            ]}
          />
        </div>
        <div className="flex justify-center ">
          <BodyChart data={data} side="front" />
          <BodyChart data={data} side="back" />
        </div>
        <h2 className="text-2xl">Exercises</h2>
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Object.values(exercises).map((exercise) => (
            <Link key={exercise.id} href={`/exercises/${exercise.id}`}>
              <ExerciseCard exercise={exercise} />
            </Link>
          ))}
        </div>
        <div className="mt-6">
          <h2 className="text-2xl">Achievements</h2>
          <Suspense fallback={<AchievementSkeleton />}>
            <AchievementList
              achievementsPromise={achievementsPromise}
              trackUnlocks={Boolean(first)}
              emptyTitle="No new achievements this time"
            />
          </Suspense>
        </div>
        {first && (
          <>
            <Button size="lg" className="mt-8 w-full" asChild>
              <Link href="/routines">Done</Link>
            </Button>
            <ConffettiEffect />
          </>
        )}
      </div>
    </div>
  );
}
