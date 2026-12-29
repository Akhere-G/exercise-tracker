import * as yup from "yup";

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
