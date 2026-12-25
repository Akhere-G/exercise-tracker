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
import type { Routine } from "@/src/features/routines/types";
import { moveRoutineToPlan } from "../actions";
import type { Plan } from "../types";

const NO_PLAN = 0;

const STATUS_LABELS: Record<Plan["status"], string> = {
  active: "Current plan",
  upcoming: "Upcoming",
  finished: "Finished",
};

export default function MoveRoutineDialog({
  routine,
  plans,
  open,
  onOpenChange,
}: {
  routine: Routine;
  /** The user's plans; finished ones are left out of the choices. */
  plans: Plan[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [target, setTarget] = useState(routine.planId ?? NO_PLAN);
  const [isSaving, setIsSaving] = useState(false);

  const options = [
    ...plans
      .filter((plan) => plan.status !== "finished")
      .map((plan) => ({
        value: plan.id,
        label: plan.name,
        description: STATUS_LABELS[plan.status],
      })),
    {
      value: NO_PLAN,
      label: "No plan",
      description: "Shown under Other routines.",
    },
  ];

  const save = async () => {
    const planId = target === NO_PLAN ? null : target;
    setIsSaving(true);
    const response = await moveRoutineToPlan(routine.id, planId);
    setIsSaving(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not move the routine.");
      return;
    }
    track("move_routine_to_plan", { to_plan: planId !== null });
    onOpenChange(false);
    router.refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Move {routine.name}</DialogTitle>
        <DialogDescription>
          Past workouts keep counting toward the plan they were done in.
        </DialogDescription>
        <ChoiceGrid options={options} value={target} onSelect={setTarget} />
        <DialogFooter>
          <DialogClose>Cancel</DialogClose>
          <Button
            onClick={save}
            disabled={isSaving || target === (routine.planId ?? NO_PLAN)}
          >
            Move
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
