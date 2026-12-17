import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const TILE_COUNT = 4;
const SET_ROWS = 4;

/** The active workout: exercise strip, current exercise and sets, rest timer. */
export default function ActiveWorkoutSkeleton() {
  return (
    <LoadingRegion
      label="Loading workout"
      className="relative flex h-full min-h-0 flex-1 flex-col justify-between"
    >
      <div>
        <div className="bg-secondary px-2 py-4">
          <div className="flex gap-2">
            {Array.from({ length: TILE_COUNT }, (_, i) => (
              <Skeleton key={i} className="h-12 w-17 shrink-0 rounded-lg" />
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-4 p-4">
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-7 w-44" />
            <Skeleton className="h-10 w-28 rounded-lg" />
          </div>
          <div className="flex flex-col gap-2">
            {Array.from({ length: SET_ROWS }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-lg" />
            ))}
          </div>
          <Skeleton className="h-10 w-full rounded-lg" />
        </div>
      </div>
      <Skeleton className="mx-4 mb-4 h-20 rounded-xl" />
    </LoadingRegion>
  );
}
