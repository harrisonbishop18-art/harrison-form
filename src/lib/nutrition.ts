import { FOODS, type RefFood } from '../data/foods';
import type { AppData, FoodEntry, FoodItem, ISODate, Macros, MealSlot, NutritionTargets, Profile } from './types';

// ---------------- Targets ----------------

/**
 * Mifflin–St Jeor resting energy expenditure — the most validated simple
 * equation for healthy adults. Returns undefined without height/age/sex:
 * we deliberately don't invent a calorie target without enough information.
 */
export function bmr(p: Pick<Profile, 'weightKg' | 'heightCm' | 'age' | 'sex'>): number | undefined {
  if (!p.weightKg || !p.heightCm || !p.age || !p.sex) return undefined;
  return 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age + (p.sex === 'male' ? 5 : -161);
}

/** 3 strength sessions + 2 cardio + regular walking ≈ "moderately active". */
export const ACTIVITY_FACTOR = 1.55;

export function maintenance(p: Profile): number | undefined {
  const b = bmr(p);
  return b ? Math.round((b * ACTIVITY_FACTOR) / 10) * 10 : undefined;
}

export interface ResolvedTargets {
  kcal?: number;
  protein: number;
  carbs?: number;
  fat?: number;
  fibre: number;
  maintenance?: number;
  basis: string;
}

export function resolveTargets(profile: Profile, t: NutritionTargets): ResolvedTargets {
  const formula = maintenance(profile);
  const maint = t.measured?.kcal ?? formula;
  if (t.mode === 'manual') {
    return { kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat, fibre: t.fibre, maintenance: maint, basis: 'Your own targets.' };
  }
  if (!maint) {
    return {
      protein: t.protein,
      fibre: t.fibre,
      basis: 'Add your height, age and sex in Settings to get an estimated calorie target. Protein is set at ~1.8 g per kg.',
    };
  }
  const kcal = Math.round((maint + t.surplus) / 50) * 50;
  const fat = Math.round((kcal * 0.27) / 9);
  const carbs = Math.max(0, Math.round((kcal - t.protein * 4 - fat * 9) / 4));
  return {
    kcal,
    protein: t.protein,
    carbs,
    fat,
    fibre: t.fibre,
    maintenance: maint,
    basis: t.measured
      ? `Maintenance ≈ ${maint} kcal, measured from your own food logs and weight trend (${t.measured.foodDays} days of food, ${t.measured.weighIns} weigh-ins, accepted ${t.measured.date}) + ${t.surplus} kcal for slow, lean muscle gain.`
      : `Estimated maintenance ≈ ${maint} kcal (Mifflin–St Jeor × ${ACTIVITY_FACTOR}) + ${t.surplus} kcal for slow, lean muscle gain. This is a starting estimate — after 2–4 weeks of logging food and weighing in, FORM measures your real maintenance and offers an update.`,
  };
}

export function proteinPerKg(t: NutritionTargets, p: Profile) {
  return Math.round((t.protein / p.weightKg) * 10) / 10;
}

// ---------------- Totals ----------------
export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };

export function sumItems(items: Macros[]): Macros {
  return items.reduce(
    (t, i) => ({
      kcal: t.kcal + (i.kcal || 0),
      protein: t.protein + (i.protein || 0),
      carbs: t.carbs + (i.carbs || 0),
      fat: t.fat + (i.fat || 0),
      fibre: t.fibre + (i.fibre || 0),
    }),
    { ...ZERO },
  );
}

export function entryTotals(e: FoodEntry): Macros {
  return sumItems(e.items);
}

export function dayEntries(data: AppData, date: ISODate): FoodEntry[] {
  return data.food.filter((f) => f.date === date).sort((a, b) => (a.at < b.at ? -1 : 1));
}

export function dayTotals(data: AppData, date: ISODate): Macros {
  return sumItems(dayEntries(data, date).map(entryTotals));
}

export function roundMacros(m: Macros): Macros {
  return { kcal: Math.round(m.kcal), protein: Math.round(m.protein), carbs: Math.round(m.carbs), fat: Math.round(m.fat), fibre: Math.round(m.fibre) };
}

export function mealForTime(d: Date = new Date()): MealSlot {
  const h = d.getHours();
  if (h < 11) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h >= 17 && h < 22) return 'dinner';
  return 'snack';
}

/** Days (in a list of dates) that have at least one food entry with nutrition. */
export function loggedDays(data: AppData, dates: ISODate[]): ISODate[] {
  return dates.filter((d) => data.food.some((f) => f.date === d && f.items.length > 0));
}

// ---------------- Text → estimate (offline) ----------------

const NUM_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, half: 0.5, couple: 2, few: 3, some: 1, double: 2,
};

const GENERIC_UNITS: Record<string, (f: RefFood) => number> = {
  slice: () => 40,
  slices: () => 40,
  cup: () => 200,
  cups: () => 200,
  tbsp: () => 15,
  tablespoon: () => 15,
  tablespoons: () => 15,
  tsp: () => 5,
  teaspoon: () => 5,
  teaspoons: () => 5,
  scoop: () => 30,
  scoops: () => 30,
  handful: () => 30,
  handfuls: () => 30,
  bowl: (f) => Math.round(f.serving * 1.2),
  bowls: (f) => Math.round(f.serving * 1.2),
  plate: (f) => Math.round(f.serving * 1.4),
  plateful: (f) => Math.round(f.serving * 1.4),
  portion: (f) => f.serving,
  portions: (f) => f.serving,
  serving: (f) => f.serving,
  servings: (f) => f.serving,
  piece: (f) => f.unit?.[1] ?? f.serving,
  pieces: (f) => f.unit?.[1] ?? f.serving,
  glass: () => 250,
  glasses: () => 250,
  pint: () => 568,
  pints: () => 568,
  can: () => 330,
  cans: () => 330,
  tin: (f) => f.unit?.[1] ?? 400,
  tins: (f) => f.unit?.[1] ?? 400,
  pot: (f) => f.unit?.[1] ?? 150,
  bag: () => 30,
  bar: (f) => f.unit?.[1] ?? 45,
  bars: (f) => f.unit?.[1] ?? 45,
};

const SIZE: Record<string, number> = { large: 1.3, big: 1.3, small: 0.7, little: 0.7, medium: 1 };

const ALIAS_INDEX: { alias: string; food: RefFood }[] = FOODS.flatMap((f) => f.aliases.map((alias) => ({ alias, food: f })))
  .sort((a, b) => b.alias.length - a.alias.length);

function findFood(chunk: string): RefFood | undefined {
  const text = ` ${chunk.replace(/[^a-z0-9& ]/g, ' ').replace(/\s+/g, ' ')} `;
  for (const { alias, food } of ALIAS_INDEX) {
    if (text.includes(` ${alias} `)) return food;
  }
  // Simple plural tolerance: "bananas" → "banana"
  for (const { alias, food } of ALIAS_INDEX) {
    if (text.includes(` ${alias}s `) || text.includes(` ${alias}es `)) return food;
  }
  return undefined;
}

function scale(f: RefFood, grams: number): Macros {
  const k = grams / 100;
  return {
    kcal: Math.round(f.kcal * k),
    protein: Math.round(f.p * k * 10) / 10,
    carbs: Math.round(f.c * k * 10) / 10,
    fat: Math.round(f.f * k * 10) / 10,
    fibre: Math.round(f.fib * k * 10) / 10,
  };
}

export function parseChunk(raw: string): FoodItem | null {
  const chunk = raw.toLowerCase().trim().replace(/_/g, ' ');
  if (!chunk || /^(i had|had|ate|i ate|for (breakfast|lunch|dinner)|then|also)$/.test(chunk)) return null;
  const cleaned = chunk.replace(/^(i (had|ate)|had|ate|then|also|plus|for (breakfast|lunch|dinner|tea)( i had)?)\s+/g, '');
  const food = findFood(cleaned);
  if (!food) {
    return { name: raw.trim(), ...ZERO, unknown: true };
  }

  let grams: number | undefined;
  let qty = '';
  const mass = cleaned.match(/(\d+(?:\.\d+)?)\s*(kg|g|gr|grams?|ml|l|litres?|liters?)\b/);
  if (mass) {
    const n = parseFloat(mass[1]);
    const u = mass[2];
    grams = u === 'kg' || u === 'l' || u.startsWith('lit') ? n * 1000 : n;
    qty = `${n}${u === 'grams' || u === 'gram' || u === 'gr' ? 'g' : u}`;
  } else {
    const m = cleaned.match(/(?:^|\s)(\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|seven|eight|half|couple|few|some|double)(?:\s+of)?(?:\s+(large|big|small|little|medium))?(?:\s+([a-z]+))?/);
    let count = 1;
    let unitWord: string | undefined;
    let size = 1;
    if (m) {
      count = /^\d/.test(m[1]) ? parseFloat(m[1]) : NUM_WORDS[m[1]] ?? 1;
      if (m[2]) size = SIZE[m[2]] ?? 1;
      unitWord = m[3];
    }
    const sizeWord = cleaned.match(/\b(large|big|small|little)\b/);
    if (sizeWord && size === 1) size = SIZE[sizeWord[1]] ?? 1;
    if (unitWord && food.unit && (unitWord === food.unit[0] || unitWord === food.unit[0] + 's')) {
      grams = count * food.unit[1];
      qty = `${count} ${food.unit[0]}${count === 1 ? '' : 's'}`;
    } else if (unitWord && GENERIC_UNITS[unitWord]) {
      grams = count * GENERIC_UNITS[unitWord](food);
      qty = `${count} ${unitWord}`;
    } else if (food.unit && m) {
      grams = count * food.unit[1];
      qty = `${count} ${food.unit[0]}${count === 1 ? '' : 's'}`;
    } else {
      grams = count * food.serving;
      qty = count === 1 ? 'serving' : `${count} servings`;
    }
    grams *= size;
    if (size !== 1) qty = `${size > 1 ? 'large ' : 'small '}${qty}`;
  }
  grams = Math.round(grams);
  return { name: food.name, qty, grams, ...scale(food, grams) };
}

const SEPARATORS = /\s*(?:,|;|\n|\+|\bwith\b|\band\b|&|\bon\b|\bplus\b|\bthen\b)\s*/i;

/** Turn free text ("300g chicken, rice and broccoli") into estimated items. */
export function estimateFromText(text: string): FoodItem[] {
  let t = ` ${text.toLowerCase()} `;
  // Protect multi-word foods that contain separators.
  for (const { alias } of ALIAS_INDEX) {
    if (/ and | & | with | on /.test(alias)) t = t.split(alias).join(alias.replace(/ /g, '_'));
  }
  return t
    .split(SEPARATORS)
    .map((c) => parseChunk(c))
    .filter((x): x is FoodItem => !!x && x.name.length > 0);
}

export function searchFoods(q: string, limit = 8): RefFood[] {
  const s = q.toLowerCase().trim();
  if (!s) return [];
  return FOODS.filter((f) => f.name.toLowerCase().includes(s) || f.aliases.some((a) => a.includes(s))).slice(0, limit);
}

export function itemFromRef(f: RefFood, grams: number): FoodItem {
  return { name: f.name, grams, qty: `${grams}g`, ...scale(f, grams) };
}

/** The most frequently logged entries (by text), for one-tap re-logging. */
export function frequentEntries(data: AppData, limit = 6): FoodEntry[] {
  const counts = new Map<string, { n: number; e: FoodEntry }>();
  for (const e of data.food) {
    if (!e.items.length) continue;
    const k = e.text.trim().toLowerCase();
    const c = counts.get(k);
    if (c) {
      c.n++;
      if (e.at > c.e.at) c.e = e;
    } else counts.set(k, { n: 1, e });
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || (a.e.at < b.e.at ? 1 : -1)).slice(0, limit).map((c) => c.e);
}
