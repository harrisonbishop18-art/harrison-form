import { SESSION_MAP, STRENGTH_ROTATION, WEEK_PLAN } from '../data/programme';
import type { AppData, ISODate, PlanDay, SessionTemplate } from './types';
import { addDays, isoWeek, toISODate, weekDates, weekStart, weekday } from './dates';

export type DayState = 'done' | 'skipped' | 'missed' | 'today' | 'upcoming' | 'before';

export interface ResolvedDay {
  date: ISODate;
  plan: PlanDay;
  session: SessionTemplate;
  optional: SessionTemplate[];
  state: DayState;
  swapped: boolean;
}

export function planDay(date: ISODate): PlanDay {
  return WEEK_PLAN.find((d) => d.weekday === weekday(date))!;
}

const isStrength = (id: string) => STRENGTH_ROTATION.includes(id);

/** Completed strength workouts, oldest first. */
function strengthDone(data: AppData): { date: ISODate; sessionId: string }[] {
  return data.workouts
    .filter((w) => w.status === 'done' && isStrength(w.sessionId))
    .map((w) => ({ date: w.date, sessionId: w.sessionId }))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The strength session that comes next in the A→B→C rotation, as of `date`. */
export function nextStrength(data: AppData, beforeOrOn: ISODate): string {
  const done = strengthDone(data).filter((w) => w.date <= beforeOrOn);
  // A session completed today counts as "today's" — rotation for today is that session.
  const today = done.filter((w) => w.date === beforeOrOn);
  if (today.length) return today[today.length - 1].sessionId;
  const last = done[done.length - 1];
  if (!last) return STRENGTH_ROTATION[0];
  const i = STRENGTH_ROTATION.indexOf(last.sessionId);
  return STRENGTH_ROTATION[(i + 1) % STRENGTH_ROTATION.length];
}

export function isDone(data: AppData, date: ISODate, sessionId: string): boolean {
  if (data.workouts.some((w) => w.date === date && w.sessionId === sessionId && w.status === 'done')) return true;
  if (data.activities.some((a) => a.date === date && a.sessionId === sessionId)) return true;
  return !!data.days[date]?.done?.includes(sessionId);
}

export function isSkipped(data: AppData, date: ISODate, sessionId: string): boolean {
  return !!data.days[date]?.skipped?.includes(sessionId);
}

function optionalFor(plan: PlanDay, date: ISODate, data: AppData): SessionTemplate[] {
  return (plan.optional ?? [])
    .filter((id) => id !== 'pilates' || data.settings.pilatesEvery === 1 || isoWeek(date) % 2 === 0)
    .map((id) => SESSION_MAP[id]);
}

/** Resolve the whole week (Mon–Sun) containing `date`. */
export function resolveWeek(data: AppData, anyDate: ISODate = toISODate(), today: ISODate = toISODate()): ResolvedDay[] {
  const dates = weekDates(weekStart(anyDate));
  let rotation = nextStrength(data, addDays(dates[0], -1));
  return dates.map((date) => {
    const plan = planDay(date);
    let sessionId = plan.primary;
    if (plan.primary === 'strength') {
      // What was actually done that day wins; otherwise the rotation's next session.
      const doneThatDay = data.workouts.find((w) => w.date === date && w.status === 'done' && isStrength(w.sessionId));
      // A missed day doesn't advance the rotation, so the session is still due next time.
      sessionId = doneThatDay ? doneThatDay.sessionId : rotation;
    }
    // Legs is once a week: if it was already done earlier this week, Saturday becomes steady cardio.
    if (sessionId === 'legs' && data.workouts.some((w) => w.sessionId === 'legs' && w.status === 'done' && w.date !== date && dates.includes(w.date))) sessionId = 'bike_steady';
    const swapTo = data.days[date]?.swapTo;
    const effective = swapTo ?? sessionId;
    const done = isDone(data, date, effective);
    const skipped = isSkipped(data, date, effective);
    let state: DayState = 'upcoming';
    if (done) state = 'done';
    else if (skipped) state = 'skipped';
    else if (date < today && data.createdAt && date < toISODate(new Date(data.createdAt))) state = 'before';
    else if (date < today) state = 'missed';
    else if (date === today) state = 'today';

    // Advance the projected rotation after any strength day that is done or still ahead.
    // (A swapped-in strength session done on a non-strength day also counts.)
    const doneStrength = data.workouts.filter((w) => w.date === date && w.status === 'done' && isStrength(w.sessionId));
    if (doneStrength.length) {
      const i = STRENGTH_ROTATION.indexOf(doneStrength[doneStrength.length - 1].sessionId);
      rotation = STRENGTH_ROTATION[(i + 1) % STRENGTH_ROTATION.length];
    } else if (isStrength(effective) && date >= today && !skipped) {
      const i = STRENGTH_ROTATION.indexOf(effective);
      rotation = STRENGTH_ROTATION[(i + 1) % STRENGTH_ROTATION.length];
    }
    return { date, plan, session: SESSION_MAP[effective], optional: optionalFor(plan, date, data), state, swapped: !!swapTo };
  });
}

export function resolveDay(data: AppData, date: ISODate = toISODate()): ResolvedDay {
  return resolveWeek(data, date, toISODate()).find((d) => d.date === date)!;
}

export interface CatchUp {
  sessionId: string;
  message: string;
}

/**
 * Missed-session logic. Rather than shifting the whole week, we check whether
 * a missed strength session can be slotted into today without stacking two
 * strength days back-to-back. If not, the rotation simply continues next time
 * (nothing is "lost" — A/B/C always run in order).
 */
export function catchUpSuggestion(data: AppData, today: ISODate = toISODate()): CatchUp | null {
  const week = resolveWeek(data, today, today);
  const todayR = week.find((d) => d.date === today)!;
  if (todayR.session.type === 'strength' || todayR.state === 'done') return null;
  const missed = week.filter((d) => d.date < today && d.plan.primary === 'strength' && d.state === 'missed');
  if (!missed.length) return null;
  const yesterday = addDays(today, -1);
  const trainedYesterday = data.workouts.some((w) => w.date === yesterday && w.status === 'done' && isStrength(w.sessionId));
  const tomorrow = week.find((d) => d.date === addDays(today, 1));
  if (trainedYesterday) return null;
  const next = nextStrength(data, yesterday);
  const tomorrowIsStrength = tomorrow?.plan.primary === 'strength';
  return {
    sessionId: next,
    message: tomorrowIsStrength
      ? `You missed a strength session this week. You could do ${SESSION_MAP[next].short} today, then take tomorrow easy (walk) instead of lifting two days running.`
      : `You missed a strength session this week. If you feel fresh, do ${SESSION_MAP[next].short} today instead of ${todayR.session.short.toLowerCase()} — it keeps you on track for the week.`,
  };
}

export function weekStrengthCount(data: AppData, anyDate: ISODate = toISODate()): { done: number; planned: number } {
  const start = weekStart(anyDate);
  const end = addDays(start, 6);
  const done = data.workouts.filter((w) => w.status === 'done' && isStrength(w.sessionId) && w.date >= start && w.date <= end).length;
  return { done, planned: WEEK_PLAN.filter((d) => d.primary === 'strength').length };
}

/**
 * Consecutive weeks with every planned strength session done. The current week counts
 * once it is complete; an unfinished current week doesn't break the streak.
 */
export function weekStreak(data: AppData, today: ISODate = toISODate()): number {
  let week = weekStart(today);
  let streak = 0;
  // A lighter (deload) week keeps the streak with any strength session done.
  const kept = (wk: ISODate) => {
    const c = weekStrengthCount(data, wk);
    return c.done >= c.planned || ((data.deloadWeeks ?? []).includes(wk) && c.done >= 1);
  };
  if (kept(week)) streak++;
  for (let i = 0; i < 104; i++) {
    week = addDays(week, -7);
    if (kept(week)) streak++;
    else break;
  }
  return streak;
}
