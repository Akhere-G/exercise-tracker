import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import PageHeader from "@/src/components/PageHeader";
import { Button } from "@/src/components/ui/button";
import PlanListItem from "@/src/features/plans/components/PlanListItem";
import { getCurrentPlan, getPlans } from "@/src/features/plans/queries";

export default async function PlansPage() {
  // Reading the current plan first starts an upcoming plan whose day has come.
  const currentResponse = await getCurrentPlan();
  const response = await getPlans();
  const plans = response.success ? response.data : [];
  const hasActivePlan =
    currentResponse.success && currentResponse.data !== null;

  return (
    <div className="page flex flex-col gap-6">
      <PageHeader
        title="Plans"
        actions={
          <Button asChild>
            <Link href="/plans/new">New plan</Link>
          </Button>
        }
      />
      {!response.success ? (
        <ErrorState title="Could not load your plans" />
      ) : plans.length === 0 ? (
        <EmptyState
          title="No plans yet"
          description="A plan groups your routines around a goal for a set number of weeks."
          action={
            <Button asChild>
              <Link href="/plans/new">Start a plan</Link>
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {plans.map((plan) => (
            <li key={plan.id}>
              <PlanListItem plan={plan} canStart={!hasActivePlan} />
            </li>
          ))}
        </ul>
      )}
      <Link href="/routines" className="text-sm">
        Back to routines
      </Link>
    </div>
  );
}
