# FORM — personal training, rehab & nutrition

A private iPhone app (installable web app) for Harrison's training programme, knee rehab,
cardio, food logging and weekly check-ins. Everything is stored on the phone; an optional
AI coach runs through a small server function on Vercel.

## Using it on your iPhone

1. Open **https://harrison-form.vercel.app** in **Safari**.
2. Tap **Share → Add to Home Screen**. Open FORM from the home-screen icon from then on.
   (Installed, it runs full-screen, works offline, and iOS won't clear its data.)
3. In **Settings** (gear on the Today screen):
   - Enter **height, age and sex** if you want a calorie target. Without them FORM only sets a protein target, so it doesn't invent a calorie figure.
   - Open **Knee rehab programme** and enter the exercises your physio gave you. Until you do, every session shows
     *"Knee Rehab — 10 minutes. Complete your prescribed knee rehabilitation programme."*
   - Tap **Export backup** now and then, and save the file to iCloud Drive / Files.

## Updating the FORM already on your phone

FORM v2 lives at the same address as the first version, so the FORM icon already on your home screen opens the new
app once it's deployed, and your existing logs are carried over automatically on first open.

The home-screen **icon picture** only changes if you re-add it. Removing a home-screen app on iPhone also deletes its
data, so do it in this order: **Settings → Export backup** (save to Files), remove the old icon, open the site in
Safari, **Add to Home Screen**, then **Settings → Restore from backup**.

## Brand

Green edition: forest green, cream and a gum-sole tan, inspired by heritage streetwear. A Bodoni serif box-logo
wordmark (cream box on green), editorial serif titles, uppercase spaced-out labels, hairline rules and square edges.
Light mode is bone-white with green actions; dark mode is a deep green-black. The wordmark and icon are original to FORM.

## What's in it

| Tab | What it does |
|---|---|
| **Today** | Today's session with why it's there, start button, skip/change, catch-up suggestions for missed sessions, food and week summary, Sunday check-in reminder. |
| **Train** | The week (Mon/Wed/Fri strength A/B/C, Tue bike intervals, Thu walk, Sat steady bike + optional Pilates every 1–2 weeks, Sun stretch + check-in). Each strength session follows Warm-up → Shoulder prep → Main → Accessories → Knee rehab (10 min) → Core → Cooldown. Every exercise has sets, reps, rest, a suggested weight, last time, an animated demo, step-by-step instructions, shoulder/knee notes, and logging underneath it. Guided interval timer for the bike. |
| **Nutrition** | Log by typing, speaking (iPhone dictation) or a photo (photo estimates need the AI coach set up). Calories, protein, carbs, fat and fibre per meal and per day; every number is editable. Each entry is marked **Estimate** or **Label** (verified from a nutrition label). History, 14-day protein chart, weekly averages, frequent foods for one-tap re-logging. |
| **Activity** | Walks, bike, swimming, etc. with type, duration, distance, effort and notes. |
| **Progress** | Strength trends and personal bests per exercise, sessions per week, bodyweight trend, body notes in your own words, check-in history and patterns, and **suggestions** (calorie or exercise changes) that you accept or reject. Nothing changes automatically. |

**Progressive overload:** weights only go up when you hit the top of the rep range on every set without discomfort. If
you flag discomfort the weight is held, two sessions under the range reduce it, and a stall over several sessions
suggests a reset.

**Lighter weeks:** after ~6 straight training weeks (sooner if several lifts stall or most sets are all-out) FORM suggests
a lighter week: same sessions and weights, ~40% fewer sets. Accepting it keeps your streak.

**kg or lb:** Settings → Profile → Weight units. Lifts, body weight and charts switch together; data is stored in kg so
history and backups never change. In lb, suggested weights move in real 2.5/5/10 lb steps.

**Knee rehab or abs:** the 10-minute slot alternates by day — knee rehab one day, abs (reverse crunch, crunch, dead bug,
side plank) the next. On strength and stretch days it's part of the session; on bike/walk days Today shows it as a
short add-on. Settings → Knee rehab programme lets you switch to every day or swap which day is which.

**Knee safety:** knee-demanding movements are grouped (loaded knee bending, single-leg loading, deep bending/kneeling) and
each stays locked until you tick that physio clearance in Settings; you can also note your physio's limits. FORM never
writes or progresses rehab. A knee flag (moderate discomfort on any lift, or rehab marked painful) pauses weight
increases on leg lifts for 10 days.

**Calories that learn:** after 2–4 weeks of logging food and weighing in, FORM works out your real maintenance from your
intake and weight trend (MacroFactor-style) and offers to update your target. Lean-gain band: +0.1–0.2 kg a week.

**Faster logging:** scan a barcode (photo of the pack → Open Food Facts; only the barcode number is sent), favourite
meals (★ chips), copy a meal or a whole day, and AI estimates that weigh each part in grams, add the cooking oil you'd
forget, and ask one question when it matters.

## Apple Health (weight + Apple Watch workouts)

Web apps can't read Apple Health directly, so a Shortcut does it: Settings → **Apple Health** shows the 3-minute setup.
Run the shortcut (or automate it each morning), then tap **Import from Health** in FORM. Data goes from Health to the
clipboard to FORM — no server. Re-importing never duplicates.

## Cloud backup (optional, encrypted)

1. Vercel → project **harrison-form** → **Storage** → Create → **Blob** (private) → connect it to the project. This adds
   `BLOB_READ_WRITE_TOKEN` automatically. Redeploy.
2. FORM → Settings → **Cloud backup** → Turn on. Save the passphrase it shows in the iPhone Passwords app.

FORM then saves one encrypted copy a day when you open it (30 days kept). Encryption happens on the phone (AES-256),
so the server only stores scrambled data. To restore on a new phone: add the AI passcode, then **Restore from cloud
backup** with your passphrase. Meal photos aren't included — use **Export backup** for those.

## AI coach (optional)

The app works fully without this. To turn it on:

1. Get an API key at console.anthropic.com.
2. In Vercel → project **harrison-form** → Settings → Environment Variables, add:
   - `ANTHROPIC_API_KEY`: your key
   - `FORM_ACCESS_CODE`: any passcode you choose (it stops other people using your key)
   - optionally `FORM_AI_MODEL` (defaults to `claude-opus-5-5`)
3. Redeploy, then enter the passcode in FORM → Settings → AI coach → **Test**.

The coach reads your logged data through tools, so it answers from your real numbers and says so when data is missing.
It doesn't diagnose; for pain it advises stopping and checking with your physio. Typical personal use costs a few
pounds a month at most (see `docs/ARCHITECTURE.md`).

## Development

```bash
npm install
npm run dev        # local dev server
npm test           # engine unit tests (progression, schedule, nutrition, storage)
npm run build      # typecheck + production build
npm run e2e        # end-to-end test on an emulated iPhone (run after build)
```

Stack: Vite + React + TypeScript, deployed as static files plus one serverless function (`api/ai.ts`) on Vercel.
Data lives in `localStorage` (`form.v2`) with meal photos in IndexedDB. Data from the first FORM version is migrated
automatically on first load. See `docs/ARCHITECTURE.md` and `docs/REQUIREMENTS.md`.
