import { describe, expect, it } from 'vitest';
import { applyHealthImport, parseHealthText } from '../src/lib/healthImport';
import { defaultData } from '../src/lib/store';

describe('Apple Health import', () => {
  const text = `W 2026-12-01T07:02:00Z 80.4 kg
W 02/12/2026, 07:10 80.2
W 3 Dec 2026 at 07:05 177 lb
A 2026-12-01 Walking 42 3.1 km
A 2 Dec 2026, Outdoor Cycle, 35 min, 12.4 km
A 2026-12-03 Pilates 30
nonsense line`;

  it('parses weights in kg/lb and UK/ISO/long dates', () => {
    const r = parseHealthText(text);
    expect(r.weighIns).toEqual([
      { date: '2026-12-01', kg: 80.4 },
      { date: '2026-12-02', kg: 80.2 },
      { date: '2026-12-03', kg: 80.3 },
    ]);
    expect(r.ignored).toBe(1);
  });

  it('parses workouts with type, minutes and distance', () => {
    const r = parseHealthText(text);
    expect(r.activities[0]).toMatchObject({ date: '2026-12-01', type: 'walk', minutes: 42, distanceKm: 3.1 });
    expect(r.activities[1]).toMatchObject({ date: '2026-12-02', type: 'bike', minutes: 35, distanceKm: 12.4 });
    expect(r.activities[2]).toMatchObject({ type: 'pilates', minutes: 30 });
  });

  it('merges without duplicates on re-import', () => {
    const d = defaultData();
    const first = applyHealthImport(d, parseHealthText(text), '2026-12-04');
    expect(first).toEqual({ weighIns: 3, activities: 3 });
    const again = applyHealthImport(d, parseHealthText(text), '2026-12-04');
    expect(again).toEqual({ weighIns: 0, activities: 0 });
    expect(d.weighIns).toHaveLength(3);
  });
});

describe('Apple Health durations', () => {
  it('accepts h:mm:ss and seconds', () => {
    const r = parseHealthText('A 2026-12-01T10:00:00+00:00 Walking 0:42:10 3.1\nA 2026-12-02 Walking 2520');
    expect(r.activities.map((a) => a.minutes)).toEqual([42, 42]);
    expect(r.activities[0].distanceKm).toBe(3.1);
  });
});

describe('runs', () => {
  it('imports Apple Watch runs as runs', () => {
    expect(parseHealthText('A 2026-12-05 Running 28 5.0').activities[0]).toMatchObject({ type: 'run', minutes: 28, distanceKm: 5 });
  });
});

describe('plain ISO dates', () => {
  it('reads a weight that follows a date with no time', () => {
    expect(parseHealthText('W 2026-12-01 80.4\nA 2026-12-01 Walking 42 3.1').weighIns).toEqual([{ date: '2026-12-01', kg: 80.4 }]);
    expect(parseHealthText('A 2026-12-01 Walking 42 3.1').activities[0]).toMatchObject({ minutes: 42, distanceKm: 3.1 });
  });
});
