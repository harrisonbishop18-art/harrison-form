import type { AiRequest } from '../../shared/ai';
import { getState } from './store';

export class AiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

export function aiConfigured(): boolean {
  return !!getState().settings.aiCode;
}

export async function callAi<T = unknown>(req: AiRequest, signal?: AbortSignal): Promise<T> {
  const code = getState().settings.aiCode;
  if (!code) throw new AiError('no_code', 'AI isn\'t set up yet. Add your passcode in Settings → AI.');
  if (!navigator.onLine) throw new AiError('offline', 'You\'re offline — AI features need a connection.');
  let res: Response;
  try {
    res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-form-code': code },
      body: JSON.stringify(req),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new AiError('network', 'Couldn\'t reach the AI service.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new AiError(json.error ?? 'error', json.message ?? `AI request failed (${res.status}).`);
  return json as T;
}
