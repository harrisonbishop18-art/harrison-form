# FORM — core requirements (regression checklist)

Check these after every change. **A** = covered by automated test (`npm test` / `npm run e2e`), **M** = check by hand on the iPhone.

## Training
- [A] Day-by-day plan: 3 strength sessions/week on non-consecutive days (Mon/Wed/Fri, rotating A/B/C), never 4.
- [A] Strength sessions ≈ 45 min, blocks in this order: Warm-up → Shoulder prep → Main → Accessories → Knee rehab (10 min) → Core → Cooldown. Knee rehab every second day (user choice, Dec 2026); a 10-min abs block replaces it (and the core block) on the other days.
- [M] Each exercise shows name, sets, reps/duration, rest, suggested start weight, instructions, animated demo, and logging (weight, reps, sets, notes) directly underneath.
- [A] Logged sets are saved and survive reload; previous session is shown next time.
- [A] Progressive overload: gradual (double progression), not every session; discomfort holds progression; reduce after repeated misses; start ~10% lighter after 3+ weeks off a lift (~20% after 6+); a swapped-in lift with no history gets a conservative estimate from a related lift with the same equipment type (otherwise a reference only).
- [M] Swap an exercise (today only or permanently); record discomfort with area and level.
- [A] A missed session stays due; catch-up suggested without stacking strength days. Days before first use are not "missed".
- [A] Knee-dominant loaded exercises are not in the programme; offered only after "cleared by physio".

## Knee rehab
- [A] Until a protocol is entered, the block shows exactly: "Knee Rehab — 10 minutes. Complete your prescribed knee rehabilitation programme."
- [A] Protocol editable in Settings → Knee rehab programme; it then replaces the placeholder in sessions.
- [M] Completion and symptoms recorded per session. No invented rehab exercises.

## Cardio & activity
- [A] Log walk/bike/etc. with type, duration, distance, intensity, notes.
- [M] Tuesday bike: 5 min easy, 8 × (1 min hard / 1.5 min easy), 5 min cooldown, with guided timer. Saturday is steady (not HIIT).
- [M] Weekly stretching session; optional Pilates every 1–2 weeks.

## Nutrition
- [A] Log by text; items parsed and estimated (kcal, protein, carbs, fat, fibre); per-meal and daily totals.
- [A] Entries editable after saving.
- [M] Voice (dictation) and photo logging (photo estimate needs AI set up).
- [M] Estimates visibly distinguished from label-verified values.
- [A] No calorie target until height/age/sex entered; targets editable.
- [M] History: 14-day protein, weekly averages, frequent foods.

## Review
- [A] Sunday check-in in natural language, saved with summary.
- [M] Body observations in own words, no required measurements.
- [M] Proposals (calories, swaps, deload) only applied when accepted; one weigh-in never changes targets.

## Data & app
- [A] Data persists across reloads; v1 data migrates; backup export is a valid file.
- [A] No console errors across all screens and tab navigation.
- [M] Installs to Home Screen; works offline; dark and light mode.
- [M] Not included by design: sleep tracking, recovery questionnaires, mandatory measurements, wellness scores, social features, frequent notifications.
