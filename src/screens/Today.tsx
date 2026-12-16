import { useState } from 'react';
import { ADD_ON_IDS, SESSIONS, SESSION_MAP, sessionMinutes } from '../data/programme';
import { Header, Icon, Ring, Sheet, toast } from '../components/ui';
import { update, useData } from '../lib/store';
import { catchUpSuggestion, resolveWeek, weekStrengthCount, weekStreak } from '../lib/schedule';
import { daysBetween, toISODate, WD_SHORT, weekday, weekStart } from '../lib/dates';
import { dayTotals, resolveTargets, roundMacros } from '../lib/nutrition';
import { navigate } from '../lib/router';
import { inProgress, workoutFor } from '../lib/session';
import { generateProposals } from '../lib/review';
import { recentKneeFlag } from '../lib/knee';
import { addOnForDay, isRehabDay, sessionForDay } from '../lib/rehabDays';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function TodayScreen() {
  const data = useData();
  const today = toISODate();
  const week = resolveWeek(data, today, today);
  const day = week.find((d) => d.date === today)!;
  const session = day.session;
  const w = workoutFor(data, today, session.id);
  const active = inProgress(data);
  const catchUp = catchUpSuggestion(data, today);
  const [changeOpen, setChangeOpen] = useState(false);
  const t = resolveTargets(data.profile, data.targets);
  const food = roundMacros(dayTotals(data, today));
  const streak = weekStreak(data, today);
  const kneeFlag = recentKneeFlag(data, today);
  const sc = weekStrengthCount(data, today);
  const isSunday = weekday(today) === 0;
  const checkedIn = data.checkIns.some((c) => c.weekStart === weekStart(today));
  const pending = data.proposals.filter((p) => p.status === 'pending').length + generateProposals(data, today).length;
  const lastBackup = data.settings.lastBackupAt;
  const hasData = data.workouts.length + data.food.length > 5;
  const needsBackup = hasData && (!lastBackup || daysBetween(lastBackup.slice(0, 10), today) > 14);
  const mins = sessionMinutes(sessionForDay(data, session, today));
  const rehabToday = isRehabDay(data, today);
  const addOn = addOnForDay(data, session, today);
  const addOnDone = addOn ? workoutFor(data, today, addOn.id)?.status === 'done' : false;
  const hasSlot = session.blocks.some((b) => b.kind === 'rehab');

  const setSwap = (id: string | null) =>
    update((d) => {
      d.days[today] = { ...(d.days[today] ?? {}) };
      if (id && id !== day.plan.primary) d.days[today].swapTo = id;
      else delete d.days[today].swapTo;
      d.days[today].skipped = (d.days[today].skipped ?? []).filter((s) => s !== session.id);
    });

  const skip = () => {
    update((d) => {
      d.days[today] = { ...(d.days[today] ?? {}) };
      d.days[today].skipped = [...new Set([...(d.days[today].skipped ?? []), session.id])];
    });
    setChangeOpen(false);
    toast(session.type === 'strength' ? 'Skipped — the rotation picks up from here next time' : 'Skipped for today');
  };

  let cta = 'Start';
  if (w?.status === 'in_progress') cta = 'Continue workout';
  else if (session.type === 'strength') cta = 'Start workout';
  else if (session.intervals) cta = 'Open session';
  else if (session.type === 'walk') cta = 'Log walk';

  return (
    <div className="screen today">
      <div className="brandbar">
        <button className="icon-btn" onClick={() => navigate('settings')} aria-label="Settings"><Icon name="settings" /></button>
        <span className="wordmark" aria-label="FORM">FORM</span>
        <button className="icon-btn" onClick={() => navigate('coach')} aria-label="Coach"><Icon name="coach" /></button>
      </div>
      <Header
        title={`${greeting()}, ${data.profile.name.split(' ')[0]}`}
        subtitle={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}
      />

      {active && active.date !== today && (
        <button className="banner" onClick={() => navigate(`session/${active.sessionId}/${active.date}`)}>
          <Icon name="clock" size={18} /> You have an unfinished workout ({SESSION_MAP[active.sessionId]?.short}). Tap to finish or review it.
        </button>
      )}

      <div className={`card hero type-${session.type} state-${day.state}`}>
        <div className="eyebrow">Today{day.swapped ? ' · changed' : ''}</div>
        <h2 className="hero-title">
          {session.name.split(' — ')[0]}
          {session.name.includes(' — ') && <em>{session.name.split(' — ').slice(1).join(' — ')}</em>}
        </h2>
        <div className="hero-meta">
          <span><Icon name="clock" size={14} /> {mins} min</span>
          <span>{session.focus}</span>
          {hasSlot && <span>Includes 10 min {rehabToday ? 'knee rehab' : 'abs'}</span>}
        </div>
        <p className="why"><Icon name="info" size={14} /> {session.why}</p>
        {day.state === 'done' ? (
          <div className="done-banner"><Icon name="check" /> Done for today. Nice work.</div>
        ) : day.state === 'skipped' ? (
          <div className="stack">
            <div className="muted small">Skipped today.</div>
            <button className="btn secondary" onClick={() => setSwap(null)}>Undo skip</button>
          </div>
        ) : (
          <div className="stack">
            <button className="btn primary big" onClick={() => navigate(`session/${session.id}/${today}`)}>
              <Icon name="play" size={18} /> {cta}
            </button>
            <button className="btn ghost" onClick={() => setChangeOpen(true)}>Skip or change today</button>
          </div>
        )}
        {day.optional.length > 0 && day.state !== 'skipped' && (
          <div className="optional">
            <span className="tiny muted">Optional extra:</span>
            {day.optional.map((o) => (
              <button key={o.id} className="pill" onClick={() => navigate(`session/${o.id}/${today}`)}>
                {o.short}
              </button>
            ))}
          </div>
        )}
      </div>

      {kneeFlag && (
        <div className="callout knee">
          <Icon name="knee" size={16} />
          <p>Knee flagged {daysBetween(kneeFlag.date, today) === 0 ? 'today' : daysBetween(kneeFlag.date, today) === 1 ? 'yesterday' : `${daysBetween(kneeFlag.date, today)} days ago`} ({kneeFlag.what}). Leg weights stay where they are until it settles. If it persists or worsens, speak to your physio.</p>
        </div>
      )}

      {addOn && (
        <button className={`card nudge link-card ${addOnDone ? 'done' : ''}`} onClick={() => navigate(`session/${addOn.id}/${today}`)}>
          <Icon name={rehabToday ? 'knee' : 'spark'} />
          <div className="grow">
            <b>{addOnDone ? <>{addOn.short} done <Icon name="check" size={14} /></> : `Also today: ${addOn.name.replace(' — ', ' · ')}`}</b>
            <div className="tiny muted">{rehabToday ? 'Knee rehab this time — abs next weight session.' : 'Abs this time — knee rehab next weight session.'}</div>
          </div>
          <Icon name="chevron" size={16} />
        </button>
      )}

      {catchUp && day.state !== 'done' && (
        <div className="card nudge">
          <p>{catchUp.message}</p>
          <button className="btn secondary" onClick={() => setSwap(catchUp.sessionId)}>Do {SESSION_MAP[catchUp.sessionId].short} today</button>
        </div>
      )}

      {isSunday && !checkedIn && (
        <button className="card nudge link-card" onClick={() => navigate('checkin')}>
          <Icon name="calendar" />
          <div className="grow">
            <b>Sunday check-in</b>
            <div className="tiny muted">Two minutes to look back on the week.</div>
          </div>
          <Icon name="chevron" size={16} />
        </button>
      )}

      <div className="grid2">
        <button className="card tile" onClick={() => navigate('food')}>
          <div className="tile-head"><Icon name="food" size={18} /> Food</div>
          <div className="tile-rings">
            <Ring value={food.protein} max={t.protein} size={58} stroke={6} tone="protein" label={<b>{food.protein}</b>} sub="g prot" />
            <div>
              <div className="big-num small-num">{food.kcal}</div>
              <div className="tiny muted">{t.kcal ? `of ${t.kcal} kcal` : 'kcal today'}</div>
            </div>
          </div>
          <span className="tile-cta">Log food →</span>
        </button>
        <button className="card tile" onClick={() => navigate('activity')}>
          <div className="tile-head"><Icon name="activity" size={18} /> This week</div>
          <div className="week-dots">
            {week.map((d) => (
              <span key={d.date} className={`dot state-${d.state} ${d.date === today ? 'is-today' : ''}`} title={d.session.short}>
                {WD_SHORT[weekday(d.date)][0]}
              </span>
            ))}
          </div>
          <div className="tiny muted">{sc.done}/{sc.planned} strength sessions</div>
          {streak > 0 && <div className="streak">{streak}-week streak</div>}
          <span className="tile-cta">Log activity →</span>
        </button>
      </div>

      {pending > 0 && (
        <button className="card nudge link-card" onClick={() => navigate('progress')}>
          <Icon name="spark" />
          <div className="grow">
            <b>{pending} suggested adjustment{pending === 1 ? '' : 's'}</b>
            <div className="tiny muted">Based on your recent training and nutrition. Review in Progress.</div>
          </div>
          <Icon name="chevron" size={16} />
        </button>
      )}

      {needsBackup && (
        <button className="backup-hint" onClick={() => navigate('settings')}>
          <Icon name="download" size={14} /> {lastBackup ? 'It\'s been a while since your last backup.' : 'Tip: save a backup of your data.'} Settings → Backup
        </button>
      )}

      <p className="signoff">FORM <span>·</span> Personal Training Club <span>·</span> Est. MMXXVI</p>

      <Sheet open={changeOpen} onClose={() => setChangeOpen(false)} title="Change today">
        <div className="stack">
          <p className="small muted">
            {session.type === 'strength'
              ? 'Skipping is fine — your A/B/C rotation continues from here, so nothing is lost. Or swap in something lighter.'
              : 'Do something different today, or skip it.'}
          </p>
          <div className="list">
            {SESSIONS.filter((s) => s.id !== session.id && !ADD_ON_IDS.includes(s.id)).map((s) => (
              <button key={s.id} className="list-item" onClick={() => { setSwap(s.id); setChangeOpen(false); toast(`Today: ${s.short}`); }}>
                <div className="grow">
                  <b>{s.name}</b>
                  <div className="tiny muted">{s.focus}</div>
                </div>
                <Icon name="chevron" size={16} />
              </button>
            ))}
          </div>
          {day.swapped && <button className="btn secondary" onClick={() => { setSwap(null); setChangeOpen(false); }}>Back to the original plan</button>}
          <button className="btn ghost danger" onClick={skip}>Skip today</button>
        </div>
      </Sheet>
    </div>
  );
}
