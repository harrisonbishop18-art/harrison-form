import type { AppData, ISODate, SessionBlock, SessionTemplate } from './types';
import { addDays, parseISODate, toISODate } from './dates';
import { ABS_BLOCK, LEGS_ROTATION, STRENGTH_ROTATION, WEEK_PLAN } from '../data/programme';

/**
 * The 10-minute slot at the end of each weight session (A/B/C) alternates: knee rehab one session, abs the next.
 * Counts the weight sessions done before `date`, plus planned ones still ahead (so the week view lines up).
 * `rehabFlip` swaps which one comes next.
 */
export function isRehabDay(data: AppData, date: ISODate = toISODate()): boolean {
  const s = data.settings;
  if (s.rehabPattern === 'daily') return true;
  const doneDates = new Set(data.workouts.filter((w) => w.status === 'done' && STRENGTH_ROTATION.includes(w.sessionId)).map((w) => w.date));
  let n = [...doneDates].filter((d) => d < date).length;
  const today = toISODate();
  for (let d = today; d < date; d = addDays(d, 1)) {
    const plan = WEEK_PLAN.find((p) => p.weekday === parseISODate(d).getDay());
    const day = data.days[d];
    const swappedAway = !!day?.swapTo && !STRENGTH_ROTATION.includes(day.swapTo);
    if (plan?.primary === 'strength' && !doneDates.has(d) && !day?.skipped?.length && !swappedAway) n++;
  }
  return (n % 2 === 0) !== !!s.rehabFlip;
}

/** Legs day: the main lift rotates each session (leg press → leg curls → lunges), by how many legs sessions came before. */
export function legsForDay(data: AppData, s: SessionTemplate, date: ISODate): SessionTemplate {
  if (s.id !== 'legs') return s;
  const before = new Set(data.workouts.filter((w) => w.sessionId === 'legs' && w.status === 'done' && w.date < date).map((w) => w.date)).size;
  const rx = LEGS_ROTATION[before % LEGS_ROTATION.length];
  const name = { leg_press: 'leg press', seated_leg_curl: 'leg curls', reverse_lunge: 'lunges' }[rx.exerciseId] ?? 'main lift';
  return { ...s, blocks: s.blocks.map((b) => (b.items.some((i) => i.rotating) ? { ...b, title: `Main lift: ${name}`, items: [rx] } : b)) };
}

export function sessionForDay(data: AppData, s0: SessionTemplate, date: ISODate): SessionTemplate {
  const s = legsForDay(data, s0, date);
  if (!s.blocks.some((b) => b.kind === 'rehab') || isRehabDay(data, date)) return s;
  const blocks: SessionBlock[] = [];
  for (const b of s.blocks) {
    if (b.kind === 'rehab') blocks.push(ABS_BLOCK);
    else if (b.kind === 'core') continue;
    else blocks.push(b);
  }
  return { ...s, blocks, focus: s.focus.replace(/ \+ knee rehab$/, ' + abs') };
}

/** No separate add-on sessions any more: knee rehab / abs only happen at the end of weight sessions. */
export function addOnForDay(_data: AppData, _s: SessionTemplate, _date: ISODate): SessionTemplate | null {
  return null;
}
