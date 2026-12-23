import { create } from "zustand";
import { persist } from "zustand/middleware";

interface RestAlertPreference {
  /** Whether this device wants a push when a rest timer ends. */
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

export const useRestAlertPreference = create<RestAlertPreference>()(
  persist(
    (set) => ({
      enabled: false,
      setEnabled: (enabled) => set({ enabled }),
    }),
    { name: "rest-alert-preference" },
  ),
);
