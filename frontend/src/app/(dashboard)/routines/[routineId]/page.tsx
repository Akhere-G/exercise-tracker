import { getRoutineById } from "@/src/features/routines/queries";
import { getWorkouts, getWorkoutStats } from "@/src/features/workout/queries";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/src/components/ui/tabs";
import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import PageHeader from "@/src/components/PageHeader";
import { Button } from "@/src/components/ui/button";
import StartRoutineButton from "../components/StartRoutineButton";
import RoutineDetails from "./components/RoutineDetails";
import RoutineStats from "./components/RoutineStats";
import RoutineHistory from "./components/RoutineHistory";
import RoutineSchedule from "./components/RoutineSchedule";

export default async function RoutineData({
  params,
}: {
  params: Promise<{ routineId: string }>;
}) {
  const routineId = Number((await params).routineId);

  const routineReponse = await getRoutineById(routineId);
  const routine = routineReponse.success ? routineReponse.data : null;
  const response = await getWorkouts(routineId);

  const workouts = response.success ? response.data : [];

  const statsResponse = await getWorkoutStats(routineId);

  const stats = statsResponse.success ? statsResponse.data : null;

  const tabClasses = `data-[state=active]:text-primary data-[state=active]:border-primary hover:text-primary!  bg-transparent! border-0 border-b-2 rounded-none
    transition-colors duration-500`;
  const loadFailed = [routineReponse, statsResponse].some(
    (r) => !r.success && r.status !== 404,
  );
  if (loadFailed) {
    return (
      <div className="page">
        <ErrorState title="Could not load this routine" />
      </div>
    );
  }
  if (!routine || !stats) {
    return (
      <div className="page">
        <EmptyState
          title="Routine not found"
          description="It may have been deleted."
          action={
            <Button asChild variant="outline">
              <Link href="/routines">Back to routines</Link>
            </Button>
          }
        />
      </div>
    );
  }
  return (
    <div>
      <div className="page">
        <PageHeader
          title={routine.name}
          actions={
            <div className="flex items-center gap-2">
              <Button asChild variant="outline">
                <Link href={`/routines/edit/${routine.id}`}>Edit</Link>
              </Button>
              <StartRoutineButton routineId={routine.id} />
            </div>
          }
        />
        <p className=" flex gap-0 items-center text-sm text-muted-foreground">
          <RoutineSchedule day={routine.day} startTime={routine.startTime} />
        </p>
      </div>
      <Tabs defaultValue="details">
        <div className="page py-0 px-3">
          <TabsList className="page bg-transparent mx-0">
            <TabsTrigger value="details" className={tabClasses}>
              Details
            </TabsTrigger>
            <TabsTrigger value="history" className={tabClasses}>
              History
            </TabsTrigger>
            <TabsTrigger value="stats" className={tabClasses}>
              Stats
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="details">
          <RoutineDetails routine={routine} workouts={workouts} stats={stats} />
        </TabsContent>
        <TabsContent value="history">
          <RoutineHistory routine={routine} workouts={workouts} stats={stats} />
        </TabsContent>
        <TabsContent value="stats">
          <RoutineStats routine={routine} workouts={workouts} stats={stats} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
