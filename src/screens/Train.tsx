import { useEffect, useState } from 'react';
import { ADD_ON_IDS, SESSIONS, SESSION_MAP, sessionMinutes } from '../data/programme';
import { isRehabDay, sessionForDay } from '../lib/rehabDays';
import { useWakeLock } from '../lib/wakeLock';
import { fmtClock, Header, Icon, Section, Sheet, toast } from '../components/ui';
import { useData } from '../lib/store';
import { resolveWeek, weekStrengthCount, type ResolvedDay } from '../lib/schedule';
import { addDays, prettyDate, toISODate, WD_SHORT, weekday, weekStart } from '../lib/dates';
import { navigate } from '../lib/router';
import { beep, unlockAudio } from '../lib/sound';
import { ActivityForm } from './Activity';

const STATE_LABEL: Record<string, string> = { done: 'Done', skipped: 'Skipped', missed: 'Missed', today: 'Today', upcoming: '', before: '' };

export function DayRow({ d, onOpen }: { d: ResolvedDay; onOpen: () => void }) {
  const data = useData();
  const mins = sessionMinutes(sessionForDay(data, d.session, d.date));
  const extra = d.session.blocks.some((b) => b.kind === 'rehab') ? (isRehabDay(data, d.date) ? ' · knee rehab' : ' · abs') : '';
  return (
    <button className={`day-row state-${d.state}`} onClick={onOpen}>
      <div className="day-date">
        <span>{WD_SHORT[weekday(d.date)]}</span>
        <b>{Number(d.date.slice(8))}</b>
      </div>
      <div className="grow">
        <b>{d.session.name.split(' — ')[0]}{d.session.name.includes(' — ') && <em> {d.session.name.split(' — ').slice(1).join(' — ')}</em>}</b>
        <div className="tiny muted">
          {mins} min{extra}
          {d.optional.length ? ` · optional: ${d.optional.map((o) => o.short).join(', ')}` : ''}
        </div>
      </div>
      {d.state !== 'upcoming' && d.state !== 'before' && <span className={`badge badge-${d.state}`}>{d.state === 'done' ? <Icon name="check" size={14} /> : null}{STATE_LABEL[d.state]}</span>}
      <Icon name="chevron" size={16} />
    </button>
  );
}

export function TrainScreen() {
  const data = useData();
  const today = toISODate();
  const [offset, setOffset] = useState(0);
  const anchor = addDays(weekStart(today), offset * 7);
  const week = resolveWeek(data, anchor, today);
  const sc = weekStrengthCount(data, anchor);
  const [about, setAbout] = useState(false);

  return (
    <div className="screen">
      <Header title="Training" subtitle="Your programme" right={<button className="icon-btn" onClick={() => setAbout(true)} aria-label="About the programme"><Icon name="info" /></button>} />

      <div className="week-nav">
        <button className="icon-btn" onClick={() => setOffset((o) => o - 1)} aria-label="Previous week"><Icon name="back" /></button>
        <div className="center">
          <b>{offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : `Week of ${prettyDate(anchor)}`}</b>
          <div className="tiny muted">{sc.done}/{sc.planned} strength sessions</div>
        </div>
        <button className="icon-btn" onClick={() => setOffset((o) => o + 1)} aria-label="Next week" disabled={offset >= 2}><Icon name="chevron" /></button>
      </div>

      <div className="card flush list">
        {week.map((d) => (
          <DayRow key={d.date} d={d} onOpen={() => navigate(`session/${d.session.id}/${d.date}`)} />
        ))}
      </div>

      <Section title="All sessions">
        <div className="session-grid">
          {SESSIONS.filter((s) => !ADD_ON_IDS.includes(s.id)).map((s) => (
            <button key={s.id} className="session-tile" onClick={() => navigate(`session/${s.id}/${today}`)}>
              <span className={`tile-type type-${s.type}`}>{s.type}</span>
              <b>{s.short}</b>
              <small>{sessionMinutes(s)} min</small>
            </button>
          ))}
        </div>
        <p className="tiny muted">Opening a session from here logs it for today.</p>
      </Section>

      <Sheet open={about} onClose={() => setAbout(false)} title="How your programme works">
        <div className="prose">
          <p><b>3 upper-body sessions a week</b> (A → B → C) plus one legs + physio day. Each upper muscle is trained 2–3 times a week with enough hard sets to grow, while leaving time to recover.</p>
          <p><b>Every session runs in the same order:</b> warm-up → shoulder prep → main lifts → one accessory → knee rehab or abs (10 min — they take turns each session). No stretching at the end: that has its own recovery day. About 40 minutes or a little under — main lifts are done in pairs to save time.</p>
          <p><b>Stability pick:</b> one main slot in each session is a light, slow, Pilates-style move — strength through a full stretch: incline Y-raises (A), slow push-up-plus (B), face pulls (C).</p>
          <p><b>Progression:</b> each lift has a rep range (e.g. 8–12). Add reps first; when every set hits the top of the range, FORM suggests a small weight increase. Two sessions below the range and it suggests a small step down. Any discomfort you flag blocks increases.</p>
          <p><b>Shoulders:</b> neutral grips, low-incline and machine pressing, supported rows, and no behind-the-neck or heavy overhead work. Every exercise can be swapped.</p>
          <p><b>Knee:</b> legs are trained on their own day, not in the upper sessions. Your weekly legs + physio day has balance work, step-ups and a rotating main lift (leg press → leg curls → lunges); those need your physio’s OK. The rehab block is for your prescribed programme.</p>
          <p><b>Cardio:</b> one interval bike session, one steady session and walks. Optional Pilates every 1–2 weeks. Sunday is a recovery day: stretching and gentle yoga.</p>
          <p><b>Missed a session?</b> Nothing is pushed back. The A/B/C rotation simply continues from where you left off, and FORM suggests a catch-up day if one fits without stacking two lifting days.</p>
        </div>
      </Sheet>
    </div>
  );
}

// ---------------- Interval timer ----------------
interface TimerState {
  startedAt: number;
  pausedAt: number | null;
  pausedTotal: number;
}
const TIMER_KEY = 'form.timer';

export function IntervalScreen({ sessionId, date }: { sessionId: string; date: string }) {
  const session = SESSION_MAP[sessionId];
  const steps = session?.intervals ?? [];
  const total = steps.reduce((t, s) => t + s.seconds, 0);
  const [timer, setTimer] = useState<TimerState | null>(() => {
    try {
      const t = JSON.parse(localStorage.getItem(TIMER_KEY) ?? 'null');
      return t?.sessionId === sessionId ? t : null;
    } catch {
      return null;
    }
  });
  const [, tick] = useState(0);
  const [logOpen, setLogOpen] = useState(false);
  const [lastIdx, setLastIdx] = useState(-1);

  useEffect(() => {
    const i = setInterval(() => tick((x) => x + 1), 250);
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    if (timer) localStorage.setItem(TIMER_KEY, JSON.stringify({ ...timer, sessionId }));
    else localStorage.removeItem(TIMER_KEY);
  }, [timer, sessionId]);

  const elapsed = timer ? Math.min(total, ((timer.pausedAt ?? Date.now()) - timer.startedAt - timer.pausedTotal) / 1000) : 0;
  let acc = 0;
  let idx = steps.length - 1;
  for (let i = 0; i < steps.length; i++) {
    if (elapsed < acc + steps[i].seconds) {
      idx = i;
      break;
    }
    acc += steps[i].seconds;
  }
  if (elapsed >= total) acc = total - steps[steps.length - 1]?.seconds;
  const step = steps[idx];
  const left = Math.max(0, acc + (step?.seconds ?? 0) - elapsed);
  const finished = timer && elapsed >= total;

  useEffect(() => {
    if (!timer || timer.pausedAt) return;
    if (idx !== lastIdx) {
      if (lastIdx !== -1) beep(steps[idx]?.intensity === 'hard' ? 3 : 2, steps[idx]?.intensity === 'hard' ? 1040 : 700);
      setLastIdx(idx);
    }
    if (finished) {
      beep(4, 520);
      setLogOpen(true);
      setTimer((t) => (t ? { ...t, pausedAt: Date.now() } : t));
    }
  }, [idx, lastIdx, timer, finished, steps]);

  // 3-2-1 countdown before each change.
  const secLeft = Math.ceil(left);
  const [lastCount, setLastCount] = useState(-1);
  useEffect(() => {
    if (!timer || timer.pausedAt || finished) return;
    if (secLeft >= 1 && secLeft <= 3 && secLeft !== lastCount) {
      beep(1, 880);
      setLastCount(secLeft);
    }
    if (secLeft > 3 && lastCount !== -1) setLastCount(-1);
  }, [secLeft, lastCount, timer, finished]);

  useWakeLock(!!timer && !timer.pausedAt);
  if (!session || !steps.length) return <div className="screen"><Header title="No timer for this session" /></div>;

  const running = timer && !timer.pausedAt;
  return (
    <div className={`screen interval intensity-${step?.intensity ?? 'easy'}`}>
      <Header title={session.short} subtitle="Guided timer" left={<button className="icon-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>} />
      <div className="interval-main">
        <div className="interval-label">{step?.label}</div>
        <div className="interval-time">{fmtClock(left)}</div>
        <div className="interval-cue">{step?.cue}</div>
        <div className="interval-total">{fmtClock(total - elapsed)} left of {fmtClock(total)}</div>
        <div className="interval-strip">
          {steps.map((s, i) => (
            <span key={i} className={`seg seg-${s.intensity} ${i < idx ? 'past' : i === idx ? 'now' : ''}`} style={{ flex: s.seconds }} />
          ))}
        </div>
        <div className="interval-controls">
          {!timer && (
            <button className="btn primary big" onClick={() => { unlockAudio(); setLastIdx(-1); setTimer({ startedAt: Date.now(), pausedAt: null, pausedTotal: 0 }); }}>
              <Icon name="play" /> Start
            </button>
          )}
          {timer && !finished && (
            <>
              <button className="btn secondary" onClick={() => setTimer((t) => t && (t.pausedAt ? { ...t, pausedTotal: t.pausedTotal + (Date.now() - t.pausedAt), pausedAt: null } : { ...t, pausedAt: Date.now() }))}>
                <Icon name={running ? 'pause' : 'play'} /> {running ? 'Pause' : 'Resume'}
              </button>
              <button className="btn ghost" onClick={() => { if (confirm('End the session now and log it?')) setLogOpen(true); }}>End</button>
            </>
          )}
        </div>
        <p className="tiny muted center">Keep FORM open with the screen on for the beeps (3-2-1 before each change). {sessionId === 'hiit' ? 'No jumping — every move is knee-friendly. Back off if your knee or shoulder complains.' : 'Stay seated for hard efforts and back off if your knee complains.'}</p>
      </div>
      <Sheet open={logOpen} onClose={() => setLogOpen(false)} title={sessionId === 'hiit' ? 'Log your HIIT' : 'Log your ride'}>
        <ActivityForm
          defaults={{ type: sessionId === 'hiit' ? 'hiit' : sessionId === 'bike_intervals' ? 'bike_intervals' : 'bike', minutes: Math.max(1, Math.round(elapsed / 60)), date, sessionId, rpe: sessionId === 'hiit' ? 8 : sessionId === 'bike_intervals' ? 7 : 5 }}
          onDone={() => {
            setTimer(null);
            setLogOpen(false);
            toast(sessionId === 'hiit' ? 'Nice work 🔥' : 'Nice work 🚴');
            navigate('today');
          }}
        />
      </Sheet>
    </div>
  );
}
