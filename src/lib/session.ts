import { EXERCISE_MAP, getExercise } from '../data/exercises';
import { SESSION_MAP } from '../data/programme';
import type { AppData, Exercise, ISODate, Prescription, SessionTemplate, WorkoutLog } from './types';
import { exerciseHistory, suggest, type Suggestion } from './progression';
import { uid } from './dates';

/** The exercise actually used for a prescribed slot (after permanent swaps). */
export function slotExercise(data: AppData, rx: Prescription): Exercise {
  const swapped = data.swaps[rx.exerciseId];
  return swapped && EXERCISE_MAP[swapped] ? EXERCISE_MAP[swapped] : getExercise(rx.exerciseId);
}

export function suggestionFor(data: AppData, ex: Exercise, rx: Prescription, excludeWorkoutId?: string): Suggestion {
  const s = suggest(ex, rx, exerciseHistory(data.workouts, ex.id, excludeWorkoutId));
  const override = data.nextKg[ex.id];
  if (override !== undefined && ex.tracking === 'weight_reps') {
    return { ...s, kind: 'reduce', kg: override, headline: `Reset to ${override} kg`, reason: 'You accepted a reset for this lift. Build back up with clean reps.' };
  }
  return s;
}

export function inProgress(data: AppData): WorkoutLog | undefined {
  return data.workouts.find((w) => w.status === 'in_progress');
}

export function workoutFor(data: AppData, date: ISODate, sessionId: string): WorkoutLog | undefined {
  return data.workouts.find((w) => w.date === date && w.sessionId === sessionId);
}

export function newWorkout(session: SessionTemplate, date: ISODate): WorkoutLog {
  return { id: uid('w'), sessionId: session.id, sessionName: session.name, date, startedAt: new Date().toISOString(), exercises: [], ticks: {}, status: 'in_progress' };
}

export function sessionById(id: string): SessionTemplate | undefined {
  return SESSION_MAP[id];
}

/** Stable key for an item within a session: block index + item index. */
export const itemKey = (b: number, i: number) => `${b}.${i}`;
