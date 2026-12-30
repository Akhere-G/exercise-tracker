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
import { endPlan } from "../actions";
import type { Plan } from "../types";

export default function EndPlanDialog({
  plan,
  open,
  onOpenChange,
}: {
  plan: Plan;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    setIsSaving(true);
    const response = await endPlan(plan.id);
    setIsSaving(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not end the plan.");
      return;
    }
    track("end_plan", {
      ended_early: response.data.endedEarly,
    });
    toast.success(`${plan.name} ended`);
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>End {plan.name}?</DialogTitle>
        <DialogDescription>
          Its routines stay with the plan and leave your routines page. Your
          workouts stay in your history.
        </DialogDescription>
        <DialogFooter>
          <DialogClose>Keep going</DialogClose>
          <Button variant="destructive" onClick={save} disabled={isSaving}>
            End plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
