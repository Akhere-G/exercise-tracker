"use client";

import EmptyState from "@/src/components/EmptyState";
import { useState } from "react";
import { Bar, BarChart, Tooltip, XAxis, YAxis } from "recharts";
import { Card, CardContent } from "@/src/components/card";
import { Button } from "@/src/components/ui/button";
import Link from "next/link";
import { Granularity, StatsRange, TrendMetric, WeeklyTrend } from "../types";
import { getTrendData } from "../utils";
import { summariseSeries } from "@/src/lib/chartSummary";
import { useWeightUnit } from "@/src/features/profile/components/ProfileProvider";

const METRICS: { value: TrendMetric; label: string; unit: string }[] = [
  { value: "workouts", label: "Workouts", unit: "workouts" },
  { value: "volume", label: "Volume", unit: "" },
  { value: "minutes", label: "Time", unit: "min" },
];

export default function TrendsChart({
  trends,
  granularity = "week",
  range,
}: {
  trends: WeeklyTrend[];
  granularity?: Granularity;
  range: StatsRange;
}) {
  const [metric, setMetric] = useState<TrendMetric>("workouts");
  const weightUnit = useWeightUnit();
  const { unit: metricUnit } = METRICS.find((m) => m.value === metric)!;
  const unit = metric === "volume" ? weightUnit : metricUnit;
  const data = getTrendData(trends, metric, weightUnit, granularity);

  return (
    <section>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
        <div className="flex items-center gap-3">
          <h3 className="text-xl">
            {granularity === "month" ? "Monthly" : "Weekly"} trends
          </h3>
          <Link
            className="text-sm underline"
            href={`/stats?tab=overview&range=${range}&granularity=${granularity === "month" ? "week" : "month"}`}
          >
            Show {granularity === "month" ? "weekly" : "monthly"}
          </Link>
        </div>
        <div className="flex gap-2">
          {METRICS.map(({ value, label }) => (
            <Button
              key={value}
              variant={value === metric ? "secondary" : "ghost"}
              aria-pressed={value === metric}
              onClick={() => setMetric(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>

      {data.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              title="No data yet"
              description="Finish a workout in this period to see the trend."
            />
          </CardContent>
        </Card>
      ) : (
        <figure className="m-0">
          <figcaption className="sr-only">
            {summariseSeries(
              `${granularity === "month" ? "Monthly" : "Weekly"} ${metric}`,
              data,
              unit,
            )}
          </figcaption>
          <BarChart
            style={{
              width: "100%",
              maxWidth: "700px",
              height: "100%",
              maxHeight: "70vh",
              aspectRatio: 1.618,
            }}
            responsive
            data={data}
            margin={{ top: 5, right: 5, left: 0, bottom: 5 }}
          >
            <XAxis dataKey="x" stroke="var(--color-secondary-foreground)" />
            <YAxis
              width="auto"
              allowDecimals={false}
              stroke="var(--color-secondary-foreground)"
            />
            <Tooltip
              cursor={{ fill: "var(--color-muted)" }}
              formatter={(value) => [`${value} ${unit}`, ""]}
              separator=""
              contentStyle={{
                backgroundColor: "var(--color-card, #fff)",
                borderColor: "var(--color-border, #e2e8f0)",
                borderRadius: "0.5rem",
              }}
              itemStyle={{ color: "var(--color-foreground)" }}
              labelStyle={{ color: "var(--color-muted-foreground)" }}
            />
            <Bar
              dataKey="y"
              fill="var(--color-primary)"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </figure>
      )}
    </section>
  );
}
