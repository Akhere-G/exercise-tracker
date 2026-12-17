import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const WEEKDAY_COUNT = 7;
const CELL_COUNT = 35;
const LIST_ROWS = 3;

/** The History page: month header, the calendar grid, then the month's list. */
export default function WorkoutsSkeleton() {
  return (
    <LoadingRegion label="Loading history">
      <div className="page flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Skeleton className="size-5" />
          <Skeleton className="h-8 w-44" />
        </div>
        <Skeleton className="h-12 w-24 rounded-xl" />
      </div>

      <div className="mx-4 mb-4 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
        <div className="grid grid-cols-7 border-b border-border bg-muted/30 py-3">
          {Array.from({ length: WEEKDAY_COUNT }, (_, i) => (
            <Skeleton key={i} className="mx-auto h-3 w-8" />
          ))}
        </div>
        <div className="grid grid-cols-7 auto-rows-[100px] md:auto-rows-[120px]">
          {Array.from({ length: CELL_COUNT }, (_, i) => (
            <div
              key={i}
              className="border-b border-r border-border/60 p-2 last:border-r-0"
            >
              <Skeleton className="size-6 rounded-full" />
            </div>
          ))}
        </div>
      </div>

      <section className="page pb-4">
        <Skeleton className="mb-2 h-5 w-40" />
        <MonthListSkeleton rows={LIST_ROWS} />
      </section>
    </LoadingRegion>
  );
}

/** Rows shaped like the month's workout list. */
export function MonthListSkeleton({ rows }: { rows: number }) {
  return (
    <div className="divide-y divide-border border-y border-border">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="flex min-h-14 items-center justify-between gap-4 py-2"
        >
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-48 max-w-full" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-3 w-10" />
          </div>
        </div>
      ))}
    </div>
  );
}
