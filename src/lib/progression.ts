import { fmtStep, fmtW, snapKg } from './units';
import type { Exercise, ExerciseLog, Prescription, SetLog, WorkoutLog, ISODate } from './types';

/*
 Progressive overload — "double progression", deterministic and testable.

 1. Work inside the prescribed rep range at a fixed weight.
 2. Add reps session to session (aim: +1 rep on sets below the top of the range).
 3. When EVERY prescribed set reaches the top of the range (and the last set
    wasn't an all-out grind), increase the weight by the smallest sensible step.
 4. If reps fall below the bottom of the range two sessions running at the same
    weight, drop the weight one step.
 5. Any reported shoulder/knee discomfort blocks increases for that exercise.
*/

export interface HistoryEntry {
  date: ISODate;
  workoutId: string;
  log: ExerciseLog;
}

export type SuggestionKind = 'start' | 'increase' | 'build' | 'repeat' | 'reduce' | 'caution';

export interface Suggestion {
  kind: SuggestionKind;
  kg?: number;
  /** Target reps (or seconds) per set. */
  targets: number[];
  headline: string;
  reason: string;
}

export function doneSets(log: ExerciseLog): SetLog[] {
  return log.sets.filter((s) => s.done && ((s.reps ?? 0) > 0 || (s.seconds ?? 0) > 0));
}

export function exerciseHistory(workouts: WorkoutLog[], exerciseId: string, excludeWorkoutId?: string): HistoryEntry[] {
  const out: HistoryEntry[] = [];
  for (const w of workouts) {
    if (w.id === excludeWorkoutId || w.status !== 'done') continue;
    for (const log of w.exercises) {
      if (log.exerciseId === exerciseId && !log.skipped && doneSets(log).length > 0) {
        out.push({ date: w.date, workoutId: w.id, log });
      }
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function topKg(log: ExerciseLog): number | undefined {
  const kgs = doneSets(log).map((s) => s.kg).filter((k): k is number => typeof k === 'number' && k > 0);
  return kgs.length ? Math.max(...kgs) : undefined;
}

export function roundTo(kg: number, step: number): number {
  const r = Math.round(kg / step) * step;
  return Math.round(r * 100) / 100;
}

function setsAt(log: ExerciseLog, kg: number | undefined): SetLog[] {
  return doneSets(log).filter((s) => (kg === undefined ? true : (s.kg ?? 0) === kg));
}

export function describeSets(log: ExerciseLog, tracking: Exercise['tracking']): string {
  const sets = doneSets(log);
  if (!sets.length) return '—';
  if (tracking === 'time') return sets.map((s) => `${s.seconds ?? 0}s`).join(', ');
  if (tracking === 'reps' && !sets.some((s) => s.kg)) return sets.map((s) => s.reps).join(', ') + ' reps';
  // Group consecutive sets at the same weight: "40 kg × 10, 9, 8"
  const groups: { kg?: number; reps: number[] }[] = [];
  for (const s of sets) {
    const g = groups[groups.length - 1];
    if (g && g.kg === s.kg) g.reps.push(s.reps ?? 0);
    else groups.push({ kg: s.kg, reps: [s.reps ?? 0] });
  }
  return groups.map((g) => `${fmtW(g.kg)} × ${g.reps.join(', ')}`).join(' · ');
}

export function suggest(ex: Exercise, rx: Prescription, history: HistoryEntry[]): Suggestion {
  const repMin = rx.repMin ?? 0;
  const repMax = rx.repMax ?? repMin;
  const sets = rx.sets;
  const step = ex.increment ?? 2.5;

  // Timed holds: build time gradually.
  if (ex.tracking === 'time' || (rx.seconds && !rx.repMin)) {
    const target = rx.seconds ?? 30;
    const last = history[0];
    if (!last) return { kind: 'start', targets: Array(sets).fill(target), headline: `${target}s holds`, reason: 'Hold with good form. Shorten if needed.' };
    const best = Math.max(...doneSets(last.log).map((s) => s.seconds ?? 0));
    const next = best >= target ? Math.min(best + 5, target * 2) : target;
    return {
      kind: best >= target ? 'build' : 'repeat',
      targets: Array(sets).fill(next),
      headline: `${next}s holds`,
      reason: best >= target ? `You held ${best}s last time — add 5 seconds.` : `Aim for the full ${target}s.`,
    };
  }

  if (ex.tracking === 'done') return { kind: 'start', targets: [], headline: '', reason: '' };

  const last = history[0];
  if (!last) {
    if (ex.tracking === 'reps') {
      return { kind: 'start', targets: Array(sets).fill(repMax), headline: `${sets} × ${repMax}`, reason: 'Controlled reps with good form.' };
    }
    const kg = rx.startKg ? snapKg(rx.startKg, step) : undefined;
    const aim = Math.max(repMin, repMax - 2);
    return {
      kind: 'start',
      kg,
      targets: Array(sets).fill(aim),
      headline: kg ? `Start ~${fmtW(kg)} × ${aim}` : `Find a weight for ${aim} reps`,
      reason: kg
        ? `First time: start around ${fmtW(kg)}${ex.loadNote ? ` (${ex.loadNote})` : ''}. Adjust so you finish each set with about 2 good reps left.`
        : 'First time: pick a weight you could lift for 2 more reps than the target.',
    };
  }

  const lastKg = topKg(last.log);
  const working = setsAt(last.log, lastKg);
  const reps = working.map((s) => s.reps ?? 0);
  const discomfort = last.log.discomfort;

  // Bodyweight / band exercises (no load logged): progress reps only.
  if (ex.tracking === 'reps' || lastKg === undefined) {
    const allTop = reps.length >= sets && reps.every((r) => r >= repMax);
    if (allTop && ex.tracking === 'weight_reps') {
      return { kind: 'build', targets: Array(sets).fill(repMax), headline: `${sets} × ${repMax}`, reason: 'Consider adding a little load.' };
    }
    return {
      kind: allTop ? 'repeat' : 'build',
      targets: Array(sets).fill(repMax),
      headline: `${sets} × ${repMax}${rx.perSide ? ' each side' : ''}`,
      reason: allTop ? 'Solid. Keep the quality high — slow the tempo if it feels easy.' : `Work up to ${repMax} reps on every set.`,
    };
  }

  // Discomfort overrides progression.
  if (discomfort) {
    const reduce = discomfort.level >= 2;
    const kg = reduce ? Math.max(0, snapKg(lastKg * 0.85, step)) : lastKg;
    return {
      kind: 'caution',
      kg,
      targets: Array(sets).fill(repMin),
      headline: reduce ? `Reduce to ${fmtW(kg)}` : `Stay at ${fmtW(kg)}`,
      reason: reduce
        ? `You reported ${discomfort.area} discomfort last time. Go lighter, shorten the range, or use the swap button for an alternative. Stop if it hurts.`
        : `You noted mild ${discomfort.area} discomfort last time — no weight increase. Only progress if it stays comfortable.`,
    };
  }

  const allTop = reps.length >= sets && reps.slice(0, sets).every((r) => r >= repMax);
  const belowMin = reps.length < sets || reps.some((r) => r < repMin);

  if (allTop) {
    const grind = last.log.effort === 'max';
    if (grind) {
      const prev = history[1];
      const prevTop = prev && topKg(prev.log) === lastKg && setsAt(prev.log, lastKg).length >= sets && setsAt(prev.log, lastKg).every((s) => (s.reps ?? 0) >= repMax);
      if (!prevTop) {
        return {
          kind: 'repeat',
          kg: lastKg,
          targets: Array(sets).fill(repMax),
          headline: `Repeat ${fmtW(lastKg)} × ${repMax}`,
          reason: `You hit ${repMax} on every set but rated it all-out. Repeat it once with a rep or two in reserve, then increase.`,
        };
      }
    }
    const kg = snapKg(lastKg + step, step);
    return {
      kind: 'increase',
      kg,
      targets: Array(sets).fill(repMin),
      headline: `Increase to ${fmtW(kg)}`,
      reason: `You hit ${repMax} reps on every set at ${fmtW(lastKg)}. Move up ${fmtStep(step)} and aim for ${repMin}–${repMax} reps.`,
    };
  }

  if (belowMin) {
    const prev = history[1];
    const prevAlsoBelow =
      prev && topKg(prev.log) === lastKg && (setsAt(prev.log, lastKg).length < sets || setsAt(prev.log, lastKg).some((s) => (s.reps ?? 0) < repMin));
    if (prevAlsoBelow) {
      const kg = Math.max(step, snapKg(lastKg - step, step));
      return {
        kind: 'reduce',
        kg,
        targets: Array(sets).fill(repMin + 1),
        headline: `Drop to ${fmtW(kg)}`,
        reason: `Two sessions below ${repMin} reps at ${fmtW(lastKg)}. A small step down lets you build back up with good form.`,
      };
    }
    return {
      kind: 'repeat',
      kg: lastKg,
      targets: Array(sets).fill(repMin),
      headline: `Stay at ${fmtW(lastKg)}`,
      reason: `Aim for at least ${repMin} reps on every set before progressing.`,
    };
  }

  // Inside the range: add a rep where possible.
  const targets = Array.from({ length: sets }, (_, i) => Math.min(repMax, (reps[i] ?? reps[reps.length - 1] ?? repMin) + 1));
  return {
    kind: 'build',
    kg: lastKg,
    targets,
    headline: `${fmtW(lastKg)} × ${targets.join(', ')}`,
    reason: `Same weight, beat last time by a rep where you can. When every set reaches ${repMax}, the weight goes up.`,
  };
}

/** Estimated one-rep max (Epley). Used only for trend charts. */
export function e1rm(kg: number, reps: number): number {
  if (!kg || !reps) return 0;
  return reps === 1 ? kg : Math.round(kg * (1 + reps / 30) * 10) / 10;
}

export function bestE1rm(log: ExerciseLog): number {
  return Math.max(0, ...doneSets(log).map((s) => e1rm(s.kg ?? 0, s.reps ?? 0)));
}

export function volume(log: ExerciseLog): number {
  return doneSets(log).reduce((t, s) => t + (s.kg ?? 0) * (s.reps ?? 0), 0);
}

/** True when the last `n` sessions show no improvement in load or reps. */
export function isStalled(history: HistoryEntry[], n = 3): boolean {
  if (history.length < n) return false;
  const recent = history.slice(0, n);
  const kgs = recent.map((h) => topKg(h.log) ?? 0);
  if (new Set(kgs).size !== 1) return false;
  const totals = recent.map((h) => doneSets(h.log).reduce((t, s) => t + (s.reps ?? 0), 0));
  // newest first: stalled if newest is not better than the oldest of the window
  return totals[0] <= totals[totals.length - 1];
}

export interface PR {
  exerciseId: string;
  kg: number;
  reps: number;
  date: ISODate;
}

/** Personal records achieved in `log` compared to all earlier history. */
export function newPRs(log: ExerciseLog, date: ISODate, earlier: HistoryEntry[]): PR[] {
  const prevBest = Math.max(0, ...earlier.map((h) => bestE1rm(h.log)));
  const prevTop = Math.max(0, ...earlier.map((h) => topKg(h.log) ?? 0));
  const best = doneSets(log).reduce<SetLog | undefined>((b, s) => (!b || e1rm(s.kg ?? 0, s.reps ?? 0) > e1rm(b.kg ?? 0, b.reps ?? 0) ? s : b), undefined);
  if (!best || !best.kg || earlier.length === 0) return [];
  const isPR = e1rm(best.kg, best.reps ?? 0) > prevBest || best.kg > prevTop;
  return isPR ? [{ exerciseId: log.exerciseId, kg: best.kg, reps: best.reps ?? 0, date }] : [];
}
