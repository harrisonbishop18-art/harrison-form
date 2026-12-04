import { getState, update } from './store';
import { parseBackup, restoreBackup, type BackupFile } from './backup';

/**
 * Encrypted cloud backup. The phone encrypts with AES-256-GCM using a key derived (PBKDF2-SHA256,
 * 310k rounds) from your backup passphrase; the server only stores ciphertext. Lose the passphrase
 * and the backup can't be opened — keep it in the iPhone Passwords app.
 */
export interface Sealed { v: 1; salt: string; iv: string; ct: string; at: string }

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ITER = 310_000;

async function key(pass: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITER }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

function chunkedB64(u: Uint8Array) {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function seal(plain: string, pass: string): Promise<Sealed> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(pass, salt), enc.encode(plain)));
  return { v: 1, salt: b64(salt), iv: b64(iv), ct: chunkedB64(ct), at: new Date().toISOString() };
}

export async function unseal(s: Sealed, pass: string): Promise<string> {
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv) }, await key(pass, unb64(s.salt)), unb64(s.ct));
    return new TextDecoder().decode(pt);
  } catch {
    throw new Error('Wrong passphrase, or the backup is damaged.');
  }
}

/** A readable random passphrase, e.g. "kite-7mq4-river-x2pd-ember". */
export function makePassphrase(): string {
  const words = ['oak', 'river', 'ember', 'kite', 'stone', 'cedar', 'harbour', 'meadow', 'falcon', 'linen', 'copper', 'moss', 'atlas', 'quill', 'tundra', 'velvet', 'birch', 'comet', 'delta', 'fjord'];
  const r = crypto.getRandomValues(new Uint32Array(6));
  const chunk = (n: number) => n.toString(36).padStart(6, '0').slice(-4);
  return [words[r[0] % words.length], chunk(r[1]), words[r[2] % words.length], chunk(r[3]), words[r[4] % words.length]].join('-');
}

async function call(method: 'GET' | 'POST', body?: string, query = ''): Promise<Response> {
  const code = getState().settings.aiCode;
  if (!code) throw new Error('Add the server passcode first (Settings → AI).');
  const res = await fetch(`/api/backup${query}`, { method, headers: { 'content-type': 'application/json', 'x-form-code': code }, body });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.message ?? `Cloud backup failed (${res.status}).`);
  }
  return res;
}

export async function cloudBackupNow(): Promise<void> {
  const pass = getState().settings.cloudKey;
  if (!pass) throw new Error('Turn on cloud backup first.');
  const data = structuredClone(getState());
  delete data.settings.cloudKey;
  const file: BackupFile = { app: 'FORM', exportedAt: new Date().toISOString(), data };
  await call('POST', JSON.stringify(await seal(JSON.stringify(file), pass)));
  update((d) => (d.settings.cloudBackupAt = new Date().toISOString()));
}

export async function cloudRestore(pass: string): Promise<void> {
  const sealed = (await (await call('GET')).json()) as Sealed;
  const file = parseBackup(await unseal(sealed, pass));
  await restoreBackup(file);
  update((d) => { d.settings.cloudKey = pass; });
}

/** Called on app open / return: one silent backup a day when enabled and online. */
export function maybeAutoBackup(): void {
  const s = getState().settings;
  if (!s.cloudKey || !s.aiCode || !navigator.onLine) return;
  if (s.cloudBackupAt && Date.now() - Date.parse(s.cloudBackupAt) < 20 * 3600 * 1000) return;
  cloudBackupNow().catch(() => { /* retried next time the app opens */ });
}
