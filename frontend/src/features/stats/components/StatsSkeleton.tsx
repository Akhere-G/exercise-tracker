import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const STAT_COUNT = 6;
const ROW_COUNT = 4;

/** The stat grid, a chart and a few rows, laid out like the Stats screens. */
export default function StatsSkeleton() {
  return (
    <LoadingRegion
      label="Loading stats"
      className="mt-4 flex flex-col gap-8 pb-8"
    >
      <div className="grid grid-cols-2 gap-x-6 md:grid-cols-3">
        {Array.from({ length: STAT_COUNT }, (_, i) => (
          <div key={i} className="border-t border-border py-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="mt-2 h-7 w-24" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="aspect-[1.618] w-full max-w-175 rounded-xl" />
      </div>
      <div className="divide-y divide-border border-y border-border">
        {Array.from({ length: ROW_COUNT }, (_, i) => (
          <div key={i} className="flex min-h-12 items-center justify-between">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </LoadingRegion>
  );
}
