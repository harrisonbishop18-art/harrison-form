import { getState, update } from './store';

/**
 * Weight units. Everything is stored in kg (so history, backups and the coach stay consistent);
 * these helpers convert only for display and input. In lb mode, suggested lifting weights snap to
 * lb plate/dumbbell steps (2.5/5/10 lb) so you never see "35.3 lb".
 */
export type WeightUnit = 'kg' | 'lb';
export const LB = 0.45359237;

export function unit(): WeightUnit {
  try {
    return getState().settings.weightUnit === 'lb' ? 'lb' : 'kg';
  } catch {
    return 'kg';
  }
}

const round = (x: number, dp: number) => Math.round(x * 10 ** dp) / 10 ** dp;

/** kg → number in the user's unit (for inputs and charts). */
export function toUnit(kg: number, u: WeightUnit = unit()): number {
  return u === 'lb' ? round(kg / LB, 1) : round(kg, 2);
}

/** Number typed in the user's unit → kg for storage. */
export function fromUnit(v: number, u: WeightUnit = unit()): number {
  return u === 'lb' ? v * LB : v;
}

/** "16 kg" or "35 lb". */
export function fmtW(kg: number | undefined, u: WeightUnit = unit()): string {
  return `${kg === undefined ? 0 : toUnit(kg, u)} ${u}`;
}

/** Signed change, e.g. "+0.3 lb". */
export function fmtDelta(kg: number, u: WeightUnit = unit(), dp = 1): string {
  const v = round(u === 'lb' ? kg / LB : kg, dp);
  return `${v > 0 ? '+' : ''}${v} ${u}`;
}

function lbStep(stepKg: number): number {
  if (stepKg <= 1.25) return 2.5;
  if (stepKg <= 2.5) return 5;
  if (stepKg <= 5) return 10;
  return 20;
}

/** Round a load to the nearest sensible step in the user's unit; result in kg. */
export function snapKg(kg: number, stepKg: number, u: WeightUnit = unit()): number {
  if (u === 'kg') {
    const r = Math.round(kg / stepKg) * stepKg;
    return Math.round(r * 100) / 100;
  }
  const s = lbStep(stepKg);
  return (Math.round(kg / LB / s) * s) * LB;
}

/** The progression step expressed in the user's unit, e.g. "2 kg" / "5 lb". */
export function fmtStep(stepKg: number, u: WeightUnit = unit()): string {
  return u === 'lb' ? `${lbStep(stepKg)} lb` : `${stepKg} kg`;
}

/** Switch kg ⇄ lb everywhere (stored data stays in kg). Returns the new unit. */
export function toggleUnit(): WeightUnit {
  const next: WeightUnit = unit() === 'lb' ? 'kg' : 'lb';
  update((d) => {
    d.settings.weightUnit = next;
  });
  return next;
}
