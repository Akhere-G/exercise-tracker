import { api, handleApiError } from "@/src/lib/axios";
import { ActionResponse } from "@/src/lib/apiTypes";
import type { Plan } from "./types";

export const getCurrentPlan = async (): Promise<
  ActionResponse<Plan | null>
> => {
  try {
    const response = await api.get<Plan | null>("/plans/current");
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan | null>(err);
  }
};

export const getPlans = async (): Promise<ActionResponse<Plan[]>> => {
  try {
    const response = await api.get<Plan[]>("/plans");
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan[]>(err);
  }
};

export const getPlan = async (
  planId: number,
): Promise<ActionResponse<Plan>> => {
  try {
    const response = await api.get<Plan>(`/plans/${planId}`);
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan>(err);
  }
};
