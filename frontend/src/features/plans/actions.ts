"use server";
import { revalidatePath } from "next/cache";
import { api, handleApiError } from "@/src/lib/axios";
import { ActionResponse } from "@/src/lib/apiTypes";
import type { Routine } from "../routines/types";
import type { PlanSchema } from "./schema";
import type { Plan } from "./types";
import { addDays, planEndDate } from "./utils";

const refreshPlanPages = () => {
  revalidatePath("/routines");
  revalidatePath("/plans");
};

export const createPlan = async (
  plan: PlanSchema,
): Promise<ActionResponse<Plan>> => {
  try {
    const response = await api.post<Plan>("/plans", {
      name: plan.name,
      focus: plan.focus,
      startDate: plan.startDate,
      endDate: planEndDate(plan.startDate, plan.weeks),
      checkinFrequency: plan.checkinFrequency,
    });
    refreshPlanPages();
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan>(err);
  }
};

export const extendPlan = async (
  plan: Plan,
  extraWeeks: number,
): Promise<ActionResponse<Plan>> => {
  if (!plan.endDate) {
    return { success: false, error: "This plan has no end date to extend." };
  }
  try {
    const response = await api.patch<Plan>(`/plans/${plan.id}`, {
      endDate: addDays(plan.endDate, extraWeeks * 7),
    });
    refreshPlanPages();
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan>(err);
  }
};

export const setPlanEndDate = async (
  planId: number,
  endDate: string,
): Promise<ActionResponse<Plan>> => {
  try {
    const response = await api.patch<Plan>(`/plans/${planId}`, { endDate });
    refreshPlanPages();
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan>(err);
  }
};

export const endPlan = async (
  planId: number,
  keepRoutines: boolean,
): Promise<ActionResponse<Plan>> => {
  try {
    const response = await api.post<Plan>(`/plans/${planId}/end`, {
      keepRoutines,
    });
    refreshPlanPages();
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan>(err);
  }
};

export const startPlan = async (
  planId: number,
): Promise<ActionResponse<Plan>> => {
  try {
    const response = await api.post<Plan>(`/plans/${planId}/start`);
    refreshPlanPages();
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Plan>(err);
  }
};

export const moveRoutineToPlan = async (
  routineId: number,
  planId: number | null,
): Promise<ActionResponse<Routine>> => {
  try {
    const response = await api.patch<Routine>(`/routines/${routineId}`, {
      planId,
    });
    refreshPlanPages();
    return { success: true, data: response.data };
  } catch (err) {
    return handleApiError<Routine>(err);
  }
};
