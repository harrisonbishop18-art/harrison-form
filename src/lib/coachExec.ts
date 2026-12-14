import { EXERCISES, EXERCISE_MAP } from '../data/exercises';
import { SESSIONS } from '../data/programme';
import type { AppData } from './types';
import { addDays, toISODate, weekStart } from './dates';
import { resolveWeek, catchUpSuggestion } from './schedule';
import { describeSets, exerciseHistory, topKg, bestE1rm, doneSets } from './progression';
import { dayEntries, dayTotals, frequentEntries, resolveTargets, roundMacros } from './nutrition';
import { generateProposals, insights, weekStats, weightTrend } from './review';
import { suggestionFor } from './session';

const clamp = (n: unknown, def: number, max: number) => Math.min(max, Math.max(1, Number(n) || def));

/** Runs a coach tool against local data. Returns JSON-serialisable output. */
export function runCoachTool(data: AppData, name: string, input: Record<string, unknown>): unknown {
  const today = toISODate();
  switch (name) {
    case 'get_profile':
      return {
        today,
        profile: data.profile,
        note: `All weights in this data are kg. The user prefers ${data.settings.weightUnit === 'lb' ? 'pounds (lb) — convert when you reply (1 kg = 2.2046 lb)' : 'kg'}.`,
        targets: resolveTargets(data.profile, data.targets),
        kneeRehabProgramme: data.rehabProgramme.length ? data.rehabProgramme : 'Not entered yet — placeholder shown in sessions.',
        exerciseSwaps: Object.entries(data.swaps).map(([from, to]) => `${EXERCISE_MAP[from]?.name} → ${EXERCISE_MAP[to]?.name}`),
      };
    case 'get_schedule': {
      const fmt = (d: ReturnType<typeof resolveWeek>[number]) => ({
        date: d.date,
        session: d.session.name,
        state: d.state,
        optional: d.optional.map((o) => o.name),
      });
      return {
        today,
        thisWeek: resolveWeek(data, today).map(fmt),
        nextWeek: resolveWeek(data, addDays(weekStart(today), 7)).map(fmt),
        catchUp: catchUpSuggestion(data, today),
      };
    }
    case 'get_training_history': {
      const from = addDays(today, -clamp(input.days, 28, 180));
      return data.workouts
        .filter((w) => w.date >= from)
        .sort((a, b) => (a.date < b.date ? 1 : -1))
        .map((w) => ({
          date: w.date,
          session: w.sessionName,
          status: w.status,
          durationMin: w.finishedAt ? Math.round((Date.parse(w.finishedAt) - Date.parse(w.startedAt)) / 60000) : undefined,
          exercises: w.exercises
            .filter((e) => doneSets(e).length || e.skipped)
            .map((e) => ({
              name: EXERCISE_MAP[e.exerciseId]?.name ?? e.exerciseId,
              sets: e.skipped ? 'skipped' : describeSets(e, EXERCISE_MAP[e.exerciseId]?.tracking ?? 'weight_reps'),
              effort: e.effort,
              discomfort: e.discomfort,
              note: e.note,
            })),
          kneeRehab: w.rehab,
          note: w.note,
        }));
    }
    case 'get_exercise_progress': {
      const q = String(input.exercise ?? '').toLowerCase();
      const words = q.split(/\s+/).filter(Boolean);
      const ex = EXERCISES.find((e) => e.name.toLowerCase() === q) ?? EXERCISES.find((e) => words.every((w) => e.name.toLowerCase().includes(w)));
      if (!ex) return { error: `No exercise matching "${input.exercise}". Known: ${EXERCISES.filter((e) => e.tracking === 'weight_reps').map((e) => e.name).join(', ')}` };
      const hist = exerciseHistory(data.workouts, ex.id);
      const rx = SESSIONS.flatMap((s) => s.blocks.flatMap((b) => b.items)).find((i) => i.exerciseId === ex.id || data.swaps[i.exerciseId] === ex.id);
      return {
        exercise: ex.name,
        sessions: hist.map((h) => ({ date: h.date, sets: describeSets(h.log, ex.tracking), topKg: topKg(h.log), est1RM: bestE1rm(h.log), effort: h.log.effort, discomfort: h.log.discomfort })),
        prescription: rx ? `${rx.sets} × ${rx.repMin}–${rx.repMax}` : 'not in the current programme',
        nextSuggestion: rx ? suggestionFor(data, ex, rx) : undefined,
      };
    }
    case 'get_nutrition': {
      const n = clamp(input.days, 7, 60);
      const days = Array.from({ length: n }, (_, i) => addDays(today, -i));
      const rows = days.map((d) => ({ date: d, entries: dayEntries(data, d).length, ...roundMacros(dayTotals(data, d)) }));
      const logged = rows.filter((r) => r.entries > 0);
      const avg = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => (logged.length ? Math.round(logged.reduce((t, r) => t + r[k], 0) / logged.length) : null);
      return {
        targets: resolveTargets(data.profile, data.targets),
        daysLogged: logged.length,
        averagesOnLoggedDays: { kcal: avg('kcal'), protein: avg('protein'), carbs: avg('carbs'), fat: avg('fat') },
        days: rows,
        frequentFoods: frequentEntries(data, 8).map((e) => e.text),
      };
    }
    case 'get_food_log': {
      const date = typeof input.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.date) ? input.date : today;
      return {
        date,
        totals: roundMacros(dayTotals(data, date)),
        entries: dayEntries(data, date).map((e) => ({ meal: e.meal, text: e.text, source: e.source, items: e.items })),
      };
    }
    case 'get_activity': {
      const from = addDays(today, -clamp(input.days, 14, 90));
      return data.activities.filter((a) => a.date >= from).sort((a, b) => (a.at < b.at ? 1 : -1));
    }
    case 'get_checkins':
      return {
        checkIns: [...data.checkIns].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, clamp(input.limit, 4, 20)),
        bodyObservations: [...data.observations].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 20),
      };
    case 'get_weekly_review':
      return {
        thisWeek: weekStats(data, today),
        lastWeek: weekStats(data, addDays(today, -7)),
        weightTrend: weightTrend(data),
        insights: insights(data),
        pendingProposals: [...data.proposals.filter((p) => p.status === 'pending'), ...generateProposals(data)].map((p) => ({ title: p.title, reason: p.reason })),
      };
    default:
      return { error: `Unknown tool ${name}` };
  }
}
