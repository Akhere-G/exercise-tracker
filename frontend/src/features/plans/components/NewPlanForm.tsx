"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/src/components/ui/button";
import { FormInput } from "@/src/components/ui/formInput";
import { Field, FieldLabel } from "@/src/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/src/components/ui/select";
import { track } from "@/src/features/analytics/utils";
import ChoiceGrid from "@/src/features/onboarding/components/ChoiceGrid";
import { GOALS } from "@/src/features/onboarding/options";
import { createPlan } from "../actions";
import { planSchema, type PlanSchema } from "../schema";
import type { CheckinFrequency, PlanFocus } from "../types";
import {
  CHECKIN_LABELS,
  FOCUS_LABELS,
  formatPlanDate,
  planEndDate,
  toIsoDate,
} from "../utils";

const LENGTH_CHOICES = [4, 6, 8, 12];
const DEFAULT_WEEKS = 8;
const CHECKIN_CHOICES: CheckinFrequency[] = ["weekly", "fortnightly", "none"];

export default function NewPlanForm({
  defaultFocus,
}: {
  defaultFocus: PlanFocus;
}) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const { register, handleSubmit, setValue, control, formState } =
    useForm<PlanSchema>({
      resolver: yupResolver(planSchema),
      defaultValues: {
        name: `${FOCUS_LABELS[defaultFocus]} block`,
        focus: defaultFocus,
        startDate: toIsoDate(new Date()),
        weeks: DEFAULT_WEEKS,
        checkinFrequency: "weekly",
      },
    });
  const values = useWatch({ control });
  const { errors } = formState;
  const endsOn =
    values.startDate && values.weeks && values.weeks > 0
      ? formatPlanDate(planEndDate(values.startDate, values.weeks))
      : null;

  const chooseFocus = (focus: PlanFocus) => {
    setValue("focus", focus, { shouldDirty: true });
    // The suggested name follows the goal until the user types their own.
    if (!formState.dirtyFields.name) {
      setValue("name", `${FOCUS_LABELS[focus]} block`);
    }
  };

  const onSubmit = async (data: PlanSchema) => {
    setIsSaving(true);
    const response = await createPlan(data);
    setIsSaving(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not create the plan.");
      return;
    }
    track("create_plan", {
      focus: data.focus,
      weeks: data.weeks,
      starts_today: response.data.status === "active",
    });
    toast.success(
      response.data.status === "active"
        ? `${data.name} started`
        : `${data.name} starts ${formatPlanDate(data.startDate)}`,
    );
    router.push("/routines");
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-6">
      <FormInput
        id="plan-name"
        label="Name"
        error={errors.name?.message}
        {...register("name")}
      />

      <Field>
        <FieldLabel>Goal</FieldLabel>
        <ChoiceGrid
          options={GOALS}
          value={values.focus as PlanFocus}
          onSelect={chooseFocus}
        />
      </Field>

      <Field>
        <FieldLabel htmlFor="plan-weeks">Length</FieldLabel>
        <div className="flex flex-wrap gap-2">
          {LENGTH_CHOICES.map((weeks) => (
            <Button
              key={weeks}
              type="button"
              variant={values.weeks === weeks ? "default" : "secondary"}
              aria-pressed={values.weeks === weeks}
              onClick={() => setValue("weeks", weeks, { shouldValidate: true })}
            >
              {weeks} weeks
            </Button>
          ))}
        </div>
        <FormInput
          id="plan-weeks"
          type="number"
          inputMode="numeric"
          min={1}
          max={52}
          aria-label="Length in weeks"
          error={errors.weeks?.message}
          {...register("weeks", { valueAsNumber: true })}
        />
      </Field>

      <FormInput
        id="plan-start"
        type="date"
        label="Starts"
        error={errors.startDate?.message}
        {...register("startDate")}
      />
      {endsOn && (
        <p className="-mt-4 text-sm text-muted-foreground">Ends {endsOn}</p>
      )}

      <Field>
        <FieldLabel htmlFor="plan-checkins">Check-ins</FieldLabel>
        <Select
          value={values.checkinFrequency}
          onValueChange={(frequency) =>
            setValue("checkinFrequency", frequency as CheckinFrequency)
          }
        >
          <SelectTrigger id="plan-checkins" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CHECKIN_CHOICES.map((frequency) => (
              <SelectItem key={frequency} value={frequency}>
                {CHECKIN_LABELS[frequency]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSaving}>
          Create plan
        </Button>
      </div>
    </form>
  );
}
