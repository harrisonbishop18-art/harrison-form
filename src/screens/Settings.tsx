import { fromUnit, toUnit, unit } from '../lib/units';
import { isRehabDay } from '../lib/rehabDays';
import { CloudBackup } from '../components/CloudBackup';
import { HealthSetup } from '../components/HealthImport';
import { KNEE_GATES } from '../lib/knee';
import { useEffect, useRef, useState } from 'react';
import { EXERCISE_MAP } from '../data/exercises';
import { Header, Icon, Section, Segmented, Sheet, toast } from '../components/ui';
import { defaultData, replaceAll, update, useData } from '../lib/store';
import type { RehabExercise } from '../lib/types';
import { resolveTargets, proteinPerKg } from '../lib/nutrition';
import { downloadBackup, parseBackup, restoreBackup } from '../lib/backup';
import { callAi } from '../lib/ai';
import { daysBetween, prettyDate, toISODate, uid } from '../lib/dates';

function TextRow({ label, value, onChange, placeholder, multiline }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; multiline?: boolean }) {
  return (
    <label className="numfield">
      <span>{label}</span>
      {multiline ? (
        <textarea defaultValue={value} placeholder={placeholder} onBlur={(e) => onChange(e.target.value)} />
      ) : (
        <input defaultValue={value} placeholder={placeholder} onBlur={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}

function NumRow({ label, value, onChange, suffix, step = 1, placeholder }: { label: string; value?: number; onChange: (v: number | undefined) => void; suffix?: string; step?: number; placeholder?: string }) {
  return (
    <label className="numfield">
      <span>{label}</span>
      <div className="numfield-row">
        <input
          type="number"
          inputMode={step < 1 ? 'decimal' : 'numeric'}
          step={step}
          defaultValue={value ?? ''}
          placeholder={placeholder}
          onBlur={(e) => {
            const v = e.target.value === '' ? undefined : Number(e.target.value);
            onChange(v !== undefined && Number.isFinite(v) ? v : undefined);
          }}
        />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  );
}

function RehabEditor() {
  const data = useData();
  const [editing, setEditing] = useState<RehabExercise | null>(null);
  const save = (r: RehabExercise) => {
    if (!r.name.trim()) return toast('Add a name');
    update((d) => {
      const i = d.rehabProgramme.findIndex((x) => x.id === r.id);
      if (i >= 0) d.rehabProgramme[i] = r;
      else d.rehabProgramme.push(r);
    });
    setEditing(null);
  };
  return (
    <>
      <p className="small muted">Enter the exercises your physio or surgeon has prescribed. They'll appear in the 10-minute Knee Rehab block on rehab days. Until then, sessions show a placeholder reminder.</p>
      {data.rehabProgramme.length > 0 && (
        <div className="card flush list">
          {data.rehabProgramme.map((r, i) => (
            <div key={r.id} className="list-item">
              <div className="grow">
                <b>{r.name}</b>
                <div className="tiny muted">{r.dose}{r.note ? ` · ${r.note}` : ''}</div>
              </div>
              <button className="icon-btn small" disabled={i === 0} onClick={() => update((d) => { const a = d.rehabProgramme; [a[i - 1], a[i]] = [a[i], a[i - 1]]; })} aria-label="Move up"><Icon name="upload" size={16} /></button>
              <button className="icon-btn small" onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`}><Icon name="edit" size={16} /></button>
            </div>
          ))}
        </div>
      )}
      <button className="btn secondary" onClick={() => setEditing({ id: uid('r'), name: '', dose: '' })}><Icon name="plus" size={16} /> Add prescribed exercise</button>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="Rehab exercise">
        {editing && (
          <div className="stack">
            <label className="numfield"><span>Exercise</span><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} placeholder="e.g. Straight leg raise" /></label>
            <label className="numfield"><span>Sets / reps / time</span><input value={editing.dose} onChange={(e) => setEditing({ ...editing, dose: e.target.value })} placeholder="e.g. 3 × 15, or 3 × 30 s" /></label>
            <label className="numfield"><span>Notes from your physio</span><textarea value={editing.note ?? ''} onChange={(e) => setEditing({ ...editing, note: e.target.value || undefined })} /></label>
            <button className="btn primary" onClick={() => save(editing)}>Save</button>
            {data.rehabProgramme.some((r) => r.id === editing.id) && (
              <button className="btn ghost danger" onClick={() => { update((d) => (d.rehabProgramme = d.rehabProgramme.filter((r) => r.id !== editing.id))); setEditing(null); }}>Delete</button>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}

function RehabSchedule() {
  const data = useData();
  const s = data.settings;
  const today = toISODate();
  const rehabToday = isRehabDay(data, today);
  return (
    <div className="card stack">
      <div className="eyebrow">How often</div>
      <Segmented value={s.rehabPattern ?? 'alternate'} onChange={(v) => update((d) => { d.settings.rehabPattern = v; })} options={[{ value: 'alternate', label: 'Rehab / abs, alternating' }, { value: 'daily', label: 'Rehab every session' }]} />
      {(s.rehabPattern ?? 'alternate') === 'alternate' && (
        <>
          <p className="small">Each weight session ends with a 10-minute block that alternates: knee rehab one session, abs the next. Your next weight session ends with <b>{rehabToday ? 'knee rehab' : 'abs'}</b>. Stretching lives on your recovery day.</p>
          <button className="btn secondary" onClick={() => update((d) => { d.settings.rehabFlip = !d.settings.rehabFlip; })}>
            Make the next one {rehabToday ? 'abs' : 'knee rehab'}
          </button>
        </>
      )}
    </div>
  );
}

export function SettingsScreen({ focus }: { focus?: string }) {
  const data = useData();
  const p = data.profile;
  const t = data.targets;
  const resolved = resolveTargets(p, t);
  const [code, setCode] = useState(data.settings.aiCode ?? '');
  const [testing, setTesting] = useState(false);
  const [withPhotos, setWithPhotos] = useState(true);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const rehabRef = useRef<HTMLDivElement>(null);
  const standalone = typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => {});
  }, []);
  useEffect(() => {
    if (focus === 'rehab') setTimeout(() => rehabRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, [focus]);

  const setP = (k: keyof typeof p, v: unknown) => update((d) => ((d.profile as unknown as Record<string, unknown>)[k] = v));

  const testAi = async () => {
    update((d) => (d.settings.aiCode = code.trim() || undefined));
    if (!code.trim()) return toast('AI turned off');
    setTesting(true);
    try {
      const r = await callAi<{ model: string }>({ action: 'ping' });
      toast(`Connected ✓ (${r.model})`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const restore = async (f?: File) => {
    if (!f) return;
    try {
      const b = parseBackup(await f.text());
      if (!confirm(`Restore backup from ${new Date(b.exportedAt).toLocaleString('en-GB')}? This replaces the data currently on this phone.`)) return;
      await restoreBackup(b);
      toast('Backup restored');
    } catch (e) {
      toast((e as Error).message || 'Could not read that file');
    }
  };

  return (
    <div className="screen settings">
      <Header title="Settings" left={<button className="icon-btn" onClick={() => history.back()} aria-label="Back"><Icon name="back" /></button>} />

      {!standalone && (
        <div className="card nudge">
          <b>Install FORM on your iPhone</b>
          <p className="small">In Safari tap <b>Share</b> → <b>Add to Home Screen</b>. FORM then opens full-screen like an app, works offline, and iOS keeps its data safe (Safari can clear data for websites that aren't installed and haven't been used for a while).</p>
        </div>
      )}

      <Section title="Profile">
        <div className="card stack">
          <TextRow label="Name" value={p.name} onChange={(v) => setP('name', v.trim() || 'Harrison')} />
          <div className="stack">
            <div className="eyebrow">Weight units</div>
            <Segmented value={data.settings.weightUnit ?? 'kg'} onChange={(v) => { update((d) => { d.settings.weightUnit = v; }); toast(v === 'lb' ? 'Showing weights in pounds' : 'Showing weights in kilograms'); }} options={[{ value: 'kg', label: 'Kilograms (kg)' }, { value: 'lb', label: 'Pounds (lb)' }]} />
            <p className="tiny muted">Used for lifts, body weight and charts. Your history is kept exactly — switching only changes how it's shown.</p>
          </div>
          <div className="grid2">
            <NumRow key={`w-${unit()}`} label="Weight" value={toUnit(p.weightKg)} suffix={unit()} step={0.1} onChange={(v) => v && setP('weightKg', fromUnit(v))} />
            <NumRow label="Height" value={p.heightCm} suffix="cm" onChange={(v) => setP('heightCm', v)} placeholder="e.g. 180" />
            <NumRow label="Age" value={p.age} onChange={(v) => setP('age', v)} placeholder="e.g. 30" />
            <label className="numfield">
              <span>Sex</span>
              <select value={p.sex ?? ''} onChange={(e) => setP('sex', e.target.value || undefined)}>
                <option value="">—</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </label>
          </div>
          <TextRow label="Goal" value={p.goal} onChange={(v) => setP('goal', v)} />
          <TextRow label="Fitness" value={p.fitness} onChange={(v) => setP('fitness', v)} />
        </div>
      </Section>

      <Section title="Shoulder & knee">
        <div className="card stack">
          <TextRow label="Shoulder notes" multiline value={p.shoulderNotes} placeholder="What aggravates it, what your physio said…" onChange={(v) => setP('shoulderNotes', v)} />
          <TextRow label="Knee notes" multiline value={p.kneeNotes} onChange={(v) => setP('kneeNotes', v)} />
          <div className="stack">
            <div className="eyebrow">Physio clearance</div>
            <p className="tiny muted">Each kind of knee work stays locked until your physio or surgeon has cleared it. Ticking one only unlocks those exercises as swap options — FORM never adds them to your programme or writes rehab for you.</p>
            {KNEE_GATES.map((g) => (
              <label key={g.id} className="toggle-row">
                <input type="checkbox" checked={!!p.kneeClear?.[g.id]} onChange={(e) => {
                  if (e.target.checked && !confirm(`Only turn this on if your physio/surgeon has cleared you for ${g.label.toLowerCase()} (${g.examples}). Continue?`)) return;
                  update((d) => { d.profile.kneeClear = { ...(d.profile.kneeClear ?? {}), [g.id]: e.target.checked }; });
                }} />
                <span>{g.label} <span className="muted">· {g.examples}</span></span>
              </label>
            ))}
          </div>
          <TextRow label="Physio limits" value={p.kneeLimits ?? ''} placeholder="e.g. bend to 90° max, no jumping until March" onChange={(v) => setP('kneeLimits', v)} />
        </div>
      </Section>

      <div ref={rehabRef}>
        <Section title="Knee rehab programme">
          <div className="stack">
            <RehabSchedule />
            <RehabEditor />
          </div>
        </Section>
      </div>

      <Section title="Nutrition targets">
        <div className="card stack">
          <Segmented value={t.mode} onChange={(v) => update((d) => (d.targets.mode = v))} options={[{ value: 'auto', label: 'Estimated' }, { value: 'manual', label: 'My own' }]} />
          <NumRow label={`Protein (${proteinPerKg(t, p)} g/kg — 1.6–2.2 g/kg supports muscle gain)`} value={t.protein} suffix="g" onChange={(v) => v && update((d) => (d.targets.protein = v))} />
          {t.mode === 'auto' ? (
            <NumRow label="Surplus above maintenance (100–300 keeps a gain lean)" value={t.surplus} suffix="kcal" onChange={(v) => v !== undefined && update((d) => (d.targets.surplus = Math.max(-500, Math.min(500, v))))} />
          ) : (
            <div className="grid2">
              <NumRow label="Calories" value={t.kcal} suffix="kcal" onChange={(v) => update((d) => (d.targets.kcal = v))} />
              <NumRow label="Carbs" value={t.carbs} suffix="g" onChange={(v) => update((d) => (d.targets.carbs = v))} />
              <NumRow label="Fat" value={t.fat} suffix="g" onChange={(v) => update((d) => (d.targets.fat = v))} />
            </div>
          )}
          <NumRow label="Fibre" value={t.fibre} suffix="g" onChange={(v) => v && update((d) => (d.targets.fibre = v))} />
          <div className="callout small">
            <b>Current: </b>
            {resolved.kcal ? `${resolved.kcal} kcal · ` : ''}{resolved.protein} g protein{resolved.carbs ? ` · ${resolved.carbs} g carbs · ${resolved.fat} g fat` : ''}
            <p className="tiny">{resolved.basis}</p>
          </div>
        </div>
      </Section>

      <Section title="Training">
        <div className="card stack">
          <label className="toggle-row">
            <input type="checkbox" checked={data.settings.restTimer} onChange={(e) => update((d) => (d.settings.restTimer = e.target.checked))} />
            <span>Rest timer after each set</span>
          </label>
          {data.settings.restTimer && (
            <label className="numfield">
              <span>Rest timer alert</span>
              <Segmented value={data.settings.restAlert ?? 'beeps'} onChange={(v) => update((d) => { d.settings.restAlert = v as 'lock' | 'beeps'; d.settings.restAlertPicked = true; })} options={[{ value: 'beeps', label: 'Beeps over music' }, { value: 'lock', label: 'Lock screen' }]} />
              <span className="tiny muted">
                {(data.settings.restAlert ?? 'beeps') === 'lock'
                  ? 'Countdown shows on your lock screen and beeps at 3, 2, 1 even with the phone locked. iPhone treats it as audio, so it pauses Spotify or other music — a web app can’t avoid that.'
                  : 'Beeps at 3, 2, 1 over your music — it keeps playing. Keep FORM open (the screen stays on during workouts). Turn the silent switch off to hear them.'}
              </span>
            </label>
          )}
          <label className="numfield">
            <span>Optional Pilates on Saturdays</span>
            <Segmented value={String(data.settings.pilatesEvery)} onChange={(v) => update((d) => (d.settings.pilatesEvery = Number(v) as 1 | 2))} options={[{ value: '1', label: 'Every week' }, { value: '2', label: 'Every 2 weeks' }]} />
          </label>
          {Object.keys(data.swaps).length > 0 && (
            <div>
              <div className="field-label">Your exercise swaps</div>
              {Object.entries(data.swaps).map(([from, to]) => (
                <div key={from} className="row between small swap-row">
                  <span>{EXERCISE_MAP[from]?.name} → <b>{EXERCISE_MAP[to]?.name}</b></span>
                  <button className="pill" onClick={() => update((d) => delete d.swaps[from])}>Undo</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Section>

      <Section title="Apple Health">
        <HealthSetup />
      </Section>

      <Section title="AI (optional)">
        <div className="card stack">
          <p className="small muted">Powers photo food analysis, smarter text estimates, check-in feedback and the Coach. Your data stays on this phone; only what a request needs is sent, via your own server, to Claude. One-time setup is in the README (add an API key and passcode in Vercel).</p>
          <label className="numfield"><span>AI passcode</span><input type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="The FORM_ACCESS_CODE you set in Vercel" /></label>
          <button className="btn secondary" onClick={testAi} disabled={testing}>{testing ? 'Testing…' : 'Save & test connection'}</button>
        </div>
      </Section>

      <Section title="Cloud backup">
        <CloudBackup />
      </Section>

      <Section title="Backup & data">
        <div className="card stack">
          <p className="small">Everything is saved on this phone automatically. A backup file protects you if the phone is lost or reset — save it to iCloud Drive / Files.</p>
          <div className="tiny muted">
            Last backup: {data.settings.lastBackupAt ? `${prettyDate(data.settings.lastBackupAt.slice(0, 10))} (${daysBetween(data.settings.lastBackupAt.slice(0, 10), toISODate())} days ago)` : 'never'}
            {persisted !== null && <> · Storage {persisted ? 'protected ✓' : 'standard'}</>}
          </div>
          <label className="toggle-row"><input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.target.checked)} /><span>Include meal photos</span></label>
          <button className="btn primary" onClick={() => downloadBackup(withPhotos).catch((e) => toast(e.message))}><Icon name="download" size={18} /> Export backup</button>
          <button className="btn secondary" onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} /> Restore from backup</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = ''; }} />
          <div className="tiny muted">
            {data.workouts.length} workouts · {data.food.length} food entries · {data.activities.length} activities · {data.checkIns.length} check-ins
          </div>
          <button className="btn ghost danger" onClick={() => {
            const ok = prompt('This deletes ALL your FORM data on this phone. Type DELETE to confirm.');
            if (ok === 'DELETE') {
              replaceAll(defaultData());
              toast('All data reset');
            }
          }}>Reset all data</button>
        </div>
      </Section>
      <p className="tiny muted center">FORM v2 · Not medical advice — follow your physio's guidance for your knee and shoulder.</p>
    </div>
  );
}
