import { describe, it, expect } from 'vitest';
import { restWav } from '../src/lib/restAudio';

const loud = (d: Uint8Array, t: number) => {
  const s = Math.round(t * 8000);
  return d.slice(s, s + 400).some((x) => Math.abs(x - 128) > 40);
};

describe('rest timer audio', () => {
  it('is as long as the rest plus the final beep, with beeps at 3, 2, 1 and 0', async () => {
    const buf = new Uint8Array(await restWav(60).arrayBuffer());
    expect(new TextDecoder().decode(buf.slice(0, 4))).toBe('RIFF');
    const d = buf.slice(44);
    expect(d.length / 8000).toBeCloseTo(60.7, 1);
    for (const t of [57, 58, 59, 60]) expect(loud(d, t + 0.02)).toBe(true);
    for (const t of [10, 56.5, 57.5, 58.5, 59.5]) expect(loud(d, t)).toBe(false);
  });
});
