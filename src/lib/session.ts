import { fmtW } from './units';
import { EXERCISE_MAP, getExercise } from '../data/exercises';
import { SESSION_MAP } from '../data/programme';
import type { AppData, Exercise, ISODate, Prescription, SessionTemplate, WorkoutLog } from './types';
import { exerciseHistory, suggest, topKg, type Suggestion } from './progression';
import { recentKneeFlag } from './knee';
import { isDeloadWeek } from './deload';
import { uid } from './dates';

/** The exercise actually used for a prescribed slot (after permanent swaps). */
export function slotExercise(data: AppData, rx: Prescription): Exercise {
  const swapped = data.swaps[rx.exerciseId];
  return swapped && EXERCISE_MAP[swapped] ? EXERCISE_MAP[swapped] : getExercise(rx.exerciseId);
}

export function suggestionFor(data: AppData, ex: Exercise, rx: Prescription, excludeWorkoutId?: string): Suggestion {
  const history = exerciseHistory(data.workouts, ex.id, excludeWorkoutId);
  const s = suggest(ex, rx, history);
  const override = data.nextKg[ex.id];
  if (override !== undefined && ex.tracking === 'weight_reps') {
    return { ...s, kind: 'reduce', kg: override, headline: `Reset to ${fmtW(override)}`, reason: 'You accepted a reset for this lift. Build back up with clean reps.' };
  }
  // Deload week: hold the weight, no increases.
  if (ex.tracking === 'weight_reps' && (s.kind === 'increase' || s.kind === 'build') && isDeloadWeek(data)) {
    const lastKg = history[0] ? topKg(history[0].log) : undefined;
    if (lastKg !== undefined) return { ...s, kind: 'repeat', kg: lastKg, headline: `Lighter week: ${fmtW(lastKg)}`, reason: 'Deload week — fewer sets at your usual weight, stop 3–4 reps short of failure. You come back fresher next week.' };
  }
  // A recent knee flag pauses any weight increase on leg-loading lifts.
  if (ex.kneeLoad && s.kind === 'increase') {
    const flag = recentKneeFlag(data);
    const lastKg = history[0] ? topKg(history[0].log) : undefined;
    if (flag && lastKg !== undefined) {
      return { ...s, kind: 'caution', kg: lastKg, headline: `Stay at ${fmtW(lastKg)}`, reason: `Knee flagged on ${flag.date} (${flag.what}). Weight increases on leg lifts are paused for ${10} days. If it keeps happening, check with your physio.` };
    }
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
