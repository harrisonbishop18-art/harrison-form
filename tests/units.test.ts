import { describe, expect, it } from 'vitest';
import { fmtW, fromUnit, snapKg, toUnit, fmtDelta } from '../src/lib/units';
import { parseHealthText } from '../src/lib/healthImport';

describe('kg / lb', () => {
  it('converts both ways without drift', () => {
    expect(toUnit(fromUnit(35, 'lb'), 'lb')).toBe(35);
    expect(toUnit(16, 'lb')).toBe(35.3);
    expect(fmtW(16, 'kg')).toBe('16 kg');
    expect(fmtW(fromUnit(135, 'lb'), 'lb')).toBe('135 lb');
    expect(fmtDelta(0.15, 'lb', 2)).toBe('+0.33 lb');
  });

  it('snaps lb progressions to real plate/dumbbell steps', () => {
    const last = fromUnit(35, 'lb');
    expect(toUnit(snapKg(last + 2, 2, 'lb'), 'lb')).toBe(40); // +2 kg step → +5 lb
    expect(toUnit(snapKg(last - 2, 2, 'lb'), 'lb')).toBe(30);
    expect(toUnit(snapKg(fromUnit(100, 'lb') + 5, 5, 'lb'), 'lb')).toBe(110);
    expect(snapKg(16 + 2, 2, 'kg')).toBe(18);
  });

  it('reads bare Health weights in the chosen unit', () => {
    expect(parseHealthText('W 2026-12-01 177', 'lb').weighIns[0].kg).toBe(80.3);
    expect(parseHealthText('W 2026-12-01 80.3', 'kg').weighIns[0].kg).toBe(80.3);
  });
});
