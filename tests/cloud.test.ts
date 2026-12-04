import { describe, expect, it, vi, beforeEach } from 'vitest';
import { seal, unseal, makePassphrase } from '../src/lib/cloud';

const store = new Map<string, string>();
vi.mock('@vercel/blob', () => ({
  put: async (p: string, body: string) => { store.set(p, body); return { pathname: p, url: 'u:' + p }; },
  list: async () => ({ blobs: [...store.keys()].map((p) => ({ pathname: p, url: 'u:' + p, size: store.get(p)!.length })) }),
  del: async (urls: string[]) => { for (const u of urls) store.delete(u.slice(2)); },
  get: async (p: string) => (store.has(p) ? { statusCode: 200, stream: new Response(store.get(p)).body } : null),
}));

function mockRes() {
  const r = { code: 0, body: undefined as unknown, headers: {} as Record<string, string> };
  const res = {
    setHeader: (k: string, v: string) => { r.headers[k] = v; },
    status: (c: number) => { r.code = c; return res; },
    json: (b: unknown) => { r.body = b; return res; },
    send: (b: unknown) => { r.body = b; return res; },
  };
  return { r, res };
}

describe('encrypted backup', () => {
  it('round-trips and rejects a wrong passphrase', async () => {
    const pass = makePassphrase();
    const s = await seal('{"hello":"world"}', pass);
    expect(s.ct).not.toContain('hello');
    expect(await unseal(s, pass)).toBe('{"hello":"world"}');
    await expect(unseal(s, 'nope')).rejects.toThrow(/passphrase/);
  });

  it('handles large payloads', async () => {
    const big = 'x'.repeat(600_000);
    expect(await unseal(await seal(big, 'p'), 'p')).toHaveLength(600_000);
  });
});

describe('backup endpoint', () => {
  beforeEach(() => {
    store.clear();
    process.env.FORM_ACCESS_CODE = 'code1';
    process.env.BLOB_READ_WRITE_TOKEN = 'tok';
  });

  it('requires the passcode and only accepts encrypted bodies', async () => {
    const { default: handler } = await import('../api/backup');
    let m = mockRes();
    await handler({ method: 'GET', headers: { 'x-form-code': 'bad' }, query: {} } as never, m.res as never);
    expect(m.r.code).toBe(401);
    m = mockRes();
    await handler({ method: 'POST', headers: { 'x-form-code': 'code1' }, query: {}, body: { app: 'FORM', data: {} } } as never, m.res as never);
    expect(m.r.code).toBe(400);
  });

  it('stores and returns the latest sealed backup', async () => {
    const { default: handler } = await import('../api/backup');
    const sealed = await seal('{"app":"FORM"}', 'pw');
    let m = mockRes();
    await handler({ method: 'POST', headers: { 'x-form-code': 'code1' }, query: {}, body: sealed } as never, m.res as never);
    expect(m.r.code).toBe(200);
    m = mockRes();
    await handler({ method: 'GET', headers: { 'x-form-code': 'code1' }, query: {} } as never, m.res as never);
    expect(m.r.code).toBe(200);
    expect(await unseal(JSON.parse(m.r.body as string), 'pw')).toBe('{"app":"FORM"}');
  });
});
