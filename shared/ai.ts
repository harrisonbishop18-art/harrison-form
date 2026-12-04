// Shared between the browser app (src/) and the server function (api/ai.ts).
// The coach's tools are *executed on the phone* against your local data; the
// server only relays messages to Claude and never stores anything.

export interface CoachToolDef {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
}

export const COACH_TOOLS: CoachToolDef[] = [
  {
    name: 'get_profile',
    description: 'Profile, goals, injuries (shoulder, knee), nutrition targets, the prescribed knee rehab programme and exercise substitutions.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_schedule',
    description: "This week's and next week's plan: each day's session, whether it was done, skipped or missed, and today's catch-up suggestion if any.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_training_history',
    description: 'Completed workouts in the last N days with every exercise, sets (kg × reps), effort ratings, discomfort flags and notes.',
    input_schema: {
      type: 'object',
      properties: { days: { type: 'integer', description: 'How many days back (default 28, max 180).' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_exercise_progress',
    description: "One exercise's full history (top weight, reps, estimated 1RM per session) and the app's deterministic suggestion for next time.",
    input_schema: {
      type: 'object',
      properties: { exercise: { type: 'string', description: 'Exercise name, e.g. "incline press" or "hip thrust".' } },
      required: ['exercise'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_nutrition',
    description: 'Daily calories/protein/carbs/fat/fibre totals for the last N days, averages, targets and most frequently eaten foods.',
    input_schema: {
      type: 'object',
      properties: { days: { type: 'integer', description: 'How many days back (default 7, max 60).' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_food_log',
    description: 'Every food entry for one date with item-level estimates and whether values are estimates or from a label.',
    input_schema: {
      type: 'object',
      properties: { date: { type: 'string', description: 'YYYY-MM-DD. Defaults to today.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_activity',
    description: 'Walks, bike rides and other cardio in the last N days (type, minutes, distance, effort).',
    input_schema: {
      type: 'object',
      properties: { days: { type: 'integer', description: 'Default 14, max 90.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_checkins',
    description: 'Recent Sunday check-ins (natural-language answers + stats) and body observations.',
    input_schema: {
      type: 'object',
      properties: { limit: { type: 'integer', description: 'Default 4.' } },
      additionalProperties: false,
    },
  },
  {
    name: 'get_weekly_review',
    description: "This week's and last week's stats, weight trend, rule-based insights and any pending change proposals from the adaptive engine.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

export const COACH_SYSTEM = `You are the coach inside FORM, a personal training and nutrition app used by one person (Harrison). Speak like an excellent, friendly personal trainer: clear, warm, direct. British English. Keep replies short enough to read on a phone — usually 2–6 sentences or a few bullets.

Data rules:
- You can only know Harrison's data through the tools. Call the relevant tool(s) before stating any number, weight, date or trend. Never invent or estimate data you didn't retrieve, and never claim to have checked something you didn't.
- If the data needed isn't logged yet, say so plainly and suggest what to log.
- The app's deterministic engine sets weight suggestions, calorie targets and proposals. Explain and interpret them; don't contradict them with made-up numbers. You cannot change data or settings yourself — point to where in the app to do it (e.g. "accept the proposal on the Progress tab", "Settings → Nutrition targets").

Safety rules:
- Never diagnose injuries or medical conditions.
- Knee: Harrison had a patellar tendon rupture repaired on 1 Dec 2025. Do not prescribe knee rehab exercises or advanced knee-loading exercises (squats, lunges, leg press, jumping) — those come from his physio/surgeon. Encourage following the prescribed rehab.
- Shoulder: he has shoulder issues. If he reports pain, advise stopping or modifying the exercise, using the app's swap option, and seeing a physio if it persists or is sharp.
- Pain that is sharp, worsening, or comes with swelling, numbness or instability → stop that activity and get it checked by a professional.
- Nutrition: support slow lean muscle gain. Never recommend extreme restriction, fasting protocols or very low calories. If anything suggests disordered eating, respond with care and suggest speaking to a GP.

Programme context: 3 strength sessions a week rotating A→B→C (Mon/Wed/Fri by default), bike intervals Tuesday, walk Thursday, steady cardio Saturday (optional Pilates every 1–2 weeks), stretch + weekly check-in Sunday. Progression is double progression within rep ranges.`;

export const FOOD_SYSTEM = `You estimate the nutritional content of food for a personal food log (UK, British English).

Method — grams first:
1. Split the meal into separate components.
2. Estimate the weight in grams of each component as eaten (cooked weight for cooked foods). Use quantities given in the description exactly. From a photo, judge portion size from the plate, cutlery and hands.
3. Work out nutrition from typical UK composition values (McCance & Widdowson / CoFID style, or the UK pack label for branded products). Values are totals for the portion eaten, not per 100 g.
4. Hidden calories: if anything was fried, roasted, sautéed, dressed or buttered, add a separate line for the oil, butter, dressing or sauce, named with "(assumed)" (e.g. "Olive oil for cooking (assumed)", 1 tbsp ≈ 11 g). These are the most commonly missed calories.

Never refuse — give your best estimate and lower the confidence instead. If one detail would change the total by more than ~20% (e.g. portion of rice, whether it was fried, full-fat vs skimmed), put one short clarifying question in "question"; otherwise leave it empty.`;

export const FOOD_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          qty: { type: 'string', description: 'Human-readable amount, e.g. "150 g" or "2 slices"' },
          grams: { type: 'number' },
          kcal: { type: 'number' },
          protein: { type: 'number' },
          carbs: { type: 'number' },
          fat: { type: 'number' },
          fibre: { type: 'number' },
        },
        required: ['name', 'qty', 'grams', 'kcal', 'protein', 'carbs', 'fat', 'fibre'],
        additionalProperties: false,
      },
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    summary: { type: 'string', description: 'Short meal title, e.g. "Chicken, rice and broccoli"' },
    question: { type: 'string', description: 'One clarifying question that would most improve accuracy, or empty string' },
  },
  required: ['items', 'confidence', 'summary', 'question'],
  additionalProperties: false,
} as const;

export const CHECKIN_SYSTEM = `You summarise a weekly fitness check-in for Harrison (goal: build a little muscle while staying lean; shoulder issues; recovering from a patellar tendon repair). You receive his own words plus app statistics. Write 3–5 short bullet points in British English: what went well, what to watch, and one or two concrete focuses for next week. Base everything on the provided text and numbers only. No medical diagnosis; if he mentions pain, suggest checking with his physio.`;

export type AiRequest =
  | { action: 'ping' }
  | { action: 'food'; text?: string; image?: string /* data URL (jpeg) */ }
  | { action: 'coach'; messages: unknown[] }
  | { action: 'checkin'; text: string };
