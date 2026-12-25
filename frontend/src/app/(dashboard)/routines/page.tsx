import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import PageHeader from "@/src/components/PageHeader";
import { Button } from "@/src/components/ui/button";
import { getAllRoutines } from "@/src/features/routines/queries";
import RoutineCard from "./components/RoutineCard";
import CreateRoutineLink from "./components/CreateRoutineLink";
import StoredWorkout from "./components/StoredWorkout";
import NotificationsPrompt from "@/src/features/notifications/components/NotificationsPrompt";
import StartEmptyWorkoutButton from "../components/StartEmptyWorkoutButton";
import DeloadBanner from "@/src/features/progression/components/DeloadBanner";
import { getDeloadAssessment } from "@/src/features/progression/queries";
import GoalsCard from "@/src/features/goals/components/GoalsCard";
import { getGoals } from "@/src/features/goals/queries";
import { getWeightUnit } from "@/src/features/profile/queries";
import PlanCard from "@/src/features/plans/components/PlanCard";
import { getCurrentPlan, getPlans } from "@/src/features/plans/queries";
import { groupRoutinesByPlan } from "@/src/features/plans/utils";
import type { Plan } from "@/src/features/plans/types";
import type { Routine } from "@/src/features/routines/types";

function RoutineGrid({
  routines,
  plans,
}: {
  routines: Routine[];
  plans: Plan[];
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {routines.map((routine) => (
        <RoutineCard key={routine.id} routine={routine} plans={plans} />
      ))}
    </div>
  );
}

export default async function Routines() {
  // The current plan is read first: reading it can start an upcoming plan.
  const planResponse = await getCurrentPlan();
  const [response, plansResponse, deloadResponse, goalsResponse, unit] =
    await Promise.all([
      getAllRoutines(),
      getPlans(),
      getDeloadAssessment(),
      getGoals(),
      getWeightUnit(),
    ]);
  const routines = response.success ? response.data : [];
  const activePlan = planResponse.success ? planResponse.data : null;
  const plans = plansResponse.success ? plansResponse.data : [];
  const { inPlan, other } = groupRoutinesByPlan(routines, activePlan);

  return (
    <div className="page flex flex-col gap-6">
      <PageHeader title="Routines" actions={<CreateRoutineLink />} />
      <StoredWorkout />
      {deloadResponse.success && (
        <DeloadBanner assessment={deloadResponse.data} />
      )}
      {activePlan && <PlanCard plan={activePlan} />}
      {goalsResponse.success && (
        <GoalsCard goals={goalsResponse.data} unit={unit} />
      )}
      {!response.success ? (
        <ErrorState title="Could not load your routines" />
      ) : !activePlan && other.length === 0 ? (
        <EmptyState
          title="No routines yet"
          description="A routine is a saved list of exercises you can start in one tap."
          action={
            <Button asChild>
              <Link href="/routines/create">Create your first routine</Link>
            </Button>
          }
        />
      ) : activePlan ? (
        <>
          <section className="flex flex-col gap-3" aria-labelledby="in-plan">
            <h2 id="in-plan" className="text-lg">
              In this plan
            </h2>
            {inPlan.length > 0 ? (
              <RoutineGrid routines={inPlan} plans={plans} />
            ) : (
              <p className="text-sm text-muted-foreground">
                No routines in {activePlan.name} yet. Create one, or move one in
                from Other routines.
              </p>
            )}
          </section>
          {other.length > 0 && (
            <section className="flex flex-col gap-3" aria-labelledby="other">
              <h2 id="other" className="text-lg">
                Other routines
              </h2>
              <RoutineGrid routines={other} plans={plans} />
            </section>
          )}
        </>
      ) : (
        <RoutineGrid routines={other} plans={plans} />
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-4 text-sm">
        <StartEmptyWorkoutButton />
        {!activePlan && <Link href="/plans/new">Start a plan</Link>}
        <Link href="/plans">{activePlan ? "All plans" : "Past plans"}</Link>
        <Link href="/routines/build">Build with AI</Link>
        <Link href="/programs">Browse programs</Link>
      </div>
      <NotificationsPrompt />
    </div>
  );
}
