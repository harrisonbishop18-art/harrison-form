import type { IntervalStep, PlanDay, Prescription, SessionBlock, SessionTemplate } from '../lib/types';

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

/** HIIT: knee-friendly stations (no jumping, no deep knee bends). */
const HIIT_MOVES = [
  { id: 'hiit_bike_sprint', name: 'Bike sprint', cue: 'Seated, high resistance, spin hard.' },
  { id: 'kb_swing', name: 'Kettlebell swing', cue: 'Snap the hips, soft knees, chest-height swing.' },
  { id: 'battle_ropes', name: 'Battle ropes', cue: 'Fast alternating waves, hips back, knees soft.' },
  { id: 'incline_pushup', name: 'Incline push-ups', cue: 'Steady, full range. Hands on a bench.' },
];
const ROUNDS = 4;
const HIIT_STEPS: IntervalStep[] = [
  { label: 'Warm-up', seconds: 180, intensity: 'easy', cue: 'Easy bike or brisk walk, then a few practice swings.' },
  ...Array.from({ length: ROUNDS }).flatMap((_, r) =>
    HIIT_MOVES.flatMap((m, i) => {
      const lastOfRound = i === HIIT_MOVES.length - 1;
      const next = lastOfRound ? HIIT_MOVES[0] : HIIT_MOVES[i + 1];
      const steps: IntervalStep[] = [{ label: `${m.name} · round ${r + 1}/${ROUNDS}`, seconds: 40, intensity: 'hard', cue: `${m.cue} Effort 8/10.` }];
      if (!(lastOfRound && r === ROUNDS - 1)) steps.push({ label: lastOfRound ? `Round rest — next: ${next.name}` : `Rest — next: ${next.name}`, seconds: lastOfRound ? 60 : 20, intensity: 'easy', cue: lastOfRound ? 'Walk it off, breathe, sip water.' : 'Breathe. Get set for the next move.' });
      return steps;
    }),
  ),
  { label: 'Cooldown', seconds: 120, intensity: 'easy', cue: 'Easy walk or spin. Let your heart rate come down.' },
];
const HIIT_MIN = Math.round(HIIT_STEPS.reduce((t, s) => t + s.seconds, 0) / 60);

const PAIRS = 'Done in pairs to fit ~45 minutes: one set of the first exercise, rest, one set of its partner, rest, repeat. Rests shown are between those alternating sets.';

const kneeRehab = (): SessionBlock => ({
  kind: 'rehab',
  title: 'Knee Rehab',
  minutes: 10,
  items: [p('knee_rehab', 1, 0, { seconds: 600 })],
  note: 'Complete your prescribed knee rehabilitation programme.',
});

/** Abs: replaces the knee-rehab slot every other weight session. Floor only, no knee loading. */
export const ABS_BLOCK: SessionBlock = {
  kind: 'core',
  title: 'Abs',
  minutes: 10,
  note: 'Abs this session, knee rehab next session. Slow reps, breathe out on the effort.',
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
    name: 'Strength A — Upper: chest + back',
    short: 'Strength A',
    type: 'strength',
    minutes: 45,
    focus: 'Chest, back, lats, shoulder stability, side delts',
    why: 'Upper body only — legs have their own day. Pairs a press and a row for balanced shoulders, plus a pulldown and a light Y-raise for shoulder stability.',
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
          p('neutral_pulldown', 3, 50, { repMin: 10, repMax: 12, startKg: 40, note: 'Pair 2 with the Y-raise.' }),
          p('prone_y_raise', 3, 40, { repMin: 10, repMax: 12, note: 'Stability pick — pair 2 with the pulldown. Very light or no weight, slow, pause at the top.' }),
        ],
      },
      {
        kind: 'accessory',
        title: 'Accessory',
        minutes: 4,
        items: [
          p('cable_lateral_raise', 2, 0, { repMin: 12, repMax: 15, perSide: true, startKg: 5 }),
        ],
      },
      kneeRehab(),
    ],
  },
  {
    id: 'strength_b',
    name: 'Strength B — Upper: push + pull',
    short: 'Strength B',
    type: 'strength',
    minutes: 45,
    focus: 'Lats, chest, mid-back, shoulder stability, biceps',
    why: 'Upper body only — legs have their own day. A pulldown with slow push-up-plus for shoulder-blade control, then a machine press and cable row that are easy on the shoulders.',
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
          p('neutral_pulldown', 3, 50, { repMin: 8, repMax: 12, startKg: 40, note: 'Pair 1 with the push-up.' }),
          p('incline_pushup', 2, 45, { repMin: 8, repMax: 12, note: 'Stability pick — pair 1 with the pulldown. Slow (3 s down); at the top push the floor away so your shoulder blades spread (push-up plus).' }),
          p('machine_chest_press', 3, 50, { repMin: 8, repMax: 12, startKg: 35, note: 'Pair 2 with the cable row.' }),
          p('seated_cable_row', 3, 50, { repMin: 10, repMax: 12, startKg: 45, note: 'Pair 2 with the chest press.' }),
        ],
      },
      {
        kind: 'accessory',
        title: 'Accessory',
        minutes: 4,
        items: [
          p('hammer_curl', 2, 30, { repMin: 10, repMax: 12, startKg: 10 }),
        ],
      },
      kneeRehab(),
    ],
  },
  {
    id: 'strength_c',
    name: 'Strength C — Upper: shoulders + back',
    short: 'Strength C',
    type: 'strength',
    minutes: 45,
    focus: 'Shoulders, back, rear delts, shoulder stability',
    why: 'Upper body only — legs have their own day. The landmine press is a shoulder-friendly alternative to overhead pressing; single-arm work fixes imbalances; light face pulls for shoulder health.',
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
          p('face_pull', 3, 35, { repMin: 12, repMax: 15, startKg: 10, note: 'Stability pick — pair 2 with the pulldown. Light, slow, 2 s squeeze at the back.' }),
          p('single_arm_pulldown', 2, 30, { repMin: 10, repMax: 12, perSide: true, startKg: 15, note: 'Pair 2 with the face pull.' }),
        ],
      },
      {
        kind: 'accessory',
        title: 'Accessory',
        minutes: 4,
        items: [
          p('rear_delt_fly', 2, 20, { repMin: 12, repMax: 15, startKg: 15 }),
        ],
      },
      kneeRehab(),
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
    id: 'hiit',
    name: 'HIIT — Low-impact circuit',
    short: 'HIIT',
    type: 'cardio',
    minutes: HIIT_MIN,
    focus: 'Conditioning — no jumping',
    why: 'An occasional hard, short circuit: 40 s on, 20 s off, 4 rounds. Every move is knee-friendly — no jumping, no deep knee bends — so it works the heart and lungs without loading the repaired tendon.',
    blocks: [
      {
        kind: 'cardio',
        title: 'Circuit · 4 rounds',
        minutes: HIIT_MIN,
        note: '3 min warm-up · 4 rounds of 40 s hard / 20 s rest through the 4 moves, 1 min between rounds · 2 min cooldown. Hard ≈ 8/10. Use the guided timer.',
        items: HIIT_MOVES.map((m) => p(m.id, 4, 20, { seconds: 40 })),
      },
    ],
    intervals: HIIT_STEPS,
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
    name: 'Recovery — Stretch + yoga',
    short: 'Recovery',
    type: 'mobility',
    minutes: 25,
    focus: 'Stretching + gentle yoga',
    why: 'Your recovery day: all the stretching lives here now, plus some gentle, knee-friendly yoga. Nothing kneels deep or loads the bent knee.',
    blocks: [
      {
        kind: 'mobility',
        title: 'Stretching',
        minutes: 12,
        items: [
          p('cat_cow', 1, 0, { repMin: 8, repMax: 8 }),
          p('open_book', 1, 0, { repMin: 8, repMax: 8, perSide: true }),
          p('standing_hip_flexor', 2, 0, { seconds: 30, perSide: true }),
          p('hamstring_strap', 2, 0, { seconds: 30, perSide: true }),
          p('figure_four', 2, 0, { seconds: 30, perSide: true }),
          p('calf_stretch', 1, 0, { seconds: 30, perSide: true }),
          p('doorway_pec', 1, 0, { seconds: 30, perSide: true }),
        ],
      },
      {
        kind: 'mobility',
        title: 'Yoga',
        minutes: 12,
        note: 'Slow breathing through the nose. Ease into each pose — no forcing.',
        items: [
          p('downward_dog', 3, 10, { seconds: 30 }),
          p('sphinx', 2, 10, { seconds: 30 }),
          p('thread_needle', 1, 0, { seconds: 30, perSide: true }),
          p('tree_pose', 2, 0, { seconds: 30, perSide: true }),
          p('forward_fold', 2, 10, { seconds: 30 }),
          p('pilates_spine_twist', 1, 0, { repMin: 6, repMax: 6, perSide: true }),
          p('legs_up_wall', 1, 0, { seconds: 120 }),
        ],
      },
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
    why: 'Your prescribed knee rehab on its own.',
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
  { weekday: 2, primary: 'bike_intervals', label: 'Bike intervals', optional: ['walk', 'hiit'] },
  { weekday: 3, primary: 'strength', label: 'Strength' },
  { weekday: 4, primary: 'walk', label: 'Walk', optional: ['hiit'] },
  { weekday: 5, primary: 'strength', label: 'Strength' },
  { weekday: 6, primary: 'legs', label: 'Legs + physio', optional: ['bike_steady', 'pilates'] },
  { weekday: 0, primary: 'mobility', label: 'Recovery: stretch + yoga' },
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
