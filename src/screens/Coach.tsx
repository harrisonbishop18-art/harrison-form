import { useEffect, useRef, useState } from 'react';
import { Header, Icon } from '../components/ui';
import { getState, update, useData } from '../lib/store';
import { aiConfigured, callAi } from '../lib/ai';
import { runCoachTool } from '../lib/coachExec';
import { navigate } from '../lib/router';

type Block = { type: string; text?: string; id?: string; name?: string; input?: Record<string, unknown> };
type ApiMsg = { role: 'user' | 'assistant'; content: unknown };
interface CoachResponse {
  content: Block[];
  stop_reason: string;
}

const STARTERS = ['What should I train today?', 'Am I progressing?', 'How much protein have I had today?', 'Should I increase my weights?', 'What should I do differently next week?', 'What should I eat for dinner to hit my protein?'];

const TOOL_LABEL: Record<string, string> = {
  get_profile: 'profile',
  get_schedule: 'schedule',
  get_training_history: 'training history',
  get_exercise_progress: 'exercise progress',
  get_nutrition: 'nutrition',
  get_food_log: 'food log',
  get_activity: 'activity',
  get_checkins: 'check-ins',
  get_weekly_review: 'weekly review',
};

/** Simple, safe markdown-ish rendering: paragraphs, bullets, bold. */
function Rich({ text }: { text: string }) {
  const lines = text.split('\n');
  const out: JSX.Element[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={out.length}>{list.map((l, i) => <li key={i}>{bold(l)}</li>)}</ul>);
    list = [];
  };
  const bold = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p));
  for (const l of lines) {
    const m = l.match(/^\s*[-*•]\s+(.*)/) ?? l.match(/^\s*\d+\.\s+(.*)/);
    if (m) list.push(m[1]);
    else {
      flush();
      if (l.trim()) out.push(<p key={out.length}>{bold(l.replace(/^#+\s*/, ''))}</p>);
    }
  }
  flush();
  return <>{out}</>;
}

export function CoachScreen() {
  const data = useData();
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // API-format conversation for the current chat (kept in memory; text history is saved).
  const convo = useRef<ApiMsg[]>([]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [data.coach.length, busy]);

  const ask = async (q: string) => {
    if (!q.trim() || busy) return;
    setError(null);
    setInput('');
    if (convo.current.length === 0 && data.coach.length) {
      // After a reload: restore recent text context (tool details are re-fetched as needed).
      convo.current = data.coach.slice(-16).map((m) => ({ role: m.role, content: m.text }));
      while (convo.current.length && convo.current[0].role !== 'user') convo.current.shift();
    }
    update((d) => d.coach.push({ role: 'user', text: q.trim(), at: new Date().toISOString() }));
    convo.current.push({ role: 'user', content: q.trim() });
    const used: string[] = [];
    try {
      for (let round = 0; round < 6; round++) {
        setBusy(round === 0 ? 'Thinking…' : `Checking your ${used.map((u) => TOOL_LABEL[u] ?? u).slice(-1)[0] ?? 'data'}…`);
        const r = await callAi<CoachResponse>({ action: 'coach', messages: convo.current.slice(-40) });
        convo.current.push({ role: 'assistant', content: r.content });
        const calls = r.content.filter((b) => b.type === 'tool_use');
        if (r.stop_reason === 'tool_use' && calls.length) {
          const results = calls.map((c) => {
            used.push(c.name!);
            let out: unknown;
            try {
              out = runCoachTool(getState(), c.name!, c.input ?? {});
            } catch (e) {
              return { type: 'tool_result', tool_use_id: c.id, content: `Error: ${(e as Error).message}`, is_error: true };
            }
            return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(out) };
          });
          convo.current.push({ role: 'user', content: results });
          continue;
        }
        const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
        update((d) => d.coach.push({ role: 'assistant', text: text || (r.stop_reason === 'refusal' ? "I can't help with that one." : '…'), at: new Date().toISOString(), tools: [...new Set(used)] }));
        break;
      }
    } catch (e) {
      setError((e as Error).message);
      convo.current.pop();
    } finally {
      setBusy(null);
    }
  };

  if (!aiConfigured()) {
    return (
      <div className="screen">
        <Header title="Coach" left={<button className="icon-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>} />
        <div className="card">
          <h2>Set up your AI coach</h2>
          <p className="small">The coach reads your logged training, food and check-ins (on your phone) and answers questions like “Am I progressing?”. It needs a one-off setup on the server and a passcode.</p>
          <button className="btn primary" onClick={() => navigate('settings')}>Go to Settings → AI</button>
          <p className="tiny muted">Everything else in FORM works without it.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="screen coach">
      <Header
        title="Coach"
        subtitle="Uses your logged data"
        left={<button className="icon-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>}
        right={data.coach.length > 0 ? <button className="pill" onClick={() => { if (confirm('Clear the conversation?')) { update((d) => (d.coach = [])); convo.current = []; } }}>Clear</button> : undefined}
      />
      <div className="chat">
        {data.coach.length === 0 && (
          <div className="starters">
            <p className="muted small">Ask anything about your training, food or progress. The coach checks your data before answering and never makes numbers up.</p>
            {STARTERS.map((s) => (
              <button key={s} className="starter" onClick={() => ask(s)}>{s}</button>
            ))}
          </div>
        )}
        {data.coach.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' ? <Rich text={m.text} /> : <p>{m.text}</p>}
            {m.tools && m.tools.length > 0 && <div className="tools">Checked: {m.tools.map((t) => TOOL_LABEL[t] ?? t).join(', ')}</div>}
          </div>
        ))}
        {busy && <div className="msg assistant typing">{busy}</div>}
        {error && <div className="callout warn small">{error}</div>}
        <div ref={endRef} />
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask your coach…" aria-label="Message" />
        <button className="icon-btn accent" type="submit" disabled={!input.trim() || !!busy} aria-label="Send"><Icon name="send" /></button>
      </form>
    </div>
  );
}
