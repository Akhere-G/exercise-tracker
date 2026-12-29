import type { PlanProposal, ProposalStatus } from "../types";

const STATUS_LABELS: Record<ProposalStatus, string> = {
  pending: "Waiting for you",
  applied: "Applied",
  discarded: "Discarded",
  superseded: "Replaced",
};

const formatCreatedAt = (createdAt: string) =>
  // A fixed locale, so the server and the browser render the same text.
  new Date(createdAt).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export default function PastProposals({
  proposals,
}: {
  proposals: PlanProposal[];
}) {
  if (proposals.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-lg font-semibold">Past recommendations</h2>
      <ul className="flex flex-col gap-2">
        {proposals.map((proposal) => (
          <li
            key={proposal.id}
            className="flex flex-col gap-1 rounded-lg border p-3 text-sm"
          >
            <span className="text-xs text-muted-foreground">
              {STATUS_LABELS[proposal.status]} ·{" "}
              {formatCreatedAt(proposal.createdAt)}
              {proposal.status === "applied" &&
                ` · ${proposal.appliedChangeIds.length} of ${proposal.changes.length} changes`}
            </span>
            <span className="line-clamp-2 break-words">{proposal.request}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
