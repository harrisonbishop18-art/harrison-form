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
    results.push(`  ✗ ${name}\n      ${e.message.split('\n')[0]}`);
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
    const want = ['Warm-up', 'Shoulder preparation', 'Main workout', 'Accessories', 'Knee rehab', 'Core', 'Cooldown'];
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
