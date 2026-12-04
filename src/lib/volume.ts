import { EXERCISE_MAP } from '../data/exercises';
import type { AppData, ISODate } from './types';
import { addDays, toISODate } from './dates';
import { doneSets } from './progression';

/**
 * Weekly hard sets per muscle group, counted fractionally: the first muscle an exercise lists
 * counts as 1 set, others as ½ (e.g. a row is 1 set of back, ½ set of biceps).
 * Evidence for hypertrophy: ~10–20 weekly sets per muscle is a sensible range for most lifters.
 */
export const SET_BAND = { min: 10, max: 20 } as const;

const GROUPS: Record<string, string> = {
  Chest: 'Chest', 'Upper chest': 'Chest',
  Lats: 'Back', 'Mid back': 'Back', 'Upper back': 'Back', 'Mid traps': 'Back', Rhomboids: 'Back',
  'Side delts': 'Shoulders', 'Rear delts': 'Shoulders', 'Front delts': 'Shoulders',
  Biceps: 'Biceps', Triceps: 'Triceps',
  Glutes: 'Glutes', Hamstrings: 'Hamstrings', Quads: 'Quads',
};
export const MUSCLE_ORDER = ['Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Glutes', 'Hamstrings', 'Quads'];

export function weeklySets(data: AppData, today: ISODate = toISODate(), days = 7): Record<string, number> {
  const since = addDays(today, -(days - 1));
  const out: Record<string, number> = Object.fromEntries(MUSCLE_ORDER.map((m) => [m, 0]));
  for (const w of data.workouts) {
    if (w.date < since || w.date > today) continue;
    for (const log of w.exercises) {
      const ex = EXERCISE_MAP[log.exerciseId];
      if (!ex || (ex.tracking !== 'weight_reps' && ex.tracking !== 'reps')) continue;
      const n = doneSets(log).length;
      if (!n) continue;
      const share: Record<string, number> = {};
      ex.muscles.forEach((m, i) => {
        const g = GROUPS[m];
        if (g) share[g] = Math.max(share[g] ?? 0, i === 0 ? 1 : 0.5);
      });
      for (const [g, f] of Object.entries(share)) out[g] += n * f;
    }
  }
  for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 2) / 2;
  return out;
}
