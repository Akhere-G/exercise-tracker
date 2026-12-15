import { getUserAchievements } from "@/src/features/achievements/actions";
import AchievementList from "@/src/features/achievements/components/AchievementList";
import AchievementSkeleton from "@/src/features/achievements/components/AchievementSkeleton";
import PageHeader from "@/src/components/PageHeader";
import ProgressNav from "@/src/components/ProgressNav";
import React, { Suspense } from "react";

export default function page() {
  const achievementsPromise = getUserAchievements();

  return (
    <div className="flex justify-center w-full">
      <Suspense fallback={<AchievementSkeleton />}>
        <div className="page">
          <PageHeader title="Progress" />
          <ProgressNav />
          <div className="mt-4" />
          <AchievementList achievementsPromise={achievementsPromise} />
        </div>
      </Suspense>
    </div>
  );
}
