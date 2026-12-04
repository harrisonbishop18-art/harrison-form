import type { FoodItem } from './types';

/**
 * Barcode → nutrition. Safari has no BarcodeDetector, so we use the zxing-wasm ponyfill,
 * loaded only when you scan (the ~1 MB decoder is served from this app, not a CDN).
 * Lookups go to Open Food Facts (free, open data, good UK coverage). Only the barcode number
 * is sent — nothing about you.
 */
type Detector = { detect(src: ImageBitmapSource): Promise<{ rawValue: string }[]> };
let detector: Promise<Detector> | null = null;

async function getDetector(): Promise<Detector> {
  const Native = (globalThis as unknown as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector;
  const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  if (Native) return new Native({ formats });
  const [mod, wasm] = await Promise.all([import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url')]);
  mod.prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasm.default : prefix + path) },
  });
  return new mod.BarcodeDetector({ formats: formats as never }) as unknown as Detector;
}

export async function decodeBarcode(image: Blob): Promise<string | null> {
  detector ??= getDetector();
  const det = await detector;
  const bmp = await createImageBitmap(image);
  try {
    const found = await det.detect(bmp);
    return found[0]?.rawValue ?? null;
  } finally {
    bmp.close?.();
  }
}

export interface Product {
  code: string;
  name: string;
  /** Per 100 g (or 100 ml). */
  per100: { kcal: number; protein: number; carbs: number; fat: number; fibre: number };
  servingG?: number;
  servingLabel?: string;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : undefined);

export function parseOffProduct(code: string, p: Record<string, unknown>): Product | null {
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  const kcal = num(n['energy-kcal_100g']) ?? (num(n['energy_100g']) !== undefined ? num(n['energy_100g'])! / 4.184 : undefined);
  if (kcal === undefined) return null;
  const name = [p.brands, p.product_name_en || p.product_name].map((x) => (typeof x === 'string' ? x.split(',')[0].trim() : '')).filter(Boolean).join(' ');
  return {
    code,
    name: name || `Product ${code}`,
    per100: {
      kcal,
      protein: num(n['proteins_100g']) ?? 0,
      carbs: num(n['carbohydrates_100g']) ?? 0,
      fat: num(n['fat_100g']) ?? 0,
      fibre: num(n['fiber_100g']) ?? 0,
    },
    servingG: num(p.serving_quantity),
    servingLabel: typeof p.serving_size === 'string' ? p.serving_size : undefined,
  };
}

export async function lookupBarcode(code: string): Promise<Product | null> {
  if (!/^\d{6,14}$/.test(code)) return null;
  const fields = 'product_name,product_name_en,brands,nutriments,serving_size,serving_quantity';
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${fields}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Open Food Facts is unavailable right now.');
  const j = (await r.json()) as { status?: number; product?: Record<string, unknown> };
  return j.status === 1 && j.product ? parseOffProduct(code, j.product) : null;
}

export function productItem(p: Product, grams: number): FoodItem {
  const f = grams / 100;
  const r1 = (x: number) => Math.round(x * f * 10) / 10;
  return { name: p.name, grams, qty: `${grams} g`, kcal: Math.round(p.per100.kcal * f), protein: r1(p.per100.protein), carbs: r1(p.per100.carbs), fat: r1(p.per100.fat), fibre: r1(p.per100.fibre) };
}
