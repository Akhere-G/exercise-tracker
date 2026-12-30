import * as yup from "yup";

// Matches the backend's MIN_PLAN_DAYS and MAX_PLAN_DAYS.
export const MIN_PLAN_WEEKS = 1;
export const MAX_PLAN_WEEKS = 52;
const DAYS_PER_WEEK = 7;
export const MIN_PLAN_DAYS = MIN_PLAN_WEEKS * DAYS_PER_WEEK;
export const MAX_PLAN_DAYS = MAX_PLAN_WEEKS * DAYS_PER_WEEK;
// The length a new plan is given unless the user picks another.
export const DEFAULT_PLAN_WEEKS = 8;
export const DEFAULT_PLAN_DAYS = DEFAULT_PLAN_WEEKS * DAYS_PER_WEEK;

export const planSchema = yup.object({
  name: yup.string().trim().required("Give the plan a name").max(255),
  focus: yup
    .string()
    .oneOf(["strength", "hypertrophy", "fat_loss", "general", "endurance"])
    .required(),
  startDate: yup
    .string()
    .required("Choose a start date")
    .matches(/^\d{4}-\d{2}-\d{2}$/, "Choose a start date"),
  weeks: yup
    .number()
    .typeError("Enter a number of weeks")
    .integer()
    .min(MIN_PLAN_WEEKS, `At least ${MIN_PLAN_WEEKS} week`)
    .max(MAX_PLAN_WEEKS, `At most ${MAX_PLAN_WEEKS} weeks`)
    .required(),
  checkinFrequency: yup
    .string()
    .oneOf(["weekly", "fortnightly", "none"])
    .required(),
});

export type PlanSchema = yup.InferType<typeof planSchema>;
