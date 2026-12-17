import { Card, CardContent, CardHeader } from "@/src/components/card";
import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const FILTER_COUNT = 6;
const CARD_COUNT = 6;

/** The filter row and card grid of the achievements list, in neutral grey. */
export default function AchievementSkeleton() {
  return (
    <LoadingRegion label="Loading achievements" className="mt-4">
      <div className="flex flex-wrap gap-1 rounded-lg bg-card p-1">
        {Array.from({ length: FILTER_COUNT }, (_, i) => (
          <Skeleton key={i} className="h-9 w-24 bg-secondary/40" />
        ))}
      </div>
      <div className="mt-6">
        <Skeleton className="h-5 w-36" />
        <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: CARD_COUNT }, (_, i) => (
            <Card
              key={i}
              className="h-full justify-between border-l-4 border-l-muted"
            >
              <CardHeader className="flex flex-row items-start gap-3 space-y-0 pb-3">
                <Skeleton className="size-10 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </CardHeader>
              <CardContent className="flex items-end justify-between gap-3">
                <Skeleton className="h-9 w-20" />
                <Skeleton className="h-7 w-28 rounded-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </LoadingRegion>
  );
}
