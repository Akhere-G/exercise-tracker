import PageHeader from "@/src/components/PageHeader";
import ProgressNav from "@/src/components/ProgressNav";
import AchievementSkeleton from "@/src/features/achievements/components/AchievementSkeleton";

export default function Loading() {
  return (
    <div className="flex justify-center w-full">
      <div className="page">
        <PageHeader title="Progress" />
        <ProgressNav />
        <div className="mt-4" />
        <AchievementSkeleton />
      </div>
    </div>
  );
}
