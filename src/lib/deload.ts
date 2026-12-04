import type { AppData, ISODate, SessionTemplate } from './types';
import { EXERCISE_MAP } from '../data/exercises';
import { addDays, daysBetween, toISODate, weekStart } from './dates';

/**
 * Deload weeks: every 6–8 weeks of steady training (or sooner if several lifts stall or every
 * session feels maximal) FORM suggests one lighter week. Same sessions, same weights, roughly
 * 40% fewer working sets on weighted lifts and no weight increases. A deload week still counts
 * towards your streak.
 */
export const DELOAD_AFTER_WEEKS = 6;
export const DELOAD_EARLY_WEEKS = 4;

export function isDeloadWeek(data: AppData, date: ISODate = toISODate()): boolean {
  return (data.deloadWeeks ?? []).includes(weekStart(date));
}

/** Working sets during a deload: ~60% of normal, at least 2. */
export function deloadSets(sets: number): number {
  return Math.max(2, Math.round(sets * 0.6));
}

/** The session with working sets cut on weighted main lifts and accessories. */
export function deloadSession(s: SessionTemplate): SessionTemplate {
  return {
    ...s,
    blocks: s.blocks.map((b) =>
      b.kind === 'main' || b.kind === 'accessory'
        ? { ...b, items: b.items.map((rx) => (EXERCISE_MAP[rx.exerciseId]?.tracking === 'weight_reps' ? { ...rx, sets: deloadSets(rx.sets) } : rx)) }
        : b,
    ),
  };
}

/** Consecutive training weeks (≥2 strength sessions) since the last deload, counting back from last week. */
export function weeksSinceDeload(data: AppData, today: ISODate = toISODate()): number {
  const lastDeload = [...(data.deloadWeeks ?? [])].sort().pop();
  const strengthDates = data.workouts.filter((w) => w.status === 'done' && w.sessionId.startsWith('strength')).map((w) => w.date);
  let wk = addDays(weekStart(today), -7);
  let n = 0;
  for (let i = 0; i < 26; i++) {
    if (lastDeload && wk <= lastDeload) break;
    const end = addDays(wk, 6);
    const count = strengthDates.filter((d) => d >= wk && d <= end).length;
    if (count < 2) break;
    n++;
    wk = addDays(wk, -7);
  }
  return n;
}

/** Which week a newly accepted deload should apply to: this week if no strength done yet, else next. */
export function deloadTargetWeek(data: AppData, today: ISODate = toISODate()): ISODate {
  const ws = weekStart(today);
  const doneThisWeek = data.workouts.some((w) => w.status === 'done' && w.sessionId.startsWith('strength') && w.date >= ws && daysBetween(ws, w.date) < 7);
  return doneThisWeek ? addDays(ws, 7) : ws;
}
