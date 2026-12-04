# FORM — architecture

## 1. Decision: a local-first PWA, not a native app + backend

The second brief suggests React Native/Expo + Supabase + a nutrition API. For one person on one iPhone,
that adds an App Store/TestFlight pipeline, accounts, a database, and running costs, and it buys nothing he needs
today. FORM is therefore:

| Layer | Choice | Why |
|---|---|---|
| App | Vite + React 18 + TypeScript, installable PWA | Installs from Safari to the home screen, full-screen, offline. No App Store. Same Vercel project as before. |
| Data | `localStorage` key `form.v2` (versioned JSON, written synchronously on every change) + IndexedDB for meal photos | Instant, offline, nothing to sign into. `navigator.storage.persist()` is requested; installed PWAs are exempt from Safari's 7-day eviction. |
| Backup | JSON export via the iOS share sheet (Save to Files / iCloud Drive), restore from file | Protects against a lost phone without needing accounts. |
| AI | One Vercel serverless function `api/ai.ts` using the Anthropic SDK | Keeps the API key server-side. Stateless; passcode-protected (`FORM_ACCESS_CODE`). |
| Logic | Deterministic engines in `src/lib` (progression, schedule, nutrition, review) | Calculations are code with unit tests, not LLM output. The AI explains and estimates; it does not do the maths. |

**Migration path:** if multi-device sync or other users are ever needed, the `AppData` type (`src/lib/types.ts`)
maps directly to tables (profile, workouts → exercise_logs → sets, activities, food_entries → food_items,
weigh_ins, check_ins, observations, proposals). Supabase (Postgres + auth + row-level security) would sit behind a
sync layer that pushes the same JSON; the screens wouldn't change.

## 2. Code map

```
src/data/        exercises (≈60, with steps, cues, shoulder/knee notes, swaps, demo pose), programme, foods, poses
src/lib/         types, store (load/save/migrate), schedule, progression, nutrition, review (weekly stats,
                 check-ins, adaptive proposals), session helpers, backup, photos, ai client, coach tool executor
src/screens/     Today, Train (+interval timer), Session, Food, Activity, Progress, CheckIn, Coach, Settings
src/components/  ui kit, animated SVG Figure, charts
shared/ai.ts     prompts, JSON schemas and coach tool definitions shared by client and server
api/ai.ts        Vercel function: ping | food | checkin | coach
tests/           engine.test.ts (vitest), e2e.mjs (Playwright, iPhone 14 emulation)
```

## 3. Engines

**Schedule.** A fixed weekly template with a strength rotation A → B → C. The rotation advances only when a
strength session is actually done, so a missed session stays due. On a non-strength day after a missed session
FORM suggests a catch-up, but never on two consecutive days. Days before first use are not counted as missed.

**Progression (double progression).** Each lift has a rep range. All sets at the top of the range at the same
weight → suggest the next increment (2 kg dumbbells, 2.5 kg barbell/machines, etc.). Otherwise keep the weight and
aim for +1 rep on the weaker sets. Discomfort flagged → hold the weight. Two sessions below the range → reduce.
An "all-out" effort rating → repeat once before increasing. Stalls (no e1RM gain across 4+ sessions) feed the
deload proposal.

**Nutrition targets.** Protein defaults to 145 g/day (~1.8 g/kg at 80 kg). A calorie target is only calculated
once height, age and sex are entered: Mifflin–St Jeor BMR × 1.55 activity + a 200 kcal lean-gain surplus; fat 27 %
of kcal; carbs fill the rest; fibre 30 g. Manual targets override everything.

**Adaptive proposals** (`review.ts`), shown on Progress and applied only when accepted:
- Bodyweight trend by least squares over 28 days, requiring ≥ 6 weigh-ins across ≥ 14 days and ≥ 60 % of days with
  food logged. Outside 0.05–0.2 kg/week → ±150 kcal proposal. One weigh-in never changes anything.
- The same exercise flagged for discomfort repeatedly → swap proposal (knee-dominant swaps stay locked until
  "cleared by physio" is ticked in Settings).
- A stalled lift → one lighter session (−10 %) proposal.

## 4. AI usage and cost

| Use | Model call | Typical size | Approx. cost* |
|---|---|---|---|
| Photo/text food estimate | 1 call, structured JSON output | ~1.5k in / 400 out | ~$0.014 |
| Coach question | 1–4 calls (tools run on the phone against local data) | ~4k in / 600 out per call | $0.03–0.10 |
| Check-in feedback | 1 call | ~2k in / 500 out | ~$0.018 |

\*Claude Opus 5.5 at $4 / $20 per million input/output tokens; the coach system prompt is cached. Daily food logging
plus a few coach questions a week is roughly $2–5/month. Setting `FORM_AI_MODEL` to Claude Haiku 5.5 ($0.10 / $0.50)
cuts this by ~40×, with less accurate estimates. Text food logging works offline with the built-in food table at no
cost.

The server function requests the server-side fallback beta so a temporarily unavailable model falls back instead of
failing, and maps errors (bad key, rate limit, overload) to plain messages.

## 5. Data sources & licensing

- Built-in food table: typical per-100 g values compiled from public reference data (UK CoFID / USDA FoodData Central,
  which is public domain). Marked as estimates in the app.
- If a barcode/food API is added later: Open Food Facts (ODbL: attribution and share-alike for the database) or
  USDA FDC (public domain, free key). Nutritionix/Edamam are commercial with per-call pricing.
- Exercise demos are original SVG figures drawn for this app; exercise instructions are original text.

## 6. Safety

- The knee rehab block never invents a protocol; it shows the required placeholder until Harrison enters his
  physio's exercises.
- Knee-dominant loaded exercises (squats, lunges, leg extension…) are excluded from the programme and only offered as
  swaps after "cleared by physio" is ticked.
- Discomfort flags hold progression; the coach is instructed not to diagnose and to send pain questions to the physio.
- Nutrition numbers are labelled as estimates unless verified from a label.

## 7. Risks

| Risk | Mitigation |
|---|---|
| iPhone data loss (phone lost/reset, Safari clearing site data) | Install to home screen; persistent storage request; backup reminder on Today; one-tap export to Files. |
| AI estimate wrong | Every value editable; estimate vs label marked; protein shown first. |
| API key misuse | Key only on server; passcode required; no key in the app bundle. |
| Bad progression advice | Conservative rules, unit tested; user always sees and can override the suggestion. |

## 8. Roadmap (not built)

1. Barcode scanning (Open Food Facts) for label-verified entries.
2. Optional cloud sync (Supabase) if a second device is wanted.
3. Apple Health export of workouts and weight (needs a native wrapper, e.g. Capacitor).
4. Reminders via web push (iOS 16.4+ supports push for installed PWAs), opt-in, kept minimal.
