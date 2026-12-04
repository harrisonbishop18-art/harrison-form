import Anthropic from '@anthropic-ai/sdk';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { CHECKIN_SYSTEM, COACH_SYSTEM, COACH_TOOLS, FOOD_SCHEMA, FOOD_SYSTEM, type AiRequest } from '../shared/ai';

/*
 FORM AI endpoint (Vercel serverless function).

 Environment variables (set in Vercel → Project → Settings → Environment Variables):
   ANTHROPIC_API_KEY   required — your Claude API key. Never sent to the browser.
   FORM_ACCESS_CODE    required — a passcode you also enter in FORM → Settings → AI.
                       Stops anyone who finds the URL from using your API key.
   FORM_AI_MODEL       optional — defaults to claude-opus-5-5.

 Stateless: nothing is stored here. Your data stays on your phone; only the
 specific information needed for a request is sent.
*/

const MODEL = process.env.FORM_AI_MODEL || 'claude-opus-5-5';
const MAX_BODY = 6 * 1024 * 1024;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const key = process.env.ANTHROPIC_API_KEY;
  const code = process.env.FORM_ACCESS_CODE;
  if (!key || !code) return res.status(503).json({ error: 'not_configured', message: 'AI is not set up on the server yet (see README → AI setup).' });
  const given = String(req.headers['x-form-code'] ?? '');
  if (!timingSafeEqual(given, code)) return res.status(401).json({ error: 'bad_code', message: 'The AI passcode in Settings does not match the server.' });

  const body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body) as AiRequest;
  if (JSON.stringify(body ?? {}).length > MAX_BODY) return res.status(413).json({ error: 'too_large' });

  const client = new Anthropic({ apiKey: key });

  try {
    switch (body?.action) {
      case 'ping':
        return res.status(200).json({ ok: true, model: MODEL });

      case 'food': {
        const content: Anthropic.Beta.BetaContentBlockParam[] = [];
        if (body.image) {
          const m = body.image.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/);
          if (!m) return res.status(400).json({ error: 'bad_image' });
          content.push({ type: 'image', source: { type: 'base64', media_type: m[1] as 'image/jpeg', data: m[2] } });
        }
        content.push({ type: 'text', text: body.text?.trim() ? `What I ate: ${body.text.trim()}` : 'Estimate the nutrition for the food in this photo.' });
        const msg = await client.beta.messages.create({
          model: MODEL,
          max_tokens: 4000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: FOOD_SYSTEM,
          output_config: { effort: 'low', format: { type: 'json_schema', schema: FOOD_SCHEMA as unknown as Record<string, unknown> } },
          messages: [{ role: 'user', content }],
        });
        if (msg.stop_reason === 'refusal') return res.status(422).json({ error: 'refused', message: 'The AI could not analyse that. Try describing it in words.' });
        const text = msg.content.find((b) => b.type === 'text');
        if (!text || text.type !== 'text') return res.status(502).json({ error: 'empty' });
        return res.status(200).json({ result: JSON.parse(text.text), usage: msg.usage });
      }

      case 'checkin': {
        const msg = await client.beta.messages.create({
          model: MODEL,
          max_tokens: 2000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: CHECKIN_SYSTEM,
          output_config: { effort: 'low' },
          messages: [{ role: 'user', content: body.text.slice(0, 20000) }],
        });
        const text = msg.content.filter((b) => b.type === 'text').map((b) => (b.type === 'text' ? b.text : '')).join('\n');
        return res.status(200).json({ text });
      }

      case 'coach': {
        if (!Array.isArray(body.messages) || body.messages.length > 80) return res.status(400).json({ error: 'bad_messages' });
        const msg = await client.beta.messages.create({
          model: MODEL,
          max_tokens: 8000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: [{ type: 'text', text: COACH_SYSTEM, cache_control: { type: 'ephemeral' } }],
          tools: COACH_TOOLS as unknown as Anthropic.Beta.BetaTool[],
          output_config: { effort: 'medium' },
          messages: body.messages as Anthropic.Beta.BetaMessageParam[],
        });
        // The phone runs any requested tools against local data and calls back.
        return res.status(200).json({ content: msg.content, stop_reason: msg.stop_reason, usage: msg.usage });
      }

      default:
        return res.status(400).json({ error: 'unknown_action' });
    }
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return res.status(502).json({ error: 'api_key', message: 'The Claude API key on the server was rejected.' });
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({ error: 'rate_limited', message: 'Too many requests — try again in a minute.' });
    if (e instanceof Anthropic.APIError) return res.status(502).json({ error: 'upstream', message: e.message });
    return res.status(500).json({ error: 'server', message: (e as Error).message });
  }
}
