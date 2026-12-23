import { create } from "zustand";

const DEFAULT_REST_TIME = 180;
const TICK_MS = 1000;

export interface TimerState {
  /** Seconds left. Negative once the rest is over and the timer runs on. */
  currentTime: number;
  restTime: number;
  isRunning: boolean;
  /**
   * When the rest ends, in epoch ms. Set only while running. The countdown is
   * worked out from this, so a tab that was frozen in the background catches
   * up instead of falling behind.
   */
  endsAt: number | null;
  timerInterval: NodeJS.Timeout | null;
  /** Starts a countdown, optionally changing the rest duration first. */
  start: (restSecs?: number) => void;
  pause: () => void;
  play: () => void;
  clear: () => void;
  setTime: (time: number) => void;
  /** Recomputes the time left from the clock. */
  sync: () => void;
}

const secondsUntil = (endsAt: number) =>
  Math.ceil((endsAt - Date.now()) / TICK_MS);

export const useTimer = create<TimerState>((set, get) => {
  const startInterval = () => {
    const currentInterval = get().timerInterval;
    if (currentInterval) clearInterval(currentInterval);
    return setInterval(() => get().sync(), TICK_MS);
  };

  return {
    currentTime: 0,
    restTime: DEFAULT_REST_TIME,
    isRunning: false,
    endsAt: null,
    timerInterval: null,

    start: (restSecs) => {
      const interval = startInterval();
      const restTime = typeof restSecs === "number" ? restSecs : get().restTime;
      set({
        isRunning: true,
        restTime,
        currentTime: restTime,
        endsAt: Date.now() + restTime * TICK_MS,
        timerInterval: interval,
      });
    },

    play: () => {
      const interval = startInterval();
      set((state) => ({
        isRunning: true,
        endsAt: Date.now() + state.currentTime * TICK_MS,
        timerInterval: interval,
      }));
    },

    pause: () => {
      const { timerInterval, endsAt } = get();
      if (timerInterval) clearInterval(timerInterval);
      set({
        isRunning: false,
        timerInterval: null,
        endsAt: null,
        ...(endsAt !== null ? { currentTime: secondsUntil(endsAt) } : {}),
      });
    },

    clear: () => {
      const { timerInterval } = get();
      if (timerInterval) clearInterval(timerInterval);
      set({
        isRunning: false,
        timerInterval: null,
        endsAt: null,
        currentTime: 0,
      });
    },

    setTime: (time: number) =>
      set((state) => ({
        currentTime: time,
        endsAt: state.isRunning ? Date.now() + time * TICK_MS : null,
      })),

    sync: () => {
      const { endsAt } = get();
      if (endsAt === null) return;
      set({ currentTime: secondsUntil(endsAt) });
    },
  };
});

// Browsers throttle or freeze timers in a hidden tab; catch up on return.
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") useTimer.getState().sync();
  });
}
