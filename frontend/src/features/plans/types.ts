export type PlanFocus =
  "strength" | "hypertrophy" | "fat_loss" | "general" | "endurance";
export type PlanStatus = "upcoming" | "active" | "finished";
export type PlanSource =
  "manual" | "program" | "ai" | "onboarding" | "migrated";
export type CheckinFrequency = "weekly" | "fortnightly" | "none";

export interface Plan {
  id: number;
  name: string;
  focus: PlanFocus;
  status: PlanStatus;
  source: PlanSource;
  programSlug: string | null;
  /** A calendar date, YYYY-MM-DD. */
  startDate: string;
  /** A calendar date, YYYY-MM-DD; null only for the plan made from existing routines. */
  endDate: string | null;
  checkinFrequency: CheckinFrequency;
  checkinWeekday: number;
  endedEarly: boolean;
  endedAt: string | null;
  previousPlanId: number | null;
  notes: string | null;
}
