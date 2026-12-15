import { fmtW, snapKg } from './units';
import { EXERCISES, EXERCISE_MAP, getExercise } from '../data/exercises';
import { SESSION_MAP } from '../data/programme';
import type { AppData, Exercise, ISODate, Prescription, SessionTemplate, WorkoutLog } from './types';
import { bestE1rm, exerciseHistory, suggest, topKg, type HistoryEntry, type Suggestion } from './progression';
import { recentKneeFlag } from './knee';
import { isDeloadWeek } from './deload';
import { daysBetween, toISODate, uid } from './dates';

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
  if (ex.tracking === 'weight_reps') {
    const ref = data.workouts.find((w) => w.id === excludeWorkoutId)?.date ?? toISODate();
    const back = afterBreak(ex, rx, history, ref, s);
    if (back) return back;
    if (!history.length) {
      const est = fromRelated(data, ex, rx, s, excludeWorkoutId);
      if (est) return est;
    }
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

/** Weeks off a lift → start lighter. Strength holds for ~3 weeks, then fades a little. */
export const BREAK_STEPS: [days: number, factor: number][] = [[42, 0.8], [21, 0.9]];

function afterBreak(ex: Exercise, rx: Prescription, history: HistoryEntry[], ref: ISODate, s: Suggestion): Suggestion | null {
  const last = history[0];
  const lastKg = last ? topKg(last.log) : undefined;
  if (!last || !lastKg) return null;
  // Lifts in a rotation come round every few weeks by design: only count time beyond that.
  const days = daysBetween(last.date, ref) - (rx.rotating ? 21 : 0);
  const hit = BREAK_STEPS.find(([d]) => days >= d);
  if (!hit) return null;
  const kg = snapKg(lastKg * hit[1], ex.increment ?? 2.5);
  if (kg >= lastKg || (s.kg !== undefined && s.kg < kg)) return null;
  const aim = Math.max(rx.repMin ?? 0, (rx.repMax ?? 0) - 2);
  return {
    kind: 'reduce',
    kg,
    targets: Array(rx.sets).fill(aim),
    headline: `Back after a break: ${fmtW(kg)}`,
    reason: `${Math.floor(daysBetween(last.date, ref) / 7)} weeks since you last did this (${fmtW(lastKg)}). Start about ${Math.round((1 - hit[1]) * 100)}% lighter — strength comes back quickly, so you'll be back up within a few sessions.`,
  };
}

const loadType = (e: Exercise) => (/dumbbell/i.test(e.equipment) ? 'db' : e.equipment.toLowerCase());

/** No history on this lift (new swap): estimate from a related lift you have done. */
function fromRelated(data: AppData, ex: Exercise, rx: Prescription, s: Suggestion, excludeWorkoutId?: string): Suggestion | null {
  const ids = new Set<string>([rx.exerciseId, ...(ex.alternatives ?? []), ...EXERCISES.filter((e) => e.alternatives?.includes(ex.id)).map((e) => e.id)]);
  ids.delete(ex.id);
  let best: { e: Exercise; h: HistoryEntry } | null = null;
  for (const id of ids) {
    const e = EXERCISE_MAP[id];
    if (!e || e.tracking !== 'weight_reps') continue;
    const h = exerciseHistory(data.workouts, id, excludeWorkoutId)[0];
    if (h && topKg(h.log) && (!best || h.date > best.h.date)) best = { e, h };
  }
  if (!best) return null;
  const top = topKg(best.h.log)!;
  const reps = Math.max(0, ...best.h.log.sets.filter((x) => x.done && x.kg === top).map((x) => x.reps ?? 0));
  const ref = `${best.e.name}: ${fmtW(top)} × ${reps}`;
  if (loadType(best.e) !== loadType(ex)) {
    return { ...s, reason: `${s.reason} For reference, your last ${ref} — different equipment loads differently, so treat the first set as a feeler.` };
  }
  const aim = Math.max(rx.repMin ?? 0, (rx.repMax ?? 0) - 2);
  const kg = snapKg((bestE1rm(best.h.log) * 0.85) / (1 + aim / 30), ex.increment ?? 2.5);
  if (!(kg > 0)) return null;
  return {
    kind: 'start',
    kg,
    targets: Array(rx.sets).fill(aim),
    headline: `Start ~${fmtW(kg)} × ${aim}`,
    reason: `Estimated from your ${ref}, a little lighter because it's a new movement. Adjust so you finish each set with about 2 good reps left.`,
  };
}
