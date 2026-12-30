import * as yup from "yup";
import {
  MAX_PLAN_DAYS,
  MAX_PLAN_WEEKS,
  MIN_PLAN_DAYS,
  MIN_PLAN_WEEKS,
} from "../plans/schema";
import { addDays } from "../plans/utils";

// Matches the backend's MIN_REQUEST_LENGTH and MAX_REQUEST_LENGTH.
export const MIN_REQUEST_LENGTH = 10;
export const MAX_REQUEST_LENGTH = 1000;

export const recommendSchema = yup.object({
  request: yup
    .string()
    .trim()
    .required("Tell your coach what you would like to change")
    .min(MIN_REQUEST_LENGTH, `Write at least ${MIN_REQUEST_LENGTH} characters`)
    .max(MAX_REQUEST_LENGTH, `Keep it under ${MAX_REQUEST_LENGTH} characters`),
});

export type RecommendSchema = yup.InferType<typeof recommendSchema>;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Matches the backend's limit on a plan's name.
const MAX_PLAN_NAME_LENGTH = 255;

/** Whether the end is at least `days` after a valid start date. */
const endIsAtLeast = (startDate: unknown, endDate: string, days: number) =>
  typeof startDate !== "string" ||
  !ISO_DATE.test(startDate) ||
  endDate >= addDays(startDate, days);

const endIsAtMost = (startDate: unknown, endDate: string, days: number) =>
  typeof startDate !== "string" ||
  !ISO_DATE.test(startDate) ||
  endDate <= addDays(startDate, days);

export const newPlanSchema = yup.object({
  name: yup
    .string()
    .trim()
    .required("Give the plan a name")
    .max(
      MAX_PLAN_NAME_LENGTH,
      `Keep it under ${MAX_PLAN_NAME_LENGTH} characters`,
    ),
  startDate: yup
    .string()
    .required("Choose a start date")
    .matches(ISO_DATE, "Choose a start date"),
  endDate: yup
    .string()
    .required("Choose an end date")
    .matches(ISO_DATE, "Choose an end date")
    .test(
      "at-least-min-length",
      `End at least ${MIN_PLAN_WEEKS} week after the start`,
      (endDate, context) =>
        endIsAtLeast(context.parent.startDate, endDate, MIN_PLAN_DAYS),
    )
    .test(
      "at-most-max-length",
      `End at most ${MAX_PLAN_WEEKS} weeks after the start`,
      (endDate, context) =>
        endIsAtMost(context.parent.startDate, endDate, MAX_PLAN_DAYS),
    ),
});

export type NewPlanSchema = yup.InferType<typeof newPlanSchema>;
