"use client";
import { Button } from "@/src/components/ui/button";
import { useTimer } from "@/src/features/timer/store";
import { useRestAlertToggle } from "@/src/features/notifications/hooks";
import { Bell, BellOff, Pause, Play, RefreshCcw } from "lucide-react";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

/** Past this many seconds overdue, the page was away and a chime would be stale. */
const STALE_ALERT_SECS = 5;

export default function RestTimeTracker() {
  const {
    currentTime,
    isRunning,
    endsAt,
    start,
    pause,
    play,
    setTime,
    restTime,
  } = useTimer();
  const alertedFor = useRef<number | null>(null);
  const notify = useRestAlertToggle();

  const mins =
    currentTime < 0
      ? "-" + Math.abs(Math.ceil(currentTime / 60))
      : Math.floor(currentTime / 60);
  const secs = Math.abs(currentTime % 60)
    .toString()
    .padStart(2, "0");

  const Icon = isRunning ? Pause : Play;
  const NotifyIcon = notify.enabled ? Bell : BellOff;

  function playSound() {
    const audio = new Audio("/alert.wav");
    audio.play();
  }
  useEffect(() => {
    // Ticks can skip exactly zero in a throttled tab, so test for "at or past".
    if (!isRunning || endsAt === null || currentTime > 0) return;
    if (alertedFor.current === endsAt) return;
    alertedFor.current = endsAt;

    toast("Rest complete!");
    if (currentTime >= -STALE_ALERT_SECS) playSound();
  }, [currentTime, isRunning, endsAt]);

  return (
    <div className="relative bottom-0 flex flex-col">
      <div className="flex justify-end px-2 pt-2 pb-1">
        <Button
          variant="ghost"
          size="xs"
          onClick={notify.toggle}
          disabled={notify.isPending}
          aria-pressed={notify.enabled}
        >
          <NotifyIcon />
          {notify.enabled
            ? "Notifying when rest ends"
            : "Notify me when rest ends"}
        </Button>
      </div>
      <progress className="progress-bar" value={currentTime} max={restTime}>
        {currentTime / restTime}%
      </progress>
      <div className="flex gap-4 items-center justify-between p-2 bg-secondary ">
        <p
          role="timer"
          aria-label="Rest time remaining"
          className="flex-1 text-center text-2xl font-semibold tabular-nums"
        >
          {mins}:{secs}
        </p>
        <Button variant="outline" onClick={() => setTime(currentTime - 15)}>
          - 15
        </Button>
        <Button
          variant="outline"
          aria-label={isRunning ? "Pause rest timer" : "Start rest timer"}
          onClick={() => (isRunning ? pause() : play())}
        >
          <Icon />
        </Button>
        <Button variant="outline" onClick={() => setTime(currentTime + 15)}>
          + 15
        </Button>
        <Button
          variant="outline"
          aria-label="Restart rest timer"
          onClick={() => start()}
        >
          <RefreshCcw />
        </Button>
      </div>
    </div>
  );
}
