import { fmtDelta, fmtW, snapKg, unit } from './units';
import { estimateExpenditure } from './expenditure';
import { kneeLocked } from './knee';
import { DELOAD_AFTER_WEEKS, DELOAD_EARLY_WEEKS, deloadTargetWeek, isDeloadWeek, weeksSinceDeload } from './deload';
import { EXERCISE_MAP } from '../data/exercises';
import { STRENGTH_ROTATION } from '../data/programme';
import type { AppData, CheckIn, ISODate, Proposal, WeekStats } from './types';
import { addDays, daysBetween, toISODate, weekDates, weekStart, uid } from './dates';
import { dayTotals, loggedDays, resolveTargets } from './nutrition';
import { exerciseHistory, isStalled, topKg, doneSets } from './progression';

/*
 Adaptive coaching engine (deterministic, rule-based, unit-tested).
 It never changes anything by itself: it creates Proposals with a plain-English
 reason, and you accept or reject them. AI is only used to *explain* and chat.
*/

const CARDIO_TYPES = new Set(['run', 'bike', 'bike_intervals', 'hiit', 'cross_trainer', 'swim']);

export function weekStats(data: AppData, anyDate: ISODate = toISODate()): WeekStats {
  const start = weekStart(anyDate);
  const dates = weekDates(start);
  const end = dates[6];
  const inWeek = (d: ISODate) => d >= start && d <= end;
  const workouts = data.workouts.filter((w) => w.status === 'done' && inWeek(w.date));
  const strength = workouts.filter((w) => STRENGTH_ROTATION.includes(w.sessionId) || w.sessionId === 'legacy');
  const acts = data.activities.filter((a) => inWeek(a.date));
  const activeDays = new Set([...workouts.map((w) => w.date), ...acts.map((a) => a.date)]).size;
  const logged = loggedDays(data, dates.filter((d) => d <= toISODate()));
  const totals = logged.map((d) => dayTotals(data, d));
  const avg = (k: 'kcal' | 'protein') => (totals.length ? Math.round(totals.reduce((t, x) => t + x[k], 0) / totals.length) : undefined);

  const progressed: string[] = [];
  const stalled: string[] = [];
  const discomfort: string[] = [];
  const seen = new Set<string>();
  for (const w of strength) {
    for (const log of w.exercises) {
      if (seen.has(log.exerciseId) || !doneSets(log).length) continue;
      seen.add(log.exerciseId);
      const name = EXERCISE_MAP[log.exerciseId]?.name ?? log.exerciseId;
      const hist = exerciseHistory(data.workouts, log.exerciseId);
      const idx = hist.findIndex((h) => h.workoutId === w.id);
      const prev = hist[idx + 1];
      if (prev) {
        const a = topKg(log) ?? 0;
        const b = topKg(prev.log) ?? 0;
        const repsA = doneSets(log).reduce((t, s) => t + (s.reps ?? 0), 0);
        const repsB = doneSets(prev.log).reduce((t, s) => t + (s.reps ?? 0), 0);
        if (a > b || (a === b && repsA > repsB)) progressed.push(name);
      }
      if (isStalled(hist.slice(idx >= 0 ? idx : 0))) stalled.push(name);
    }
    for (const log of w.exercises) if (log.discomfort) discomfort.push(`${EXERCISE_MAP[log.exerciseId]?.name ?? log.exerciseId} (${log.discomfort.area})`);
  }

  return {
    strengthDone: strength.length,
    strengthPlanned: 3,
    cardioMinutes: acts.filter((a) => CARDIO_TYPES.has(a.type)).reduce((t, a) => t + a.minutes, 0),
    walkMinutes: acts.filter((a) => a.type === 'walk').reduce((t, a) => t + a.minutes, 0),
    activeDays,
    foodDaysLogged: logged.length,
    avgKcal: avg('kcal'),
    avgProtein: avg('protein'),
    progressed,
    stalled,
    discomfort: [...new Set(discomfort)],
    rehabDone: workouts.filter((w) => w.rehab?.done).length + dates.filter((d) => data.days[d]?.done?.includes('knee_rehab')).length,
  };
}

// ---------------- Check-in ----------------
export const CHECKIN_QUESTIONS: { id: string; q: string; hint: string }[] = [
  { id: 'training', q: 'How did training go this week?', hint: 'Sessions you enjoyed, struggled with, or missed…' },
  { id: 'progress', q: 'Do you feel you progressed?', hint: 'Heavier weights, more reps, felt stronger…' },
  { id: 'nutrition', q: 'How was your eating?', hint: 'Protein, meals out, cravings, energy…' },
  { id: 'consistency', q: 'How consistent were you?', hint: 'Busy week? Travelling? All on track?' },
  { id: 'body', q: 'How is your body looking and feeling?', hint: 'e.g. "Shoulders look bigger", "leaner around the waist"' },
  { id: 'issues', q: 'Any issues or niggles?', hint: 'Shoulder, knee, anything else' },
  { id: 'next', q: 'What do you want to improve next week?', hint: 'One or two things is plenty' },
];

export function summariseCheckIn(answers: Record<string, string>, s: WeekStats, proteinTarget: number): string {
  const parts: string[] = [];
  parts.push(`${s.strengthDone}/${s.strengthPlanned} strength sessions, ${s.cardioMinutes} min cardio, ${s.walkMinutes} min walking.`);
  if (s.progressed.length) parts.push(`Progressed on ${s.progressed.slice(0, 4).join(', ')}${s.progressed.length > 4 ? '…' : ''}.`);
  if (s.stalled.length) parts.push(`Stalled: ${s.stalled.join(', ')}.`);
  if (s.foodDaysLogged) {
    const p = s.avgProtein ?? 0;
    parts.push(`Food logged on ${s.foodDaysLogged} day${s.foodDaysLogged === 1 ? '' : 's'}; protein averaged ${p} g (${p >= proteinTarget * 0.9 ? 'on target' : `target ${proteinTarget} g`}).`);
  } else parts.push('No food logged this week.');
  if (s.discomfort.length) parts.push(`Discomfort flagged: ${s.discomfort.join(', ')}.`);
  if (answers.next?.trim()) parts.push(`Focus next week: ${answers.next.trim()}`);
  return parts.join(' ');
}

const THEMES: { key: string; label: string; re: RegExp }[] = [
  { key: 'shoulder', label: 'Shoulder', re: /shoulder|rotator|pinch/i },
  { key: 'knee', label: 'Knee', re: /knee|patell|tendon/i },
  { key: 'energy', label: 'Low energy / tiredness', re: /tired|exhaust|fatigue|low energy|drained|knackered/i },
  { key: 'busy', label: 'Busy / missed sessions', re: /busy|missed|skipped|no time|travel|work/i },
  { key: 'nutrition', label: 'Eating / protein struggles', re: /protein|snack|takeaway|ate too|overate|hungry|craving|drink|alcohol|beer|wine/i },
  { key: 'progress', label: 'Feeling stronger', re: /stronger|pb|personal best|progress|heavier|more reps/i },
  { key: 'physique', label: 'Physique changes noticed', re: /bigger|leaner|bigger|defined|muscle|arms|chest|waist|abs/i },
];

export interface Pattern {
  label: string;
  count: number;
  of: number;
}

/** Recurring themes across the last `n` check-ins (natural-language answers). */
export function checkInPatterns(checkIns: CheckIn[], n = 6): Pattern[] {
  const recent = [...checkIns].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, n);
  if (recent.length < 2) return [];
  return THEMES.map((t) => ({
    label: t.label,
    count: recent.filter((c) => t.re.test(Object.values(c.answers).join(' '))).length,
    of: recent.length,
  }))
    .filter((p) => p.count >= 2)
    .sort((a, b) => b.count - a.count);
}

// ---------------- Weight trend ----------------
/** Least-squares slope of weigh-ins in kg per week over the last `days`. */
export function weightTrend(data: AppData, days = 28, today: ISODate = toISODate()): { slopePerWeek: number; n: number } | null {
  const from = addDays(today, -days);
  const pts = data.weighIns.filter((w) => w.date >= from && w.date <= today);
  if (pts.length < 6) return null;
  const span = daysBetween(pts.reduce((m, p) => (p.date < m ? p.date : m), pts[0].date), today);
  if (span < 14) return null;
  const xs = pts.map((p) => daysBetween(from, p.date));
  const ys = pts.map((p) => p.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const num = xs.reduce((t, x, i) => t + (x - mx) * (ys[i] - my), 0);
  const den = xs.reduce((t, x) => t + (x - mx) ** 2, 0);
  if (!den) return null;
  return { slopePerWeek: Math.round((num / den) * 7 * 100) / 100, n: pts.length };
}

// Lean-gain band for a fairly trained lifter: ~0.5–1% bodyweight per month (Helms), aim ≈ 0.15 kg/week at 80 kg.
export const GAIN_MIN_PER_WEEK = 0.1;
export const GAIN_MAX_PER_WEEK = 0.2;
/** Minimum days between calorie-target suggestions (lets a change show up in the trend). */
export const KCAL_FREEZE_DAYS = 14;

// ---------------- Proposals ----------------
export function generateProposals(data: AppData, today: ISODate = toISODate()): Proposal[] {
  const out: Proposal[] = [];
  const has = (kind: Proposal['kind'], key?: string) =>
    data.proposals.some(
      (p) =>
        p.kind === kind &&
        (key === undefined || p.payload.exerciseId === key) &&
        (p.status === 'pending' || daysBetween(p.createdAt.slice(0, 10), today) < 14),
    );
  const mk = (kind: Proposal['kind'], title: string, reason: string, payload: Record<string, unknown>): Proposal => ({
    id: uid('pr'),
    createdAt: new Date().toISOString(),
    kind,
    title,
    reason,
    payload,
    status: 'pending',
  });

  // 1a) Measured maintenance from your own intake + weight trend (adaptive expenditure).
  const targets = resolveTargets(data.profile, data.targets);
  const exp = data.targets.mode === 'auto' ? estimateExpenditure(data, today) : null;
  const recentKcalChange = data.proposals.some(
    (p) => (p.kind === 'nutrition_maint' || p.kind === 'nutrition_kcal') && (p.status === 'pending' || daysBetween(p.createdAt.slice(0, 10), today) < KCAL_FREEZE_DAYS),
  );
  if (exp && !recentKcalChange && (targets.maintenance === undefined || Math.abs(exp.kcal - targets.maintenance) >= 100)) {
    const newKcal = Math.round((exp.kcal + data.targets.surplus) / 50) * 50;
    out.push(
      mk(
        'nutrition_maint',
        targets.kcal ? `Update your calorie target to ${newKcal} kcal` : `Set a calorie target of ${newKcal} kcal`,
        `From your last ${exp.foodDays} complete food-logging days (average ${exp.avgIntake} kcal) and ${exp.weighIns} weigh-ins (trend ${fmtDelta(exp.trendPerWeek, unit(), 2)}/week), your maintenance works out at about ${exp.kcal} kcal/day${targets.maintenance ? ` — the current estimate is ${targets.maintenance}` : ''}. Adding your ${data.targets.surplus} kcal surplus gives ${newKcal}. Estimates are approximate; FORM re-checks every couple of weeks.`,
        { kcal: exp.kcal, foodDays: exp.foodDays, weighIns: exp.weighIns },
      ),
    );
  }

  // 1b) Without enough food logs to measure maintenance, fall back to the weight trend alone.
  const trend = weightTrend(data, 28, today);
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, -i - 1));
  const adherence = loggedDays(data, last14).length / 14;
  if (!exp && !recentKcalChange && targets.kcal && trend && adherence >= 0.6 && !has('nutrition_kcal')) {
    const s = trend.slopePerWeek;
    if (s > GAIN_MAX_PER_WEEK) {
      out.push(
        mk(
          'nutrition_kcal',
          'Reduce daily calories by 150',
          `Your weight is rising about ${fmtDelta(s, unit(), 2)}/week over the last 4 weeks (${trend.n} weigh-ins) — faster than the ~${fmtDelta(GAIN_MIN_PER_WEEK, unit(), 2)} to ${fmtDelta(GAIN_MAX_PER_WEEK, unit(), 2)}/week that keeps a gain lean. A small 150 kcal trim should slow it without hurting training.`,
          { delta: -150 },
        ),
      );
    } else if (s < GAIN_MIN_PER_WEEK) {
      out.push(
        mk(
          'nutrition_kcal',
          'Add 150 calories a day',
          `Your weight has changed ${fmtDelta(s, unit(), 2)}/week over 4 weeks (${trend.n} weigh-ins) while you've logged food on ${Math.round(adherence * 100)}% of days. To build muscle you need a small surplus — try +150 kcal (e.g. a yoghurt and a banana).`,
          { delta: 150 },
        ),
      );
    }
  }

  // 2) Repeated discomfort on an exercise → suggest a substitute.
  const recentStrength = data.workouts
    .filter((w) => w.status === 'done' && daysBetween(w.date, today) <= 21)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  const counts = new Map<string, number>();
  for (const w of recentStrength) for (const l of w.exercises) if (l.discomfort) counts.set(l.exerciseId, (counts.get(l.exerciseId) ?? 0) + 1);
  for (const [exId, n] of counts) {
    const ex = EXERCISE_MAP[exId];
    if (n < 2 || !ex?.alternatives?.length || has('swap_exercise', exId)) continue;
    const alt = ex.alternatives.map((a) => EXERCISE_MAP[a]).find((a) => a && !kneeLocked(a, data.profile));
    if (!alt) continue;
    // Find the prescribed slot this exercise fills (it may itself be a swap).
    const slot = Object.entries(data.swaps).find(([, v]) => v === exId)?.[0] ?? exId;
    out.push(
      mk(
        'swap_exercise',
        `Swap ${ex.name} for ${alt.name}`,
        `You've flagged discomfort on ${ex.name} ${n} times in the last 3 weeks. ${alt.name} trains similar muscles and is often better tolerated. If symptoms persist, check in with your physio.`,
        { exerciseId: exId, slotId: slot, to: alt.id },
      ),
    );
  }

  // 3) Stalled lifts → small deload and rebuild.
  const doneIds = new Set(recentStrength.flatMap((w) => w.exercises.map((e) => e.exerciseId)));
  for (const exId of doneIds) {
    const hist = exerciseHistory(data.workouts, exId);
    const ex = EXERCISE_MAP[exId];
    if (!ex || ex.tracking !== 'weight_reps' || !isStalled(hist, 3) || has('deload', exId)) continue;
    const kg = topKg(hist[0].log);
    if (!kg) continue;
    const to = snapKg(kg * 0.9, ex.increment ?? 2.5);
    out.push(
      mk(
        'deload',
        `Reset ${ex.name} to ${fmtW(to)}`,
        `${ex.name} has been stuck at ${fmtW(kg)} for 3 sessions. Dropping ~10% and building back up with clean reps usually breaks a plateau. Also check sleep, food and that you're resting 2 minutes between sets.`,
        { exerciseId: exId, kg: to },
      ),
    );
  }

  // 4) A planned lighter week every ~6 weeks of steady training, sooner if several lifts stall
  //    or most sets are being taken to the limit.
  if (!has('deload_week') && !isDeloadWeek(data, today) && !isDeloadWeek(data, addDays(today, 7))) {
    const weeks = weeksSinceDeload(data, today);
    const stalled = [...doneIds].filter((id) => EXERCISE_MAP[id]?.tracking === 'weight_reps' && isStalled(exerciseHistory(data.workouts, id), 3)).length;
    const last2wk = recentStrength.filter((w) => daysBetween(w.date, today) <= 14).flatMap((w) => w.exercises.filter((e) => e.effort));
    const maxed = last2wk.length >= 6 && last2wk.filter((e) => e.effort === 'max').length / last2wk.length >= 0.5;
    const early = weeks >= DELOAD_EARLY_WEEKS && (stalled >= 2 || maxed);
    if (weeks >= DELOAD_AFTER_WEEKS || early) {
      const wk = deloadTargetWeek(data, today);
      out.push(
        mk(
          'deload_week',
          wk === weekStart(today) ? 'Make this a lighter week' : 'Make next week a lighter week',
          early
            ? `${stalled >= 2 ? `${stalled} lifts have stalled` : 'Most of your sets lately have been all-out'} after ${weeks} straight weeks of training. A lighter week — same sessions and weights, about 40% fewer sets — lets fatigue drop so progress resumes. Your streak is kept.`
            : `You've trained ${weeks} weeks in a row. A planned lighter week — same sessions and weights, about 40% fewer sets — keeps joints (shoulder and knee included) happy and progress moving. Your streak is kept.`,
          { weekStart: wk },
        ),
      );
    }
  }

  return out;
}

export function applyProposal(data: AppData, id: string, accept: boolean): void {
  const p = data.proposals.find((x) => x.id === id);
  if (!p) return;
  p.status = accept ? 'accepted' : 'rejected';
  if (!accept) return;
  if (p.kind === 'nutrition_maint') {
    data.targets.measured = { kcal: Number(p.payload.kcal), date: toISODate(), foodDays: Number(p.payload.foodDays), weighIns: Number(p.payload.weighIns) };
  } else if (p.kind === 'nutrition_kcal') {
    const delta = Number(p.payload.delta) || 0;
    if (data.targets.mode === 'auto') data.targets.surplus += delta;
    else if (data.targets.kcal) data.targets.kcal += delta;
  } else if (p.kind === 'swap_exercise') {
    data.swaps[String(p.payload.slotId)] = String(p.payload.to);
  } else if (p.kind === 'deload_week') {
    const wk = String(p.payload.weekStart);
    if (!data.deloadWeeks.includes(wk)) data.deloadWeeks.push(wk);
  } else if (p.kind === 'deload') {
    data.nextKg[String(p.payload.exerciseId)] = Number(p.payload.kg);
  }
}

// ---------------- Insights (plain-English, read-only) ----------------
export function insights(data: AppData, today: ISODate = toISODate()): string[] {
  const out: string[] = [];
  const t = resolveTargets(data.profile, data.targets);
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
  const logged = loggedDays(data, last7);
  if (logged.length >= 3) {
    const avgP = Math.round(logged.reduce((s, d) => s + dayTotals(data, d).protein, 0) / logged.length);
    const floor = Math.round(1.6 * data.profile.weightKg);
    if (avgP < floor) out.push(`Protein has averaged ${avgP} g over your last ${logged.length} logged days — under ${floor} g (1.6 g/kg), the level below which muscle gain is likely to suffer. Your target is ${t.protein} g.`);
    else if (avgP < t.protein * 0.92) out.push(`Protein has averaged ${avgP} g over your last ${logged.length} logged days — below your ${t.protein} g target. An extra yoghurt or shake closes most of the gap.`);
    else out.push(`Protein is on track: ${avgP} g/day average over ${logged.length} logged days.`);
  }
  const ws = weekStats(data, today);
  if (ws.progressed.length) out.push(`This week you progressed on ${ws.progressed.length} lift${ws.progressed.length === 1 ? '' : 's'}.`);
  const exp = estimateExpenditure(data, today);
  if (exp) out.push(`Measured maintenance: about ${exp.kcal} kcal/day (from ${exp.foodDays} food days and ${exp.weighIns} weigh-ins).`);
  const trend = weightTrend(data, 28, today);
  if (trend) out.push(`Weight trend: ${fmtDelta(trend.slopePerWeek, unit(), 2)}/week over 4 weeks (lean-gain sweet spot: ${fmtDelta(GAIN_MIN_PER_WEEK, unit(), 2)} to ${fmtDelta(GAIN_MAX_PER_WEEK, unit(), 2)}).`);
  return out;
}
