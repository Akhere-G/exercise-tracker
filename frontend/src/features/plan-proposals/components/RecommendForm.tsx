"use client";
import { useState } from "react";
import { yupResolver } from "@hookform/resolvers/yup";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/src/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/src/components/ui/field";
import { Textarea } from "@/src/components/ui/textarea";
import { createProposal } from "../actions";
import {
  MAX_REQUEST_LENGTH,
  recommendSchema,
  type RecommendSchema,
} from "../schema";

export default function RecommendForm({ planId }: { planId: number }) {
  const [isBusy, setIsBusy] = useState(false);
  const { register, handleSubmit, reset, formState } = useForm<RecommendSchema>(
    {
      resolver: yupResolver(recommendSchema),
      defaultValues: { request: "" },
    },
  );
  const error = formState.errors.request?.message;

  const onSubmit = async (data: RecommendSchema) => {
    setIsBusy(true);
    const response = await createProposal(planId, data);
    setIsBusy(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not get recommendations.");
      return;
    }
    reset();
    toast.success(
      response.data.changes.length > 0
        ? "Your coach has some suggestions"
        : "Your coach suggests no changes",
    );
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor="recommend-request">
          What would you like to change?
        </FieldLabel>
        <Textarea
          id="recommend-request"
          rows={4}
          maxLength={MAX_REQUEST_LENGTH}
          placeholder="e.g. Make my push day harder and add a leg day."
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "recommend-request-error" : undefined}
          disabled={isBusy}
          {...register("request")}
        />
        {error && (
          <FieldDescription id="recommend-request-error" className="text-error">
            {error}
          </FieldDescription>
        )}
      </Field>
      <div className="flex justify-end">
        <Button type="submit" disabled={isBusy}>
          {isBusy ? "Asking your coach…" : "Get recommendations"}
        </Button>
      </div>
    </form>
  );
}
