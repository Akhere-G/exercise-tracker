import { Card, CardContent, CardHeader } from "@/src/components/card";
import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const DAY_COUNT = 7;

/** The routine form: name, start time, day picker, exercises, then the buttons. */
export default function CreateRoutineSkeleton() {
  return (
    <div className="page relative">
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-36" />
        </CardHeader>
        <CardContent>
          <LoadingRegion label="Loading form" className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
            <div className="flex flex-col gap-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
            <div className="grid grid-cols-7 items-center gap-4">
              {Array.from({ length: DAY_COUNT }, (_, i) => (
                <Skeleton
                  key={i}
                  className="mx-auto size-10 rounded-full md:size-15"
                />
              ))}
            </div>
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-32 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
            <Skeleton className="h-10 w-full rounded-lg" />
          </LoadingRegion>
        </CardContent>
      </Card>
    </div>
  );
}
