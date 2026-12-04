import { describe, expect, it } from 'vitest';
import { defaultData } from '../src/lib/store';
import { estimateExpenditure } from '../src/lib/expenditure';
import { generateProposals, applyProposal } from '../src/lib/review';
import { resolveTargets } from '../src/lib/nutrition';
import { addDays } from '../src/lib/dates';
import type { AppData } from '../src/lib/types';

const TODAY = '2026-12-04';

/** 28 days of food at `kcal` and weigh-ins every other day moving at `perWeek` kg/week. */
function seeded(kcal: number, perWeek: number, opts: { profile?: boolean; foodDays?: number } = {}): AppData {
  const d = defaultData();
  d.createdAt = '2026-10-01T08:00:00.000Z';
  if (opts.profile !== false) Object.assign(d.profile, { heightCm: 180, age: 30, sex: 'male', weightKg: 80 });
  const n = opts.foodDays ?? 28;
  for (let i = 1; i <= 28; i++) {
    const date = addDays(TODAY, -i);
    if (i <= n) d.food.push({ id: 'f' + i, date, at: date + 'T12:00:00Z', meal: 'lunch', text: 'x', source: 'estimate', input: 'text', items: [{ name: 'day', kcal, protein: 150, carbs: 300, fat: 80, fibre: 30 }] } as AppData['food'][number]);
    if (i % 2 === 0) d.weighIns.push({ date, kg: 80 - (perWeek / 7) * i });
  }
  return d;
}

describe('adaptive expenditure', () => {
  it('back-calculates maintenance from intake and weight trend', () => {
    // Eating 2800 and gaining 0.35 kg/wk → ~0.05 kg/day × 7700 ≈ 385 kcal surplus → ~2415 measured.
    const e = estimateExpenditure(seeded(2800, 0.35, { profile: false }), TODAY)!;
    expect(e).not.toBeNull();
    expect(e.measured).toBeGreaterThan(2350);
    expect(e.measured).toBeLessThan(2480);
    expect(e.trendPerWeek).toBeCloseTo(0.35, 1);
  });

  it('needs at least two weeks of food and weigh-ins', () => {
    expect(estimateExpenditure(seeded(2600, 0, { foodDays: 10 }), TODAY)).toBeNull();
    const d = seeded(2600, 0);
    d.weighIns = d.weighIns.slice(0, 3);
    expect(estimateExpenditure(d, TODAY)).toBeNull();
  });

  it('ignores partially logged days', () => {
    const d = seeded(2600, 0, { profile: false });
    d.food.push({ ...d.food[0], id: 'snack', date: addDays(TODAY, -40) }); // outside window: ignored
    d.food[3].items[0].kcal = 400; // a day where only breakfast was logged
    const e = estimateExpenditure(d, TODAY)!;
    expect(e.avgIntake).toBe(2600);
  });

  it('blends with the formula prior when a profile exists', () => {
    const raw = estimateExpenditure(seeded(3200, 0, { profile: false }), TODAY)!;
    const blended = estimateExpenditure(seeded(3200, 0), TODAY)!;
    expect(raw.kcal).toBe(3200);
    expect(blended.kcal).toBeLessThan(3200);
  });

  it('proposes a new target, which once accepted drives the calorie target', () => {
    const d = seeded(3000, 0);
    const before = resolveTargets(d.profile, d.targets);
    const props = generateProposals(d, TODAY);
    const p = props.find((x) => x.kind === 'nutrition_maint');
    expect(p).toBeTruthy();
    d.proposals.push(p!);
    applyProposal(d, p!.id, true);
    const after = resolveTargets(d.profile, d.targets);
    expect(after.maintenance).toBe(d.targets.measured!.kcal);
    expect(after.kcal).toBeGreaterThan(before.kcal!);
    expect(after.basis).toMatch(/measured/);
  });

  it('does not suggest again within the freeze window', () => {
    const d = seeded(3000, 0);
    const p = generateProposals(d, TODAY).find((x) => x.kind === 'nutrition_maint')!;
    d.proposals.push(p);
    applyProposal(d, p.id, true);
    d.targets.measured!.kcal -= 300; // pretend the estimate has since drifted
    expect(generateProposals(d, addDays(TODAY, 5)).some((x) => x.kind === 'nutrition_maint')).toBe(false);
  });

  it('gives a calorie target without height/age once maintenance is measured', () => {
    const d = seeded(2700, 0, { profile: false });
    expect(resolveTargets(d.profile, d.targets).kcal).toBeUndefined();
    const p = generateProposals(d, TODAY).find((x) => x.kind === 'nutrition_maint')!;
    d.proposals.push(p);
    applyProposal(d, p.id, true);
    expect(resolveTargets(d.profile, d.targets).kcal).toBe(2700 + d.targets.surplus);
  });
});
