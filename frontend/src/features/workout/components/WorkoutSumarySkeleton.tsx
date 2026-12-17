import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";
import AchievementSkeleton from "../../achievements/components/AchievementSkeleton";

const ACTION_COUNT = 4;
const STAT_COUNT = 3;
const EXERCISE_COUNT = 3;

/** The workout summary: date, actions, stats, body figures, exercises, achievements. */
export default function WorkoutSummarySkeleton() {
  return (
    <div className="flex w-full justify-center">
      <div className="page flex flex-col gap-6">
        <LoadingRegion label="Loading workout" className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <Skeleton className="h-8 w-56" />
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: ACTION_COUNT }, (_, i) => (
                <Skeleton key={i} className="h-10 w-24 rounded-lg" />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-6 md:grid-cols-3">
            {Array.from({ length: STAT_COUNT }, (_, i) => (
              <div key={i} className="border-t border-border py-3">
                <Skeleton className="h-3 w-16" />
                <Skeleton className="mt-2 h-7 w-24" />
              </div>
            ))}
          </div>

          <div className="flex justify-center gap-4">
            {Array.from({ length: 2 }, (_, i) => (
              <Skeleton key={i} className="h-72 w-40 rounded-lg sm:w-48" />
            ))}
          </div>

          <div className="flex flex-col gap-3">
            <Skeleton className="h-6 w-28" />
            {Array.from({ length: EXERCISE_COUNT }, (_, i) => (
              <div
                key={i}
                className="flex items-center gap-3 rounded-xl border border-border p-4"
              >
                <Skeleton className="h-12 w-17 shrink-0" />
                <div className="flex flex-col gap-2">
                  <Skeleton className="h-5 w-44" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
            ))}
          </div>
        </LoadingRegion>
        <AchievementSkeleton />
      </div>
    </div>
  );
}
