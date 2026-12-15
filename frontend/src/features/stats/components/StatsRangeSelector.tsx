import SegmentedNav from "@/src/components/SegmentedNav";
import { STATS_RANGES, StatsRange, StatsTab } from "../types";

export default function StatsRangeSelector({
  active,
  tab = "overview",
}: {
  active: StatsRange;
  tab?: StatsTab;
}) {
  return (
    <SegmentedNav
      label="Date range"
      items={STATS_RANGES.map(({ value, label }) => ({
        href: `/stats?tab=${tab}&range=${value}`,
        label,
        active: value === active,
      }))}
    />
  );
}
