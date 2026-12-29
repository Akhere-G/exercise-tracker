"use client";

import { useSyncExternalStore } from "react";
import { formatSchedule } from "../format";
import type { RoutineSchedule } from "../types";

const subscribe = () => () => {};

/**
 * A routine's schedule on the user's clock. The server cannot know the user's
 * time zone, so it renders nothing and the browser fills it in, as
 * RoutineSchedule does.
 */
export default function LocalSchedule({
  schedule,
}: {
  schedule: RoutineSchedule;
}) {
  const text = useSyncExternalStore(
    subscribe,
    () => formatSchedule(schedule),
    () => "",
  );
  return <>{text}</>;
}
