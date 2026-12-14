import type { AppData, ISODate, SessionBlock, SessionTemplate } from './types';
import { daysBetween, toISODate } from './dates';
import { ABS_BLOCK, SESSION_MAP } from '../data/programme';

/**
 * Knee rehab every second day, a 10-minute abs block on the days in between.
 * Days alternate by calendar from an anchor date (a rehab day), so missing a day doesn't shift the pattern.
 */
export function isRehabDay(data: AppData, date: ISODate = toISODate()): boolean {
  const s = data.settings;
  if (s.rehabPattern === 'daily') return true;
  const anchor = s.rehabAnchor ?? toISODate(new Date(data.createdAt));
  return Math.abs(daysBetween(anchor, date)) % 2 === 0;
}

/** The session as it should be done on that date: on abs days the knee-rehab slot becomes abs (and the short core block is dropped, since abs covers it). */
export function sessionForDay(data: AppData, s: SessionTemplate, date: ISODate): SessionTemplate {
  if (!s.blocks.some((b) => b.kind === 'rehab') || isRehabDay(data, date)) return s;
  const blocks: SessionBlock[] = [];
  for (const b of s.blocks) {
    if (b.kind === 'rehab') blocks.push(ABS_BLOCK);
    else if (b.kind === 'core') continue;
    else blocks.push(b);
  }
  return { ...s, blocks, focus: s.focus.replace(/ \+ knee rehab$/, ' + abs') };
}

/** For days whose main session has no rehab slot (bike, walk, Pilates): the 10-minute add-on to do. */
export function addOnForDay(data: AppData, s: SessionTemplate, date: ISODate): SessionTemplate | null {
  if (s.blocks.some((b) => b.kind === 'rehab')) return null;
  return SESSION_MAP[isRehabDay(data, date) ? 'knee_rehab_day' : 'abs_day'];
}
