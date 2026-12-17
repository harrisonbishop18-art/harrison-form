import { fmtDelta, fromUnit, toggleUnit, toUnit, unit } from '../lib/units';
import { HealthImportButton } from '../components/HealthImport';
import { MUSCLE_ORDER, SET_BAND, weeklySets } from '../lib/volume';
import { useEffect, useState } from 'react';
import { EXERCISE_MAP } from '../data/exercises';
import { SESSIONS } from '../data/programme';
import { BarChart, LineChart } from '../components/Chart';
import { Empty, Header, Icon, Section, Sheet, toast } from '../components/ui';
import { update, useData } from '../lib/store';
import type { AppData } from '../lib/types';
import { addDays, prettyDate, relativeDay, toISODate, uid, weekStart } from '../lib/dates';
import { applyProposal, checkInPatterns, generateProposals, insights, weightTrend } from '../lib/review';
import { bestE1rm, describeSets, exerciseHistory, topKg } from '../lib/progression';
import { navigate } from '../lib/router';
import { suggestionFor } from '../lib/session';
import { HowTo } from './Session';
import { STRENGTH_ROTATION } from '../data/programme';

function trackedExercises(data: AppData): string[] {
  const ids = new Set<string>();
  for (const w of data.workouts) if (w.status === 'done') for (const e of w.exercises) if (EXERCISE_MAP[e.exerciseId]?.tracking === 'weight_reps' && e.sets.some((s) => s.done)) ids.add(e.exerciseId);
  return [...ids];
}

export function ProgressScreen() {
  const data = useData();
  const today = toISODate();
  const [weighOpen, setWeighOpen] = useState(false);
  const [obsOpen, setObsOpen] = useState(false);

  // Persist newly generated proposals so they can be accepted/rejected.
  useEffect(() => {
    const fresh = generateProposals(data, today);
    if (fresh.length) update((d) => d.proposals.push(...fresh));
  }, [data, today]);

  const pending = data.proposals.filter((p) => p.status === 'pending');
  const notes = insights(data, today);
  const exIds = trackedExercises(data);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(weekStart(today), -7 * (7 - i)));
  const sessionsPerWeek = weeks.map((s) => ({
    label: prettyDate(s, { day: 'numeric', month: 'short' }).replace(' ', ' '),
    value: data.workouts.filter((w) => w.status === 'done' && (STRENGTH_ROTATION.includes(w.sessionId) || w.sessionId === 'legacy') && w.date >= s && w.date <= addDays(s, 6)).length,
  }));
  const weighIns = [...data.weighIns].sort((a, b) => (a.date < b.date ? -1 : 1)).slice(-40);
  const trend = weightTrend(data);
  const patterns = checkInPatterns(data.checkIns);
  const checkIns = [...data.checkIns].sort((a, b) => (a.date < b.date ? 1 : -1));
  const obs = [...data.observations].sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <div className="screen">
      <Header title="Progress" subtitle="Trends & reviews" right={<button className="icon-btn" onClick={() => navigate('coach')} aria-label="Coach"><Icon name="coach" /></button>} />

      {pending.length > 0 && (
        <Section title="Suggested adjustments">
          {pending.map((p) => (
            <div key={p.id} className="card proposal">
              <div className="row"><Icon name="spark" size={18} /><b>{p.title}</b></div>
              <p className="small">{p.reason}</p>
              <div className="row gap">
                <button className="btn primary" onClick={() => { update((d) => applyProposal(d, p.id, true)); toast('Applied'); }}>Accept</button>
                <button className="btn ghost" onClick={() => update((d) => applyProposal(d, p.id, false))}>Not now</button>
              </div>
            </div>
          ))}
        </Section>
      )}

      {notes.length > 0 && (
        <Section title="Insights">
          <div className="card">
            <ul className="insights">{notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
        </Section>
      )}

      <Section title="Consistency" action={<span className="tiny muted">strength sessions / week</span>}>
        <div className="card">
          <BarChart bars={sessionsPerWeek} max={3} target={3} ariaLabel="Strength sessions per week, last 8 weeks" />
        </div>
      </Section>

      <Section title="Sets per muscle" action={<span className="tiny muted">last 7 days · aim {SET_BAND.min}–{SET_BAND.max}</span>}>
        <MuscleSets data={data} />
      </Section>

      <Section title="Strength">
        {exIds.length === 0 ? (
          <Empty icon="train" title="No lifts logged yet">Finish your first strength session and your progress appears here.</Empty>
        ) : (
          <div className="card flush list">
            {exIds.map((id) => {
              const h = exerciseHistory(data.workouts, id);
              const first = h[h.length - 1];
              const last = h[0];
              const diff = (topKg(last.log) ?? 0) - (topKg(first.log) ?? 0);
              return (
                <button key={id} className="list-item" onClick={() => navigate(`exercise/${id}`)}>
                  <div className="grow">
                    <b>{EXERCISE_MAP[id].name}</b>
                    <div className="tiny muted">{describeSets(last.log, 'weight_reps')} · {relativeDay(last.date)}</div>
                  </div>
                  {h.length > 1 && <span className={`delta ${diff > 0 ? 'up' : diff < 0 ? 'down' : ''}`}>{fmtDelta(diff)}</span>}
                  <Icon name="chevron" size={16} />
                </button>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Body weight" action={<div className="row" style={{ gap: 6 }}><HealthImportButton className="pill" label="Health" /><button className="pill" onClick={() => setWeighOpen(true)}><Icon name="plus" size={14} /> Weigh-in</button></div>}>
        <div className="card">
          {weighIns.length >= 2 ? (
            <LineChart points={weighIns.map((w) => ({ x: prettyDate(w.date, { day: 'numeric', month: 'short' }), y: toUnit(w.kg) }))} unit={` ${unit()}`} ariaLabel="Body weight trend" />
          ) : (
            <p className="small muted">Optional. Weighing in a few times a week (same time, e.g. morning) lets FORM check whether your calories suit lean muscle gain. Single weigh-ins never change your targets.</p>
          )}
          {trend && <p className="tiny muted">Trend: {fmtDelta(trend.slopePerWeek, unit(), 2)}/week over 4 weeks.</p>}
        </div>
      </Section>

      <Section title="Body observations" action={<button className="pill" onClick={() => setObsOpen(true)}><Icon name="plus" size={14} /> Add</button>}>
        {obs.length ? (
          <div className="card timeline">
            {obs.slice(0, 12).map((o) => (
              <div key={o.id} className="tl-item">
                <small>{prettyDate(o.date)}</small>
                <p>{o.text}</p>
              </div>
            ))}
          </div>
        ) : (
          <Empty icon="edit" title="No observations yet">In your own words — e.g. “Shoulders are looking bigger”. No measurements needed.</Empty>
        )}
      </Section>

      <Section title="Weekly check-ins" action={<button className="pill" onClick={() => navigate('checkin')}>Check in</button>}>
        {patterns.length > 0 && (
          <div className="card">
            <div className="eyebrow">Recurring themes</div>
            {patterns.map((p) => (
              <div key={p.label} className="pattern"><span>{p.label}</span><b>{p.count} of last {p.of}</b></div>
            ))}
          </div>
        )}
        {checkIns.length ? (
          <div className="card flush list">
            {checkIns.slice(0, 8).map((c) => (
              <details key={c.id} className="checkin-item">
                <summary>
                  <b>Week of {prettyDate(c.weekStart)}</b>
                  {c.stats && <span className="tiny muted">{c.stats.strengthDone}/{c.stats.strengthPlanned} sessions</span>}
                </summary>
                {c.aiSummary && <div className="ai-summary">{c.aiSummary}</div>}
                {c.summary && <p className="small">{c.summary}</p>}
                {Object.entries(c.answers).filter(([, v]) => v?.trim()).map(([k, v]) => (
                  <p key={k} className="small"><b className="cap">{k}:</b> {v}</p>
                ))}
              </details>
            ))}
          </div>
        ) : (
          <Empty icon="calendar" title="No check-ins yet">Every Sunday, a quick look back at the week.</Empty>
        )}
      </Section>

      <WeighInSheet open={weighOpen} onClose={() => setWeighOpen(false)} />
      <ObservationSheet open={obsOpen} onClose={() => setObsOpen(false)} />
    </div>
  );
}

function WeighInSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useData();
  const [kg, setKg] = useState('');
  const [date, setDate] = useState(toISODate());
  return (
    <Sheet open={open} onClose={onClose} title="Log weigh-in">
      <div className="stack">
        <div className="grid2">
          <label className="numfield"><span>Weight (<button type="button" className="unit-toggle" onClick={(e) => { e.preventDefault(); const was = unit(); const n = Number(kg); toggleUnit(); if (n) setKg(String(Math.round(toUnit(fromUnit(n, was)) * 10) / 10)); }} aria-label={`Weight in ${unit()}. Tap to switch to ${unit() === 'kg' ? 'lb' : 'kg'}`}>{unit()} ⇄</button>)</span><input type="number" inputMode="decimal" step="0.1" placeholder={String(toUnit(data.profile.weightKg))} value={kg} onChange={(e) => setKg(e.target.value)} /></label>
          <label className="numfield"><span>Date</span><input type="date" value={date} max={toISODate()} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <button className="btn primary" onClick={() => {
          const v = fromUnit(Number(kg));
          if (!v || v < 30 || v > 250) return toast(`Enter a weight in ${unit()}`);
          update((d) => {
            d.weighIns = d.weighIns.filter((w) => w.date !== date);
            d.weighIns.push({ date, kg: v });
            const latest = [...d.weighIns].sort((a, b) => (a.date < b.date ? 1 : -1))[0];
            d.profile.weightKg = latest.kg;
          });
          setKg('');
          onClose();
          toast('Saved');
        }}>Save</button>
      </div>
    </Sheet>
  );
}

export function ObservationSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [text, setText] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="Body observation">
      <div className="stack">
        <textarea placeholder="e.g. “Feeling leaner around my waist”, “Arms are looking more developed”" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn primary" onClick={() => {
          if (!text.trim()) return;
          update((d) => d.observations.push({ id: uid('o'), date: toISODate(), text: text.trim() }));
          setText('');
          onClose();
          toast('Saved');
        }}>Save</button>
      </div>
    </Sheet>
  );
}

export function ExerciseDetail({ id }: { id: string }) {
  const data = useData();
  const ex = EXERCISE_MAP[id];
  if (!ex) return <div className="screen"><Header title="Not found" /></div>;
  const hist = exerciseHistory(data.workouts, id);
  const chron = [...hist].reverse();
  const rx = SESSIONS.flatMap((s) => s.blocks.flatMap((b) => b.items)).find((i) => i.exerciseId === id || data.swaps[i.exerciseId] === id);
  const sug = rx ? suggestionFor(data, ex, rx) : null;
  return (
    <div className="screen">
      <Header title={ex.name} subtitle="Exercise" left={<button className="icon-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>} />
      {sug && (
        <div className="card">
          <div className="eyebrow">Next time</div>
          <b>{sug.headline}</b>
          <p className="small muted">{sug.reason}</p>
        </div>
      )}
      {chron.length >= 2 && (
        <Section title="Top set weight">
          <div className="card">
            <LineChart points={chron.map((h) => ({ x: prettyDate(h.date, { day: 'numeric', month: 'short' }), y: toUnit(topKg(h.log) ?? 0), note: describeSets(h.log, ex.tracking) }))} unit={` ${unit()}`} ariaLabel={`${ex.name} top set weight over time`} />
          </div>
        </Section>
      )}
      {chron.length >= 2 && (
        <Section title="Estimated 1-rep max">
          <div className="card">
            <LineChart points={chron.map((h) => ({ x: prettyDate(h.date, { day: 'numeric', month: 'short' }), y: toUnit(bestE1rm(h.log)) }))} unit={` ${unit()}`} ariaLabel={`${ex.name} estimated one-rep max over time`} />
            <p className="tiny muted">Calculated from your best set (Epley formula) — a way to compare sets with different reps. Not a target to test.</p>
          </div>
        </Section>
      )}
      <Section title="History">
        {hist.length ? (
          <div className="card flush table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Sets</th><th>Effort</th></tr></thead>
              <tbody>
                {hist.map((h) => (
                  <tr key={h.workoutId}>
                    <td>{prettyDate(h.date, { day: 'numeric', month: 'short' })}</td>
                    <td>{describeSets(h.log, ex.tracking)}{h.log.discomfort ? ` ⚑ ${h.log.discomfort.area}` : ''}</td>
                    <td className="cap">{h.log.effort ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty icon="train" title="No history yet" />
        )}
      </Section>
      <Section title="How to">
        <div className="card"><HowTo ex={ex} /></div>
      </Section>
    </div>
  );
}

function MuscleSets({ data }: { data: AppData }) {
  const sets = weeklySets(data);
  const top = Math.max(24, ...Object.values(sets));
  return (
    <div className="card muscle-sets">
      {MUSCLE_ORDER.map((m) => {
        const n = sets[m];
        const state = n >= SET_BAND.min && n <= SET_BAND.max ? 'in' : n > SET_BAND.max ? 'over' : 'under';
        return (
          <div key={m} className={`ms-row ${state}`}>
            <span className="ms-name">{m}</span>
            <span className="ms-track" aria-hidden="true">
              <span className="ms-band" style={{ left: `${(SET_BAND.min / top) * 100}%`, width: `${((SET_BAND.max - SET_BAND.min) / top) * 100}%` }} />
              <span className="ms-fill" style={{ width: `${Math.min(100, (n / top) * 100)}%` }} />
            </span>
            <span className="ms-num">{n}</span>
          </div>
        );
      })}
      <p className="tiny muted">Hard sets, counted ½ for muscles that only assist. Quads stay low on purpose until your physio clears loaded knee work.</p>
    </div>
  );
}
