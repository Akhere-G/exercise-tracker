import React from "react";
import { Check } from "lucide-react";
import { AchievementTypes, UserAchievement, isMilestone } from "../types";
import { PR_TYPES } from "../../exercises/types";
import AchievementValue from "./AchievementValue";

/** One achievement as a flat row: what it is on the left, the number on the right. */
export default function AchievementCard({
  achievement,
}: {
  achievement: UserAchievement;
}) {
  const { value, achievement: details, exercise } = achievement;
  const { name, criteria, type } = details;

  const isPr = PR_TYPES.includes(type);
  const milestone = isMilestone(type);
  const title = isPr ? `New ${name}` : milestone ? name : "New Streak";
  const detail = isPr
    ? (exercise?.name ?? criteria)
    : milestone
      ? criteria
      : `${type.replace("freq_streak_", "")}× a week`;

  return (
    <li className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="font-medium leading-tight">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{detail}</p>
      </div>
      {milestone ? (
        <Check className="size-5 shrink-0 text-primary" aria-label="Reached" />
      ) : (
        <p className="shrink-0 text-xl font-semibold tabular-nums">
          <AchievementValue value={value} type={type as AchievementTypes} />
        </p>
      )}
    </li>
  );
}
