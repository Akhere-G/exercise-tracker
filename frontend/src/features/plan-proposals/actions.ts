"use server";
import { revalidatePath } from "next/cache";
import { api, handleApiError } from "@/src/lib/axios";
import { ActionResponse } from "@/src/lib/apiTypes";
import {
  newPlanSchema,
  recommendSchema,
  type NewPlanSchema,
  type RecommendSchema,
} from "./schema";
import type { PlanProposal } from "./types";
import { recommendPath } from "./utils";

const refreshAfterApply = (planId: number) => {
  revalidatePath(recommendPath(planId));
  revalidatePath("/routines");
  revalidatePath("/plans");
};

export const createProposal = async (
  planId: number,
  data: RecommendSchema,
): Promise<ActionResponse<PlanProposal>> => {
  let request: RecommendSchema;
  try {
    request = recommendSchema.validateSync(data);
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Check your request.",
    };
  }
  try {
    const response = await api.post<PlanProposal>(
      `/plans/${planId}/proposals`,
      { request: request.request },
    );
    revalidatePath(recommendPath(planId));
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<PlanProposal>(err);
  }
};

export const applyProposal = async (
  planId: number,
  proposalId: number,
  changeIds: string[],
): Promise<ActionResponse<PlanProposal>> => {
  try {
    const response = await api.post<PlanProposal>(
      `/plans/${planId}/proposals/${proposalId}/apply`,
      { changeIds },
    );
    refreshAfterApply(planId);
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<PlanProposal>(err);
  }
};

export const discardProposal = async (
  planId: number,
  proposalId: number,
): Promise<ActionResponse<PlanProposal>> => {
  try {
    const response = await api.post<PlanProposal>(
      `/plans/${planId}/proposals/${proposalId}/discard`,
    );
    revalidatePath(recommendPath(planId));
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<PlanProposal>(err);
  }
};

/** Apply the ticked changes to a copy of the plan, as a new plan. */
export const createPlanFromProposal = async (
  planId: number,
  proposalId: number,
  changeIds: string[],
  data: NewPlanSchema,
): Promise<ActionResponse<PlanProposal>> => {
  let details: NewPlanSchema;
  try {
    details = newPlanSchema.validateSync(data);
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Check the new plan.",
    };
  }
  try {
    const response = await api.post<PlanProposal>(
      `/plans/${planId}/proposals/${proposalId}/create-plan`,
      { changeIds, ...details },
    );
    refreshAfterApply(planId);
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<PlanProposal>(err);
  }
};
