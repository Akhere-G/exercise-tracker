"use client";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import EmptyState from "@/src/components/EmptyState";
import { Button } from "@/src/components/ui/button";
import { WeightText } from "@/src/features/profile/components/Weight";
import { deleteBodyWeight, saveBodyWeight } from "../actions";
import { BodyWeight } from "../types";

export default function BodyWeightList({ weights }: { weights: BodyWeight[] }) {
  const restore = async (weight: BodyWeight) => {
    const response = await saveBodyWeight(weight.measuredOn, weight.weightKg);
    if (!response.success) toast.error(response.error);
  };

  const remove = async (weight: BodyWeight) => {
    const response = await deleteBodyWeight(weight.id);
    if (!response.success) {
      toast.error(response.error);
      return;
    }
    toast.success("Weigh-in deleted", {
      action: { label: "Undo", onClick: () => restore(weight) },
    });
  };

  if (weights.length === 0) {
    return <EmptyState title="No weigh-ins yet" />;
  }

  return (
    <ul className="divide-y divide-border border-y border-border">
      {[...weights]
        .sort((a, b) => b.measuredOn.localeCompare(a.measuredOn))
        .map((w) => {
          const date = new Date(`${w.measuredOn}T00:00:00`).toLocaleDateString(
            "en-GB",
            {
              weekday: "short",
              day: "numeric",
              month: "short",
              year: "numeric",
            },
          );
          return (
            <li
              key={w.id}
              className="flex min-h-12 items-center justify-between"
            >
              <span>{date}</span>
              <span className="flex items-center gap-2">
                <span className="text-lg font-semibold tabular-nums">
                  <WeightText kg={w.weightKg} />
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete weigh-in on ${date}`}
                  onClick={() => remove(w)}
                >
                  <Trash2 size={16} />
                </Button>
              </span>
            </li>
          );
        })}
    </ul>
  );
}
