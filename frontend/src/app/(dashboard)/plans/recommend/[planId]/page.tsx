import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import PageHeader from "@/src/components/PageHeader";
import PastProposals from "@/src/features/plan-proposals/components/PastProposals";
import ProposalReview from "@/src/features/plan-proposals/components/ProposalReview";
import RecommendForm from "@/src/features/plan-proposals/components/RecommendForm";
import { getProposals } from "@/src/features/plan-proposals/queries";
import { getCurrentPlan, getPlan } from "@/src/features/plans/queries";
import { getAllRoutines } from "@/src/features/routines/queries";
import { describePlanDates } from "@/src/features/plans/utils";

export default async function RecommendChangesPage({
  params,
}: {
  params: Promise<{ planId: string }>;
}) {
  const { planId } = await params;
  const id = Number(planId);
  // Reading the current plan first starts an upcoming plan whose day has come.
  const currentResponse = await getCurrentPlan();
  const [planResponse, proposalsResponse, routinesResponse] = await Promise.all(
    [getPlan(id), getProposals(id), getAllRoutines()],
  );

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
  const activePlan = currentResponse.success ? currentResponse.data : null;
  // Unknown when the routines could not be loaded.
  const routineCount = routinesResponse.success
    ? routinesResponse.data.filter((routine) => routine.planId === plan.id)
        .length
    : null;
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

      <p className="text-sm text-muted-foreground">
        {plan.status === "finished"
          ? "Tell your coach what you would like to change for your next block. You choose which suggestions go into a new plan; this plan stays as it was."
          : "Tell your coach what you would like to change. You choose which suggestions to apply, here or in a new plan; nothing changes until you do."}
      </p>
      <RecommendForm planId={plan.id} />
      {!proposalsResponse.success && (
        <ErrorState title="Could not load your recommendations" />
      )}
      {pending && (
        <ProposalReview
          key={pending.id}
          proposal={pending}
          plan={plan}
          routineCount={routineCount}
          activePlan={activePlan}
        />
      )}

      <PastProposals proposals={past} />

      <Link href="/plans" className="text-sm">
        Back to plans
      </Link>
    </div>
  );
}
