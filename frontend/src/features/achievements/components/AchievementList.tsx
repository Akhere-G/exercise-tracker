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
import Link from "next/link";
import EmptyState from "@/src/components/EmptyState";
import ErrorState from "@/src/components/ErrorState";
import { Button } from "@/src/components/ui/button";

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
    return <ErrorState title="Could not load achievements" />;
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
      <EmptyState
        title={emptyTitle ?? "No achievements yet"}
        description={
          emptyTitle
            ? undefined
            : "Finish a workout to set your first personal record."
        }
        action={
          emptyTitle ? undefined : (
            <Button asChild variant="outline">
              <Link href="/routines">Go to routines</Link>
            </Button>
          )
        }
      />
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

  // Same segmented look as the other toggles, with a faint tint per type.
  const chipClass = (selected: boolean, tint: string, tintOn: string) =>
    cn(
      "min-h-9 rounded-md px-3 text-sm transition-colors",
      selected
        ? cn(tintOn, "font-medium text-foreground")
        : cn(tint, "text-muted-foreground hover:text-foreground"),
    );

  return (
    <div className="mt-4">
      <div
        role="group"
        aria-label="Filter achievements"
        className="flex flex-wrap gap-1 rounded-lg bg-card p-1"
      >
        <button
          type="button"
          aria-pressed={allFiltersSelected}
          className={chipClass(
            allFiltersSelected,
            "bg-secondary/40",
            "bg-secondary",
          )}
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
                className={chipClass(
                  isSelected,
                  ACCENTS[type as keyof typeof ACCENTS].chip,
                  ACCENTS[type as keyof typeof ACCENTS].chipOn,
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
