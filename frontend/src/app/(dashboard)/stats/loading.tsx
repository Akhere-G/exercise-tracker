import PageHeader from "@/src/components/PageHeader";
import ProgressNav from "@/src/components/ProgressNav";
import { Skeleton } from "@/src/components/ui/skeleton";
import StatsSkeleton from "@/src/features/stats/components/StatsSkeleton";

export default function Loading() {
  return (
    <div className="flex justify-center w-full">
      <div className="page">
        <PageHeader title="Progress" />
        <ProgressNav />
        <Skeleton className="mt-4 h-11 w-full rounded-xl" />
        <Skeleton className="mt-4 h-11 w-full rounded-xl" />
        <StatsSkeleton />
      </div>
    </div>
  );
}
