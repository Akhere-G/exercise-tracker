import * as yup from "yup";

// Matches the backend's MIN_PLAN_DAYS and MAX_PLAN_DAYS.
export const MIN_PLAN_WEEKS = 1;
export const MAX_PLAN_WEEKS = 52;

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
