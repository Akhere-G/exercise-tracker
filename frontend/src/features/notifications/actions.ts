"use server";
import { api, handleApiError } from "@/src/lib/axios";
import { ActionResponse } from "@/src/lib/apiTypes";
import { NotificationCreate } from "./types";

export async function subscribe(
  sub: NotificationCreate,
): Promise<ActionResponse<null>> {
  try {
    await api.post("/notifications/subscribe", sub);
    return { success: true, data: null };
  } catch (err) {
    return handleApiError(err);
  }
}

/** Tells the server when this device's rest ends so it can push if the app is away. */
export async function scheduleRestAlert(
  endpoint: string,
  remainingSecs: number,
  restSecs: number,
): Promise<ActionResponse<{ scheduled: boolean }>> {
  try {
    const { data } = await api.put<{ scheduled: boolean }>(
      "/notifications/rest-alert",
      { endpoint, remainingSecs, restSecs },
    );
    return { success: true, data };
  } catch (err) {
    return handleApiError(err);
  }
}

export async function cancelRestAlert(): Promise<ActionResponse<null>> {
  try {
    await api.delete("/notifications/rest-alert");
    return { success: true, data: null };
  } catch (err) {
    return handleApiError(err);
  }
}
