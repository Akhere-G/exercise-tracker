"use client";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@/src/components/ui/drawer";
import EmptyState from "@/src/components/EmptyState";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/src/components/ui/tabs";
import { Exercise } from "@/src/features/exercises/types";
import { Dot } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import ExerciseInstructions from "./ExerciseInstructions";
import ExerciseHistory from "./ExerciseHistory";
import ExerciseStats from "./ExerciseStats";
import { useRouter } from "next/navigation";
import { workoutSetWithDate } from "@/src/features/workout/types";
import { getImageUrl } from "@/src/features/exercises/utils";
import ExerciseAchievements from "./ExerciseAchievements";
import { ActionResponse } from "@/src/lib/apiTypes";
import { UserAchievement } from "@/src/features/achievements/types";

export default function ExerciseDetails({
  exercise,
  workoutSets,
  achievementsPromise,
}: {
  exercise: Exercise | null;
  workoutSets: workoutSetWithDate[] | null;
  achievementsPromise: Promise<ActionResponse<UserAchievement[]>>;
}) {
  const [isOpen, setIsOpen] = useState(true);
  const router = useRouter();
  return (
    <>
      <Drawer
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          setTimeout(() => router.back(), 500);
        }}
      >
        <DrawerContent
          className="border-secondary"
          aria-describedby={undefined}
        >
          {exercise && workoutSets ? (
            <ExerciseDetail
              exercise={exercise}
              workoutSets={workoutSets}
              achievementsPromise={achievementsPromise}
            />
          ) : (
            <div className="page">
              <DrawerTitle className="sr-only">Exercise not found</DrawerTitle>
              <EmptyState title="Exercise not found" />
            </div>
          )}
        </DrawerContent>
      </Drawer>
    </>
  );
}

function ExerciseDetail({
  exercise,
  workoutSets,
  achievementsPromise,
}: {
  exercise: Exercise;
  workoutSets: workoutSetWithDate[];
  achievementsPromise: Promise<ActionResponse<UserAchievement[]>>;
}) {
  const { videoUrl, name, equipment, muscles } = exercise;

  const groupedSets = workoutSets.reduce(
    (acc, set) => {
      const dateKey = new Date(set.completedAt).toDateString();
      if (!acc[dateKey]) acc[dateKey] = [];
      acc[dateKey].push(set);
      return acc;
    },
    {} as Record<string, typeof workoutSets>,
  );

  const tabClasses = `data-[state=active]:text-primary data-[state=active]:border-primary hover:text-primary!  bg-transparent! border-0 border-b-2 rounded-none
    transition-colors duration-500`;

  return (
    <div className=" px-4">
      <div className="relative h-30 bg-white rounded-2xl mx-2">
        <Image
          src={getImageUrl(videoUrl)}
          alt={exercise.name}
          fill
          sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
          className="object-scale-down"
        />
      </div>

      <div className="page">
        <DrawerTitle className="text-2xl">{name}</DrawerTitle>
        <div className="flex justify-between">
          <p className="flex items-center text-muted-foreground capitalize ">
            <span className="flex flex-wrap items-center ">
              {equipment}
              <Dot className="w-3 h-3 opacity-60 shrink-0" />

              {muscles.map((m, i) => (
                <span key={m.name} className="mr-1">
                  {m.name}
                  {i !== muscles.length - 1 ? ", " : ""}
                </span>
              ))}
            </span>
          </p>
        </div>

        <Tabs defaultValue="details">
          <TabsList className="-translate-x-1 bg-transparent mx-0">
            <TabsTrigger value="details" className={tabClasses}>
              Details
            </TabsTrigger>
            <TabsTrigger value="history" className={tabClasses}>
              History
            </TabsTrigger>
            <TabsTrigger value="stats" className={tabClasses}>
              Stats
            </TabsTrigger>
            <TabsTrigger value="achievements" className={tabClasses}>
              Achievements
            </TabsTrigger>
          </TabsList>
          <div className="no-scrollbar overflow-y-auto max-h-[40vh] pb-8">
            <TabsContent value="details">
              <ExerciseInstructions exercise={exercise} />
            </TabsContent>
            <TabsContent value="history">
              <ExerciseHistory exercise={exercise} groupedSets={groupedSets} />
            </TabsContent>
            <TabsContent value="stats">
              <ExerciseStats exercise={exercise} groupedSets={groupedSets} />
            </TabsContent>
            <TabsContent value="achievements">
              <ExerciseAchievements
                achievementsPromise={achievementsPromise}
                exercise={exercise}
                groupedSets={groupedSets}
              />
            </TabsContent>
          </div>
        </Tabs>
      </div>
    </div>
  );
}
