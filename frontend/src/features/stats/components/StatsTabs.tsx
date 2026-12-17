import SegmentedNav from "@/src/components/SegmentedNav";
import { STATS_TABS, StatsRange, StatsTab } from "../types";

export default function StatsTabs({
  active,
  range,
}: {
  active: StatsTab;
  range: StatsRange;
}) {
  return (
    <SegmentedNav
      className="mt-4"
      label="Stats sections"
      items={STATS_TABS.map(({ value, label }) => ({
        href: `/stats?tab=${value}&range=${range}`,
        label,
        active: value === active,
      }))}
    />
  );
}
