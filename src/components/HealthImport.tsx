import { useState } from 'react';
import { update } from '../lib/store';
import { applyHealthImport, parseHealthText } from '../lib/healthImport';
import { unit } from '../lib/units';
import { Icon, toast } from './ui';

async function runImport(text: string): Promise<boolean> {
  const imp = parseHealthText(text, unit());
  if (!imp.weighIns.length && !imp.activities.length) {
    toast('Nothing to import — run the “FORM Health” shortcut first (Settings → Apple Health).');
    return false;
  }
  let added = { weighIns: 0, activities: 0 };
  update((d) => { added = applyHealthImport(d, imp); });
  toast(added.weighIns || added.activities ? `Imported ${added.weighIns} weigh-in${added.weighIns === 1 ? '' : 's'} and ${added.activities} workout${added.activities === 1 ? '' : 's'}` : 'Already up to date');
  return true;
}

/** One button: reads what the Shortcut copied. Falls back to a paste box where clipboard reading isn't allowed. */
export function HealthImportButton({ className = 'btn secondary', label = 'Import from Health' }: { className?: string; label?: string }) {
  const [paste, setPaste] = useState<string | null>(null);
  const go = async () => {
    try {
      const text = await navigator.clipboard.readText();
      await runImport(text);
    } catch {
      setPaste('');
    }
  };
  if (paste !== null)
    return (
      <div className="stack">
        <textarea rows={4} placeholder="Paste what the shortcut copied" value={paste} onChange={(e) => setPaste(e.target.value)} aria-label="Health data" />
        <button className="btn primary" onClick={async () => { if (await runImport(paste)) setPaste(null); }}>Import</button>
      </div>
    );
  return (
    <button className={className} onClick={go}>
      <Icon name="activity" size={className === 'pill' ? 14 : 18} /> {label}
    </button>
  );
}

export function HealthSetup() {
  const [open, setOpen] = useState(false);
  return (
    <div className="card stack">
      <p className="small">Bring your <b>weight</b> (from a smart scale or the Health app) and <b>Apple Watch workouts</b> into FORM. A small Shortcut copies them; FORM reads them when you tap the button. Nothing goes through a server.</p>
      <HealthImportButton className="btn primary" />
      <button className="link-btn small" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} how to make the “FORM Health” shortcut (one-off, ~3 min)</button>
      {open && (
        <ol className="howto small">
          <li>Open <b>Shortcuts</b> → <b>+</b> → name it <b>FORM Health</b>.</li>
          <li>Add <b>Find Health Samples</b>: Type <i>Weight</i>, Start Date <i>is in the last 30 days</i>.</li>
          <li>Add <b>Repeat with Each</b>. Inside it add <b>Text</b>: type <code>W </code>, insert <i>Repeat Item → Start Date</i> (tap it, choose <i>ISO 8601</i>), a space, then <i>Repeat Item → Value</i>.</li>
          <li>After <i>End Repeat</i>, add <b>Find Health Samples</b>: Type <i>Workouts</i>, last 30 days. Add another <b>Repeat with Each</b> with <b>Text</b>: <code>A </code> + <i>Start Date</i> (ISO 8601) + space + <i>Workout Type</i> + space + <i>Duration</i> + space + <i>Distance</i>.</li>
          <li>After it, add <b>Text</b> containing both <i>Repeat Results</i> (one per line), then <b>Copy to Clipboard</b>.</li>
          <li>Run it, open FORM, tap <b>Import from Health</b> and allow Paste. Optional: Shortcuts → Automation → <i>Time of Day</i> to run it every morning.</li>
        </ol>
      )}
      <p className="tiny muted">Lines look like <code>W 2026-12-01 80.4</code> and <code>A 2026-12-01 Walking 42 3.1</code>. Re-importing never creates duplicates.</p>
    </div>
  );
}
