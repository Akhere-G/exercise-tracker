import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import PageHeader from "@/src/components/PageHeader";
import PastProposals from "@/src/features/plan-proposals/components/PastProposals";
import ProposalReview from "@/src/features/plan-proposals/components/ProposalReview";
import RecommendForm from "@/src/features/plan-proposals/components/RecommendForm";
import { getProposals } from "@/src/features/plan-proposals/queries";
import { getPlan } from "@/src/features/plans/queries";
import { describePlanDates } from "@/src/features/plans/utils";

export default async function RecommendChangesPage({
  params,
}: {
  params: Promise<{ planId: string }>;
}) {
  const { planId } = await params;
  const id = Number(planId);
  const [planResponse, proposalsResponse] = await Promise.all([
    getPlan(id),
    getProposals(id),
  ]);

  if (!planResponse.success) {
    return (
      <div className="page flex flex-col gap-6">
        <EmptyState title="Plan not found" />
        <Link href="/plans" className="text-sm">
          Back to plans
        </Link>
      </div>
    );
  }

  const plan = planResponse.data;
  const proposals = proposalsResponse.success ? proposalsResponse.data : [];
  const pending = proposals.find((proposal) => proposal.status === "pending");
  const past = proposals.filter((proposal) => proposal.status !== "pending");

  return (
    <div className="page flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <PageHeader title={`Recommend changes: ${plan.name}`} />
        <p className="text-sm text-muted-foreground">
          {describePlanDates(plan)}
        </p>
      </div>

      {plan.status === "finished" ? (
        <p className="text-sm text-muted-foreground">
          Recommendations are only for active and upcoming plans.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Tell your coach what you would like to change. You choose which
            suggestions to apply; nothing changes until you do.
          </p>
          <RecommendForm planId={plan.id} />
          {!proposalsResponse.success && (
            <ErrorState title="Could not load your recommendations" />
          )}
          {pending && <ProposalReview key={pending.id} proposal={pending} />}
        </>
      )}

      <PastProposals proposals={past} />

      <Link href="/plans" className="text-sm">
        Back to plans
      </Link>
    </div>
  );
}
