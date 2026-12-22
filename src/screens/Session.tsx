import { useEffect, useMemo, useRef, useState } from 'react';
import { EXERCISE_MAP } from '../data/exercises';
import { useWakeLock } from '../lib/wakeLock';
import { blockMinutes, itemSeconds, sessionMinutes, SESSION_MAP } from '../data/programme';
import { Figure } from '../components/Figure';
import { Bar, fmtClock, fmtMin, Header, Icon, Sheet, toast } from '../components/ui';
import { update, useData } from '../lib/store';
import type { AppData, Discomfort, Effort, Exercise, ExerciseLog, Prescription, RehabLog, SessionBlock, SetLog, WorkoutLog } from '../lib/types';
import { describeSets, exerciseHistory, newPRs, doneSets, volume } from '../lib/progression';
import { itemKey, newWorkout, slotExercise, suggestionFor, workoutFor } from '../lib/session';
import { prettyDate, relativeDay, toISODate, uid } from '../lib/dates';
import { navigate } from '../lib/router';
import { startRestSound, stopRestSound } from '../lib/restAudio';
import { fmtW, fromUnit, toggleUnit, toUnit, unit } from '../lib/units';
import { gateLabel, kneeLocked } from '../lib/knee';
import { deloadSession, isDeloadWeek } from '../lib/deload';
import { sessionForDay } from '../lib/rehabDays';
import { ActivityForm } from './Activity';

const BLOCK_ICON: Record<string, string> = { warmup: 'activity', shoulder: 'shoulder', main: 'train', accessory: 'train', rehab: 'knee', core: 'spark', cooldown: 'stretch', cardio: 'bike', mobility: 'stretch', pilates: 'stretch' };

function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

function rxLabel(ex: Exercise, rx: Prescription): string {
  const side = rx.perSide ? ' / side' : '';
  if (ex.id === 'knee_rehab') return '10 min';
  if (rx.seconds && (ex.tracking === 'time' || !rx.repMin)) return rx.sets > 1 ? `${rx.sets} × ${rx.seconds}s${side}` : rx.seconds >= 120 ? `${Math.round(rx.seconds / 60)} min` : `${rx.seconds}s${side}`;
  const reps = rx.repMin === rx.repMax ? `${rx.repMax}` : `${rx.repMin}–${rx.repMax}`;
  return `${rx.sets} × ${reps}${side}`;
}

/** Find this slot's log in the workout (keyed by prescribed id). */
function logFor(w: WorkoutLog | undefined, rx: Prescription): ExerciseLog | undefined {
  return w?.exercises.find((e) => (e.slotId ?? e.exerciseId) === rx.exerciseId);
}

function isItemComplete(w: WorkoutLog | undefined, rx: Prescription, ex: Exercise, key: string, rxSets: number): boolean {
  if (!w) return false;
  if (ex.id === 'knee_rehab') return !!w.rehab?.done;
  if (ex.tracking === 'done') return !!w.ticks[key];
  const log = logFor(w, rx);
  if (!log) return !!w.ticks[key];
  if (log.skipped) return true;
  return log.sets.filter((s) => s.done).length >= rxSets || !!w.ticks[key];
}

export function SessionScreen({ sessionId, date }: { sessionId: string; date: string }) {
  const data = useData();
  const base = SESSION_MAP[sessionId];
  const deload = isDeloadWeek(data, date);
  const forDay = base ? sessionForDay(data, base, date) : base;
  const session = useMemo(() => (forDay && deload ? deloadSession(forDay) : forDay), [forDay, deload]);
  const workout = workoutFor(data, date, sessionId);
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const restLabel = useRef('');
  const skipRest = () => {
    stopRestSound();
    setRestUntil(null);
  };
  useEffect(() => () => stopRestSound(), []);
  const [finishOpen, setFinishOpen] = useState(false);
  const [logCardio, setLogCardio] = useState(false);
  useTick(1000);
  useWakeLock(!!workout && workout.status !== 'done');

  const items = useMemo(() => {
    if (!session) return [];
    return session.blocks.flatMap((b, bi) => b.items.map((rx, ii) => ({ b, bi, rx, ii, key: itemKey(bi, ii) })));
  }, [session]);

  // Rest timer finished → clear it (the beeps are scheduled by restAudio).
  const restLeft = restUntil ? Math.ceil((restUntil - Date.now()) / 1000) : 0;
  const beeped = useRef(false);
  useEffect(() => {
    if (restUntil && restLeft <= 0 && !beeped.current) {
      beeped.current = true;
      setTimeout(skipRest, 1500);
    }
    if (restUntil && restLeft > 0) beeped.current = false;
  }, [restLeft, restUntil]);

  if (!session) return <div className="screen"><Header title="Session not found" left={<BackBtn />} /></div>;

  const isCardio = session.type === 'cardio' || session.type === 'walk';
  const started = !!workout;
  const done = workout?.status === 'done';
  const completeFlags = items.map(({ rx, key }) => {
    const ex = slotExercise(data, rx);
    return isItemComplete(workout, rx, ex, key, rx.sets);
  });
  const completed = completeFlags.filter(Boolean).length;
  const itemsSec = items.reduce((t, { rx }) => t + itemSeconds(rx), 0);
  const plannedSec = sessionMinutes(session) * 60;
  const remainingSec = Math.round((items.reduce((t, { rx }, i) => (completeFlags[i] ? t : t + itemSeconds(rx)), 0) * plannedSec) / Math.max(1, itemsSec));
  const elapsed = workout ? Math.round(((workout.finishedAt ? Date.parse(workout.finishedAt) : Date.now()) - Date.parse(workout.startedAt)) / 1000) : 0;

  const mutate = (fn: (w: WorkoutLog, d: AppData) => void) =>
    update((d) => {
      let w = d.workouts.find((x) => x.date === date && x.sessionId === sessionId);
      if (!w) {
        w = newWorkout(session, date);
        d.workouts.push(w);
      }
      fn(w, d);
    });

  const start = () => {
    mutate(() => {});
    toast('Workout started — your progress saves automatically');
  };

  const setRest = (sec: number) => {
    const s = Math.max(1, Math.round(sec));
    setRestUntil(Date.now() + s * 1000);
    startRestSound(s, restLabel.current, skipRest);
  };
  const startRest = (sec: number, label = '') => {
    if (!data.settings.restTimer || sec <= 0) return;
    restLabel.current = label;
    setRest(sec);
  };

  return (
    <div className="screen session">
      <Header title={session.short} subtitle={`${relativeDay(date)} · ${prettyDate(date)}`} left={<BackBtn />} />
      {deload && session.type === 'strength' && (
        <div className="callout"><Icon name="spark" size={16} /><p><b>Lighter week.</b> Fewer sets on the weighted lifts, same weights, finish each set with 3–4 reps in the tank.</p></div>
      )}
      {started && !done && (
        <div className="live-bar" role="status">
          <span className="live-dot" aria-hidden="true" />
          <b className="live-time">{fmtClock(elapsed)}</b>
          <span className="live-count">{completed}/{items.length} done</span>
          <button className="live-finish" onClick={() => setFinishOpen(true)}>Finish</button>
        </div>
      )}

      <div className="card session-summary">
        <div className="session-meta">
          <span className="chip">{session.focus}</span>
        </div>
        <p className="muted small">{session.why}</p>
        <div className="session-stats">
          <div>
            <b>{fmtMin(plannedSec)}</b>
            <small>planned</small>
          </div>
          <div>
            <b>{started ? fmtClock(elapsed) : '—'}</b>
            <small>elapsed</small>
          </div>
          <div>
            <b>{done ? 'Done' : fmtMin(remainingSec)}</b>
            <small>{done ? 'finished' : 'remaining'}</small>
          </div>
        </div>
        {!isCardio && (
          <>
            <Bar value={completed} max={items.length} />
            <div className="tiny muted center">{completed} of {items.length} exercises complete</div>
          </>
        )}
        {!started && !isCardio && (
          <button className="btn primary" onClick={start}>
            <Icon name="play" size={18} /> Start workout
          </button>
        )}
        {isCardio && !done && (
          <div className="stack">
            {session.intervals && (
              <button className="btn primary" onClick={() => navigate(`interval/${sessionId}/${date}`)}>
                <Icon name="play" size={18} /> Start guided timer
              </button>
            )}
            <button className={`btn ${session.intervals ? 'secondary' : 'primary'}`} onClick={() => setLogCardio(true)}>
              <Icon name="check" size={18} /> Log as done
            </button>
          </div>
        )}
        {done && <div className="done-banner"><Icon name="check" /> Completed{workout?.finishedAt ? ` · ${fmtMin(elapsed)}` : ''}</div>}
      </div>

      {session.blocks.map((block, bi) => (
        <BlockView key={bi} index={bi} block={block} data={data} workout={workout} mutate={mutate} startRest={startRest} sessionType={session.type} />
      ))}

      {!isCardio && (
        <div className="finish-wrap">
          {!done ? (
            <button className="btn primary big" onClick={() => setFinishOpen(true)} disabled={!started}>
              Finish workout
            </button>
          ) : (
            <button className="btn secondary" onClick={() => mutate((w) => { w.status = 'in_progress'; w.finishedAt = undefined; })}>
              Re-open to edit
            </button>
          )}
          {!started && <p className="tiny muted center">Tap “Start workout” (or tick any set) to begin logging.</p>}
        </div>
      )}

      {restUntil && (
        <div className={`rest-bar ${restLeft <= 0 ? 'over' : ''}`}>
          <Icon name="clock" size={18} />
          <span className="rest-time">{restLeft > 0 ? fmtClock(restLeft) : 'Go!'}</span>
          <span className="muted small">rest</span>
          <button className="pill" onClick={() => setRest(Math.max(1, restLeft - 15))} aria-label="15 seconds less">−15</button>
          <button className="pill" onClick={() => setRest(Math.max(0, restLeft) + 15)} aria-label="15 seconds more">+15</button>
          <button className="pill" onClick={skipRest}>Skip</button>
        </div>
      )}

      <FinishSheet open={finishOpen} onClose={() => setFinishOpen(false)} data={data} workout={workout} completed={completed} total={items.length} onFinish={(note) => {
        mutate((w, d) => {
          w.status = 'done';
          w.finishedAt = new Date().toISOString();
          if (note) w.note = note;
          // Clear one-off deload overrides that have now been used.
          for (const e of w.exercises) if (doneSets(e).length) delete d.nextKg[e.exerciseId];
          if (session.type === 'mobility' || session.type === 'pilates') {
            d.activities.push({ id: uid('a'), date, at: new Date().toISOString(), type: session.type === 'pilates' ? 'pilates' : 'stretch', minutes: Math.max(1, Math.round((Date.now() - Date.parse(w.startedAt)) / 60000)), sessionId: session.id });
          }
        });
        setFinishOpen(false);
        toast('Workout saved');
        navigate('today');
      }} />

      <Sheet open={logCardio} onClose={() => setLogCardio(false)} title={`Log ${session.short.toLowerCase()}`}>
        <ActivityForm
          defaults={{ type: session.id === 'walk' ? 'walk' : session.id === 'hiit' ? 'hiit' : session.id === 'bike_intervals' ? 'bike_intervals' : 'bike', minutes: session.minutes, date, sessionId: session.id }}
          onDone={() => {
            setLogCardio(false);
            navigate('today');
          }}
        />
      </Sheet>
    </div>
  );
}

function BackBtn() {
  return (
    <button className="icon-btn" onClick={() => history.length > 1 ? history.back() : navigate('train')} aria-label="Back">
      <Icon name="back" />
    </button>
  );
}

type Mutate = (fn: (w: WorkoutLog, d: AppData) => void) => void;

function BlockView({ index, block, data, workout, mutate, startRest, sessionType }: { index: number; block: SessionBlock; data: AppData; workout?: WorkoutLog; mutate: Mutate; startRest: (s: number, label?: string) => void; sessionType: string }) {
  return (
    <section className={`block block-${block.kind}`}>
      <div className="block-head">
        <span className="block-num">{index + 1}</span>
        <Icon name={sessionType === 'walk' ? 'walk' : BLOCK_ICON[block.kind] ?? 'train'} size={18} />
        <h2>{block.title}</h2>
        <span className="muted small">{blockMinutes(block)} min</span>
      </div>
      {block.note && block.kind !== 'rehab' && <p className="block-note">{block.note}</p>}
      {block.kind === 'rehab' ? (
        <RehabBlock data={data} workout={workout} mutate={mutate} />
      ) : (
        block.items.map((rx, ii) => (
          <ExerciseCard key={ii} rx={rx} itemKey={itemKey(index, ii)} data={data} workout={workout} mutate={mutate} startRest={startRest} compact={sessionType === 'cardio' || sessionType === 'walk'} />
        ))
      )}
    </section>
  );
}

const EFFORTS: { v: Effort; l: string }[] = [
  { v: 'easy', l: 'Easy' },
  { v: 'good', l: 'Good' },
  { v: 'hard', l: 'Hard' },
  { v: 'max', l: 'All-out' },
];

function ExerciseCard({ rx, itemKey: key, data, workout, mutate, startRest, compact }: { rx: Prescription; itemKey: string; data: AppData; workout?: WorkoutLog; mutate: Mutate; startRest: (s: number, label?: string) => void; compact?: boolean }) {
  const log = logFor(workout, rx);
  const ex = log ? EXERCISE_MAP[log.exerciseId] : slotExercise(data, rx);
  const history = useMemo(() => exerciseHistory(data.workouts, ex.id, workout?.id), [data.workouts, ex.id, workout?.id]);
  const sug = suggestionFor(data, ex, rx, workout?.id);
  const [showHow, setShowHow] = useState(history.length === 0 && ex.tracking !== 'done' && !compact);
  const [swapOpen, setSwapOpen] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(!!log?.note);
  const complete = isItemComplete(workout, rx, ex, key, rx.sets);
  const last = history[0];
  const tracksSets = ex.tracking !== 'done';
  const sets: SetLog[] = log?.sets.length ? log.sets : Array.from({ length: rx.sets }, () => ({ done: false }));

  const ensureLog = (w: WorkoutLog): ExerciseLog => {
    let l = logFor(w, rx);
    if (!l) {
      l = { exerciseId: ex.id, slotId: rx.exerciseId, sets: Array.from({ length: rx.sets }, () => ({ done: false })) };
      w.exercises.push(l);
    }
    return l;
  };

  const setField = (i: number, field: 'kg' | 'reps' | 'seconds', v: number | undefined) =>
    mutate((w) => {
      const l = ensureLog(w);
      while (l.sets.length <= i) l.sets.push({ done: false });
      l.sets[i][field] = v;
    });

  const toggleSet = (i: number) =>
    mutate((w) => {
      const l = ensureLog(w);
      while (l.sets.length <= i) l.sets.push({ done: false });
      const s = l.sets[i];
      if (!s.done) {
        // Fill blanks from the suggestion so logging is one tap.
        if (ex.tracking === 'weight_reps' && s.kg === undefined) s.kg = l.sets[i - 1]?.kg ?? sug.kg;
        if ((ex.tracking === 'weight_reps' || ex.tracking === 'reps') && s.reps === undefined) s.reps = sug.targets[i] ?? sug.targets[0] ?? rx.repMax;
        if (ex.tracking === 'time' && s.seconds === undefined) s.seconds = sug.targets[i] ?? rx.seconds;
        s.done = true;
        const isLast = l.sets.filter((x) => x.done).length >= rx.sets;
        if (!isLast) startRest(rx.restSec, `${ex.name} · ${l.sets.filter((x) => x.done).length} of ${rx.sets} sets done`);
      } else s.done = false;
    });

  const tickDone = () => mutate((w) => (w.ticks[key] = !w.ticks[key]));

  const sugTone = sug.kind === 'increase' ? 'up' : sug.kind === 'reduce' || sug.kind === 'caution' ? 'warn' : 'neutral';
  const lastFor = data.swaps[rx.exerciseId] && !log ? 'Swapped permanently' : log && log.exerciseId !== rx.exerciseId ? 'Swapped for today' : null;

  return (
    <article className={`ex-card ${complete ? 'complete' : ''}`} data-exercise={ex.id}>
      <div className="ex-head">
        <div className="ex-title">
          <h3>{ex.name}</h3>
          <div className="ex-rx">
            <span>{rxLabel(ex, rx)}</span>
            {rx.restSec > 0 && tracksSets && <span>· rest {fmtClock(rx.restSec)}</span>}
            {ex.loadNote && <span>· {ex.loadNote}</span>}
          </div>
          {lastFor && <div className="tiny accent">{lastFor}</div>}
          {ex.kneeGate && kneeLocked(ex, data.profile) && <div className="tiny warn">Only with your physio’s OK for {gateLabel(ex.kneeGate).toLowerCase()}. Once cleared, tick it in Settings → Shoulder &amp; knee.</div>}
          {ex.kneeGate && !kneeLocked(ex, data.profile) && data.profile.kneeLimits && <div className="tiny warn">Physio limits: {data.profile.kneeLimits}</div>}
        </div>
        {!tracksSets && (
          <button className={`check-btn ${complete ? 'on' : ''}`} onClick={tickDone} aria-label={`Mark ${ex.name} done`}>
            <Icon name="check" size={20} />
          </button>
        )}
        {tracksSets && complete && <span className="check-btn on static"><Icon name="check" size={20} /></span>}
      </div>

      {(ex.shoulder || ex.knee) && !compact && (
        <div className="ex-flags">
          {ex.shoulder && <span className="flag shoulder"><Icon name="shoulder" size={14} /> Shoulder note</span>}
          {ex.knee && <span className="flag knee"><Icon name="knee" size={14} /> Knee note</span>}
        </div>
      )}

      {ex.tracking === 'weight_reps' && (
        <div className="prev-next">
          <div>
            <small>Last time{last ? ` · ${relativeDay(last.date)}` : ''}</small>
            <b>{last ? describeSets(last.log, ex.tracking) : 'No history yet'}</b>
          </div>
          <div className={`sug sug-${sugTone}`}>
            <small>Today</small>
            <b>{sug.headline}</b>
          </div>
          <p className="sug-reason">{sug.reason}</p>
        </div>
      )}
      {(ex.tracking === 'reps' || ex.tracking === 'time') && last && (
        <div className="prev-line tiny muted">Last: {describeSets(last.log, ex.tracking)}</div>
      )}
      {rx.note && <p className="tiny muted">{rx.note}</p>}

      <button className="link-btn" onClick={() => setShowHow((s) => !s)}>
        {showHow ? 'Hide' : 'Show'} how to do it
        <Icon name="chevron" size={14} className={showHow ? 'rot90' : ''} />
      </button>
      {showHow && <HowTo ex={ex} />}

      {tracksSets && (
        <div className="sets">
          <div className="set-row set-head">
            <span>Set</span>
            {ex.tracking === 'weight_reps' && (
              <button type="button" className="unit-toggle" onClick={() => toast(`Weights now in ${toggleUnit()}`)} aria-label={`Weights in ${unit()}. Tap to switch to ${unit() === 'kg' ? 'lb' : 'kg'}`}>
                {unit()} ⇄
              </button>
            )}
            {ex.tracking === 'time' ? <span>sec</span> : <span>reps</span>}
            <span />
          </div>
          {sets.map((s, i) => (
            <div key={i} className={`set-row ${s.done ? 'done' : ''}`}>
              <span className="set-n">{i + 1}</span>
              {ex.tracking === 'weight_reps' && (
                <input
                  aria-label={`Set ${i + 1} weight`}
                  type="number"
                  inputMode="decimal"
                  step={unit() === 'lb' ? '1' : '0.5'}
                  value={s.kg !== undefined ? toUnit(s.kg) : ''}
                  placeholder={(() => { const k = sets[i - 1]?.kg ?? sug.kg; return k !== undefined ? String(toUnit(k)) : ''; })()}
                  onChange={(e) => setField(i, 'kg', e.target.value === '' ? undefined : fromUnit(Number(e.target.value)))}
                />
              )}
              {ex.tracking === 'time' ? (
                <input aria-label={`Set ${i + 1} seconds`} type="number" inputMode="numeric" value={s.seconds ?? ''} placeholder={String(sug.targets[i] ?? rx.seconds ?? '')} onChange={(e) => setField(i, 'seconds', e.target.value === '' ? undefined : Number(e.target.value))} />
              ) : (
                <input aria-label={`Set ${i + 1} reps`} type="number" inputMode="numeric" value={s.reps ?? ''} placeholder={String(sug.targets[i] ?? rx.repMax ?? '')} onChange={(e) => setField(i, 'reps', e.target.value === '' ? undefined : Number(e.target.value))} />
              )}
              <button className={`set-check ${s.done ? 'on' : ''}`} onClick={() => toggleSet(i)} aria-label={`Complete set ${i + 1}`}>
                <Icon name="check" size={18} />
              </button>
            </div>
          ))}
          <div className="set-actions">
            <button className="pill" onClick={() => mutate((w) => ensureLog(w).sets.push({ done: false }))}>
              <Icon name="plus" size={14} /> Set
            </button>
            {sets.length > 1 && (
              <button className="pill" onClick={() => mutate((w) => { const l = ensureLog(w); if (l.sets.length > 1) l.sets.pop(); })}>
                <Icon name="minus" size={14} /> Set
              </button>
            )}
            {ex.alternatives?.length ? (
              <button className="pill" onClick={() => setSwapOpen(true)}>
                <Icon name="swap" size={14} /> Swap
              </button>
            ) : null}
            <button className={`pill ${log?.discomfort ? 'warn' : ''}`} onClick={() => setFlagOpen(true)}>
              <Icon name="flag" size={14} /> {log?.discomfort ? `${log.discomfort.area} flagged` : 'Discomfort'}
            </button>
            <button className="pill" onClick={() => setNoteOpen((o) => !o)}>
              <Icon name="edit" size={14} /> Note
            </button>
          </div>
          {ex.tracking === 'weight_reps' && log && log.sets.some((x) => x.done) && (
            <div className="effort">
              <small>How hard was it?</small>
              <div className="chips">
                {EFFORTS.map((e) => (
                  <button key={e.v} className={`chip-btn ${log.effort === e.v ? 'on' : ''}`} onClick={() => mutate((w) => (ensureLog(w).effort = log.effort === e.v ? undefined : e.v))}>
                    {e.l}
                  </button>
                ))}
              </div>
            </div>
          )}
          {noteOpen && (
            <textarea className="note-input" placeholder="Notes (seat height, grip, how it felt…)" defaultValue={log?.note ?? ''} onBlur={(e) => mutate((w) => (ensureLog(w).note = e.target.value.trim() || undefined))} />
          )}
        </div>
      )}
      {!tracksSets && ex.alternatives?.length ? (
        <div className="set-actions">
          <button className="pill" onClick={() => setSwapOpen(true)}>
            <Icon name="swap" size={14} /> Swap
          </button>
        </div>
      ) : null}

      <SwapSheet open={swapOpen} onClose={() => setSwapOpen(false)} ex={ex} rx={rx} data={data} onPick={(altId, always) => {
        mutate((w, d) => {
          const l = ensureLog(w);
          if (!l.sets.some((s) => s.done)) {
            l.exerciseId = altId;
            l.sets = Array.from({ length: rx.sets }, () => ({ done: false }));
          } else l.exerciseId = altId;
          if (always) {
            if (altId === rx.exerciseId) delete d.swaps[rx.exerciseId];
            else d.swaps[rx.exerciseId] = altId;
          }
        });
        setSwapOpen(false);
        toast(always ? 'Swapped for future sessions too' : 'Swapped for today');
      }} />
      <DiscomfortSheet open={flagOpen} onClose={() => setFlagOpen(false)} current={log?.discomfort} onSave={(dc) => {
        mutate((w) => (ensureLog(w).discomfort = dc));
        setFlagOpen(false);
        if (dc && dc.level === 3) toast('Stop this exercise. Consider a swap and speak to your physio.');
        else if (dc) toast('Noted — FORM won\'t increase the weight on this lift.');
      }} />
    </article>
  );
}

export function HowTo({ ex }: { ex: Exercise }) {
  return (
    <div className="howto">
      <Figure pose={ex.pose} label={ex.name} />
      <ol className="steps">
        {ex.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      {ex.cues && (
        <div className="cues">
          {ex.cues.map((c) => (
            <span key={c} className="cue">{c}</span>
          ))}
        </div>
      )}
      {ex.shoulder && (
        <div className="callout shoulder">
          <Icon name="shoulder" size={16} />
          <p><b>Shoulder:</b> {ex.shoulder}</p>
        </div>
      )}
      {ex.knee && (
        <div className="callout knee">
          <Icon name="knee" size={16} />
          <p><b>Knee:</b> {ex.knee}</p>
        </div>
      )}
      <div className="tiny muted">{ex.muscles.join(' · ')} — {ex.equipment}</div>
    </div>
  );
}

function SwapSheet({ open, onClose, ex, rx, data, onPick }: { open: boolean; onClose: () => void; ex: Exercise; rx: Prescription; data: AppData; onPick: (id: string, always: boolean) => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const original = EXERCISE_MAP[rx.exerciseId];
  const options = [...new Set([...(ex.alternatives ?? []), ...(original.alternatives ?? []), original.id])].filter((id) => id !== ex.id).map((id) => EXERCISE_MAP[id]).filter(Boolean);
  return (
    <Sheet open={open} onClose={() => { setPick(null); onClose(); }} title={`Swap ${ex.name}`}>
      {!pick ? (
        <div className="list">
          {options.map((o) => (
            <button key={o.id} className="list-item" onClick={() => setPick(o.id)} disabled={kneeLocked(o, data.profile)}>
              <div>
                <b>{o.name}{o.id === original.id ? ' (original)' : ''}</b>
                <div className="tiny muted">{o.muscles.join(', ')} · {o.equipment}</div>
                {o.kneeGate && kneeLocked(o, data.profile) && <div className="tiny warn">Locked: needs physio clearance for {gateLabel(o.kneeGate).toLowerCase()} (Settings → Shoulder &amp; knee)</div>}
                {o.kneeGate && !kneeLocked(o, data.profile) && data.profile.kneeLimits && <div className="tiny warn">Physio limits: {data.profile.kneeLimits}</div>}
              </div>
              <Icon name="chevron" size={16} />
            </button>
          ))}
        </div>
      ) : (
        <div className="stack">
          <p>Use <b>{EXERCISE_MAP[pick].name}</b>…</p>
          <button className="btn primary" onClick={() => { onPick(pick, false); setPick(null); }}>Just for today</button>
          <button className="btn secondary" onClick={() => { onPick(pick, true); setPick(null); }}>Today and future sessions</button>
          <button className="btn ghost" onClick={() => setPick(null)}>Back</button>
        </div>
      )}
    </Sheet>
  );
}

function DiscomfortSheet({ open, onClose, current, onSave }: { open: boolean; onClose: () => void; current?: Discomfort; onSave: (d: Discomfort | undefined) => void }) {
  const [area, setArea] = useState<Discomfort['area']>(current?.area ?? 'shoulder');
  const [level, setLevel] = useState<Discomfort['level']>(current?.level ?? 1);
  const [note, setNote] = useState(current?.note ?? '');
  return (
    <Sheet open={open} onClose={onClose} title="Record discomfort">
      <div className="stack">
        <label className="field-label">Where?</label>
        <div className="chips">
          {(['shoulder', 'knee', 'other'] as const).map((a) => (
            <button key={a} className={`chip-btn ${area === a ? 'on' : ''}`} onClick={() => setArea(a)}>
              {a[0].toUpperCase() + a.slice(1)}
            </button>
          ))}
        </div>
        <label className="field-label">How much?</label>
        <div className="chips">
          {([
            [1, 'Mild — aware of it'],
            [2, 'Moderate — changed how I lifted'],
            [3, 'Painful — had to stop'],
          ] as const).map(([l, t]) => (
            <button key={l} className={`chip-btn ${level === l ? 'on' : ''}`} onClick={() => setLevel(l)}>
              {t}
            </button>
          ))}
        </div>
        <textarea placeholder="What did you notice? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        {level === 3 && <p className="callout warn small">Stop the exercise. If pain is sharp, persists or comes with swelling, contact your physio or GP.</p>}
        <button className="btn primary" onClick={() => onSave({ area, level, note: note.trim() || undefined })}>Save</button>
        {current && <button className="btn ghost" onClick={() => onSave(undefined)}>Clear flag</button>}
      </div>
    </Sheet>
  );
}

const FEELS: { v: NonNullable<RehabLog['feel']>; l: string }[] = [
  { v: 'good', l: 'Felt good' },
  { v: 'stiff', l: 'Stiff' },
  { v: 'sore', l: 'Sore' },
  { v: 'painful', l: 'Painful' },
];

export function RehabBlock({ data, workout, mutate }: { data: AppData; workout?: WorkoutLog; mutate: Mutate }) {
  const r = workout?.rehab;
  const prog = data.rehabProgramme;
  const setR = (fn: (r: RehabLog) => void) =>
    mutate((w) => {
      w.rehab = w.rehab ?? { done: false };
      fn(w.rehab);
    });
  return (
    <article className={`ex-card rehab ${r?.done ? 'complete' : ''}`}>
      {prog.length === 0 ? (
        <div className="rehab-placeholder">
          <Icon name="knee" size={26} />
          <div>
            <b>Knee Rehab — 10 minutes.</b>{' '}
            <p>Complete your prescribed knee rehabilitation programme.</p>
            <button className="link-btn" onClick={() => navigate('settings/rehab')}>Add your prescribed exercises →</button>
          </div>
        </div>
      ) : (
        <div className="rehab-list">
          <p className="tiny muted">Your prescribed programme · 10 minutes</p>
          {prog.map((p) => (
            <label key={p.id} className="rehab-item">
              <input type="checkbox" checked={!!r?.items?.[p.id]} onChange={(e) => setR((x) => { x.items = { ...(x.items ?? {}), [p.id]: e.target.checked }; if (prog.every((q) => x.items?.[q.id])) x.done = true; })} />
              <span>
                <b>{p.name}</b> <em>{p.dose}</em>
                {p.note && <small>{p.note}</small>}
              </span>
            </label>
          ))}
        </div>
      )}
      <div className="effort">
        <small>How did the knee feel?</small>
        <div className="chips">
          {FEELS.map((f) => (
            <button key={f.v} className={`chip-btn ${r?.feel === f.v ? 'on' : ''}`} onClick={() => setR((x) => (x.feel = x.feel === f.v ? undefined : f.v))}>
              {f.l}
            </button>
          ))}
        </div>
      </div>
      {r?.feel === 'painful' && <p className="callout warn small">Let your physio know about pain during rehab — don't push through it.</p>}
      <textarea className="note-input" placeholder="Symptoms or difficulties (optional)" defaultValue={r?.note ?? ''} onBlur={(e) => setR((x) => (x.note = e.target.value.trim() || undefined))} />
      <button className={`btn ${r?.done ? 'secondary' : 'primary'}`} onClick={() => setR((x) => (x.done = !x.done))}>
        {r?.done ? <><Icon name="check" size={18} /> Rehab done</> : 'Mark rehab complete'}
      </button>
    </article>
  );
}

function FinishSheet({ open, onClose, data, workout, completed, total, onFinish }: { open: boolean; onClose: () => void; data: AppData; workout?: WorkoutLog; completed: number; total: number; onFinish: (note: string) => void }) {
  const [note, setNote] = useState('');
  if (!workout) return null;
  const sets = workout.exercises.reduce((t, e) => t + doneSets(e).length, 0);
  const vol = Math.round(workout.exercises.reduce((t, e) => t + volume(e), 0));
  const prs = workout.exercises.flatMap((e) => newPRs(e, workout.date, exerciseHistory(data.workouts, e.exerciseId, workout.id).filter((h) => h.date <= workout.date)));
  const mins = Math.round((Date.now() - Date.parse(workout.startedAt)) / 60000);
  return (
    <Sheet open={open} onClose={onClose} title="Finish workout">
      <div className="stack">
        <div className="finish-stats">
          <div><b>{mins}</b><small>minutes</small></div>
          <div><b>{sets}</b><small>sets</small></div>
          <div><b>{Math.round(toUnit(vol)).toLocaleString()}</b><small>{unit()} volume</small></div>
        </div>
        {completed < total && <p className="callout small">{total - completed} item{total - completed === 1 ? '' : 's'} not ticked off — that's fine, whatever you logged is saved.</p>}
        {prs.length > 0 && (
          <div className="callout success">
            <b>New personal best{prs.length > 1 ? 's' : ''}</b>
            {prs.map((p) => (
              <div key={p.exerciseId}>{EXERCISE_MAP[p.exerciseId]?.name}: {fmtW(p.kg)} × {p.reps}</div>
            ))}
          </div>
        )}
        <textarea placeholder="How did the session go? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn primary big" onClick={() => onFinish(note.trim())}>Save workout</button>
      </div>
    </Sheet>
  );
}

export function sessionStatusText(data: AppData, sessionId: string, date = toISODate()) {
  const w = workoutFor(data, date, sessionId);
  if (!w) return null;
  return w.status === 'done' ? 'Done' : 'In progress';
}
