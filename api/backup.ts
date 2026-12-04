import { del, get, list, put } from '@vercel/blob';
import type { VercelRequest, VercelResponse } from '@vercel/node';

/*
 FORM cloud backup (Vercel Blob, private store).

 The phone encrypts the backup before sending it (AES-256-GCM, key from your backup passphrase),
 so this function and Vercel only ever hold ciphertext. One file per day is kept for 30 days.

 Setup: Vercel → project → Storage → Create → Blob (private) → connect to this project. That adds
 BLOB_READ_WRITE_TOKEN automatically. Uses the same FORM_ACCESS_CODE as the AI coach.
*/

const PREFIX = 'form-backups/';
const KEEP = 30;
const MAX = 4 * 1024 * 1024;

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const code = process.env.FORM_ACCESS_CODE;
  if (!code || !process.env.BLOB_READ_WRITE_TOKEN) return res.status(503).json({ error: 'not_configured', message: 'Cloud backup is not set up on the server yet (README → Cloud backup).' });
  if (!same(String(req.headers['x-form-code'] ?? ''), code)) return res.status(401).json({ error: 'bad_code', message: 'The passcode in Settings does not match the server.' });

  try {
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
      if (body.length > MAX) return res.status(413).json({ error: 'too_large', message: 'Backup is too large for cloud storage.' });
      const parsed = JSON.parse(body) as { v?: number; ct?: string; iv?: string; salt?: string };
      if (parsed.v !== 1 || !parsed.ct || !parsed.iv || !parsed.salt) return res.status(400).json({ error: 'bad_backup', message: 'Backups must be encrypted on the phone.' });
      const day = new Date().toISOString().slice(0, 10);
      const blob = await put(`${PREFIX}${day}.json`, body, { access: 'private', allowOverwrite: true, contentType: 'application/json', addRandomSuffix: false });
      // Prune: keep the newest KEEP days.
      const { blobs } = await list({ prefix: PREFIX });
      const old = blobs.sort((a, b) => (a.pathname < b.pathname ? 1 : -1)).slice(KEEP);
      if (old.length) await del(old.map((b) => b.url));
      return res.status(200).json({ ok: true, at: new Date().toISOString(), pathname: blob.pathname });
    }

    if (req.method === 'GET') {
      const { blobs } = await list({ prefix: PREFIX });
      const sorted = blobs.sort((a, b) => (a.pathname < b.pathname ? 1 : -1));
      if (req.query.list) return res.status(200).json({ backups: sorted.map((b) => ({ day: b.pathname.slice(PREFIX.length, -5), size: b.size })) });
      const want = typeof req.query.day === 'string' ? `${PREFIX}${req.query.day}.json` : sorted[0]?.pathname;
      if (!want) return res.status(404).json({ error: 'none', message: 'No cloud backups yet.' });
      const r = await get(want, { access: 'private' });
      if (!r || r.statusCode !== 200) return res.status(404).json({ error: 'none', message: 'That backup was not found.' });
      const text = await new Response(r.stream).text();
      res.setHeader('content-type', 'application/json');
      return res.status(200).send(text);
    }

    return res.status(405).json({ error: 'method' });
  } catch (e) {
    return res.status(502).json({ error: 'storage', message: (e as Error).message });
  }
}
