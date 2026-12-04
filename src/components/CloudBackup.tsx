import { useState } from 'react';
import { update, useData } from '../lib/store';
import { cloudBackupNow, cloudRestore, makePassphrase } from '../lib/cloud';
import { Icon, toast } from './ui';

export function CloudBackup() {
  const data = useData();
  const s = data.settings;
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true);
    try { await fn(); toast(ok); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };

  if (!s.aiCode)
    return <div className="card"><p className="small muted">Cloud backup uses the same server passcode as the AI coach. Add it under <b>AI</b> first.</p></div>;

  if (newKey)
    return (
      <div className="card stack">
        <p className="small"><b>Save this passphrase now</b> — in the iPhone Passwords app or Notes. Without it a cloud backup can't be opened, even by you.</p>
        <code className="passphrase">{newKey}</code>
        <button className="btn secondary" onClick={() => navigator.clipboard.writeText(newKey).then(() => toast('Copied'), () => toast('Copy it by hand'))}>Copy passphrase</button>
        <button className="btn primary" disabled={busy} onClick={() => run(async () => { update((d) => (d.settings.cloudKey = newKey)); setNewKey(null); await cloudBackupNow(); }, 'Cloud backup on — first backup saved')}>I've saved it — turn on</button>
        <button className="link-btn small" onClick={() => setNewKey(null)}>Cancel</button>
      </div>
    );

  return (
    <div className="card stack">
      {s.cloudKey ? (
        <>
          <p className="small">On. FORM saves an encrypted copy once a day when you open it (photos excluded). Last cloud backup: <b>{s.cloudBackupAt ? new Date(s.cloudBackupAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet'}</b>.</p>
          <button className="btn secondary" disabled={busy} onClick={() => run(cloudBackupNow, 'Backed up')}><Icon name="upload" size={18} /> Back up now</button>
          <button className="link-btn small" onClick={() => { if (confirm('Turn off cloud backup on this phone? Existing backups stay on the server.')) update((d) => { delete d.settings.cloudKey; }); }}>Turn off</button>
        </>
      ) : (
        <>
          <p className="small">Daily, automatic, encrypted on this phone before upload — so a lost or replaced phone doesn't mean lost training history. Needs a one-off Blob store in Vercel (see README).</p>
          <button className="btn primary" onClick={() => setNewKey(makePassphrase())}>Turn on cloud backup</button>
        </>
      )}
      <button className="link-btn small" disabled={busy} onClick={() => {
        const pass = prompt('Restore from the latest cloud backup. This replaces the data on this phone. Enter your backup passphrase:');
        if (pass) run(() => cloudRestore(pass.trim()), 'Restored from the cloud');
      }}>Restore from cloud backup…</button>
    </div>
  );
}
