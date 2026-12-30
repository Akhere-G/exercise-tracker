"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/src/components/ui/button";
import { FormInput } from "@/src/components/ui/formInput";
import type { Plan } from "@/src/features/plans/types";
import { formatPlanDate, toIsoDate } from "@/src/features/plans/utils";
import { createPlanFromProposal } from "../actions";
import { newPlanSchema, type NewPlanSchema } from "../schema";
import type { NewPlanDetails } from "../utils";

/** What becomes of the original plan when the new plan is made. */
function OriginalPlanNote({
  original,
  startDate,
}: {
  original: Pick<Plan, "name" | "status">;
  startDate: string | undefined;
}) {
  if (original.status === "upcoming") {
    return <p>{original.name} is marked finished and won&apos;t start.</p>;
  }
  if (original.status === "finished") return null;
  const laterStart =
    startDate && startDate > toIsoDate(new Date()) ? startDate : null;
  return (
    <p>
      This ends {original.name} today. Its routines and history stay with it.
      {laterStart &&
        ` You'll have no active plan until ${formatPlanDate(laterStart)}.`}
    </p>
  );
}

/** What goes into the new plan: copies of the routines, or only added ones. */
function RoutinesNote({
  originalName,
  routineCount,
  addsRoutines,
}: {
  originalName: string;
  routineCount: number | null;
  addsRoutines: boolean;
}) {
  if (routineCount !== 0) {
    return (
      <p>
        Your routines are copied into the new plan with the ticked changes.{" "}
        {originalName} keeps its own routines and history as they are.
      </p>
    );
  }
  if (addsRoutines) {
    return (
      <p>
        {originalName} has no routines left, so the new plan starts with only
        the routines the coach added.
      </p>
    );
  }
  return (
    <p>
      {originalName} has no routines left, so the new plan starts with none.
    </p>
  );
}

/** Name and date the new plan the ticked changes go into. */
export default function NewPlanFromProposalForm({
  original,
  routineCount,
  addsRoutines,
  proposalId,
  changeIds,
  defaults,
  onCancel,
}: {
  original: Pick<Plan, "id" | "name" | "status">;
  /** How many routines the original plan still has; null when unknown. */
  routineCount: number | null;
  /** A ticked change adds a routine. */
  addsRoutines: boolean;
  proposalId: number;
  changeIds: string[];
  defaults: NewPlanDetails;
  onCancel: () => void;
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const { register, handleSubmit, formState, control } = useForm<NewPlanSchema>(
    {
      resolver: yupResolver(newPlanSchema),
      defaultValues: defaults,
    },
  );
  const { errors } = formState;
  const startDate = useWatch({ control, name: "startDate" });

  const onSubmit = async (data: NewPlanSchema) => {
    setIsSaving(true);
    const response = await createPlanFromProposal(
      original.id,
      proposalId,
      changeIds,
      data,
    );
    setIsSaving(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not create the new plan.");
      // The plan may have changed meanwhile: reload to show what is out of date.
      router.refresh();
      return;
    }
    const changes = changeIds.length === 1 ? "change" : "changes";
    toast.success(
      `Created ${data.name} with ${changeIds.length} ${changes}, starting ${formatPlanDate(data.startDate)}`,
    );
    router.push("/plans");
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      className="flex flex-col gap-4 rounded-lg border p-4"
      aria-label="New plan"
    >
      <div className="flex flex-col gap-1 text-sm text-muted-foreground">
        <RoutinesNote
          originalName={original.name}
          routineCount={routineCount}
          addsRoutines={addsRoutines}
        />
        <OriginalPlanNote original={original} startDate={startDate} />
      </div>
      <FormInput
        id="new-plan-name"
        label="Name"
        error={errors.name?.message}
        {...register("name")}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormInput
          id="new-plan-start"
          type="date"
          label="Starts"
          error={errors.startDate?.message}
          {...register("startDate")}
        />
        <FormInput
          id="new-plan-end"
          type="date"
          label="Ends"
          error={errors.endDate?.message}
          {...register("endDate")}
        />
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          disabled={isSaving}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          Create plan
        </Button>
      </div>
    </form>
  );
}
