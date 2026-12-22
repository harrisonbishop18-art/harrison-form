import { describe, expect, it } from 'vitest';
import { getExercise, EXERCISES } from '../src/data/exercises';
import { SESSIONS, SESSION_MAP, sessionSeconds, WEEK_PLAN, STRENGTH_ROTATION } from '../src/data/programme';
import { suggest, exerciseHistory, describeSets, isStalled, e1rm, newPRs } from '../src/lib/progression';
import type { AppData, ExerciseLog, Prescription, WorkoutLog } from '../src/lib/types';
import { defaultData, migrateV1, normalise } from '../src/lib/store';
import { estimateFromText, resolveTargets, bmr } from '../src/lib/nutrition';
import { resolveWeek, nextStrength, catchUpSuggestion, weekStreak } from '../src/lib/schedule';
import { addDays, toISODate, weekStart } from '../src/lib/dates';

const bench = getExercise('low_incline_db_press');
const rx: Prescription = { exerciseId: bench.id, sets: 3, repMin: 8, repMax: 12, restSec: 120, startKg: 14 };

function wk(date: string, sessionId: string, exercises: ExerciseLog[]): WorkoutLog {
  return { id: `w-${date}-${sessionId}`, sessionId, sessionName: sessionId, date, startedAt: `${date}T10:00:00Z`, exercises, ticks: {}, status: 'done' };
}
const sets = (kg: number, reps: number[]) => reps.map((r) => ({ kg, reps: r, done: true }));

describe('programme integrity', () => {
  it('every prescribed exercise exists and alternatives resolve', () => {
    for (const s of SESSIONS) for (const b of s.blocks) for (const i of b.items) expect(() => getExercise(i.exerciseId)).not.toThrow();
    for (const e of EXERCISES) for (const a of e.alternatives ?? []) expect(() => getExercise(a), `${e.id} -> ${a}`).not.toThrow();
  });

  it('strength sessions follow the required order and include a 10-minute knee rehab block', () => {
    const order = ['warmup', 'shoulder', 'main', 'accessory', 'rehab'];
    for (const id of ['strength_a', 'strength_b', 'strength_c']) {
      const kinds = SESSION_MAP[id].blocks.map((b) => b.kind);
      expect(kinds).toEqual(order);
      const rehab = SESSION_MAP[id].blocks.find((b) => b.kind === 'rehab')!;
      expect(rehab.minutes).toBe(10);
    }
  });

  it('plans 3 strength sessions, never on consecutive days, and does not auto-prescribe knee-clearance exercises', () => {
    const strengthDays = WEEK_PLAN.filter((d) => d.primary === 'strength').map((d) => d.weekday).sort();
    expect(strengthDays).toEqual([1, 3, 5]);
    // Only the weekly legs + physio session (the user's own physio-led plan) contains knee-gated lifts.
    for (const s of SESSIONS.filter((x) => x.id !== 'legs')) for (const b of s.blocks) for (const i of b.items) expect(getExercise(i.exerciseId).kneeGate).toBeFalsy();
  });

  it('bike interval session matches the 30-minute structure', () => {
    const iv = SESSION_MAP.bike_intervals.intervals!;
    expect(iv.reduce((t, s) => t + s.seconds, 0)).toBe(1800);
    expect(iv.filter((s) => s.intensity === 'hard')).toHaveLength(8);
  });
});

describe('progressive overload', () => {
  it('suggests a conservative start with no history', () => {
    const s = suggest(bench, rx, []);
    expect(s.kind).toBe('start');
    expect(s.kg).toBe(14);
  });

  it('example from the brief: 40×10,9,8 → same weight, add reps', () => {
    const h = exerciseHistory([wk('2026-11-30', 'strength_a', [{ exerciseId: bench.id, sets: sets(40, [10, 9, 8]) }])], bench.id);
    const s = suggest(bench, rx, h);
    expect(s.kind).toBe('build');
    expect(s.kg).toBe(40);
    expect(s.targets).toEqual([11, 10, 9]);
  });

  it('increases weight only when every set reaches the top of the range', () => {
    const h = exerciseHistory([wk('2026-11-30', 'strength_a', [{ exerciseId: bench.id, sets: sets(20, [12, 12, 12]) }])], bench.id);
    const s = suggest(bench, rx, h);
    expect(s.kind).toBe('increase');
    expect(s.kg).toBe(22);
    const h2 = exerciseHistory([wk('2026-11-30', 'strength_a', [{ exerciseId: bench.id, sets: sets(20, [12, 12, 11]) }])], bench.id);
    expect(suggest(bench, rx, h2).kind).toBe('build');
  });

  it('an all-out effort at the top of the range repeats once before increasing', () => {
    const h = exerciseHistory([wk('2026-11-30', 'strength_a', [{ exerciseId: bench.id, sets: sets(20, [12, 12, 12]), effort: 'max' }])], bench.id);
    expect(suggest(bench, rx, h).kind).toBe('repeat');
  });

  it('reduces only after two sessions below the range', () => {
    const one = exerciseHistory([wk('2026-11-30', 'a', [{ exerciseId: bench.id, sets: sets(24, [8, 7, 6]) }])], bench.id);
    expect(suggest(bench, rx, one).kind).toBe('repeat');
    const two = exerciseHistory(
      [wk('2026-11-26', 'a', [{ exerciseId: bench.id, sets: sets(24, [8, 7, 7]) }]), wk('2026-11-30', 'a', [{ exerciseId: bench.id, sets: sets(24, [8, 7, 6]) }])],
      bench.id,
    );
    const s = suggest(bench, rx, two);
    expect(s.kind).toBe('reduce');
    expect(s.kg).toBe(22);
  });

  it('discomfort blocks increases', () => {
    const h = exerciseHistory(
      [wk('2026-11-30', 'a', [{ exerciseId: bench.id, sets: sets(20, [12, 12, 12]), discomfort: { area: 'shoulder', level: 1 } }])],
      bench.id,
    );
    const s = suggest(bench, rx, h);
    expect(s.kind).toBe('caution');
    expect(s.kg).toBe(20);
    const h2 = exerciseHistory(
      [wk('2026-11-30', 'a', [{ exerciseId: bench.id, sets: sets(20, [12, 12, 12]), discomfort: { area: 'shoulder', level: 2 } }])],
      bench.id,
    );
    expect(suggest(bench, rx, h2).kg).toBeLessThan(20);
  });

  it('ignores unfinished workouts and describes sets readably', () => {
    const w = wk('2026-11-30', 'a', [{ exerciseId: bench.id, sets: sets(40, [10, 9, 8]) }]);
    expect(exerciseHistory([{ ...w, status: 'in_progress' }], bench.id)).toHaveLength(0);
    expect(describeSets(w.exercises[0], 'weight_reps')).toBe('40 kg × 10, 9, 8');
  });

  it('detects stalls and PRs', () => {
    const hist = exerciseHistory(
      ['2026-11-20', '2026-11-24', '2026-11-28'].map((d) => wk(d, 'a', [{ exerciseId: bench.id, sets: sets(30, [10, 9, 8]) }])),
      bench.id,
    );
    expect(isStalled(hist)).toBe(true);
    expect(e1rm(100, 1)).toBe(100);
    const prs = newPRs({ exerciseId: bench.id, sets: sets(32, [10, 10, 9]) }, '2026-12-01', hist);
    expect(prs).toHaveLength(1);
  });
});

describe('nutrition', () => {
  it('estimates calories and protein from typed text', () => {
    const items = estimateFromText('300g chicken breast, rice and broccoli');
    expect(items.map((i) => i.name)).toEqual(['Chicken breast (cooked)', 'White rice (cooked)', 'Broccoli']);
    expect(items[0].grams).toBe(300);
    expect(Math.round(items[0].protein)).toBe(93);
  });

  it('handles counts, units and unknown foods', () => {
    const items = estimateFromText('I had 2 eggs on toast with a protein shake and some dragonfruit sorbet');
    expect(items[0]).toMatchObject({ name: 'Egg', grams: 100 });
    expect(items[1].name).toContain('Bread');
    expect(items[2]).toMatchObject({ name: 'Whey protein', grams: 30 });
    expect(items[3].unknown).toBe(true);
    const fc = estimateFromText('fish and chips');
    expect(fc).toHaveLength(1);
    expect(fc[0].name).toBe('Fish and chips');
  });

  it('does not invent a calorie target without height/age/sex', () => {
    const d = defaultData();
    const t = resolveTargets(d.profile, d.targets);
    expect(t.kcal).toBeUndefined();
    expect(t.protein).toBeGreaterThan(120);
  });

  it('computes Mifflin–St Jeor targets with a modest surplus', () => {
    const d = defaultData();
    const profile = { ...d.profile, heightCm: 180, age: 30, sex: 'male' as const };
    expect(bmr(profile)).toBe(1780);
    const t = resolveTargets(profile, d.targets);
    expect(t.maintenance).toBe(2760);
    expect(t.kcal).toBe(2950);
    expect(t.protein * 4 + (t.carbs ?? 0) * 4 + (t.fat ?? 0) * 9).toBeGreaterThan(2900);
  });
});

describe('schedule & missed sessions', () => {
  const monday = '2026-11-30';
  const old = () => ({ ...defaultData(), createdAt: '2026-01-01T09:00:00.000Z' });
  it('rotates A → B → C across strength days', () => {
    const d = defaultData();
    const week = resolveWeek(d, monday, monday);
    expect(week.filter((x) => x.plan.primary === 'strength').map((x) => x.session.id)).toEqual(['strength_a', 'strength_b', 'strength_c']);
  });

  it('a missed session stays due rather than being skipped', () => {
    const d = old();
    const wed = addDays(monday, 2);
    const week = resolveWeek(d, monday, wed);
    expect(week[0].state).toBe('missed');
    expect(week[2].session.id).toBe('strength_a');
    expect(nextStrength(d, addDays(monday, 1))).toBe('strength_a');
  });

  it('offers a catch-up on a non-strength day without stacking strength days', () => {
    const d = old();
    const tue = addDays(monday, 1);
    const c = catchUpSuggestion(d, tue);
    expect(c?.sessionId).toBe('strength_a');
    // Trained yesterday → no catch-up suggestion
    d.workouts.push(wk(addDays(monday, 2), 'strength_a', []));
    expect(catchUpSuggestion(d, addDays(monday, 3))).toBeNull();
  });

  it('days before the app was first used are not counted as missed', () => {
    const d = { ...defaultData(), createdAt: new Date(2026, 11, 3, 10).toISOString() };
    const week = resolveWeek(d, monday, addDays(monday, 4));
    expect(week.slice(0, 3).map((x) => x.state)).toEqual(['before', 'before', 'before']);
    expect(week[3].state).toBe('missed');
    expect(catchUpSuggestion(d, addDays(monday, 4))).toBeNull();
  });

  it('counts consecutive full weeks as a streak', () => {
    const d = old();
    for (const wkStart of ['2026-11-16', '2026-11-23']) for (const off of [0, 2, 4]) d.workouts.push(wk(addDays(wkStart, off), 'strength_a', []));
    // Current week (30 Nov) has only one session so far: streak still 2, not broken.
    d.workouts.push(wk('2026-11-30', 'strength_a', []));
    expect(weekStreak(d, '2026-12-02')).toBe(2);
    for (const off of [2, 4]) d.workouts.push(wk(addDays('2026-11-30', off), 'strength_a', []));
    expect(weekStreak(d, '2026-12-05')).toBe(3);
  });

  it('weekStart is Monday', () => {
    expect(weekStart('2026-12-06')).toBe('2026-11-30');
    expect(toISODate(new Date(2026, 11, 4, 23, 30))).toBe('2026-12-04');
  });
});

describe('storage', () => {
  it('migrates FORM v1 data without losing it', () => {
    const mem: Record<string, string> = {
      formLogs: JSON.stringify([
        { exercise: 'Incline dumbbell press', weight: 20, reps: 8, when: '2026-11-20T10:05:00.000Z' },
        { exercise: 'Incline dumbbell press', weight: 20, reps: 10, when: '2026-11-20T10:00:00.000Z' },
        { exercise: 'Supported split squat / prescribed alternative', weight: 10, reps: 8, when: '2026-11-20T10:00:00.000Z' },
      ]),
      formMeals: JSON.stringify([{ type: 'text', data: 'porridge and banana', date: '20/11/2026, 08:10:00' }]),
      formRehab: JSON.stringify([{ name: 'Straight leg raise', detail: '3 × 15', done: false }]),
      formActivities: JSON.stringify([{ type: 'Walk / active recovery', minutes: 40, when: '2026-11-21T10:00:00.000Z' }]),
      bodyFeel: 'Shoulders look bigger',
    };
    const storage = { getItem: (k: string) => mem[k] ?? null, setItem: () => {} };
    const { data, migrated } = migrateV1(storage, defaultData());
    expect(migrated).toBe(true);
    expect(data.workouts).toHaveLength(1);
    expect(data.workouts[0].exercises[0].sets.map((s) => s.reps)).toEqual([10, 8]);
    expect((data.legacy?.unmappedLogs as unknown[]).length).toBe(1);
    expect(data.food[0].date).toBe('2026-11-20');
    expect(data.rehabProgramme[0].name).toBe('Straight leg raise');
    expect(data.activities[0].type).toBe('walk');
    expect(data.observations[0].text).toBe('Shoulders look bigger');
  });

  it('normalise fills missing fields', () => {
    const d = normalise({ profile: { weightKg: 82 } } as unknown as AppData);
    expect(d.profile.weightKg).toBe(82);
    expect(d.profile.kneeSurgeryDate).toBe('2025-12-01');
    expect(d.food).toEqual([]);
  });
});

describe('knee safety', () => {
  it('locks each knee category until that clearance is ticked', async () => {
    const { kneeLocked } = await import('../src/lib/knee');
    const d = defaultData();
    expect(kneeLocked(getExercise('leg_press'), d.profile)).toBe(true);
    expect(kneeLocked(getExercise('split_squat'), d.profile)).toBe(true);
    d.profile.kneeClear = { loaded_bend: true };
    expect(kneeLocked(getExercise('leg_press'), d.profile)).toBe(false);
    expect(kneeLocked(getExercise('split_squat'), d.profile)).toBe(true);
    expect(kneeLocked(getExercise('hip_thrust'), d.profile)).toBe(false);
  });

  it('migrates the old single clearance switch to loaded bending only', () => {
    const d = normalise({ ...defaultData(), profile: { ...defaultData().profile, kneeCleared: true } });
    expect(d.profile.kneeClear).toEqual({ loaded_bend: true });
    expect(d.profile.kneeCleared).toBeUndefined();
  });

  it('pauses weight increases on leg lifts after a knee flag, not on upper-body lifts', async () => {
    const { suggestionFor } = await import('../src/lib/session');
    const today = toISODate();
    const d = defaultData();
    const hip = getExercise('hip_thrust');
    const hipRx: Prescription = { exerciseId: 'hip_thrust', sets: 3, repMin: 8, repMax: 12, restSec: 120 };
    d.workouts.push(wk(addDays(today, -3), 'strength_a', [
      { exerciseId: 'hip_thrust', sets: sets(60, [12, 12, 12]) },
      { exerciseId: bench.id, sets: sets(16, [12, 12, 12]) },
    ]));
    expect(suggestionFor(d, hip, hipRx).kind).toBe('increase');
    d.workouts.push(wk(addDays(today, -1), 'strength_b', [{ exerciseId: 'db_rdl', sets: sets(20, [10, 10, 10]), discomfort: { area: 'knee', level: 2 } }]));
    const s = suggestionFor(d, hip, hipRx);
    expect(s.kind).toBe('caution');
    expect(s.kg).toBe(60);
    expect(suggestionFor(d, bench, rx).kind).toBe('increase');
  });
});

describe('training volume and deloads', () => {
  it('counts weekly sets per muscle fractionally', async () => {
    const { weeklySets } = await import('../src/lib/volume');
    const today = toISODate();
    const d = defaultData();
    d.workouts.push(wk(today, 'strength_a', [
      { exerciseId: bench.id, sets: sets(16, [10, 10, 10]) },
      { exerciseId: 'chest_supported_row', sets: sets(20, [10, 10]) },
    ]));
    const v = weeklySets(d, today);
    expect(v.Chest).toBe(3);
    expect(v.Triceps).toBe(1.5);
    expect(v.Back).toBeGreaterThanOrEqual(2);
  });

  it('suggests a lighter week after 6 straight training weeks, and cuts sets but not weight', async () => {
    const { generateProposals, applyProposal } = await import('../src/lib/review');
    const { deloadSession, isDeloadWeek } = await import('../src/lib/deload');
    const today = toISODate();
    const d = defaultData();
    for (let w = 1; w <= 6; w++) for (const off of [0, 2]) d.workouts.push(wk(addDays(weekStart(today), -7 * w + off), 'strength_a', [{ exerciseId: bench.id, sets: sets(16, [10, 10, 10]) }]));
    const p = generateProposals(d, today).find((x) => x.kind === 'deload_week');
    expect(p).toBeTruthy();
    d.proposals.push(p!);
    applyProposal(d, p!.id, true);
    expect(isDeloadWeek(d, today)).toBe(true);
    const main = deloadSession(SESSION_MAP.strength_a).blocks.find((b) => b.kind === 'main')!;
    const orig = SESSION_MAP.strength_a.blocks.find((b) => b.kind === 'main')!;
    expect(main.items[0].sets).toBeLessThan(orig.items[0].sets);
    // One session in a lighter week keeps the streak going.
    expect(weekStreak(d, today)).toBe(0);
    d.workouts.push(wk(weekStart(today), 'strength_a', [{ exerciseId: bench.id, sets: sets(16, [10, 10]) }]));
    expect(weekStreak(d, today)).toBeGreaterThanOrEqual(1);
  });
});

describe('session length', () => {
  it('strength sessions take under 42 minutes, keep the 10-minute rehab block and have no stretching', () => {
    for (const s of SESSIONS.filter((x) => STRENGTH_ROTATION.includes(x.id))) {
      const min = sessionSeconds(s) / 60;
      expect(min).toBeGreaterThanOrEqual(35);
      expect(min).toBeLessThanOrEqual(42);
      expect(s.blocks.some((b) => b.kind === 'cooldown' || b.kind === 'mobility')).toBe(false);
      expect(s.blocks.find((b) => b.kind === 'rehab')!.minutes).toBe(10);
    }
  });
});

describe('weight sessions end with knee rehab and abs in turn', () => {
  it('alternates by weight session, not by day, and stretching is its own recovery day', async () => {
    const { isRehabDay, sessionForDay, addOnForDay } = await import('../src/lib/rehabDays');
    const d = defaultData();
    const a = SESSION_MAP.strength_a;
    const past = (n: number) => addDays(toISODate(), -n);
    expect(isRehabDay(d, past(10))).toBe(true);
    d.workouts.push(wk(past(9), 'strength_a', []));
    expect(isRehabDay(d, past(8))).toBe(false); // next weight session after one done → abs
    d.workouts.push(wk(past(7), 'bike_intervals', [])); // cardio doesn't count
    expect(isRehabDay(d, past(6))).toBe(false);
    d.workouts.push(wk(past(6), 'strength_b', []));
    expect(isRehabDay(d, past(5))).toBe(true);
    const absS = sessionForDay(d, a, past(8));
    expect(absS.blocks.map((b) => b.kind)).toEqual(['warmup', 'shoulder', 'main', 'accessory', 'core']);
    expect(absS.blocks.find((b) => b.title === 'Abs')!.minutes).toBe(10);
    expect(sessionForDay(d, a, past(5)).blocks.at(-1)!.kind).toBe('rehab');
    // Flip swaps which comes next.
    d.settings.rehabFlip = true;
    expect(isRehabDay(d, past(5))).toBe(false);
    d.settings.rehabFlip = false;
    // No add-ons on other days any more.
    expect(addOnForDay(d, SESSION_MAP.bike_intervals, past(5))).toBeNull();
    // Recovery day: stretching + yoga, no rehab, on Sunday.
    const rec = SESSION_MAP.mobility;
    expect(rec.blocks.map((b) => b.title)).toEqual(['Stretching', 'Yoga']);
    expect(WEEK_PLAN.find((p) => p.weekday === 0)!.primary).toBe('mobility');
    for (const b of rec.blocks) for (const i of b.items) expect(getExercise(i.exerciseId).kneeGate).toBeFalsy();
    d.settings.rehabPattern = 'daily';
    expect(isRehabDay(d, past(8))).toBe(true);
  });

  it('starts lighter after weeks off a lift', async () => {
    const { suggestionFor } = await import('../src/lib/session');
    const today = toISODate();
    const d = defaultData();
    d.workouts.push(wk(addDays(today, -30), 'strength_a', [{ exerciseId: bench.id, sets: sets(20, [10, 10, 10]) }]));
    const s = suggestionFor(d, bench, rx);
    expect(s.kind).toBe('reduce');
    expect(s.kg).toBeLessThan(20);
    expect(s.kg).toBeGreaterThanOrEqual(17);
    expect(s.headline).toMatch(/Back after a break/);
    d.workouts[0].date = addDays(today, -60);
    expect(suggestionFor(d, bench, rx).kg).toBeLessThanOrEqual(16);
    d.workouts[0].date = addDays(today, -10);
    expect(suggestionFor(d, bench, rx).kind).not.toBe('reduce');
  });

  it('estimates a starting weight for a swapped lift from a related one', async () => {
    const { suggestionFor } = await import('../src/lib/session');
    const d = defaultData();
    d.workouts.push(wk(addDays(toISODate(), -3), 'strength_a', [{ exerciseId: 'low_incline_db_press', sets: sets(24, [10, 10, 10]) }]));
    const floor = getExercise('db_floor_press');
    const slot: Prescription = { exerciseId: 'low_incline_db_press', sets: 3, repMin: 8, repMax: 12, restSec: 90 };
    const s = suggestionFor(d, floor, slot);
    expect(s.kind).toBe('start');
    expect(s.kg).toBeGreaterThan(14);
    expect(s.kg).toBeLessThan(24);
    expect(s.reason).toMatch(/Low-incline/i);
    // Different equipment: no number guessed, just a reference.
    const machine = getExercise('machine_chest_press');
    const m = suggestionFor(d, machine, slot);
    expect(m.reason).toMatch(/feeler/);
  });

  it('legs day: once a week, main lift rotates leg press → leg curls → lunges', async () => {
    const { sessionForDay } = await import('../src/lib/rehabDays');
    const { resolveWeek } = await import('../src/lib/schedule');
    const { suggestionFor } = await import('../src/lib/session');
    const d = defaultData();
    const legs = SESSION_MAP.legs;
    const ids = (date: string) => sessionForDay(d, legs, date).blocks.flatMap((b) => b.items.map((i) => i.exerciseId));
    const main = (date: string) => ids(date).filter((x) => ['leg_press', 'seated_leg_curl', 'reverse_lunge'].includes(x));
    expect(ids('2026-12-15')).toEqual(expect.arrayContaining(['single_leg_balance', 'step_up', 'leg_press', 'walk']));
    expect(main('2026-12-15')).toEqual(['leg_press']);
    d.workouts.push(wk('2026-12-15', 'legs', [{ exerciseId: 'leg_press', sets: sets(60, [12, 12, 12]) }]));
    expect(main('2026-12-22')).toEqual(['seated_leg_curl']);
    d.workouts.push(wk('2026-12-22', 'legs', []));
    expect(main('2026-12-29')).toEqual(['reverse_lunge']);
    d.workouts.push(wk('2026-12-29', 'legs', []));
    expect(main('2027-01-05')).toEqual(['leg_press']);
    // Three weeks between leg press sessions is the plan, not a break.
    const rx = sessionForDay(d, legs, '2027-01-05').blocks.flatMap((b) => b.items).find((i) => i.exerciseId === 'leg_press')!;
    expect(suggestionFor(d, getExercise('leg_press'), rx).kind).not.toBe('reduce');
    // Done on Tuesday → Saturday of that week isn't a second legs day.
    const sat = resolveWeek(d, '2026-12-15', '2026-12-15').find((x) => x.date === '2026-12-19')!;
    expect(sat.session.id).not.toBe('legs');
  });

  it('each weight session swaps one main lift for a light stability pick', () => {
    const picks: Record<string, string> = { strength_a: 'prone_y_raise', strength_b: 'incline_pushup', strength_c: 'face_pull' };
    for (const [id, ex] of Object.entries(picks)) {
      const main = SESSION_MAP[id].blocks.find((b) => b.kind === 'main')!;
      expect(main.items.filter((i) => i.note?.startsWith('Stability pick'))).toHaveLength(1);
      expect(main.items.some((i) => i.exerciseId === ex)).toBe(true);
    }
  });

  it('upper sessions have no leg exercises (legs have their own day)', () => {
    const legMuscles = ['Quads', 'Glutes', 'Hamstrings'];
    for (const id of STRENGTH_ROTATION) {
      for (const b of SESSION_MAP[id].blocks.filter((x) => x.kind !== 'rehab')) {
        for (const i of b.items) expect(getExercise(i.exerciseId).muscles.some((m) => legMuscles.includes(m)), `${id}: ${i.exerciseId}`).toBe(false);
      }
    }
  });

  it('HIIT: occasional low-impact circuit with a guided timer, no knee-gated moves', () => {
    const h = SESSION_MAP.hiit;
    const iv = h.intervals!;
    expect(iv.filter((x) => x.intensity === 'hard')).toHaveLength(16);
    expect(iv.filter((x) => x.intensity === 'hard').every((x) => x.seconds === 40)).toBe(true);
    const min = iv.reduce((t, x) => t + x.seconds, 0) / 60;
    expect(min).toBeGreaterThan(18);
    expect(min).toBeLessThan(28);
    for (const b of h.blocks) for (const i of b.items) expect(getExercise(i.exerciseId).kneeGate).toBeFalsy();
    // Optional, never the main plan for a day.
    expect(WEEK_PLAN.some((d) => d.primary === 'hiit')).toBe(false);
    expect(WEEK_PLAN.filter((d) => d.optional?.includes('hiit')).length).toBeGreaterThanOrEqual(1);
  });
});

