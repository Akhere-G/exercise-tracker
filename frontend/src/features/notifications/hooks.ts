"use client";
import { useState } from "react";
import { toast } from "sonner";
import { track } from "@/src/features/analytics/utils";
import { cancelRestAlert, subscribe } from "./actions";
import { useRestAlertPreference } from "./store";
import {
  getSubscriptionEndpoint,
  isPushSupported,
  registerAndSubscribe,
} from "./utils";

const UNSUPPORTED_MESSAGE =
  "This browser can't send notifications. On iPhone, add Gains to your Home Screen first.";

/** Turns rest-timer notifications on or off for this device. */
export function useRestAlertToggle() {
  const enabled = useRestAlertPreference((state) => state.enabled);
  const setEnabled = useRestAlertPreference((state) => state.setEnabled);
  const [isPending, setIsPending] = useState(false);

  const turnOff = async () => {
    setEnabled(false);
    await cancelRestAlert();
  };

  const turnOn = async () => {
    if (!isPushSupported()) {
      toast.error(UNSUPPORTED_MESSAGE);
      return;
    }
    try {
      if (!(await getSubscriptionEndpoint())) {
        const response = await subscribe(await registerAndSubscribe());
        if (!response.success) {
          toast.error(response.error ?? "Could not turn on notifications.");
          return;
        }
        track("enable_notifications");
      }
      setEnabled(true);
      toast.success("You'll be notified when your rest ends.");
    } catch {
      toast.error("Could not turn on notifications.");
    }
  };

  const toggle = async () => {
    if (isPending) return;
    setIsPending(true);
    try {
      await (enabled ? turnOff() : turnOn());
    } finally {
      setIsPending(false);
    }
  };

  return { enabled, isPending, toggle };
}
