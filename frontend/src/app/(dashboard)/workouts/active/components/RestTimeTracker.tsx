"use client";
import { Button } from "@/src/components/ui/button";
import { useTimer } from "@/src/features/timer/store";
import { Pause, Play, RefreshCcw } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";

export default function RestTimeTracker() {
  const { currentTime, isRunning, start, pause, play, setTime, restTime } =
    useTimer();

  const mins =
    currentTime < 0
      ? "-" + Math.abs(Math.ceil(currentTime / 60))
      : Math.floor(currentTime / 60);
  const secs = Math.abs(currentTime % 60)
    .toString()
    .padStart(2, "0");

  const Icon = isRunning ? Pause : Play;

  function playSound() {
    const audio = new Audio("/alert.wav");
    audio.play();
  }
  useEffect(() => {
    if (currentTime === 0 && isRunning) {
      toast("Rest complete!");
      playSound();
    }
  }, [currentTime, isRunning]);

  return (
    <div className="relative bottom-0 pt-4 flex flex-col">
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
