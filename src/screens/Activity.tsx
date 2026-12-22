import { useState } from 'react';
import { Empty, Header, Icon, Section, Sheet, toast } from '../components/ui';
import { update, useData } from '../lib/store';
import type { ActivityLog, ActivityType } from '../lib/types';
import { addDays, prettyDate, relativeDay, toISODate, uid, weekStart } from '../lib/dates';
import { navigate } from '../lib/router';
import { SESSION_MAP } from '../data/programme';

export const ACTIVITY_TYPES: { v: ActivityType; l: string; icon: string; distance?: boolean }[] = [
  { v: 'walk', l: 'Walk', icon: 'walk', distance: true },
  { v: 'run', l: 'Run', icon: 'run', distance: true },
  { v: 'bike', l: 'Bike', icon: 'bike', distance: true },
  { v: 'bike_intervals', l: 'Bike intervals', icon: 'bike', distance: true },
  { v: 'hiit', l: 'HIIT', icon: 'activity' },
  { v: 'cross_trainer', l: 'Cross-trainer', icon: 'activity' },
  { v: 'swim', l: 'Swim', icon: 'activity', distance: true },
  { v: 'stretch', l: 'Stretching', icon: 'stretch' },
  { v: 'pilates', l: 'Pilates', icon: 'stretch' },
  { v: 'other', l: 'Other', icon: 'activity' },
];
export function pace(minutes: number, km?: number): string | null {
  if (!km || !minutes || km <= 0) return null;
  const secs = Math.round((minutes * 60) / km);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}
export const activityLabel = (t: ActivityType) => ACTIVITY_TYPES.find((x) => x.v === t)?.l ?? t;

const RPE_WORDS = ['', 'Very easy', 'Easy', 'Easy', 'Moderate', 'Moderate', 'Somewhat hard', 'Hard', 'Hard', 'Very hard', 'Max'];

export function ActivityForm({ defaults, existing, onDone }: { defaults?: Partial<ActivityLog>; existing?: ActivityLog; onDone: () => void }) {
  const init = existing ?? defaults ?? {};
  const [type, setType] = useState<ActivityType>(init.type ?? 'walk');
  const [minutes, setMinutes] = useState<string>(String(init.minutes ?? 30));
  const [distance, setDistance] = useState<string>(init.distanceKm ? String(init.distanceKm) : '');
  const [rpe, setRpe] = useState<number>(init.rpe ?? (type === 'bike_intervals' ? 7 : type === 'run' ? 6 : 4));
  const [note, setNote] = useState(init.note ?? '');
  const [date, setDate] = useState(init.date ?? toISODate());
  const showDistance = ACTIVITY_TYPES.find((t) => t.v === type)?.distance;

  const save = () => {
    const m = Number(minutes);
    if (!Number.isFinite(m) || m <= 0) return toast('Enter how many minutes');
    const d = distance ? Number(distance) : undefined;
    update((data) => {
      const entry: ActivityLog = {
        id: existing?.id ?? uid('a'),
        date,
        at: existing?.at ?? new Date().toISOString(),
        type,
        minutes: Math.round(m),
        distanceKm: d && Number.isFinite(d) ? d : undefined,
        rpe,
        note: note.trim() || undefined,
        sessionId: existing?.sessionId ?? defaults?.sessionId,
      };
      const i = data.activities.findIndex((a) => a.id === entry.id);
      if (i >= 0) data.activities[i] = entry;
      else data.activities.push(entry);
    });
    toast(existing ? 'Updated' : 'Activity logged');
    onDone();
  };

  return (
    <div className="stack">
      <div className="chips wrap">
        {ACTIVITY_TYPES.map((t) => (
          <button key={t.v} className={`chip-btn ${type === t.v ? 'on' : ''}`} onClick={() => setType(t.v)}>
            {t.l}
          </button>
        ))}
      </div>
      <div className="grid2">
        <label className="numfield">
          <span>Minutes</span>
          <input type="number" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </label>
        {showDistance ? (
          <label className="numfield">
            <span>Distance (km)</span>
            <input type="number" inputMode="decimal" step="0.1" placeholder="optional" value={distance} onChange={(e) => setDistance(e.target.value)} />
          </label>
        ) : (
          <label className="numfield">
            <span>Date</span>
            <input type="date" value={date} max={toISODate()} onChange={(e) => setDate(e.target.value)} />
          </label>
        )}
      </div>
      {showDistance && (
        <label className="numfield">
          <span>Date</span>
          <input type="date" value={date} max={toISODate()} onChange={(e) => setDate(e.target.value)} />
        </label>
      )}
      {type === 'run' && pace(Number(minutes), Number(distance)) && <p className="tiny muted">Pace {pace(Number(minutes), Number(distance))} /km</p>}
      {type === 'run' && <p className="callout knee small"><Icon name="knee" size={16} /><span>Running is high-impact on the repaired tendon. Only run if your physio has cleared it, and log how the knee felt in the notes.</span></p>}
      <label className="numfield">
        <span>Effort: {rpe}/10 — {RPE_WORDS[rpe]}</span>
        <input type="range" min={1} max={10} value={rpe} onChange={(e) => setRpe(Number(e.target.value))} />
      </label>
      <textarea placeholder="Notes (optional) — e.g. resistance level, route, how the knee felt" value={note} onChange={(e) => setNote(e.target.value)} />
      <button className="btn primary" onClick={save}>
        {existing ? 'Save changes' : 'Save activity'}
      </button>
      {existing && (
        <button
          className="btn ghost danger"
          onClick={() => {
            if (!confirm('Delete this activity?')) return;
            update((d) => (d.activities = d.activities.filter((a) => a.id !== existing.id)));
            onDone();
          }}
        >
          Delete
        </button>
      )}
    </div>
  );
}

export function ActivityScreen() {
  const data = useData();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ActivityLog | null>(null);
  const [newType, setNewType] = useState<ActivityType>('walk');
  const today = toISODate();
  const sorted = [...data.activities].sort((a, b) => (a.date === b.date ? (a.at < b.at ? 1 : -1) : a.date < b.date ? 1 : -1));
  const thisWeek = weekStart(today);
  const weeks = [0, 1, 2, 3].map((i) => {
    const start = addDays(thisWeek, -7 * i);
    const end = addDays(start, 6);
    const acts = data.activities.filter((a) => a.date >= start && a.date <= end);
    return { start, mins: acts.reduce((t, a) => t + a.minutes, 0), km: acts.reduce((t, a) => t + (a.distanceKm ?? 0), 0), n: acts.length };
  });
  const maxMins = Math.max(60, ...weeks.map((w) => w.mins));

  return (
    <div className="screen">
      <Header title="Activity" subtitle="Walks, runs & cardio" right={<button className="icon-btn accent" onClick={() => { setEditing(null); setNewType('walk'); setOpen(true); }} aria-label="Log activity"><Icon name="plus" /></button>} />

      <div className="quick-grid four">
        <button className="quick" onClick={() => { setEditing(null); setNewType('walk'); setOpen(true); }}>
          <Icon name="walk" />
          <span>Log a walk</span>
        </button>
        <button className="quick" onClick={() => { setEditing(null); setNewType('run'); setOpen(true); }}>
          <Icon name="run" />
          <span>Log a run</span>
        </button>
        <button className="quick" onClick={() => navigate(`session/bike_intervals/${today}`)}>
          <Icon name="bike" />
          <span>Bike intervals</span>
          <small>{SESSION_MAP.bike_intervals.minutes} min guided</small>
        </button>
        <button className="quick" onClick={() => navigate(`session/bike_steady/${today}`)}>
          <Icon name="bike" />
          <span>Steady bike</span>
          <small>{SESSION_MAP.bike_steady.minutes} min</small>
        </button>
      </div>

      <Section title="Last 4 weeks">
        <div className="card">
          <div className="week-bars">
            {[...weeks].reverse().map((w) => (
              <div key={w.start} className="week-bar">
                <div className="week-bar-col">
                  <div className="week-bar-fill" style={{ height: `${(w.mins / maxMins) * 100}%` }} />
                </div>
                <b>{w.mins}</b>
                <small>{w.start === thisWeek ? 'This wk' : prettyDate(w.start, { day: 'numeric', month: 'short' })}</small>
              </div>
            ))}
          </div>
          <p className="tiny muted center">Minutes of walking & cardio per week{weeks[0].km ? ` · ${weeks[0].km.toFixed(1)} km this week` : ''}</p>
        </div>
      </Section>

      <Section title="History">
        {sorted.length === 0 ? (
          <Empty icon="walk" title="No activities yet">Log a walk, run or ride and it'll show up here.</Empty>
        ) : (
          <div className="list card flush">
            {sorted.slice(0, 60).map((a) => (
              <button key={a.id} className="list-item" onClick={() => { setEditing(a); setOpen(true); }}>
                <Icon name={ACTIVITY_TYPES.find((t) => t.v === a.type)?.icon ?? 'activity'} />
                <div className="grow">
                  <b>{activityLabel(a.type)}</b>
                  <div className="tiny muted">
                    {relativeDay(a.date, today)} · {a.minutes} min{a.distanceKm ? ` · ${a.distanceKm} km` : ''}{a.type === 'run' && pace(a.minutes, a.distanceKm) ? ` · ${pace(a.minutes, a.distanceKm)}/km` : ''}{a.rpe ? ` · effort ${a.rpe}/10` : ''}
                  </div>
                  {a.note && <div className="tiny muted ellipsis">{a.note}</div>}
                </div>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
        )}
      </Section>

      <Sheet open={open} onClose={() => setOpen(false)} title={editing ? 'Edit activity' : 'Log activity'}>
        <ActivityForm key={editing?.id ?? `new-${newType}`} existing={editing ?? undefined} defaults={editing ? undefined : { type: newType }} onDone={() => { setOpen(false); setEditing(null); }} />
      </Sheet>
    </div>
  );
}
