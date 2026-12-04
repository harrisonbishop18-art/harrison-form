import { useState } from 'react';
import { Header, Icon, toast } from '../components/ui';
import { update, useData } from '../lib/store';
import { prettyDate, toISODate, uid, weekStart, addDays, weekday } from '../lib/dates';
import { CHECKIN_QUESTIONS, summariseCheckIn, weekStats } from '../lib/review';
import { resolveTargets } from '../lib/nutrition';
import { aiConfigured, callAi } from '../lib/ai';
import { navigate } from '../lib/router';

export function CheckInScreen() {
  const data = useData();
  const today = toISODate();
  // On Sun–Tue, a check-in reviews the week just ending; later in the week, the current week.
  const wd = weekday(today);
  const reviewDate = wd === 1 || wd === 2 ? addDays(today, -wd) : today;
  const ws = weekStart(reviewDate);
  const existing = data.checkIns.find((c) => c.weekStart === ws);
  const stats = weekStats(data, reviewDate);
  const target = resolveTargets(data.profile, data.targets).protein;
  const [answers, setAnswers] = useState<Record<string, string>>(existing?.answers ?? {});
  const [step, setStep] = useState(existing ? CHECKIN_QUESTIONS.length : -1);
  const [busy, setBusy] = useState(false);
  const q = CHECKIN_QUESTIONS[step];
  const saved = data.checkIns.find((c) => c.weekStart === ws);

  const save = () => {
    const summary = summariseCheckIn(answers, stats, target);
    update((d) => {
      const prev = d.checkIns.find((c) => c.weekStart === ws);
      const c = { id: prev?.id ?? uid('c'), date: today, weekStart: ws, answers, stats, summary, aiSummary: prev?.aiSummary };
      d.checkIns = d.checkIns.filter((x) => x.weekStart !== ws);
      d.checkIns.push(c);
      // Body answers double as a body observation.
      if (answers.body?.trim() && !d.observations.some((o) => o.text === answers.body.trim())) d.observations.push({ id: uid('o'), date: today, text: answers.body.trim() });
    });
    setStep(CHECKIN_QUESTIONS.length);
    toast('Check-in saved');
  };

  const aiSummary = async () => {
    if (!saved) return;
    setBusy(true);
    try {
      const text = [
        `Week of ${ws}.`,
        `Stats: ${JSON.stringify(stats)}`,
        `Protein target: ${target} g.`,
        ...CHECKIN_QUESTIONS.map((x) => `${x.q} ${answers[x.id]?.trim() || '(no answer)'}`),
        `Previous check-in summaries: ${data.checkIns.filter((c) => c.weekStart < ws).slice(-3).map((c) => c.summary).join(' | ') || 'none'}`,
      ].join('\n');
      const r = await callAi<{ text: string }>({ action: 'checkin', text });
      update((d) => {
        const c = d.checkIns.find((x) => x.weekStart === ws);
        if (c) c.aiSummary = r.text;
      });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen checkin">
      <Header title="Weekly check-in" subtitle={`Week of ${prettyDate(ws)}`} left={<button className="icon-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>} />

      {step === -1 && (
        <div className="card">
          <h2>Your week at a glance</h2>
          <div className="glance">
            <div><b>{stats.strengthDone}/{stats.strengthPlanned}</b><small>strength</small></div>
            <div><b>{stats.cardioMinutes + stats.walkMinutes}</b><small>cardio + walk min</small></div>
            <div><b>{stats.avgProtein ?? '—'}</b><small>avg protein g</small></div>
            <div><b>{stats.rehabDone}</b><small>rehab sessions</small></div>
          </div>
          {stats.progressed.length > 0 && <p className="small">📈 Progressed: {stats.progressed.join(', ')}</p>}
          {stats.discomfort.length > 0 && <p className="small">⚑ Discomfort flagged: {stats.discomfort.join(', ')}</p>}
          <p className="muted small">A few quick questions — answer in your own words, as briefly as you like. Skip anything.</p>
          <button className="btn primary big" onClick={() => setStep(0)}>Let's go</button>
        </div>
      )}

      {q && (
        <div className="card qa">
          <div className="tiny muted">{step + 1} of {CHECKIN_QUESTIONS.length}</div>
          <h2>{q.q}</h2>
          <textarea autoFocus placeholder={q.hint} value={answers[q.id] ?? ''} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} rows={4} />
          <p className="tiny muted">Tip: tap the 🎤 on your keyboard to talk instead of typing.</p>
          <div className="row gap">
            {step > 0 && <button className="btn ghost" onClick={() => setStep(step - 1)}>Back</button>}
            {step < CHECKIN_QUESTIONS.length - 1 ? (
              <button className="btn primary grow" onClick={() => setStep(step + 1)}>{answers[q.id]?.trim() ? 'Next' : 'Skip'}</button>
            ) : (
              <button className="btn primary grow" onClick={save}>Finish</button>
            )}
          </div>
        </div>
      )}

      {step >= CHECKIN_QUESTIONS.length && saved && (
        <>
          <div className="card">
            <div className="eyebrow">Summary</div>
            <p>{saved.summary}</p>
            {saved.aiSummary ? (
              <div className="ai-summary">{saved.aiSummary}</div>
            ) : aiConfigured() ? (
              <button className="btn secondary" onClick={aiSummary} disabled={busy}><Icon name="spark" size={16} /> {busy ? 'Thinking…' : 'Get coach feedback'}</button>
            ) : null}
          </div>
          <div className="card">
            {CHECKIN_QUESTIONS.filter((x) => answers[x.id]?.trim()).map((x) => (
              <div key={x.id} className="qa-done"><small>{x.q}</small><p>{answers[x.id]}</p></div>
            ))}
            <button className="btn ghost" onClick={() => setStep(0)}>Edit answers</button>
          </div>
          <button className="btn primary" onClick={() => navigate('progress')}>See progress & patterns</button>
        </>
      )}
    </div>
  );
}
