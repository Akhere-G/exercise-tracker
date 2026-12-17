import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const CARD_COUNT = 6;

export default function Loading() {
  return (
    <LoadingRegion
      label="Loading programs"
      className="page flex flex-col gap-6"
    >
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-5 w-72 max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: CARD_COUNT }, (_, i) => (
          <Skeleton key={i} className="h-44 rounded-xl" />
        ))}
      </div>
    </LoadingRegion>
  );
}
