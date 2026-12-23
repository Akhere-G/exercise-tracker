"use client";
import { useEffect, useRef } from "react";
import { useTimer } from "@/src/features/timer/store";
import { cancelRestAlert, scheduleRestAlert } from "../actions";
import { useRestAlertPreference } from "../store";
import { getSubscriptionEndpoint } from "../utils";

/** Wait for a burst of +15 / -15 presses to settle before telling the server. */
const DEBOUNCE_MS = 600;
/** The longest rest the server accepts, in seconds. */
const MAX_REST_SECS = 3600;
const MS_PER_SEC = 1000;

/**
 * Keeps the server's pending rest alert in line with the running timer. It
 * renders nothing. Mounted once in the dashboard layout so it keeps working
 * when the user leaves the workout page with a rest still running.
 */
export default function RestAlertSync() {
  const enabled = useRestAlertPreference((state) => state.enabled);
  const endsAt = useTimer((state) => state.endsAt);
  const isQueued = useRef(false);

  const cancelQueued = () => {
    if (!isQueued.current) return;
    isQueued.current = false;
    void cancelRestAlert();
  };

  // Queue, replace or cancel as the end time changes.
  useEffect(() => {
    if (!enabled) return;
    const remainingMs = endsAt === null ? 0 : endsAt - Date.now();
    if (endsAt === null || remainingMs <= 0) {
      cancelQueued();
      return;
    }

    const timeout = setTimeout(async () => {
      const remainingSecs = Math.ceil((endsAt - Date.now()) / MS_PER_SEC);
      const { restTime } = useTimer.getState();
      if (remainingSecs <= 0 || remainingSecs > MAX_REST_SECS) return;

      const endpoint = await getSubscriptionEndpoint();
      if (!endpoint) return;
      isQueued.current = true;
      await scheduleRestAlert(
        endpoint,
        remainingSecs,
        Math.min(Math.max(restTime, 1), MAX_REST_SECS),
      );
    }, DEBOUNCE_MS);

    return () => clearTimeout(timeout);
  }, [enabled, endsAt]);

  // A rest that ends while the app is on screen is announced by the app itself,
  // so the push is not needed.
  useEffect(() => {
    if (!enabled || endsAt === null) return;
    const remainingMs = endsAt - Date.now();
    if (remainingMs <= 0) return;

    const timeout = setTimeout(() => {
      if (document.visibilityState === "visible") cancelQueued();
    }, remainingMs);
    return () => clearTimeout(timeout);
  }, [enabled, endsAt]);

  return null;
}
