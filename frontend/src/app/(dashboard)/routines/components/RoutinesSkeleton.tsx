import { Card } from "@/src/components/card";
import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const CARD_COUNT = 6;
const THUMBNAIL_COUNT = 3;
const LINK_COUNT = 3;

/** The routines page: title and create button, a grid of cards, then the link row. */
export default function RoutinesSkeleton() {
  return (
    <LoadingRegion
      label="Loading routines"
      className="page flex flex-col gap-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-10 w-36 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: CARD_COUNT }, (_, i) => (
          <Card key={i} className="p-4">
            <div className="flex w-full items-center justify-between gap-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="size-6" />
            </div>
            <div className="flex gap-2">
              {Array.from({ length: THUMBNAIL_COUNT }, (_, j) => (
                <Skeleton key={j} className="h-12 w-17" />
              ))}
            </div>
            <Skeleton className="h-10 w-full rounded-lg" />
          </Card>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-4">
        {Array.from({ length: LINK_COUNT }, (_, i) => (
          <Skeleton key={i} className="h-4 w-28" />
        ))}
      </div>
    </LoadingRegion>
  );
}
