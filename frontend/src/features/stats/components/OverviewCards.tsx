import StatGrid from "@/src/components/StatGrid";
import { formatDuration, formatNumber } from "../utils";
import { WeightText } from "@/src/features/profile/components/Weight";
import { StatsOverview } from "../types";

export default function OverviewCards({
  overview,
}: {
  overview: StatsOverview;
}) {
  return (
    <StatGrid
      items={[
        { label: "Workouts", value: overview.workoutCount },
        {
          label: "Volume",
          value: <WeightText kg={Math.round(overview.totalVolume)} />,
        },
        {
          label: "Time trained",
          value: formatDuration(overview.totalDurationSecs),
        },
        { label: "Sets", value: formatNumber(overview.totalSets) },
        {
          label: "Avg workout",
          value: formatDuration(overview.averageDurationSecs),
        },
        { label: "Week streak", value: overview.weeklyStreak },
      ]}
    />
  );
}
