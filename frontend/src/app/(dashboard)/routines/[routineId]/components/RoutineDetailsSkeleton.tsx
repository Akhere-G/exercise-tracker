import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const TAB_COUNT = 3;
const ROW_COUNT = 4;

/** The routine page: name and actions, schedule, tabs, then the exercise rows. */
export default function RoutineDetailsSkeleton() {
  return (
    <LoadingRegion label="Loading routine">
      <div className="page flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-8 w-48" />
          <div className="flex gap-2">
            <Skeleton className="h-10 w-16 rounded-lg" />
            <Skeleton className="h-10 w-24 rounded-lg" />
          </div>
        </div>
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="page flex gap-6 border-b border-border py-0">
        {Array.from({ length: TAB_COUNT }, (_, i) => (
          <Skeleton key={i} className="my-3 h-5 w-16" />
        ))}
      </div>
      <div className="page mt-4 divide-y divide-border">
        {Array.from({ length: ROW_COUNT }, (_, i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <Skeleton className="h-12 w-17 shrink-0" />
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
