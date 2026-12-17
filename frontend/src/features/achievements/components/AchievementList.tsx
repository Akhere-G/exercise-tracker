"use client";
import { ActionResponse } from "@/src/lib/apiTypes";
import React, { use, useEffect, useRef, useState } from "react";
import { track } from "@/src/features/analytics/utils";
import {
  ACCENTS,
  AchievementFreqTypes,
  achievementFreqTypes,
  achievementTypes,
  isMilestone,
  UserAchievement,
} from "../types";
import AchievementCard from "./AchievementCard";
import { cn } from "@/src/lib/componentUtils";
import { PR_TYPES } from "../../exercises/types";

interface AchievementListProps {
  achievementsPromise: Promise<ActionResponse<UserAchievement[]>>;
  trackUnlocks?: boolean;
  /** Heading for an empty list, where "none yet" would be the wrong thing to say. */
  emptyTitle?: string;
}
const filterTypes: { text: string; type: string }[] = [
  { text: "Weight", type: achievementTypes.pr_weight },
  { text: "Reps", type: achievementTypes.pr_reps },
  { text: "Distance", type: achievementTypes.pr_distance },
  { text: "Duration", type: achievementTypes.pr_duration },
  { text: "Streak", type: "streak" },
  { text: "Milestones", type: "milestone" },
];
export default function AchievementList({
  achievementsPromise,
  trackUnlocks = false,
  emptyTitle,
}: AchievementListProps) {
  const [selectedFilters, setSelectedFilters] = useState<
    Record<string, boolean>
  >({
    pr_weight: true,
    pr_reps: true,
    pr_distance: true,
    pr_duration: true,
    streak: true,
    milestone: true,
  });
  const response = use(achievementsPromise);
  const hasTrackedUnlocks = useRef(false);

  useEffect(() => {
    if (!trackUnlocks || !response.success || hasTrackedUnlocks.current) return;
    hasTrackedUnlocks.current = true;
    for (const { achievement } of response.data) {
      track("achievement_unlocked", { achievement_type: achievement.type });
    }
  }, [trackUnlocks, response]);

  if (!response.success) {
    return (
      <div className="w-full bg-destructive/10 text-destructive border-dashed border-2 border-destructive p-4 mt-4 rounded text-center">
        <p>Sorry could not load achievements</p>
      </div>
    );
  }
  // From "All", a type narrows the list to that type; further types add to it,
  // and removing the last one goes back to "All".
  const toggleFilter = (type: string) =>
    setSelectedFilters((prev) => {
      const everythingShown = Object.values(prev).every(Boolean);
      const next = Object.fromEntries(
        Object.keys(prev).map((key) => [
          key,
          everythingShown
            ? key === type
            : key === type
              ? !prev[key]
              : prev[key],
        ]),
      );
      return Object.values(next).some(Boolean)
        ? next
        : Object.fromEntries(Object.keys(prev).map((key) => [key, true]));
    });
  const allFiltersSelected = Object.values(selectedFilters).every(Boolean);

  const filteredAchievements = response.data.filter(
    (a) =>
      selectedFilters[a.achievement.type] ||
      (isMilestone(a.achievement.type) && selectedFilters["milestone"]) ||
      (Object.values(achievementFreqTypes).includes(
        a.achievement.type as AchievementFreqTypes,
      ) &&
        selectedFilters["streak"]),
  );

  if (response.data.length === 0) {
    return (
      <div className="mt-8 text-center">
        <p className="font-medium">{emptyTitle ?? "No achievements yet"}</p>
        {!emptyTitle && (
          <p className="mt-1 text-sm text-muted-foreground">
            Finish a workout to set your first personal record.
          </p>
        )}
      </div>
    );
  }

  const groupOf = (a: UserAchievement) =>
    PR_TYPES.includes(a.achievement.type)
      ? "Personal records"
      : isMilestone(a.achievement.type)
        ? "Milestones"
        : "Streaks";
  const groups = ["Personal records", "Streaks", "Milestones"]
    .map((title) => ({
      title,
      items: filteredAchievements.filter((a) => groupOf(a) === title),
    }))
    .filter((group) => group.items.length > 0);

  const countOf = (type: string) =>
    response.data.filter((a) =>
      type === "milestone"
        ? isMilestone(a.achievement.type)
        : type === "streak"
          ? a.achievement.type in achievementFreqTypes
          : a.achievement.type === type,
    ).length;

  const chipClass = (selected: boolean) =>
    cn(
      "min-h-10 rounded-lg border-l-4 px-3 text-sm font-medium transition-colors",
      selected
        ? "bg-secondary text-foreground"
        : "text-muted-foreground hover:text-foreground",
    );

  return (
    <div className="mt-4">
      <div
        role="group"
        aria-label="Filter achievements"
        className="flex flex-wrap gap-1"
      >
        <button
          type="button"
          aria-pressed={allFiltersSelected}
          className={cn(chipClass(allFiltersSelected), "border-l-foreground")}
          onClick={() =>
            setSelectedFilters((prev) =>
              Object.fromEntries(Object.entries(prev).map(([k]) => [k, true])),
            )
          }
        >
          All {response.data.length}
        </button>
        {filterTypes
          .filter(({ type }) => countOf(type) > 0)
          .map(({ text, type }) => {
            const isSelected =
              !allFiltersSelected &&
              selectedFilters[type as keyof typeof selectedFilters];

            return (
              <button
                type="button"
                aria-pressed={isSelected}
                className={cn(
                  chipClass(isSelected),
                  ACCENTS[type as keyof typeof ACCENTS].border,
                )}
                key={type}
                onClick={() => toggleFilter(type)}
              >
                {text} {countOf(type)}
              </button>
            );
          })}
      </div>

      {groups.map((group) => (
        <section key={group.title} className="mt-6">
          <h2 className="text-base">{group.title}</h2>
          <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {group.items.map((achievement) => (
              <li key={achievement.id}>
                <AchievementCard achievement={achievement} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
