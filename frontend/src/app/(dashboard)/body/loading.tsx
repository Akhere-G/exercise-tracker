import PageHeader from "@/src/components/PageHeader";
import ProgressNav from "@/src/components/ProgressNav";
import { LoadingRegion, Skeleton } from "@/src/components/ui/skeleton";

const ROW_COUNT = 5;

export default function Loading() {
  return (
    <div className="page flex flex-col gap-6">
      <div>
        <PageHeader title="Progress" />
        <ProgressNav />
      </div>
      <LoadingRegion
        label="Loading body weight"
        className="flex flex-col gap-6"
      >
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="aspect-[1.618] w-full max-w-175 rounded-xl" />
        <div className="divide-y divide-border border-y border-border">
          {Array.from({ length: ROW_COUNT }, (_, i) => (
            <div key={i} className="flex min-h-12 items-center justify-between">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-6 w-20" />
            </div>
          ))}
        </div>
      </LoadingRegion>
    </div>
  );
}
