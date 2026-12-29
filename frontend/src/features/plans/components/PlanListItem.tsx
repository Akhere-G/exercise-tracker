"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Card } from "@/src/components/card";
import { Button } from "@/src/components/ui/button";
import { recommendPath } from "@/src/features/plan-proposals/utils";
import { startPlan } from "../actions";
import type { Plan } from "../types";
import { describePlanDates, FOCUS_LABELS } from "../utils";

const STATUS_LABELS: Record<Plan["status"], string> = {
  active: "Active",
  upcoming: "Upcoming",
  finished: "Finished",
};

export default function PlanListItem({
  plan,
  canStart,
}: {
  plan: Plan;
  /** No other plan is active, so an upcoming plan can start now. */
  canStart: boolean;
}) {
  const router = useRouter();
  const [isStarting, setIsStarting] = useState(false);
  const status =
    plan.status === "finished" && plan.endedEarly
      ? "Ended early"
      : STATUS_LABELS[plan.status];

  const start = async () => {
    setIsStarting(true);
    const response = await startPlan(plan.id);
    setIsStarting(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not start the plan.");
      return;
    }
    router.push("/routines");
  };

  return (
    <Card className="flex-row items-center justify-between gap-3 p-4">
      <div className="flex min-w-0 flex-col">
        <span className="text-xs text-muted-foreground">
          {status} · {FOCUS_LABELS[plan.focus]}
        </span>
        <span className="truncate font-semibold">{plan.name}</span>
        <span className="text-sm text-muted-foreground">
          {describePlanDates(plan)}
        </span>
      </div>
      <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
        {plan.status !== "finished" && (
          <Button variant="secondary" asChild>
            <Link href={recommendPath(plan.id)}>Recommend changes</Link>
          </Button>
        )}
        {plan.status === "upcoming" && canStart && (
          <Button variant="secondary" onClick={start} disabled={isStarting}>
            Start now
          </Button>
        )}
      </div>
    </Card>
  );
}
