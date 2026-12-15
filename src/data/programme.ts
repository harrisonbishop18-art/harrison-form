import type { PlanDay, Prescription, SessionBlock, SessionTemplate } from '../lib/types';

/*
 Programme rationale (summarised in-app on the Train screen):

 • 3 resistance sessions a week (A/B/C), full-body-leaning, ~45 min each
   (main lifts in antagonist pairs to fit the time without cutting working sets much). Each muscle group is
   trained ~2–3×/week at ~9–15 hard sets, which research supports as effective
   for hypertrophy in trained-but-not-advanced lifters, while leaving 4 days
   for cardio, walking, mobility and recovery.
 • Double progression: work within a rep range; when every set hits the top of
   the range with good form, the weight goes up a small step (see progression.ts).
 • Shoulder: every session opens with cuff/scapular prep; pressing uses low
   incline, neutral grips and machines; no behind-the-neck or heavy overhead work.
 • Knee (patellar tendon repair, Dec 2025): lower body is hip-dominant
   (RDL, hip thrust, back extension, pull-through). Knee-dominant work is left to
   the prescribed rehab block until a physio clears it.
 • Cardio: one interval bike session and one steady session a week plus walks —
   supports leanness and heart health without eating into recovery.
*/

const p = (exerciseId: string, sets: number, rest: number, extra: Partial<Prescription> = {}): Prescription => ({
  exerciseId,
  sets,
  restSec: rest,
  ...extra,
});

const WARMUP: SessionBlock = {
  kind: 'warmup',
  title: 'Warm-up',
  minutes: 4,
  items: [p('bike_warmup', 1, 0, { seconds: 240 })],
};

/** Legs day main lift: one per session, in this order. */
export const LEGS_ROTATION: Prescription[] = [
  p('leg_press', 3, 90, { repMin: 10, repMax: 15, startKg: 40, rotating: true }),
  p('seated_leg_curl', 3, 75, { repMin: 10, repMax: 15, rotating: true }),
  p('reverse_lunge', 3, 75, { repMin: 8, repMax: 12, perSide: true, rotating: true }),
];
const LEGS_NOTE = 'Rotates each session: leg press → leg curls → lunges.';

const PAIRS = 'Done in pairs to fit ~45 minutes: one set of the first exercise, rest, one set of its partner, rest, repeat. Rests shown are between those alternating sets.';

const kneeRehab = (): SessionBlock => ({
  kind: 'rehab',
  title: 'Knee Rehab',
  minutes: 10,
  items: [p('knee_rehab', 1, 0, { seconds: 600 })],
  note: 'Complete your prescribed knee rehabilitation programme.',
});

/** Abs day: replaces the knee-rehab slot every second day. Floor only, no knee loading. */
export const ABS_BLOCK: SessionBlock = {
  kind: 'core',
  title: 'Abs',
  minutes: 10,
  note: 'Knee rehab is every second day — today is abs. Slow reps, breathe out on the effort.',
  items: [
    p('reverse_crunch', 3, 15, { repMin: 10, repMax: 15 }),
    p('crunch', 2, 20, { repMin: 12, repMax: 15 }),
    p('dead_bug', 2, 10, { repMin: 8, repMax: 10, perSide: true }),
    p('side_plank', 2, 10, { seconds: 20, perSide: true }),
  ],
};

/** Short add-on sessions for days whose main session has no rehab slot. Not part of the weekly plan. */
export const ADD_ON_IDS = ['knee_rehab_day', 'abs_day'];

export const SESSIONS: SessionTemplate[] = [
  {
    id: 'strength_a',
    name: 'Strength A — Upper + Hinge',
    short: 'Strength A',
    type: 'strength',
    minutes: 45,
    focus: 'Chest, back, hamstrings, side delts, biceps',
    why: 'Pairs a press and a row for balanced shoulders, with a hip hinge to train the posterior chain without loading the knee.',
    blocks: [
      WARMUP,
      {
        kind: 'shoulder',
        title: 'Shoulder preparation',
        minutes: 5,
        items: [
          p('band_external_rotation', 1, 15, { repMin: 12, repMax: 12, perSide: true }),
          p('band_pull_apart', 2, 15, { repMin: 15, repMax: 15 }),
        ],
      },
      {
        kind: 'main',
        title: 'Main workout',
        minutes: 20,
        note: PAIRS,
        items: [
          p('low_incline_db_press', 3, 50, { repMin: 8, repMax: 12, startKg: 14, note: 'Pair 1 with the row. Leave 2 good reps in reserve.' }),
          p('chest_supported_row', 3, 50, { repMin: 8, repMax: 12, startKg: 14, note: 'Pair 1 with the press.' }),
          p('db_rdl', 3, 50, { repMin: 8, repMax: 10, startKg: 16, note: 'Pair 2 with the pulldown.' }),
          p('neutral_pulldown', 3, 40, { repMin: 10, repMax: 12, startKg: 40, note: 'Pair 2 with the RDL.' }),
        ],
      },
      {
        kind: 'accessory',
        title: 'Accessories',
        minutes: 7,
        note: 'Alternate between these two to save time.',
        items: [
          p('cable_lateral_raise', 2, 0, { repMin: 12, repMax: 15, perSide: true, startKg: 5 }),
          p('incline_db_curl', 2, 20, { repMin: 10, repMax: 12, startKg: 8 }),
        ],
      },
      kneeRehab(),
      {
        kind: 'core',
        title: 'Core',
        minutes: 3,
        items: [p('dead_bug', 2, 15, { repMin: 8, repMax: 8, perSide: true })],
      },
      {
        kind: 'cooldown',
        title: 'Cooldown',
        minutes: 3,
        items: [p('open_book', 1, 0, { repMin: 6, repMax: 6, perSide: true }), p('hamstring_strap', 1, 0, { seconds: 30, perSide: true })],
      },
    ],
  },
  {
    id: 'strength_b',
    name: 'Strength B — Glutes + Push/Pull',
    short: 'Strength B',
    type: 'strength',
    minutes: 45,
    focus: 'Glutes, hamstrings, chest, back, rear delts',
    why: 'Builds the glutes and hamstrings with knee-friendly hip extension, plus a machine press and cable row that are easy on the shoulders.',
    blocks: [
      WARMUP,
      {
        kind: 'shoulder',
        title: 'Shoulder preparation',
        minutes: 5,
        items: [
          p('band_external_rotation', 1, 15, { repMin: 12, repMax: 12, perSide: true }),
          p('wall_slide', 2, 15, { repMin: 8, repMax: 8 }),
        ],
      },
      {
        kind: 'main',
        title: 'Main workout',
        minutes: 20,
        note: PAIRS,
        items: [
          p('hip_thrust', 3, 60, { repMin: 8, repMax: 12, startKg: 40, note: 'Pair 1 with back extensions. Bar + plates, or a hip thrust machine.' }),
          p('back_extension', 2, 45, { repMin: 12, repMax: 15, note: 'Pair 1 with the hip thrust.' }),
          p('machine_chest_press', 3, 50, { repMin: 8, repMax: 12, startKg: 35, note: 'Pair 2 with the cable row.' }),
          p('seated_cable_row', 3, 50, { repMin: 10, repMax: 12, startKg: 45, note: 'Pair 2 with the chest press.' }),
        ],
      },
      {
        kind: 'accessory',
        title: 'Accessories',
        minutes: 7,
        note: 'Alternate between these two to save time.',
        items: [
          p('face_pull', 2, 30, { repMin: 12, repMax: 15, startKg: 15 }),
          p('hammer_curl', 2, 30, { repMin: 10, repMax: 12, startKg: 10 }),
        ],
      },
      kneeRehab(),
      {
        kind: 'core',
        title: 'Core',
        minutes: 3,
        items: [p('pallof_press', 2, 15, { repMin: 10, repMax: 10, perSide: true })],
      },
      {
        kind: 'cooldown',
        title: 'Cooldown',
        minutes: 3,
        items: [p('figure_four', 1, 0, { seconds: 30, perSide: true }), p('standing_hip_flexor', 1, 0, { seconds: 30, perSide: true })],
      },
    ],
  },
  {
    id: 'strength_c',
    name: 'Strength C — Upper + Hinge',
    short: 'Strength C',
    type: 'strength',
    minutes: 45,
    focus: 'Shoulders, back, glutes, triceps, rear delts',
    why: 'Uses the landmine press as a shoulder-friendly alternative to overhead pressing, single-arm work to fix imbalances, and a light hinge.',
    blocks: [
      WARMUP,
      {
        kind: 'shoulder',
        title: 'Shoulder preparation',
        minutes: 5,
        items: [
          p('band_external_rotation', 1, 15, { repMin: 12, repMax: 12, perSide: true }),
          p('band_pull_apart', 2, 15, { repMin: 15, repMax: 15 }),
        ],
      },
      {
        kind: 'main',
        title: 'Main workout',
        minutes: 20,
        note: PAIRS,
        items: [
          p('landmine_press', 3, 30, { repMin: 8, repMax: 12, perSide: true, startKg: 10, note: 'Pair 1 with the row. Weight = plates added to the bar. Do both arms, then go straight to the row.' }),
          p('one_arm_db_row', 3, 30, { repMin: 10, repMax: 12, perSide: true, startKg: 18, note: 'Pair 1 with the landmine press.' }),
          p('cable_pull_through', 3, 35, { repMin: 12, repMax: 15, startKg: 20, note: 'Pair 2 with the pulldown.' }),
          p('single_arm_pulldown', 2, 30, { repMin: 10, repMax: 12, perSide: true, startKg: 15, note: 'Pair 2 with the pull-through.' }),
        ],
      },
      {
        kind: 'accessory',
        title: 'Accessories',
        minutes: 7,
        note: 'Alternate between these two to save time.',
        items: [
          p('rear_delt_fly', 2, 20, { repMin: 12, repMax: 15, startKg: 15 }),
          p('rope_pushdown', 2, 20, { repMin: 10, repMax: 12, startKg: 15 }),
        ],
      },
      kneeRehab(),
      {
        kind: 'core',
        title: 'Core',
        minutes: 3,
        items: [p('side_plank', 2, 10, { seconds: 30, perSide: true })],
      },
      {
        kind: 'cooldown',
        title: 'Cooldown',
        minutes: 3,
        items: [p('calf_stretch', 1, 0, { seconds: 30, perSide: true }), p('doorway_pec', 1, 0, { seconds: 30, perSide: true })],
      },
    ],
  },
  {
    id: 'bike_intervals',
    name: 'Bike intervals — 8 × 1 min hard',
    short: 'Bike intervals',
    type: 'cardio',
    minutes: 30,
    focus: 'Fitness & conditioning',
    why: 'One short interval session a week improves fitness efficiently. Seated efforts with resistance keep the knee comfortable.',
    blocks: [
      {
        kind: 'cardio',
        title: 'Intervals',
        minutes: 30,
        items: [p('bike_intervals', 1, 0, { seconds: 1800 })],
        note: '5 min easy · 8 × (1 min hard / 1.5 min easy) · 5 min easy. Hard ≈ 7–8/10 effort, seated. Easy ≈ 3/10.',
      },
    ],
    intervals: [
      { label: 'Warm-up', seconds: 300, intensity: 'easy', cue: 'Easy spin, light resistance. Build gradually.' },
      ...Array.from({ length: 8 }).flatMap((_, i) => [
        { label: `Hard ${i + 1}/8`, seconds: 60, intensity: 'hard' as const, cue: 'Add resistance, stay seated. Effort 7–8/10 — hard but controlled.' },
        { label: `Easy ${i + 1}/8`, seconds: 90, intensity: 'easy' as const, cue: 'Drop resistance, spin easy and recover.' },
      ]),
      { label: 'Cooldown', seconds: 300, intensity: 'easy', cue: 'Easy spin. Let your heart rate come down.' },
    ],
  },
  {
    id: 'bike_steady',
    name: 'Steady bike — Easy aerobic ride',
    short: 'Steady bike',
    type: 'cardio',
    minutes: 35,
    focus: 'Aerobic base',
    why: 'Easy, conversational cardio builds your aerobic base and helps you stay lean without interfering with muscle gain.',
    blocks: [
      {
        kind: 'cardio',
        title: 'Steady ride',
        minutes: 35,
        items: [p('bike_steady', 1, 0, { seconds: 2100 })],
        note: 'Effort 4–5/10 — you could hold a conversation. Swap for a 45–60 min walk any time.',
      },
    ],
    intervals: [
      { label: 'Warm-up', seconds: 300, intensity: 'easy', cue: 'Easy spin.' },
      { label: 'Steady', seconds: 1500, intensity: 'moderate', cue: 'Conversational effort, 4–5/10. Smooth pedalling.' },
      { label: 'Cooldown', seconds: 300, intensity: 'easy', cue: 'Ease off.' },
    ],
  },
  {
    id: 'walk',
    name: 'Walk — Brisk, easy pace',
    short: 'Walk',
    type: 'walk',
    minutes: 40,
    focus: 'Recovery & daily activity',
    why: 'Walking adds activity and helps recovery between strength days without adding fatigue.',
    blocks: [
      {
        kind: 'cardio',
        title: 'Walk',
        minutes: 40,
        items: [p('walk', 1, 0, { seconds: 2400 })],
        note: 'Brisk but comfortable. Log it when you\'re done.',
      },
    ],
  },
  {
    id: 'mobility',
    name: 'Stretch & mobility — Hips, back + shoulders',
    short: 'Stretch',
    type: 'mobility',
    minutes: 30,
    focus: 'Mobility, shoulders, hips + knee rehab',
    why: 'A weekly reset for the hips, upper back and shoulders, with your knee rehab.',
    blocks: [
      {
        kind: 'mobility',
        title: 'Stretching',
        minutes: 20,
        items: [
          p('cat_cow', 1, 0, { repMin: 8, repMax: 8 }),
          p('open_book', 1, 0, { repMin: 8, repMax: 8, perSide: true }),
          p('band_external_rotation', 1, 0, { repMin: 12, repMax: 12, perSide: true }),
          p('standing_hip_flexor', 2, 0, { seconds: 30, perSide: true }),
          p('hamstring_strap', 2, 0, { seconds: 30, perSide: true }),
          p('figure_four', 2, 0, { seconds: 30, perSide: true }),
          p('calf_stretch', 1, 0, { seconds: 30, perSide: true }),
          p('doorway_pec', 1, 0, { seconds: 30, perSide: true }),
        ],
      },
      kneeRehab(),
    ],
  },
  {
    id: 'pilates',
    name: 'Home Pilates — Core + glutes',
    short: 'Pilates',
    type: 'pilates',
    minutes: 25,
    focus: 'Core control, glutes, posture',
    why: 'Optional low-impact mat session for core control and hip strength. No kneeling-heavy or deep knee-bend work.',
    blocks: [
      {
        kind: 'pilates',
        title: 'Mat Pilates',
        minutes: 25,
        items: [
          p('pilates_breathing', 1, 0, { repMin: 8, repMax: 8 }),
          p('pilates_bridge', 2, 15, { repMin: 8, repMax: 8 }),
          p('pilates_toe_taps', 2, 15, { repMin: 8, repMax: 8, perSide: true }),
          p('pilates_hundred', 1, 0, { seconds: 60 }),
          p('pilates_clam', 2, 15, { repMin: 12, repMax: 12, perSide: true }),
          p('pilates_side_leg_lift', 2, 15, { repMin: 10, repMax: 10, perSide: true }),
          p('pilates_swimming', 2, 20, { seconds: 30 }),
          p('pilates_spine_twist', 1, 0, { repMin: 6, repMax: 6, perSide: true }),
          p('hamstring_strap', 1, 0, { seconds: 30, perSide: true }),
        ],
      },
    ],
  },
  {
    id: 'legs',
    name: 'Legs + physio',
    short: 'Legs',
    type: 'strength',
    minutes: 40,
    focus: 'Balance, single-leg strength, quads + hamstrings',
    why: 'Your weekly leg and physio session. The main lift rotates each session: leg press, then leg curls, then lunges.',
    blocks: [
      WARMUP,
      { kind: 'mobility', title: 'Balance (physio)', minutes: 5, note: 'Your physio’s balance drills. Each leg.', items: [p('single_leg_balance', 3, 15, { seconds: 30, perSide: true })] },
      { kind: 'main', title: 'Single-leg strength', minutes: 8, items: [p('step_up', 3, 60, { repMin: 8, repMax: 10, perSide: true })] },
      { kind: 'main', title: 'Main lift: leg press', minutes: 8, note: LEGS_NOTE, items: [LEGS_ROTATION[0]] },
      { kind: 'cooldown', title: 'Walk', minutes: 10, items: [p('walk', 1, 0, { seconds: 600 })] },
    ],
  },
  {
    id: 'knee_rehab_day',
    name: 'Knee rehab — 10 min',
    short: 'Knee rehab',
    type: 'mobility',
    minutes: 10,
    focus: 'Your prescribed knee rehab',
    why: 'Knee rehab every second day, as you chose. Abs on the days in between.',
    blocks: [kneeRehab()],
  },
  {
    id: 'abs_day',
    name: 'Abs — 10 min',
    short: 'Abs',
    type: 'mobility',
    minutes: 10,
    focus: 'Abs + deep core',
    why: 'Abs on the days between knee rehab. Floor exercises, no knee loading.',
    blocks: [ABS_BLOCK],
  },
];

export const SESSION_MAP: Record<string, SessionTemplate> = Object.fromEntries(SESSIONS.map((s) => [s.id, s]));
export const STRENGTH_ROTATION = ['strength_a', 'strength_b', 'strength_c'];

/** Weekly structure. 'strength' = next session in the A→B→C rotation. */
export const WEEK_PLAN: PlanDay[] = [
  { weekday: 1, primary: 'strength', label: 'Strength' },
  { weekday: 2, primary: 'bike_intervals', label: 'Bike intervals', optional: ['walk'] },
  { weekday: 3, primary: 'strength', label: 'Strength' },
  { weekday: 4, primary: 'walk', label: 'Walk', optional: ['mobility'] },
  { weekday: 5, primary: 'strength', label: 'Strength' },
  { weekday: 6, primary: 'legs', label: 'Legs + physio', optional: ['bike_steady', 'pilates'] },
  { weekday: 0, primary: 'mobility', label: 'Stretch + check-in' },
];

// ---- Time estimates ----
const WORK_SEC_PER_SET = 40; // average time under tension + setup for a set

export function itemSeconds(item: Prescription): number {
  const sides = item.perSide ? 2 : 1;
  if (item.exerciseId === 'knee_rehab') return item.seconds ?? 600;
  if (item.seconds && item.sets === 1 && !item.repMin && !item.perSide) return item.seconds;
  const work = item.seconds ? item.seconds : item.repMax ? Math.max(25, item.repMax * 3.5) : WORK_SEC_PER_SET;
  const perSet = work * sides + item.restSec;
  return Math.round(item.sets * perSet);
}

/** Minutes shown everywhere: strength is timed from its exercises; other sessions use their stated length. */
export function sessionMinutes(s: SessionTemplate): number {
  return s.type === 'strength' ? Math.round(sessionSeconds(s) / 60) : s.minutes;
}

/** A block's real length from its exercises (at least 1 min). */
export function blockMinutes(b: SessionBlock): number {
  return Math.max(1, Math.round(b.items.reduce((t, i) => t + itemSeconds(i), 0) / 60));
}

export function sessionSeconds(s: SessionTemplate): number {
  return s.blocks.reduce((t, b) => t + b.items.reduce((x, i) => x + itemSeconds(i), 0), 0);
}
