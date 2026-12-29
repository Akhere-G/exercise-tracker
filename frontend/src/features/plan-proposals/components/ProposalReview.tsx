"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/src/components/ui/button";
import { cn } from "@/src/lib/componentUtils";
import { applyProposal, discardProposal } from "../actions";
import type { PlanProposal } from "../types";
import {
  applicableSelection,
  blockedChangeIds,
  groupChanges,
  initialSelection,
  toggleChange,
} from "../utils";
import ChangeDescription from "./ChangeDescription";

/** The pending recommendation: tick the changes to keep, then apply them. */
export default function ProposalReview({
  proposal,
}: {
  proposal: PlanProposal;
}) {
  const [selected, setSelected] = useState(() =>
    initialSelection(proposal.changes),
  );
  const [isBusy, setIsBusy] = useState(false);
  const router = useRouter();
  const blocked = blockedChangeIds(proposal.changes, selected);
  // A refresh can mark a ticked change out of date; it is no longer applied.
  const applicable = applicableSelection(proposal.changes, selected);
  const groups = groupChanges(proposal.changes);

  const toggle = (changeId: string) =>
    setSelected((current) => toggleChange(proposal.changes, current, changeId));

  const apply = async () => {
    // Applied in the order the changes are listed.
    const changeIds = proposal.changes
      .filter((change) => applicable.has(change.id))
      .map((change) => change.id);
    setIsBusy(true);
    const response = await applyProposal(
      proposal.planId,
      proposal.id,
      changeIds,
    );
    setIsBusy(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not apply the changes.");
      // The plan may have changed meanwhile: reload to show what is out of date.
      router.refresh();
      return;
    }
    toast.success(
      `Applied ${changeIds.length} ${changeIds.length === 1 ? "change" : "changes"}`,
    );
  };

  const discard = async () => {
    setIsBusy(true);
    const response = await discardProposal(proposal.planId, proposal.id);
    setIsBusy(false);
    if (!response.success) {
      toast.error(response.error ?? "Could not discard the recommendation.");
      return;
    }
    toast.success("Recommendation discarded");
  };

  return (
    <section className="flex flex-col gap-4" aria-label="Recommended changes">
      <div className="flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">You asked</p>
        <p className="text-sm whitespace-pre-line break-words">
          {proposal.request}
        </p>
      </div>
      {proposal.rationale && (
        <p className="text-sm whitespace-pre-line break-words">
          {proposal.rationale}
        </p>
      )}

      {proposal.changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">No changes suggested.</p>
      ) : (
        groups.map((group) => (
          <div key={group.key} className="flex flex-col gap-2">
            <h3 className="font-semibold">{group.title}</h3>
            <ul className="flex flex-col gap-2">
              {group.changes.map((change) => {
                const isBlocked = blocked.has(change.id);
                return (
                  <li key={change.id}>
                    <label
                      className={cn(
                        "flex items-start gap-3 rounded-lg border p-3 text-sm",
                        isBlocked ? "opacity-60" : "cursor-pointer",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                        checked={applicable.has(change.id)}
                        disabled={isBlocked || isBusy}
                        onChange={() => toggle(change.id)}
                      />
                      <span className="flex min-w-0 flex-col gap-1">
                        <ChangeDescription change={change} />
                        {change.reason && (
                          <span className="text-muted-foreground break-words">
                            {change.reason}
                          </span>
                        )}
                        {change.stale && (
                          <span className="text-xs font-medium text-error">
                            Out of date: the plan has changed since this was
                            suggested.
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}

      {proposal.skipped.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">Left out</h3>
          <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
            {proposal.skipped.map((skipped, index) => (
              <li key={`${skipped.summary}-${index}`} className="break-words">
                {skipped.summary}: {skipped.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="secondary"
          disabled={isBusy}
          onClick={discard}
        >
          Discard
        </Button>
        {proposal.changes.length > 0 && (
          <Button
            type="button"
            disabled={isBusy || applicable.size === 0}
            onClick={apply}
          >
            Apply selected
          </Button>
        )}
      </div>
    </section>
  );
}
