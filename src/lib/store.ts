import { useSyncExternalStore } from 'react';
import type { AppData, ActivityLog, FoodEntry, Observation, RehabExercise, WorkoutLog, CheckIn } from './types';
import { toISODate, uid } from './dates';

/*
 Persistence: one versioned JSON document in localStorage under KEY.
 - Written synchronously on every change, so nothing is lost on refresh/close.
 - Meal photos are stored separately in IndexedDB (photos.ts) to keep this small.
 - Backup/restore: export.ts produces a single JSON file (optionally with photos).
 - Data from FORM v1 (keys formLogs, formMeals, …) is migrated once, non-destructively.
*/

export const KEY = 'form.v2';
export const DATA_VERSION = 2;

export function defaultData(): AppData {
  return {
    version: DATA_VERSION,
    createdAt: new Date().toISOString(),
    profile: {
      name: 'Harrison',
      weightKg: 80,
      goal: 'Build a little muscle while staying lean',
      fitness: 'Fairly fit',
      shoulderNotes: '',
      kneeSurgeryDate: '2025-12-01',
      kneeNotes: 'Patellar tendon rupture — surgical repair 1 Dec 2025.',
    },
    settings: { restTimer: true, theme: 'system', pilatesEvery: 2, rehabPattern: 'alternate', rehabAnchor: toISODate() },
    targets: { mode: 'auto', protein: 145, fibre: 30, surplus: 200 },
    rehabProgramme: [],
    swaps: {},
    nextKg: {},
    deloadWeeks: [],
    savedMeals: [],
    workouts: [],
    activities: [],
    days: {},
    food: [],
    weighIns: [],
    checkIns: [],
    observations: [],
    proposals: [],
    coach: [],
  };
}

/** Fill any fields missing from older/partial data with defaults. */
function withRehabAnchor(s: AppData['settings']): AppData['settings'] {
  // Knee rehab alternates with abs from the first day this setting exists (today = rehab day).
  if (!s.rehabAnchor) s.rehabAnchor = toISODate();
  if (!s.rehabPattern) s.rehabPattern = 'alternate';
  // Lock-screen mode pauses music; move everyone to beeps-over-music unless they pick lock screen again.
  if (s.restAlert === 'lock' && !s.restAlertPicked) delete s.restAlert;
  return s;
}

function migrateKnee(p: AppData['profile']): AppData['profile'] {
  if (p.kneeCleared && !p.kneeClear) p.kneeClear = { loaded_bend: true };
  delete p.kneeCleared;
  return p;
}

export function normalise(raw: Partial<AppData>): AppData {
  const d = defaultData();
  return {
    ...d,
    ...raw,
    version: DATA_VERSION,
    profile: migrateKnee({ ...d.profile, ...(raw.profile ?? {}) }),
    settings: withRehabAnchor({ ...d.settings, ...(raw.settings ?? {}) }),
    targets: { ...d.targets, ...(raw.targets ?? {}) },
    swaps: raw.swaps ?? {},
    nextKg: raw.nextKg ?? {},
    deloadWeeks: raw.deloadWeeks ?? [],
    savedMeals: raw.savedMeals ?? [],
    days: raw.days ?? {},
    workouts: raw.workouts ?? [],
    activities: raw.activities ?? [],
    food: raw.food ?? [],
    weighIns: raw.weighIns ?? [],
    checkIns: (raw.checkIns ?? []).map((c) => ({ ...c, answers: c.answers ?? {}, stats: c.stats ?? { strengthDone: 0, strengthPlanned: 3, cardioMinutes: 0, walkMinutes: 0, activeDays: 0, foodDaysLogged: 0, progressed: [], stalled: [], discomfort: [], rehabDone: 0 } })),
    observations: raw.observations ?? [],
    proposals: raw.proposals ?? [],
    coach: raw.coach ?? [],
    rehabProgramme: raw.rehabProgramme ?? [],
  };
}

// ---------------- v1 migration ----------------
const V1_NAME_MAP: [RegExp, string][] = [
  [/incline dumbbell/i, 'low_incline_db_press'],
  [/chest-supported row/i, 'chest_supported_row'],
  [/lat pulldown|pull-up \/ pulldown|assisted pull/i, 'neutral_pulldown'],
  [/lateral raise/i, 'cable_lateral_raise'],
  [/hammer curl/i, 'hammer_curl'],
  [/curl/i, 'db_curl'],
  [/pressdown|triceps/i, 'rope_pushdown'],
  [/hip thrust/i, 'hip_thrust'],
  [/seated cable row/i, 'seated_cable_row'],
  [/one-arm cable row/i, 'one_arm_db_row'],
  [/chest press/i, 'machine_chest_press'],
  [/landmine/i, 'landmine_press'],
  [/rear-delt/i, 'rear_delt_fly'],
];

function parseLooseDate(s: unknown): Date | null {
  if (typeof s !== 'string' || !s) return null;
  const t = Date.parse(s);
  if (!Number.isNaN(t)) return new Date(t);
  // en-GB style "04/12/2026, 18:22:01"
  const m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?/);
  if (m) return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), Number(m[4] ?? 12), Number(m[5] ?? 0));
  return null;
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export interface LegacyPhoto {
  id: string;
  dataUrl: string;
}

export function migrateV1(storage: Storage, data: AppData): { data: AppData; photos: LegacyPhoto[]; migrated: boolean } {
  const read = (k: string): unknown => {
    try {
      const v = storage.getItem(k);
      return v ? JSON.parse(v) : null;
    } catch {
      return storage.getItem(k);
    }
  };
  const logs = read('formLogs');
  const meals = read('formMeals');
  const acts = read('formActivities');
  const rehab = read('formRehab');
  const checkins = read('checkins');
  const bodyFeel = storage.getItem('bodyFeel');
  const rehabNotes = storage.getItem('rehabNotes');
  const photos: LegacyPhoto[] = [];
  let migrated = false;

  if (Array.isArray(logs) && logs.length) {
    migrated = true;
    const byDate = new Map<string, WorkoutLog>();
    const unmapped: unknown[] = [];
    for (const l of logs as { exercise?: string; weight?: number; reps?: number; when?: string }[]) {
      const when = parseLooseDate(l.when) ?? new Date();
      const exId = V1_NAME_MAP.find(([re]) => re.test(l.exercise ?? ''))?.[1];
      if (!exId) {
        unmapped.push(l);
        continue;
      }
      const date = toISODate(when);
      let w = byDate.get(date);
      if (!w) {
        w = { id: uid('w'), sessionId: 'legacy', sessionName: 'Logged in FORM v1', date, startedAt: when.toISOString(), finishedAt: when.toISOString(), exercises: [], ticks: {}, status: 'done' };
        byDate.set(date, w);
      }
      let ex = w.exercises.find((e) => e.exerciseId === exId);
      if (!ex) {
        ex = { exerciseId: exId, sets: [] };
        w.exercises.push(ex);
      }
      ex.sets.push({ kg: Number(l.weight) || 0, reps: Number(l.reps) || 0, done: true });
    }
    // v1 stored newest first; reverse sets so set order is chronological
    for (const w of byDate.values()) for (const e of w.exercises) e.sets.reverse();
    data.workouts.push(...byDate.values());
    if (unmapped.length) data.legacy = { ...(data.legacy ?? {}), unmappedLogs: unmapped };
  }

  if (Array.isArray(meals) && meals.length) {
    migrated = true;
    for (const m of meals as { type?: string; data?: string; date?: string }[]) {
      const when = parseLooseDate(m.date) ?? new Date();
      const entry: FoodEntry = {
        id: uid('f'),
        date: toISODate(when),
        at: when.toISOString(),
        meal: 'snack',
        text: m.type === 'photo' ? 'Meal photo (from FORM v1)' : String(m.data ?? ''),
        items: [],
        source: 'manual',
        input: m.type === 'photo' ? 'photo' : 'text',
        note: 'Imported from FORM v1 — tap to add nutrition.',
      };
      if (m.type === 'photo' && typeof m.data === 'string') {
        entry.photoId = uid('p');
        photos.push({ id: entry.photoId, dataUrl: m.data });
      }
      data.food.push(entry);
    }
  }

  if (Array.isArray(acts) && acts.length) {
    migrated = true;
    for (const a of acts as { type?: string; minutes?: number; when?: string }[]) {
      const when = parseLooseDate(a.when) ?? new Date();
      const isWalk = /walk/i.test(a.type ?? '');
      const isRun = /run|jog/i.test(a.type ?? '');
      const log: ActivityLog = {
        id: uid('a'),
        date: toISODate(when),
        at: when.toISOString(),
        type: isWalk ? 'walk' : isRun ? 'run' : 'other',
        minutes: Number(a.minutes) || 0,
        note: isWalk || isRun ? undefined : a.type,
      };
      data.activities.push(log);
    }
  }

  if (Array.isArray(rehab) && rehab.length && data.rehabProgramme.length === 0) {
    migrated = true;
    data.rehabProgramme = (rehab as { name?: string; detail?: string }[])
      .filter((r) => r.name)
      .map<RehabExercise>((r) => ({ id: uid('r'), name: String(r.name), dose: String(r.detail ?? '') }));
  }

  const obs: Observation[] = [];
  if (typeof bodyFeel === 'string' && bodyFeel.trim()) obs.push({ id: uid('o'), date: toISODate(), text: bodyFeel.trim() });
  if (typeof rehabNotes === 'string' && rehabNotes.trim()) {
    data.profile.kneeNotes = `${data.profile.kneeNotes}\n${rehabNotes.trim()}`.trim();
  }
  if (obs.length) {
    migrated = true;
    data.observations.push(...obs);
  }

  if (Array.isArray(checkins) && checkins.length) {
    migrated = true;
    for (const c of checkins as Record<string, string>[]) {
      const when = parseLooseDate(c.date) ?? new Date();
      const date = toISODate(when);
      const ci: CheckIn = {
        id: uid('c'),
        date,
        weekStart: date,
        answers: {
          body: c.body ?? '',
          issues: [c.shoulder && `Shoulder: ${c.shoulder}`, c.knee && `Knee: ${c.knee}`].filter(Boolean).join('\n'),
          training: c.training ?? '',
        },
        stats: { strengthDone: 0, strengthPlanned: 3, cardioMinutes: 0, walkMinutes: 0, activeDays: 0, foodDaysLogged: 0, progressed: [], stalled: [], discomfort: [], rehabDone: 0 },
        summary: 'Imported from FORM v1.',
      };
      data.checkIns.push(ci);
    }
  }

  return { data, photos, migrated };
}

// ---------------- Live store ----------------
type Listener = () => void;
let state: AppData;
const listeners = new Set<Listener>();
let saveError: string | null = null;
let pendingLegacyPhotos: LegacyPhoto[] = [];

function hasStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function loadInitial(): AppData {
  if (!hasStorage()) return defaultData();
  const raw = localStorage.getItem(KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      const data = normalise(parsed);
      // Persist one-off defaults (e.g. the rehab/abs anchor) so they don't move day to day.
      if (!parsed?.settings?.rehabAnchor) persist(data);
      return data;
    } catch (e) {
      // Corrupt data: keep a copy so nothing is silently lost, then start fresh.
      localStorage.setItem(`${KEY}.corrupt.${Date.now()}`, raw);
      console.error('FORM: stored data could not be read; a copy was kept.', e);
    }
  }
  const fresh = defaultData();
  const { data, photos, migrated } = migrateV1(localStorage, fresh);
  pendingLegacyPhotos = photos;
  if (migrated) data.legacy = { ...(data.legacy ?? {}), migratedFromV1At: new Date().toISOString() };
  persist(data);
  return data;
}

export function takeLegacyPhotos(): LegacyPhoto[] {
  const p = pendingLegacyPhotos;
  pendingLegacyPhotos = [];
  return p;
}

function persist(d: AppData) {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
    saveError = null;
  } catch (e) {
    saveError = 'Your phone refused to save (storage full?). Export a backup from Settings.';
    console.error(e);
  }
}

export function getState(): AppData {
  if (!state) state = loadInitial();
  return state;
}

export function getSaveError() {
  return saveError;
}

/** Apply a change. `fn` receives a deep copy it may mutate freely. */
export function update(fn: (d: AppData) => void): void {
  const next = structuredClone(getState());
  fn(next);
  state = next;
  persist(state);
  listeners.forEach((l) => l());
}

export function replaceAll(d: AppData): void {
  state = normalise(d);
  persist(state);
  listeners.forEach((l) => l());
}

export function subscribe(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useData(): AppData {
  return useSyncExternalStore(subscribe, getState, getState);
}

// Re-read if another tab changed storage.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY && e.newValue) {
      try {
        state = normalise(JSON.parse(e.newValue));
        listeners.forEach((l) => l());
      } catch {
        /* ignore */
      }
    }
  });
}
