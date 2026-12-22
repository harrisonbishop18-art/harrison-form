// FORM data model. Everything the app stores lives in `AppData` (see store.ts).
// Keep this file the single source of truth for shapes, so future sync
// (e.g. Supabase) or integrations (Apple Health) can map onto it.

export type ISODate = string; // 'YYYY-MM-DD' (local date)
export type ISOTime = string; // full ISO timestamp

// ---------- Exercise library ----------
export type Tracking = 'weight_reps' | 'reps' | 'time' | 'done';
export type BlockKind =
  | 'warmup'
  | 'shoulder'
  | 'main'
  | 'accessory'
  | 'rehab'
  | 'core'
  | 'cooldown'
  | 'cardio'
  | 'mobility'
  | 'pilates';

export interface Exercise {
  id: string;
  name: string;
  muscles: string[];
  equipment: string;
  tracking: Tracking;
  /** Smallest sensible load jump in kg (per dumbbell for dumbbell lifts). */
  increment?: number;
  /** 'per hand' for dumbbells etc. Purely a display hint. */
  loadNote?: string;
  steps: string[];
  cues?: string[];
  shoulder?: string; // shoulder-specific caution / modification
  knee?: string; // knee-specific caution / modification
  /** Ids of sensible substitutes. */
  alternatives?: string[];
  /** Key into the animated figure library (poses.ts). */
  pose: string;
  /** Movement category that needs explicit physio clearance before it can be used. */
  kneeGate?: KneeGate;
  /** Loads the knee/legs: weight increases pause after any recent knee flag. */
  kneeLoad?: boolean;
}

/** Knee movement categories that are locked until the user records physio clearance for each. */
export type KneeGate = 'loaded_bend' | 'single_leg' | 'deep_flex';

export interface Prescription {
  exerciseId: string;
  sets: number;
  /** Rep range for weight/rep exercises, or a single target (min===max). */
  repMin?: number;
  repMax?: number;
  /** Seconds for timed holds/items. */
  seconds?: number;
  perSide?: boolean;
  /** Part of a rotation (done every few weeks) — longer gaps are normal, not a break. */
  rotating?: boolean;
  restSec: number;
  /** Suggested starting load in kg when there is no history. */
  startKg?: number;
  note?: string;
}

export interface SessionBlock {
  kind: BlockKind;
  title: string;
  minutes: number;
  items: Prescription[];
  note?: string;
}

export type SessionType = 'strength' | 'cardio' | 'walk' | 'mobility' | 'pilates' | 'rest';

export interface SessionTemplate {
  id: string;
  name: string;
  short: string;
  type: SessionType;
  minutes: number;
  focus: string;
  why: string;
  blocks: SessionBlock[];
  /** For structured cardio. */
  intervals?: IntervalStep[];
}

export interface IntervalStep {
  label: string;
  seconds: number;
  intensity: 'easy' | 'moderate' | 'hard';
  cue: string;
}

export interface PlanDay {
  weekday: number; // 0 = Sunday … 6 = Saturday (JS getDay)
  primary: string; // session id or 'strength' for the rotating strength slot
  optional?: string[];
  label: string;
}

// ---------- Workout logs ----------
export type Effort = 'easy' | 'good' | 'hard' | 'max';

export interface SetLog {
  kg?: number;
  reps?: number;
  seconds?: number;
  done: boolean;
}

export interface Discomfort {
  area: 'shoulder' | 'knee' | 'other';
  level: 1 | 2 | 3; // mild / moderate / stop
  note?: string;
}

export interface ExerciseLog {
  exerciseId: string; // the exercise actually performed (after swaps)
  slotId?: string; // original prescribed exercise id
  sets: SetLog[];
  effort?: Effort;
  discomfort?: Discomfort;
  note?: string;
  skipped?: boolean;
}

export interface RehabLog {
  done: boolean;
  feel?: 'good' | 'stiff' | 'sore' | 'painful';
  note?: string;
  items?: Record<string, boolean>;
}

export interface WorkoutLog {
  id: string;
  sessionId: string;
  sessionName: string;
  date: ISODate;
  startedAt: ISOTime;
  finishedAt?: ISOTime;
  exercises: ExerciseLog[];
  /** Completed non-logged items (warm-up, mobility etc.) keyed by block/item index. */
  ticks: Record<string, boolean>;
  rehab?: RehabLog;
  note?: string;
  status: 'in_progress' | 'done';
}

// ---------- Activities ----------
export type ActivityType = 'walk' | 'run' | 'bike' | 'bike_intervals' | 'hiit' | 'cross_trainer' | 'swim' | 'stretch' | 'pilates' | 'other';

export interface ActivityLog {
  id: string;
  date: ISODate;
  at: ISOTime;
  type: ActivityType;
  minutes: number;
  distanceKm?: number;
  rpe?: number; // 1-10
  note?: string;
  sessionId?: string;
}

export interface DayStatus {
  /** Plan items explicitly skipped or marked done on a date. */
  skipped?: string[];
  done?: string[];
  /** A different session chosen for this date. */
  swapTo?: string;
}

// ---------- Nutrition ----------
export type FoodSource = 'estimate' | 'ai_estimate' | 'label' | 'manual';
export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
}

export interface FoodItem extends Macros {
  name: string;
  qty?: string;
  grams?: number;
  /** True when the item couldn't be matched and has no estimate yet. */
  unknown?: boolean;
}

export interface FoodEntry {
  id: string;
  date: ISODate;
  at: ISOTime;
  meal: MealSlot;
  text: string;
  items: FoodItem[];
  source: FoodSource;
  input: 'text' | 'voice' | 'photo' | 'quick';
  photoId?: string;
  confidence?: 'low' | 'medium' | 'high';
  note?: string;
}

export interface NutritionTargets {
  mode: 'auto' | 'manual';
  kcal?: number;
  protein: number;
  carbs?: number;
  fat?: number;
  fibre: number;
  /** Extra calories applied on top of estimated maintenance in auto mode. */
  surplus: number;
  /** Maintenance measured from your own food + weight data, once accepted. Overrides the formula in auto mode. */
  measured?: { kcal: number; date: ISODate; foodDays: number; weighIns: number };
}

// ---------- Profile ----------
export interface Profile {
  name: string;
  weightKg: number;
  heightCm?: number;
  age?: number;
  sex?: 'male' | 'female';
  goal: string;
  fitness: string;
  shoulderNotes: string;
  kneeSurgeryDate: ISODate;
  kneeNotes: string;
  /** @deprecated v2.0 single switch — migrated to kneeClear.loaded_bend. */
  kneeCleared?: boolean;
  /** Physio clearance per movement category. Nothing in a category is offered until it's ticked. */
  kneeClear?: Partial<Record<KneeGate, boolean>>;
  /** Limits your physio gave (e.g. "bend to 90° max, no jumping"). Shown on every knee-gated exercise. */
  kneeLimits?: string;
}

export interface RehabExercise {
  id: string;
  name: string;
  dose: string; // e.g. '3 × 15' or '3 × 30 s'
  note?: string;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: FoodItem[];
  source: FoodSource;
}

export interface WeighIn {
  date: ISODate;
  kg: number;
}

export interface CheckIn {
  id: string;
  date: ISODate;
  weekStart: ISODate;
  answers: Record<string, string>;
  stats: WeekStats;
  summary?: string;
  aiSummary?: string;
}

export interface WeekStats {
  strengthDone: number;
  strengthPlanned: number;
  cardioMinutes: number;
  walkMinutes: number;
  activeDays: number;
  foodDaysLogged: number;
  avgKcal?: number;
  avgProtein?: number;
  progressed: string[];
  stalled: string[];
  discomfort: string[];
  rehabDone: number;
}

export interface Observation {
  id: string;
  date: ISODate;
  text: string;
}

export type ProposalStatus = 'pending' | 'accepted' | 'rejected';
export interface Proposal {
  id: string;
  createdAt: ISOTime;
  kind: 'nutrition_kcal' | 'nutrition_maint' | 'swap_exercise' | 'deload' | 'deload_week' | 'schedule' | 'protein';
  title: string;
  reason: string;
  /** Machine-readable payload to apply on accept. */
  payload: Record<string, unknown>;
  status: ProposalStatus;
}

export interface Settings {
  aiCode?: string; // passcode for the AI endpoint (see api/ai.ts)
  lastBackupAt?: ISOTime;
  /** Encrypted cloud backup passphrase (kept on this phone so daily backups run automatically). */
  cloudKey?: string;
  cloudBackupAt?: ISOTime;
  /** 'alternate': weight sessions end with knee rehab and abs in turn (default). 'daily': knee rehab every weight session. */
  rehabPattern?: 'alternate' | 'daily';
  /** Display/input unit for all weights. Data is always stored in kg. */
  weightUnit?: 'kg' | 'lb';
  /** A rehab day; days alternate from here. */
  rehabAnchor?: ISODate;
  /** Swap which of knee rehab / abs comes at the end of the next weight session. */
  rehabFlip?: boolean;
  restTimer: boolean;
  /** How the rest timer alerts: lock-screen countdown (pauses music) or in-app beeps over music. */
  restAlert?: 'lock' | 'beeps';
  /** Set once the user has picked a rest alert since beeps-over-music became the default. */
  restAlertPicked?: boolean;
  theme: 'system' | 'dark' | 'light';
  pilatesEvery: 1 | 2;
}

export interface CoachMessage {
  role: 'user' | 'assistant';
  text: string;
  at: ISOTime;
  tools?: string[];
}

export interface AppData {
  version: number;
  createdAt: ISOTime;
  profile: Profile;
  settings: Settings;
  targets: NutritionTargets;
  rehabProgramme: RehabExercise[];
  /** Permanent exercise substitutions: prescribed id -> replacement id. */
  swaps: Record<string, string>;
  /** One-off weight overrides from accepted deload proposals: exercise id -> kg. */
  nextKg: Record<string, number>;
  /** Week starts (Mondays) of accepted lighter weeks. */
  deloadWeeks: ISODate[];
  /** Favourite meals for one-tap logging. */
  savedMeals: SavedMeal[];
  workouts: WorkoutLog[];
  activities: ActivityLog[];
  days: Record<ISODate, DayStatus>;
  food: FoodEntry[];
  weighIns: WeighIn[];
  checkIns: CheckIn[];
  observations: Observation[];
  proposals: Proposal[];
  coach: CoachMessage[];
  /** Anything carried over from FORM v1 that didn't map cleanly. */
  legacy?: Record<string, unknown>;
}
