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

export default async function Routines() {
  const [response, deloadResponse, goalsResponse, unit] = await Promise.all([
    getAllRoutines(),
    getDeloadAssessment(),
    getGoals(),
    getWeightUnit(),
  ]);
  const routines = response.success ? response.data : [];

  return (
    <div className="page flex flex-col gap-6">
      <PageHeader title="Routines" actions={<CreateRoutineLink />} />
      <StoredWorkout />
      {deloadResponse.success && (
        <DeloadBanner assessment={deloadResponse.data} />
      )}
      {goalsResponse.success && (
        <GoalsCard goals={goalsResponse.data} unit={unit} />
      )}
      {!response.success ? (
        <ErrorState
          title="Could not load your routines"
          description={response.error}
        />
      ) : routines.length === 0 ? (
        <EmptyState
          title="No routines yet"
          description="A routine is a saved list of exercises you can start in one tap."
          action={
            <Button asChild>
              <Link href="/routines/create">Create your first routine</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {routines.map((routine) => (
            <RoutineCard key={routine.id} routine={routine} />
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border pt-4 text-sm">
        <StartEmptyWorkoutButton />
        <Link href="/routines/build">Build with AI</Link>
        <Link href="/programs">Browse programs</Link>
      </div>
      <NotificationsPrompt />
    </div>
  );
}
