import type { ActivityLog, ActivityType, AppData, ISODate } from './types';
import { toISODate, uid } from './dates';

/**
 * Apple Health → FORM, without a native app. A web app can't read HealthKit, so an iOS Shortcut
 * reads your weight and Apple Watch workouts and copies them as text; FORM reads the clipboard
 * when you tap "Import from Health". Nothing passes through a server.
 *
 * Accepted lines (separators: spaces, commas, tabs, semicolons or |):
 *   W <date> <kg>                          e.g.  W 2026-12-01 80.4
 *   A <date> <type> <minutes> [km]         e.g.  A 2026-12-01 Walking 42 3.1
 * Dates may be ISO (2026-12-01, 2026-12-01T07:12:00Z), UK (01/12/2026) or "1 Dec 2026".
 * Weights in lb or st are converted. Anything else is ignored.
 */
export interface HealthImport {
  weighIns: { date: ISODate; kg: number }[];
  activities: { date: ISODate; type: ActivityType; minutes: number; distanceKm?: number; label: string }[];
  ignored: number;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

export function parseDate(s: string): { date: ISODate; rest: string } | null {
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?/);
  if (m) return { date: `${m[1]}-${m[2]}-${m[3]}`, rest: s.replace(m[0], ' ') };
  m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b(?:,?\s*(?:at\s*)?\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)?/i);
  if (m) return { date: `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`, rest: s.replace(m[0], ' ') };
  m = s.match(/\b(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})\b(?:,?\s*(?:at\s*)?\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)?/i);
  if (m && MONTHS.includes(m[2].toLowerCase())) return { date: `${m[3]}-${pad(MONTHS.indexOf(m[2].toLowerCase()) + 1)}-${pad(+m[1])}`, rest: s.replace(m[0], ' ') };
  return null;
}

function activityType(label: string): ActivityType {
  const l = label.toLowerCase();
  if (/run|jog/.test(l)) return 'run';
  if (/walk|hik/.test(l)) return 'walk';
  if (/cycl|bike|spin/.test(l)) return 'bike';
  if (/ellip|cross/.test(l)) return 'cross_trainer';
  if (/swim/.test(l)) return 'swim';
  if (/pilates/.test(l)) return 'pilates';
  if (/yoga|stretch|flex|cooldown/.test(l)) return 'stretch';
  return 'other';
}

/** Weights without a unit are read in `defaultUnit` (your setting), since Shortcuts often outputs the bare number. */
export function parseHealthText(text: string, defaultUnit: 'kg' | 'lb' = 'kg'): HealthImport {
  const out: HealthImport = { weighIns: [], activities: [], ignored: 0 };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const kind = line.match(/^([WA])[\s,;|\t]/i)?.[1].toUpperCase();
    const d = parseDate(line.slice(2));
    if (!kind || !d) { out.ignored++; continue; }
    const rest = d.rest.replace(/[,;|\t]/g, ' ').trim();
    if (kind === 'W') {
      const m = rest.match(/(\d+(?:\.\d+)?)\s*(kg|lb|lbs|st)?/i);
      if (!m) { out.ignored++; continue; }
      let kg = parseFloat(m[1]);
      const unit = (m[2] ?? defaultUnit).toLowerCase();
      if (unit.startsWith('lb')) kg *= 0.453592;
      else if (unit === 'st') kg *= 6.35029;
      if (kg < 30 || kg > 250) { out.ignored++; continue; }
      out.weighIns.push({ date: d.date, kg: Math.round(kg * 10) / 10 });
    } else {
      // Durations like 0:42:10 or 42:10 → minutes; bare seconds (e.g. 2520) → minutes.
      const rest2 = rest.replace(/\b(?:(\d+):)?(\d{1,2}):(\d{2})\b/, (_, h, m, s) => String(Math.round((+(h ?? 0)) * 60 + +m + +s / 60)));
      const nums = [...rest2.matchAll(/(\d+(?:\.\d+)?)/g)].map((x) => parseFloat(x[1]));
      const label = rest2.replace(/\d+(?:\.\d+)?\s*(min|mins|minutes|km|mi)?/gi, ' ').replace(/\s+/g, ' ').trim() || 'Workout';
      let minutes = Math.round(nums[0] ?? 0);
      if (minutes > 600 && minutes <= 36000) minutes = Math.round(minutes / 60);
      if (!minutes || minutes > 600) { out.ignored++; continue; }
      const km = nums[1] !== undefined ? (/\bmi\b/i.test(rest2) ? nums[1] * 1.60934 : nums[1]) : undefined;
      out.activities.push({ date: d.date, type: activityType(label), minutes, distanceKm: km !== undefined ? Math.round(km * 100) / 100 : undefined, label });
    }
  }
  return out;
}

/** Merge into app data. Weigh-ins replace the same date; workouts are skipped if already logged. Returns counts added. */
export function applyHealthImport(data: AppData, imp: HealthImport, today: ISODate = toISODate()): { weighIns: number; activities: number } {
  let w = 0;
  let a = 0;
  for (const x of imp.weighIns) {
    if (x.date > today) continue;
    const i = data.weighIns.findIndex((y) => y.date === x.date);
    if (i >= 0) {
      if (data.weighIns[i].kg !== x.kg) { data.weighIns[i].kg = x.kg; w++; }
    } else { data.weighIns.push({ ...x }); w++; }
  }
  data.weighIns.sort((p, q) => (p.date < q.date ? -1 : 1));
  for (const x of imp.activities) {
    if (x.date > today) continue;
    const dup = data.activities.some((y) => y.date === x.date && y.type === x.type && Math.abs(y.minutes - x.minutes) <= 2);
    if (dup) continue;
    const log: ActivityLog = { id: uid('a'), date: x.date, at: `${x.date}T12:00:00.000Z`, type: x.type, minutes: x.minutes, distanceKm: x.distanceKm, note: `From Apple Health (${x.label})` };
    data.activities.push(log);
    a++;
  }
  return { weighIns: w, activities: a };
}
