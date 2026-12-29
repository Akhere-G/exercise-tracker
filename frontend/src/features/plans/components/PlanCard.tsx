"use client";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { MoreVertical } from "lucide-react";
import { Card } from "@/src/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/src/components/ui/dropdown-menu";
import { recommendPath } from "@/src/features/plan-proposals/utils";
import type { Plan } from "../types";
import {
  describePlanDates,
  FOCUS_LABELS,
  getPlanProgress,
  parseDate,
  toIsoDate,
} from "../utils";
import EndPlanDialog from "./EndPlanDialog";
import ExtendPlanDialog from "./ExtendPlanDialog";

const subscribe = () => () => {};

export default function PlanCard({ plan }: { plan: Plan }) {
  const [extendOpen, setExtendOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  // Today on the user's calendar, read in the browser; null while on the server.
  const todayIso = useSyncExternalStore(
    subscribe,
    () => toIsoDate(new Date()),
    () => null,
  );
  const progress = todayIso ? getPlanProgress(plan, parseDate(todayIso)) : null;
  const weekLabel = !progress
    ? null
    : progress.totalWeeks === null
      ? `Week ${progress.week}`
      : `Week ${progress.week} of ${progress.totalWeeks}`;

  return (
    <Card className="gap-3 p-4">
      <header className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <span className="text-xs text-muted-foreground">
            Current plan · {FOCUS_LABELS[plan.focus]}
          </span>
          <h2 className="truncate text-lg font-semibold">{plan.name}</h2>
          <span className="text-sm text-muted-foreground">
            {weekLabel && `${weekLabel} · `}
            {describePlanDates(plan)}
          </span>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="p-2"
            aria-label={`${plan.name} options`}
          >
            <MoreVertical size={16} />
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {plan.endDate && (
              <DropdownMenuItem onClick={() => setExtendOpen(true)}>
                Extend plan
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <Link href={recommendPath(plan.id)}>Recommend changes</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/plans">All plans</Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setEndOpen(true)}
            >
              End plan…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {progress && progress.fraction !== null && (
        <div
          className="h-2 overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-label="Time through the plan"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress.fraction * 100)}
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${progress.fraction * 100}%` }}
          />
        </div>
      )}
      {progress?.isOverdue && (
        <p className="text-sm text-muted-foreground">
          This plan&apos;s end date has passed. Extend it or end it to look back
          on how it went.
        </p>
      )}
      {plan.source === "migrated" && (
        <p className="text-sm text-muted-foreground">
          We grouped your routines into this plan. Rename it or end it any time.
        </p>
      )}

      <ExtendPlanDialog
        plan={plan}
        open={extendOpen}
        onOpenChange={setExtendOpen}
      />
      <EndPlanDialog plan={plan} open={endOpen} onOpenChange={setEndOpen} />
    </Card>
  );
}
