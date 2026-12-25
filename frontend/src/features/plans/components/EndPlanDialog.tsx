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
import { endPlan } from "../actions";
import type { Plan } from "../types";

type RoutineChoice = "keep" | "putAway";

const ROUTINE_OPTIONS = [
  {
    value: "keep" as const,
    label: "Keep using them",
    description: "They move to Other routines.",
  },
  {
    value: "putAway" as const,
    label: "Put them away with the plan",
    description: "They stay in the plan and leave your routines page.",
  },
];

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
  const [routineChoice, setRoutineChoice] = useState<RoutineChoice>("keep");
  const [isSaving, setIsSaving] = useState(false);

  const save = async () => {
    setIsSaving(true);
    const response = await endPlan(plan.id, routineChoice === "keep");
    setIsSaving(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not end the plan.");
      return;
    }
    track("end_plan", {
      ended_early: response.data.endedEarly,
      kept_routines: routineChoice === "keep",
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
          Your workouts stay in your history. What should happen to this
          plan&apos;s routines?
        </DialogDescription>
        <ChoiceGrid
          options={ROUTINE_OPTIONS}
          value={routineChoice}
          onSelect={setRoutineChoice}
        />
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
