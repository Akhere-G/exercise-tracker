"use client";

import { use } from "react";
import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import { Button } from "@/src/components/ui/button";
import { ActionResponse } from "@/src/lib/apiTypes";
import { Suspense } from "react";
import { Granularity, PeriodComparison, Stats, StatsRange } from "../types";
import MuscleBreakdown from "./MuscleBreakdown";
import OverviewCards from "./OverviewCards";
import PeriodDeltas from "./PeriodDeltas";
import PersonalRecords from "./PersonalRecords";
import TopExercises from "./TopExercises";
import TrendsChart from "./TrendsChart";

export default function StatsView({
  statsPromise,
  comparisonPromise,
  range,
  granularity,
}: {
  statsPromise: Promise<ActionResponse<Stats>>;
  comparisonPromise: Promise<ActionResponse<PeriodComparison> | null>;
  range: StatsRange;
  granularity: Granularity;
}) {
  const response = use(statsPromise);

  if (!response.success) {
    return <ErrorState title="Could not load stats" />;
  }

  const { overview, trends, muscles, topExercises, personalRecords } =
    response.data;

  if (overview.workoutCount === 0) {
    return (
      <div className="mt-4 flex flex-col gap-8">
        <EmptyState
          title="No workouts in this period"
          description="Finish a workout to see your stats here."
          action={
            range !== "all" && (
              <Button asChild variant="outline">
                <Link href="/stats?tab=overview&range=all">Show all time</Link>
              </Button>
            )
          }
        />
        <PersonalRecords records={personalRecords} />
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-8 pb-8">
      <OverviewCards overview={overview} />
      <Suspense fallback={null}>
        <PeriodDeltas comparisonPromise={comparisonPromise} />
      </Suspense>
      <TrendsChart trends={trends} granularity={granularity} range={range} />
      <MuscleBreakdown muscles={muscles} />
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <TopExercises exercises={topExercises} />
        <PersonalRecords records={personalRecords} />
      </div>
    </div>
  );
}
