import type { AppData, Exercise, ISODate, KneeGate, Profile } from './types';
import { addDays, toISODate } from './dates';

/**
 * Knee safety rules (patellar tendon repair). FORM never writes or progresses a rehab protocol;
 * it only (1) keeps knee-demanding movement categories locked until you record physio clearance
 * for that category, and (2) pauses weight increases on leg-loading lifts after a knee flag.
 */
export const KNEE_GATES: { id: KneeGate; label: string; examples: string }[] = [
  { id: 'loaded_bend', label: 'Loaded knee bending (both legs)', examples: 'leg press, box squat' },
  { id: 'single_leg', label: 'Single-leg loading', examples: 'split squat, step-up' },
  { id: 'deep_flex', label: 'Deep knee bending / kneeling', examples: "child's pose, sitting back on heels" },
];

export const KNEE_FLAG_DAYS = 10;

export function kneeCleared(profile: Profile, gate: KneeGate): boolean {
  return !!profile.kneeClear?.[gate];
}

/** True when the exercise is in a knee category the user hasn't been cleared for. */
export function kneeLocked(ex: Exercise, profile: Profile): boolean {
  return !!ex.kneeGate && !kneeCleared(profile, ex.kneeGate);
}

export function gateLabel(g: KneeGate): string {
  return KNEE_GATES.find((x) => x.id === g)?.label ?? g;
}

export interface KneeFlag {
  date: ISODate;
  what: string;
}

/** Most recent knee warning in the last KNEE_FLAG_DAYS: moderate/stop knee discomfort on any lift, or rehab marked painful. */
export function recentKneeFlag(data: AppData, today: ISODate = toISODate()): KneeFlag | null {
  const since = addDays(today, -KNEE_FLAG_DAYS);
  let best: KneeFlag | null = null;
  for (const w of data.workouts) {
    if (w.date < since || w.date > today) continue;
    const hits: string[] = [];
    if (w.rehab?.feel === 'painful') hits.push('rehab felt painful');
    for (const e of w.exercises) if (e.discomfort?.area === 'knee' && e.discomfort.level >= 2) hits.push('knee discomfort during a lift');
    if (hits.length && (!best || w.date > best.date)) best = { date: w.date, what: hits[0] };
  }
  return best;
}
