import { describe, expect, it } from 'vitest';
import { parseOffProduct, productItem } from '../src/lib/barcode';

describe('Open Food Facts parsing', () => {
  const raw = { product_name: 'Greek Style Yogurt 0%', brands: 'Fage,Total', serving_quantity: '170', serving_size: '170 g', nutriments: { 'energy-kcal_100g': 54, proteins_100g: 10.3, carbohydrates_100g: 3, fat_100g: 0, fiber_100g: 0 } };

  it('reads per-100 g values, brand and serving', () => {
    const p = parseOffProduct('5200435000027', raw)!;
    expect(p.name).toBe('Fage Greek Style Yogurt 0%');
    expect(p.per100.protein).toBe(10.3);
    expect(p.servingG).toBe(170);
  });

  it('scales to the grams eaten', () => {
    const it = productItem(parseOffProduct('1', raw)!, 170);
    expect(it.kcal).toBe(92);
    expect(it.protein).toBeCloseTo(17.5, 1);
    expect(it.grams).toBe(170);
  });

  it('falls back to kJ and rejects products with no energy', () => {
    expect(parseOffProduct('2', { nutriments: { energy_100g: 418.4 } })!.per100.kcal).toBeCloseTo(100, 0);
    expect(parseOffProduct('3', { product_name: 'x', nutriments: {} })).toBeNull();
  });
});
