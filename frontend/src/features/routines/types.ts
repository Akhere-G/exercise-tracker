import { Exercise } from "../exercises/types";

export interface RoutineItem {
  routineId: number;
  exerciseId: number;
  targetSets: number;
  targetReps: number | null;
  targetWeight: number | null;
  targetDurationSecs: number | null;
  targetDistanceMeters: number | null;
  order: number;
  restSecs: number | null;
  supersetGroup: number | null;
  exercise: Exercise;
}

export interface Routine {
  id: number;
  name: string;
  day: number;
  startTime: string | null;
  /** The plan the routine belongs to, or null for a routine in no plan. */
  planId: number | null;
  /** When it was last done; only the routine list fills it in. */
  lastCompletedAt?: string | null;
  routineItems: RoutineItem[];
}
