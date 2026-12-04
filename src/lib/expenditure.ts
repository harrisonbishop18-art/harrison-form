import type { AppData, ISODate } from './types';
import { addDays, daysBetween, toISODate } from './dates';
import { dayTotals, loggedDays, maintenance } from './nutrition';

/**
 * Adaptive maintenance ("expenditure") from your own data, in the spirit of MacroFactor:
 *   expenditure ≈ average logged intake − (rate of weight change × 7700 kcal/kg)
 * The weight trend comes from a least-squares fit over the window, so one weigh-in can't
 * swing it. Days that look partially logged are left out. The result is blended with the
 * Mifflin–St Jeor estimate (when available) so it moves gradually, and it is only ever
 * offered as a suggestion the user accepts.
 */
export const KCAL_PER_KG = 7700;
export const WINDOW_DAYS = 28;
export const MIN_FOOD_DAYS = 14;
export const MIN_WEIGH_INS = 6;
export const MIN_WEIGH_SPAN = 14;

export interface Expenditure {
  /** Blended maintenance estimate, kcal/day (rounded to 25). */
  kcal: number;
  /** Raw back-calculated value before blending. */
  measured: number;
  /** Average intake on the complete days used. */
  avgIntake: number;
  /** Weight change, kg/week, from the regression. */
  trendPerWeek: number;
  foodDays: number;
  weighIns: number;
  confidence: 'medium' | 'high';
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Least-squares slope in kg/day, or null without enough spread. */
export function slopeKgPerDay(points: { date: ISODate; kg: number }[], origin: ISODate): number | null {
  if (points.length < 2) return null;
  const xs = points.map((p) => daysBetween(origin, p.date));
  const ys = points.map((p) => p.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const den = xs.reduce((t, x) => t + (x - mx) ** 2, 0);
  if (!den) return null;
  return xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0) / den;
}

export function estimateExpenditure(data: AppData, today: ISODate = toISODate()): Expenditure | null {
  const end = addDays(today, -1); // today is usually incomplete
  const start = addDays(end, -(WINDOW_DAYS - 1));
  const window = Array.from({ length: WINDOW_DAYS }, (_, i) => addDays(start, i));

  // Intake: logged days, minus days that look partially logged (< 60% of the median day).
  const days = loggedDays(data, window);
  if (days.length < MIN_FOOD_DAYS) return null;
  const kcals = days.map((d) => dayTotals(data, d).kcal);
  const med = median(kcals);
  const complete = kcals.filter((k) => k >= med * 0.6);
  if (complete.length < MIN_FOOD_DAYS) return null;
  const avgIntake = complete.reduce((a, b) => a + b, 0) / complete.length;

  // Weight trend over the same window.
  const pts = data.weighIns.filter((w) => w.date >= start && w.date <= end);
  if (pts.length < MIN_WEIGH_INS) return null;
  const first = pts.reduce((m, p) => (p.date < m ? p.date : m), pts[0].date);
  const last = pts.reduce((m, p) => (p.date > m ? p.date : m), pts[0].date);
  if (daysBetween(first, last) < MIN_WEIGH_SPAN) return null;
  const slope = slopeKgPerDay(pts, start);
  if (slope === null) return null;

  const measured = avgIntake - slope * KCAL_PER_KG;
  if (!Number.isFinite(measured) || measured < 1200 || measured > 5500) return null;

  // Blend with the formula prior: more logged days → more trust in the measurement.
  const prior = maintenance(data.profile);
  const high = complete.length >= 21 && pts.length >= 10;
  const w = prior ? (high ? 0.85 : 0.65) : 1;
  const blended = prior ? w * measured + (1 - w) * prior : measured;

  return {
    kcal: Math.round(blended / 25) * 25,
    measured: Math.round(measured),
    avgIntake: Math.round(avgIntake),
    trendPerWeek: Math.round(slope * 7 * 100) / 100,
    foodDays: complete.length,
    weighIns: pts.length,
    confidence: high ? 'high' : 'medium',
  };
}
