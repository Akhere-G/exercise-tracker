import { api, handleApiError } from "@/src/lib/axios";
import { ActionResponse } from "@/src/lib/apiTypes";
import type { PlanProposal } from "./types";

/** Every recommendation for a plan, newest first. */
export const getProposals = async (
  planId: number,
): Promise<ActionResponse<PlanProposal[]>> => {
  try {
    const response = await api.get<PlanProposal[]>(
      `/plans/${planId}/proposals`,
    );
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<PlanProposal[]>(err);
  }
};

export const getProposal = async (
  planId: number,
  proposalId: number,
): Promise<ActionResponse<PlanProposal>> => {
  try {
    const response = await api.get<PlanProposal>(
      `/plans/${planId}/proposals/${proposalId}`,
    );
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<PlanProposal>(err);
  }
};
