// End-to-end test on an emulated iPhone. Run: npm run build && npm run e2e
// Starts `vite preview`, clicks through the main flows, reloads to prove data persists,
// and fails on any console error.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const PORT = 4179;
const BASE = `http://localhost:${PORT}/`;

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe', detached: true });
await new Promise((res, rej) => {
  server.stdout.on('data', (d) => d.toString().includes('Local') && res());
  server.on('exit', () => rej(new Error('preview server exited')));
  setTimeout(() => rej(new Error('preview server timeout')), 15000);
});

const browser = await chromium.launch();
const results = [];
const errors = [];
const step = async (name, fn) => {
  try {
    await fn();
    results.push(`  ✓ ${name}`);
  } catch (e) {
    results.push(`  ✗ ${name}\n      ${e.message.split('\n').slice(0, 12).join(' / ')}`);
  }
};

try {
  const ctx = await browser.newContext({ ...devices['iPhone 14'], deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'DELETE' : undefined));
  const go = async (route) => { await page.goto(BASE + '#/' + route); await page.waitForTimeout(250); };
  const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('form.v2') || 'null'));
  const today = await page.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }).catch(() => null);

  await go('today');
  const date = today ?? (await page.evaluate(() => new Date().toISOString().slice(0, 10)));

  await step('Today screen shows a session or rest day', async () => {
    await page.getByText(/Good (morning|afternoon|evening)/).waitFor();
  });

  await step('Strength session: blocks appear in the required order', async () => {
    await go(`session/strength_a/${date}`);
    const titles = await page.locator('.block-head h2').allTextContents();
    const want = ['Warm-up', 'Shoulder preparation', 'Main workout', 'Accessory', 'Knee rehab'];
    assert.deepEqual(titles.map((t) => t.toLowerCase()), want.map((t) => t.toLowerCase()));
  });

  await step('Knee rehab shows the exact placeholder until a protocol is entered', async () => {
    const t = (await page.locator('.rehab-placeholder').first().textContent()).replace(/\s+/g, ' ').trim();
    assert.ok(t.includes('Knee Rehab — 10 minutes. Complete your prescribed knee rehabilitation programme.'), t);
  });

  await step('Log sets (typed + one-tap) and finish the workout', async () => {
    await page.getByRole('button', { name: /Start workout/ }).first().click();
    const card = page.locator('[data-exercise="low_incline_db_press"]');
    await card.getByLabel('Set 1 weight').fill('16');
    await card.getByLabel('Set 1 reps').fill('10');
    await card.getByLabel('Complete set 1').click();
    await card.getByLabel('Complete set 2').click(); // one tap fills from set 1 / suggestion
    await page.getByRole('button', { name: 'Skip' }).first().click().catch(() => {}); // rest timer
    await page.getByRole('button', { name: /Finish workout/ }).click();
    await page.getByRole('button', { name: 'Save workout' }).click();
    await page.waitForTimeout(300);
    const d = await data();
    const w = d.workouts.find((x) => x.sessionId === 'strength_a' && x.status === 'done');
    assert.ok(w, 'workout saved as done');
    const log = w.exercises.find((e) => e.exerciseId === 'low_incline_db_press');
    assert.equal(log.sets[0].kg, 16);
    assert.equal(log.sets[0].reps, 10);
    assert.equal(log.sets[1].kg, 16);
    assert.ok(log.sets[1].done);
  });

  await step('Workout persists after reload and next suggestion uses it', async () => {
    await page.reload();
    await go('exercise/low_incline_db_press');
    await page.getByText(/16 kg/).first().waitFor();
  });

  await step('Food: type a meal, estimate, save; totals update', async () => {
    await go('food');
    await page.locator('.logger-text').fill('300g chicken breast, rice and broccoli');
    await page.getByRole('button', { name: 'Estimate' }).click();
    await page.getByRole('button', { name: 'Log food' }).click();
    await page.waitForTimeout(300);
    const d = await data();
    const e = d.food.find((f) => f.date === date);
    assert.ok(e, 'entry saved');
    assert.ok(e.items.length >= 3, 'three items parsed');
    const protein = await page.locator('.macro-protein .big-num').textContent();
    assert.ok(parseInt(protein) >= 80, `protein shown ${protein}`);
  });

  await step('Food entry can be edited', async () => {
    await page.locator('.food-item').first().click();
    const name = page.getByLabel('Food name').first();
    await name.fill('Grilled chicken breast');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.waitForTimeout(200);
    const d = await data();
    assert.ok(d.food.some((f) => f.items.some((i) => i.name === 'Grilled chicken breast')));
  });

  await step('Barcode: scan a pack photo, look it up, log it as label data', async () => {
    await page.route('https://world.openfoodfacts.org/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ status: 1, product: { product_name: 'Test Oats', brands: 'Acme', serving_quantity: 40, serving_size: '40 g', nutriments: { 'energy-kcal_100g': 375, proteins_100g: 11, carbohydrates_100g: 60, fat_100g: 8, fiber_100g: 9 } } }) }));
    await go('food');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Scan barcode' }).click()]);
    await chooser.setFiles(new URL('./fixtures/ean13.png', import.meta.url).pathname);
    await page.getByText('Acme Test Oats').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Log food' }).click();
    await page.waitForTimeout(200);
    const d = await data();
    const e = d.food.find((f) => f.text === 'Acme Test Oats');
    assert.ok(e && e.source === 'label' && e.items[0].grams === 40 && e.items[0].kcal === 150, JSON.stringify(e));
    assert.ok(e.note.includes('5000159484695'), e.note);
  });

  await step('Favourite a meal and re-log it with one tap', async () => {
    await page.locator('.food-item', { hasText: 'Acme Test Oats' }).click();
    await page.getByRole('button', { name: /Save as a favourite/ }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.locator('.chip-btn.fav', { hasText: 'Acme Test Oats' }).click();
    await page.waitForTimeout(200);
    const d = await data();
    assert.equal(d.food.filter((f) => f.text === 'Acme Test Oats' && f.date === date).length, 2);
  });

  await step('Copy the day before onto an empty day', async () => {
    const before = (await data()).food.length;
    await page.evaluate((today) => {
      const d = JSON.parse(localStorage.getItem('form.v2'));
      const y = new Date(today + 'T12:00:00'); y.setDate(y.getDate() - 2);
      const ds = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
      d.food.push({ id: 'yy', date: ds, at: ds + 'T08:00:00Z', meal: 'breakfast', text: 'Porridge', items: [{ name: 'Porridge', kcal: 300, protein: 10, carbs: 50, fat: 6, fibre: 5 }], source: 'manual', input: 'text' });
      localStorage.setItem('form.v2', JSON.stringify(d));
    }, date);
    await page.reload();
    await go('food');
    await page.getByRole('button', { name: 'Previous day' }).click();
    await page.getByRole('button', { name: /Same as the day before/ }).click();
    await page.waitForTimeout(200);
    const d = await data();
    assert.equal(d.food.length, before + 2);
    assert.ok(d.food.some((f) => f.text === 'Porridge' && f.id !== 'yy' && f.date < date));
  });

  await step('Activity: log a walk with distance', async () => {
    await go('activity');
    await page.getByRole('button', { name: /Log a walk/ }).click();
    await page.getByLabel('Minutes').fill('42');
    await page.getByLabel('Distance (km)').fill('3.5');
    await page.getByRole('button', { name: 'Save activity' }).click();
    await page.waitForTimeout(200);
    const d = await data();
    assert.ok(d.activities.some((a) => a.minutes === 42 && a.distanceKm === 3.5));
  });

  await step('Activity: log a run with distance and see its pace', async () => {
    await go('activity');
    await page.getByRole('button', { name: /Log a run/ }).click();
    await page.getByLabel('Minutes').fill('25');
    await page.getByLabel('Distance (km)').fill('5');
    await page.getByText('Pace 5:00 /km').waitFor();
    await page.getByRole('button', { name: 'Save activity' }).click();
    await page.waitForTimeout(200);
    const d = await data();
    assert.ok(d.activities.some((a) => a.type === 'run' && a.minutes === 25 && a.distanceKm === 5));
    await page.getByText(/5:00\/km/).first().waitFor();
  });

  await step('Abs session: the rehab slot becomes a 10-minute abs block, no stretching', async () => {
    await go('settings/rehab');
    await page.getByRole('button', { name: 'Make the next one abs' }).click();
    await go(`session/strength_c/${date}`);
    const titles = (await page.locator('.block-head h2').allTextContents()).map((t) => t.toLowerCase());
    assert.deepEqual(titles, ['warm-up', 'shoulder preparation', 'main workout', 'accessory', 'abs']);
    await page.getByText('Reverse crunch').first().waitFor();
    await go('settings/rehab');
    await page.getByRole('button', { name: 'Make the next one knee rehab' }).click();
  });

  await step('Recovery day is stretching + yoga', async () => {
    await go(`session/mobility/${date}`);
    const titles = (await page.locator('.block-head h2').allTextContents()).map((t) => t.toLowerCase());
    assert.deepEqual(titles, ['stretching', 'yoga']);
    await page.getByText('Downward dog').first().waitFor();
  });

  await step('Rehab protocol editor replaces the placeholder', async () => {
    await go('settings/rehab');
    await page.getByRole('button', { name: /Add prescribed exercise/ }).click();
    await page.getByPlaceholder('e.g. Straight leg raise').fill('Straight leg raise');
    await page.getByPlaceholder('e.g. 3 × 15, or 3 × 30 s').fill('3 × 15');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await go(`session/strength_b/${date}`);
    await page.getByText('Straight leg raise').waitFor();
    assert.equal(await page.getByText('Complete your prescribed knee rehabilitation programme.').count(), 0);
  });

  await step('Rest timer: beeps over music by default; lock-screen mode shows the countdown and can be skipped', async () => {
    await go(`session/strength_a/${date}`);
    const first = await page.locator('button.set-check').evaluateAll((bs) => bs.findIndex((b, i) => b.getAttribute('aria-label') === 'Complete set 1' && !b.classList.contains('on') && bs[i + 1]?.getAttribute('aria-label') === 'Complete set 2'));
    await page.locator('button.set-check').nth(first).click();
    await page.locator('.rest-bar').waitFor();
    assert.equal(await page.evaluate(() => navigator.mediaSession.metadata), null); // nothing takes over the music
    await page.locator('.rest-bar').getByRole('button', { name: 'Skip' }).click();
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('form.v2')); d.settings.restAlert = 'lock'; d.settings.restAlertPicked = true; localStorage.setItem('form.v2', JSON.stringify(d)); });
    await page.reload();
    await go(`session/strength_a/${date}`);
    // First set 1 of an exercise that has a set 2 (one-set exercises don't start a rest).
    const idx = await page.locator('button.set-check').evaluateAll((bs) => bs.findIndex((b, i) => b.getAttribute('aria-label') === 'Complete set 1' && !b.classList.contains('on') && bs[i + 1]?.getAttribute('aria-label') === 'Complete set 2'));
    await page.locator('button.set-check').nth(idx).click();
    await page.locator('.rest-bar').waitFor();
    const meta = await page.evaluate(() => ({ t: navigator.mediaSession.metadata?.title, a: navigator.mediaSession.metadata?.artist }));
    assert.match(meta.t ?? '', /^Rest · \d:\d\d$/);
    assert.match(meta.a ?? '', /^.+ · 1 of \d sets done$/);
    await page.locator('.rest-bar').getByRole('button', { name: 'Skip' }).click();
    assert.equal(await page.locator('.rest-bar').count(), 0);
    assert.equal(await page.evaluate(() => navigator.mediaSession.metadata), null);
    await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('form.v2')); delete d.settings.restAlert; localStorage.setItem('form.v2', JSON.stringify(d)); });
    await page.reload();
  });

  await step('Weekly check-in saves a summary', async () => {
    await go('checkin');
    await page.getByRole('button', { name: "Let's go" }).click();
    await page.locator('textarea').fill('Training felt good, shoulder fine.');
    for (let i = 0; i < 10; i++) {
      const fin = page.getByRole('button', { name: 'Finish' });
      if (await fin.count()) { await fin.click(); break; }
      await page.getByRole('button', { name: /^(Next|Skip)$/ }).click();
    }
    await page.waitForTimeout(200);
    const d = await data();
    assert.equal(d.checkIns.length, 1);
  });

  await step('Every main screen renders after reload with data', async () => {
    for (const r of ['today', 'train', 'food', 'activity', 'progress', 'settings', 'coach']) {
      await go(r);
      await page.reload();
      await page.waitForTimeout(200);
      assert.ok((await page.locator('.screen').count()) > 0, r);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(wide <= 0, `${r} is ${wide}px wider than the phone`);
    }
  });

  await step('Tab bar navigation between all screens (no reloads)', async () => {
    await go('today');
    for (const tab of ['Train', 'Nutrition', 'Activity', 'Progress', 'Today', 'Train']) {
      await page.locator('.tabbar').getByRole('button', { name: tab }).click();
      await page.waitForTimeout(150);
      assert.ok((await page.locator('.screen').count()) > 0, tab);
    }
    await page.locator('.day-row').first().click();
    await page.waitForTimeout(150);
    await page.goBack();
    await page.locator('.tabbar').getByRole('button', { name: 'Progress' }).click();
    assert.ok((await page.locator('.screen').count()) > 0);
  });

  await step('Pounds: switch units, log a set in lb, stored in kg, shown in lb', async () => {
    await go('settings');
    await page.getByRole('tab', { name: 'Pounds (lb)' }).click();
    await go(`session/strength_b/${date}`);
    const card = page.locator('[data-exercise="machine_chest_press"]');
    await card.getByLabel('Set 1 weight').fill('100');
    await card.getByLabel('Set 1 reps').fill('10');
    await card.getByLabel('Complete set 1').click();
    await page.waitForTimeout(200);
    const d = await data();
    const w = d.workouts.find((x) => x.sessionId === 'strength_b' && x.date === date);
    const kg = w.exercises.find((e) => e.exerciseId === 'machine_chest_press').sets[0].kg;
    assert.ok(Math.abs(kg - 45.359) < 0.01, String(kg));
    assert.equal(await card.getByLabel('Set 1 weight').inputValue(), '100');
    await go('exercise/low_incline_db_press');
    await page.getByText(/35\.3 lb/).first().waitFor();
    await go('settings');
    await page.getByRole('tab', { name: 'Kilograms (kg)' }).click();
  });

  await step('One-tap kg ⇄ lb switch in the workout and the weigh-in', async () => {
    await go(`session/strength_b/${date}`);
    const card = page.locator('[data-exercise="machine_chest_press"]');
    await card.getByRole('button', { name: /Tap to switch to lb/ }).click();
    assert.equal((await data()).settings.weightUnit, 'lb');
    assert.equal(await card.getByLabel('Set 1 weight').inputValue(), '100'); // the 45.36 kg set from before, shown in lb
    await card.getByRole('button', { name: /Tap to switch to kg/ }).click();
    assert.equal((await data()).settings.weightUnit, 'kg');
    await go('progress');
    await page.getByRole('button', { name: /weigh-in/i }).first().click();
    await page.getByPlaceholder(/\d/).first().fill('80');
    await page.getByRole('button', { name: /Tap to switch to lb/ }).click();
    assert.equal(await page.getByPlaceholder(/\d/).first().inputValue(), '176.4');
    await page.getByRole('button', { name: /Tap to switch to kg/ }).click();
    assert.equal(await page.getByPlaceholder(/\d/).first().inputValue(), '80');
  });

  await step('Backup export produces a valid FORM file', async () => {
    await go('settings');
    await page.evaluate(() => { delete navigator.canShare; delete navigator.share; });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export backup/ }).click()]);
    const path = await dl.path();
    const json = JSON.parse(require('node:fs').readFileSync(path, 'utf8'));
    assert.equal(json.app, 'FORM');
    assert.ok(json.data.workouts.length >= 1);
  });

  await step('FORM v1 data is migrated on first load', async () => {
    const c2 = await browser.newContext({ ...devices['iPhone 14'], deviceScaleFactor: 1 });
    const p2 = await c2.newPage();
    p2.on('pageerror', (e) => errors.push('v1: ' + e.message));
    await p2.goto(BASE);
    await p2.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('formMeals', JSON.stringify([{ id: 1, date: '2026-11-20', name: 'Porridge', kcal: 350, protein: 12, carbs: 55, fat: 8 }]));
      localStorage.setItem('formActivities', JSON.stringify([{ id: 2, date: '2026-11-21', type: 'walk', duration: 30 }]));
    });
    await p2.reload();
    await p2.waitForTimeout(300);
    const d = await p2.evaluate(() => JSON.parse(localStorage.getItem('form.v2')));
    assert.ok(d.food.length >= 1 && d.activities.length >= 1, 'migrated');
    await c2.close();
  });

  await step('Older data without check-in stats still opens Progress (no crash screen)', async () => {
    await page.evaluate(() => {
      const d = JSON.parse(localStorage.getItem('form.v2'));
      d.checkIns.push({ id: 'old', date: '2026-11-01', weekStart: '2026-10-26', answers: { training: 'ok' } });
      localStorage.setItem('form.v2', JSON.stringify(d));
    });
    await page.reload();
    await go('progress');
    assert.equal(await page.getByText("This screen couldn't load").count(), 0);
    await page.getByText(/Week of/).first().waitFor();
  });

  await step('No console errors', async () => {
    assert.deepEqual(errors, []);
  });
} finally {
  await browser.close();
  try { process.kill(-server.pid); } catch {}
}

console.log(results.join('\n'));
const failed = results.filter((r) => r.includes('✗')).length;
console.log(failed ? `\n${failed} failed` : `\nAll ${results.length} passed`);
process.exit(failed ? 1 : 0);
