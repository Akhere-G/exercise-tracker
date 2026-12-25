"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/src/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/src/components/ui/dialog";
import { track } from "@/src/features/analytics/utils";
import ChoiceGrid from "@/src/features/onboarding/components/ChoiceGrid";
import { extendPlan } from "../actions";
import type { Plan } from "../types";
import { addDays, formatPlanDate } from "../utils";

const EXTRA_WEEK_CHOICES = [1, 2, 4];

export default function ExtendPlanDialog({
  plan,
  open,
  onOpenChange,
}: {
  plan: Plan;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [extraWeeks, setExtraWeeks] = useState(2);
  const [isSaving, setIsSaving] = useState(false);
  if (!plan.endDate) return null;

  const options = EXTRA_WEEK_CHOICES.map((weeks) => ({
    value: weeks,
    label: weeks === 1 ? "1 more week" : `${weeks} more weeks`,
    description: `Ends ${formatPlanDate(addDays(plan.endDate ?? plan.startDate, weeks * 7))}`,
  }));

  const save = async () => {
    setIsSaving(true);
    const response = await extendPlan(plan, extraWeeks);
    setIsSaving(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not extend the plan.");
      return;
    }
    track("extend_plan", { extra_weeks: extraWeeks });
    toast.success(
      `${plan.name} now ends ${formatPlanDate(response.data.endDate ?? "")}`,
    );
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Extend {plan.name}</DialogTitle>
        <DialogDescription>
          It ends {formatPlanDate(plan.endDate)}. Your routines stay as they
          are.
        </DialogDescription>
        <ChoiceGrid
          options={options}
          value={extraWeeks}
          onSelect={setExtraWeeks}
        />
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <Button onClick={save} disabled={isSaving}>
            Extend plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
