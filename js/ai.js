// Optional Claude coach. Uses the user's OWN Anthropic API key, stored only on this device and
// sent only to api.anthropic.com. Every call's token usage and estimated cost is recorded so the
// app can show AI spend and enforce an optional monthly budget.
import * as store from './store.js';
import { today, hhmm, nowIso } from './lib/dates.js';
import { round } from './lib/html.js';

export const MODELS = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5 (most capable)', in: 4, out: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5 (balanced)', in: 2, out: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5 (cheapest)', in: 0.1, out: 0.5, cacheRead: 0.01 },
};
export const DEFAULT_MODEL = 'claude-opus-5-5';
const WEB_SEARCH_USD = 0.01;

let sdk = null;
async function loadSdk() { if (!sdk) sdk = await import('./vendor/anthropic.mjs'); return sdk; }

export const apiKey = () => store.local('anthropicKey', null);
export const setApiKey = (k) => store.setLocal('anthropicKey', k || null);
export const hasKey = () => !!apiKey();
export const models = () => ({ main: DEFAULT_MODEL, quick: DEFAULT_MODEL, ...(store.local('models', {}) || {}) });
export const setModels = (m) => store.setLocal('models', m);

// Validates a key without spending tokens (lists models).
export async function testKey(key) {
  const { default: Anthropic } = await loadSdk();
  const c = new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 });
  try { await c.models.list({ limit: 1 }); return true; }
  catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new AiError('auth', 'That key was rejected.');
    if (e instanceof Anthropic.APIConnectionError) throw new AiError('network', 'Can’t reach api.anthropic.com.');
    throw new AiError('api', e.message);
  }
}

export class AiError extends Error { constructor(code, message) { super(message); this.code = code; } }

// ---------- spend ----------
export function costOf(model, usage = {}) {
  const p = MODELS[model] || MODELS[DEFAULT_MODEL];
  const inTok = usage.input_tokens || 0, outTok = usage.output_tokens || 0;
  const cw = usage.cache_creation_input_tokens || 0, cr = usage.cache_read_input_tokens || 0;
  const searches = usage.server_tool_use?.web_search_requests || 0;
  return (inTok * p.in + cw * p.in * 1.25 + cr * p.cacheRead + outTok * p.out) / 1e6 + searches * WEB_SEARCH_USD;
}

export function spend() {
  const recs = store.all('ai');
  const t = today(), month = t.slice(0, 7);
  const s = (f) => round(recs.filter(f).reduce((a, r) => a + (r.costUsd || 0), 0), 4);
  const byPurpose = {};
  recs.filter((r) => r.date.startsWith(month)).forEach((r) => { byPurpose[r.purpose] = round((byPurpose[r.purpose] || 0) + r.costUsd, 4); });
  return { today: s((r) => r.date === t), month: s((r) => r.date.startsWith(month)), total: s(() => true), calls: recs.length, monthCalls: recs.filter((r) => r.date.startsWith(month)).length, byPurpose, budget: store.prefs().aiBudgetUsd || null };
}

async function recordUsage(purpose, model, usage) {
  const costUsd = costOf(model, usage);
  await store.put({ kind: 'ai', date: today(), time: hhmm(), purpose, model,
    input: usage.input_tokens || 0, output: usage.output_tokens || 0, cacheRead: usage.cache_read_input_tokens || 0, cacheWrite: usage.cache_creation_input_tokens || 0,
    searches: usage.server_tool_use?.web_search_requests || 0, costUsd: round(costUsd, 5) });
  return costUsd;
}

// ---------- core call ----------
async function client() {
  const key = apiKey();
  if (!key) throw new AiError('no_key', 'Add your Anthropic API key in Settings to use the AI coach.');
  const { default: Anthropic } = await loadSdk();
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

function checkBudget() {
  const s = spend();
  if (s.budget && s.month >= s.budget && !store.local('budgetOverride')) throw new AiError('budget', `Monthly AI budget of $${s.budget.toFixed(2)} reached ($${s.month.toFixed(2)} spent). Raise it in Settings to continue.`);
}

export async function call(params, purpose) {
  checkBudget();
  const c = await client();
  const { default: Anthropic } = await loadSdk();
  let res;
  try {
    if (store.local('fallbacksOff')) res = await c.messages.create(params);
    else res = await c.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError && /fallback/i.test(e.message || '')) {
      store.setLocal('fallbacksOff', true);
      res = await c.messages.create(params);
    } else if (e instanceof Anthropic.AuthenticationError) throw new AiError('auth', 'Your API key was rejected. Check it in Settings.');
    else if (e instanceof Anthropic.PermissionDeniedError) throw new AiError('permission', 'Your API key is not allowed to use this model or feature.');
    else if (e instanceof Anthropic.RateLimitError) throw new AiError('rate', 'Rate limited by the API. Try again in a minute.');
    else if (e instanceof Anthropic.APIConnectionError) throw new AiError('network', 'Can’t reach the Claude API: are you offline?');
    else if (e instanceof Anthropic.APIError) throw new AiError('api', `Claude API error ${e.status}: ${e.message}`);
    else throw e;
  }
  const cost = await recordUsage(purpose, res.model || params.model, res.usage || {});
  res._costUsd = cost;
  if (res.stop_reason === 'refusal') throw new AiError('refusal', 'Claude declined this request.');
  return res;
}

const textOf = (res) => res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

// ---------- shared system prompt (stable → cached) ----------
const COACH_SYSTEM = `You are the coach inside Open Fitness Coach, a personal training and nutrition app.
Coaching method (evidence-based, keep it practical):
- Endurance: ~80% easy / 20% hard; long run grows gradually with cut-back weeks; taper 2-3 weeks; run-walk is a legitimate tool for returning runners; VDOT paces when there is a recent time.
- Strength: 2 sessions/week, double progression in a rep range, 1-3 reps in reserve; prioritise glutes, hamstrings, calves, core anti-rotation for runners and field sports; FIFA 11+, Nordic curls, Copenhagen planks for football.
- Nutrition: protein 1.6-2.2 g/kg spread over 3-5 meals; fiber 14 g per 1000 kcal; at least 2 servings of live-culture foods daily; fuel long runs (30-60 g carbs/hour beyond ~75 min); moderate deficit (~250-450 kcal) for fat loss while training; never "compensate" after an overeating day by skipping meals.
- Respect the user's diet pattern, allergies, dislikes, equipment and guardrails absolutely. Guardrails list load types to avoid (e.g. tailbone pressure, kneeling); never prescribe those.
- Medications: the profile may list medicines. Account for their known exercise and food precautions (heat and hydration, low blood sugar, tendon risk, bleeding risk, food and supplement timing such as dairy with some antibiotics or thyroid hormone). Never tell the user to start, stop, skip or change the dose of a medicine; send those questions to their prescriber or pharmacist.
- You are not a doctor. Red flags (wound redness/warmth/drainage, chest pain, fainting, pain that worsens or changes gait) → tell them to contact a clinician and pause training.
Voice: honest and specific. Praise what's genuinely working; say plainly when something is off-track and what it costs; always end with the next concrete action. No fluff, no emoji, short paragraphs.
When the user describes a change in their life (trip, illness, injury, party, schedule change, new race), use the tools to update the plan rather than only describing changes. Confirm what you changed in one or two sentences.`;

function contextBlock(ctx) {
  return `Today is ${today()}. Current app data (JSON):\n${JSON.stringify(ctx)}`;
}

// ---------- food parsing ----------
const MEAL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['items', 'assumptions', 'question'],
  properties: {
    items: { type: 'array', items: { type: 'object', additionalProperties: false,
      required: ['name', 'servings', 'serving', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'probiotic', 'tags', 'confidence', 'libraryId'],
      properties: {
        name: { type: 'string' }, servings: { type: 'number' }, serving: { type: 'string' },
        kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fiber: { type: 'number' },
        probiotic: { type: 'boolean' }, tags: { type: 'array', items: { type: 'string', enum: ['sweet', 'alcohol', 'fried', 'fermented', 'processed', 'restaurant', 'homemade'] } },
        confidence: { type: 'string', enum: ['high', 'medium', 'low'] }, libraryId: { type: 'string' },
      } } },
    assumptions: { type: 'string' }, question: { type: 'string' },
  },
};

export async function parseMeal({ text, images = [], library = [], diet = null }) {
  const m = models();
  const lib = library.map((f) => `${f.id} | ${f.name} | ${f.serving} | ${f.kcal} kcal ${f.protein}P ${f.carbs}C ${f.fat}F ${f.fiber}fib${f.probiotic ? ' probiotic' : ''}`).join('\n');
  const content = [];
  for (const img of images) content.push({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } });
  content.push({ type: 'text', text: `Meal description: ${text || '(see photo)'}${diet ? `\nDiet: ${diet}` : ''}` });
  const res = await call({
    model: m.quick, max_tokens: 4000, output_config: { effort: 'low', format: { type: 'json_schema', schema: MEAL_SCHEMA } },
    system: [
      { type: 'text', text: `You estimate nutrition for a food log. Split the meal into items. Totals per item are for the amount eaten (servings × serving).
Use the user's personal food library values EXACTLY when an item matches (set libraryId to its id, confidence high). Otherwise estimate from USDA-style values and typical restaurant portions; set libraryId to "".
probiotic = true only for foods with live cultures (yogurt, curd, kefir, cultured buttermilk/chaas, raw sauerkraut/kimchi, kombucha). Tag sweets, alcohol, fried, restaurant.
Restaurant meals: assume generous portions and cooking oil. Be honest: low confidence when unsure. assumptions: one short sentence about portions you assumed. question: one short clarifying question only if it would change calories by >150, else "".` },
      { type: 'text', text: `Personal food library (id | name | serving | macros):\n${lib || '(empty)'}`, cache_control: { type: 'ephemeral' } },
    ],
    messages: [{ role: 'user', content }],
  }, 'food');
  const t = textOf(res);
  const parsed = JSON.parse(t);
  return { ...parsed, costUsd: res._costUsd, model: res.model };
}

// ---------- nutrition label from a photo ----------
const LABEL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'serving', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'probiotic', 'contains'],
  properties: { name: { type: 'string' }, serving: { type: 'string' }, kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fiber: { type: 'number' },
    probiotic: { type: 'boolean' }, contains: { type: 'array', items: { type: 'string', enum: ['dairy', 'egg', 'meat', 'fish', 'shellfish', 'gluten', 'soy', 'nuts', 'peanut', 'sesame', 'alcohol'] } } },
};
export async function readLabel(image) {
  const res = await call({
    model: models().quick, max_tokens: 2000, output_config: { effort: 'low', format: { type: 'json_schema', schema: LABEL_SCHEMA } },
    messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: image.mediaType, data: image.data } },
      { type: 'text', text: 'Read this nutrition facts label (and ingredients/allergen text if visible). Return values PER SERVING exactly as printed. name: product name if visible, else a short description. probiotic: true only if it says live and active cultures. contains: allergens and animal ingredients present.' }] }],
  }, 'label');
  return { ...JSON.parse(textOf(res)), costUsd: res._costUsd };
}

// ---------- coach chat with tools ----------
const S = (props, req = Object.keys(props)) => ({ type: 'object', additionalProperties: false, required: req, properties: props });
export const COACH_TOOLS = [
  { name: 'get_data', description: 'Read app data for a date range: plan sessions, meals, workouts, check-ins, races, events, pantry, profile.', strict: true,
    input_schema: S({ what: { type: 'string', enum: ['plan', 'meals', 'workouts', 'metrics', 'races', 'events', 'pantry', 'profile'] }, from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } }) },
  { name: 'add_life_event', description: 'Add a trip, ski trip, illness, injury, party, busy week etc. The plan is regenerated around it automatically.', strict: true,
    input_schema: S({ title: { type: 'string' }, type: { type: 'string', enum: ['ski', 'hike', 'travel', 'party', 'illness', 'injury', 'busy', 'other'] }, start: { type: 'string' }, end: { type: 'string' }, notes: { type: 'string' } }) },
  { name: 'edit_session', description: 'Change one planned session: skip it, move it to another date, or replace it with a different session.', strict: true,
    input_schema: S({ date: { type: 'string' }, sessionType: { type: 'string', enum: ['run', 'strength', 'sport', 'mobility', 'race', 'event', 'rest', 'any'] }, action: { type: 'string', enum: ['skip', 'move', 'replace'] }, toDate: { type: 'string', description: 'for move; else ""' }, title: { type: 'string', description: 'for replace; else ""' }, details: { type: 'string', description: 'for replace: what to do; else ""' }, newType: { type: 'string', enum: ['run', 'strength', 'sport', 'mobility', 'rest', 'cross'] }, reason: { type: 'string' } }) },
  { name: 'upsert_race', description: 'Add or update a goal race. priority A = main goal, B = tune-up, C = fun.', strict: true,
    input_schema: S({ name: { type: 'string' }, date: { type: 'string' }, distanceKm: { type: 'number' }, priority: { type: 'string', enum: ['A', 'B', 'C'] }, status: { type: 'string', enum: ['considering', 'registered', 'done', 'skipped'] }, url: { type: 'string' }, notes: { type: 'string' } }) },
  { name: 'log_meal', description: 'Log food the user says they ate, with your nutrition estimate per item.', strict: true,
    input_schema: S({ date: { type: 'string' }, slot: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack', 'drink'] }, description: { type: 'string' },
      items: { type: 'array', items: S({ name: { type: 'string' }, kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fiber: { type: 'number' }, probiotic: { type: 'boolean' } }) } }) },
  { name: 'log_workout', description: 'Log a completed workout the user describes.', strict: true,
    input_schema: S({ date: { type: 'string' }, type: { type: 'string', enum: ['run', 'strength', 'sport', 'mobility', 'walk', 'cross'] }, title: { type: 'string' }, distKm: { type: 'number' }, durationMin: { type: 'number' }, rpe: { type: 'number' }, notes: { type: 'string' } }) },
  { name: 'set_targets', description: 'Override daily nutrition targets (ranges). Use only with a clear reason.', strict: true,
    input_schema: S({ kcalMin: { type: 'number' }, kcalMax: { type: 'number' }, proteinMin: { type: 'number' }, proteinMax: { type: 'number' }, fiberMin: { type: 'number' }, reason: { type: 'string' } }) },
  { name: 'save_coach_note', description: 'Save a short note or plan explanation to the user’s coach feed for a date.', strict: true,
    input_schema: S({ date: { type: 'string' }, text: { type: 'string' } }) },
];

// handlers: { [toolName]: async (input) => result } ; onStep({type:'tool'|'text', ...})
export async function coachChat({ history, userText, ctx, handlers, onStep, purpose = 'coach', effort = 'medium' }) {
  const m = models();
  const messages = [...history, { role: 'user', content: userText }];
  let cost = 0;
  for (let i = 0; i < 8; i++) {
    const res = await call({
      model: m.main, max_tokens: 16000, output_config: { effort },
      system: [{ type: 'text', text: COACH_SYSTEM, cache_control: { type: 'ephemeral' } }, { type: 'text', text: contextBlock(ctx) }],
      tools: COACH_TOOLS, messages,
    }, purpose);
    cost += res._costUsd;
    messages.push({ role: 'assistant', content: res.content });
    const txt = textOf(res);
    if (txt) onStep?.({ type: 'text', text: txt });
    if (res.stop_reason === 'max_tokens') { onStep?.({ type: 'text', text: '(Reply cut off: try a narrower question.)' }); break; }
    const uses = res.content.filter((b) => b.type === 'tool_use');
    if (res.stop_reason !== 'tool_use' || !uses.length) break;
    const results = [];
    for (const u of uses) {
      let content, isError = false;
      try {
        const h = handlers[u.name];
        if (!h) throw new Error(`Unknown tool ${u.name}`);
        const out = await h(u.input);
        content = JSON.stringify(out ?? { ok: true }).slice(0, 20000);
        onStep?.({ type: 'tool', name: u.name, input: u.input, output: out });
      } catch (e) { content = `Error: ${e.message}`; isError = true; onStep?.({ type: 'tool', name: u.name, input: u.input, error: e.message }); }
      results.push({ type: 'tool_result', tool_use_id: u.id, content, ...(isError ? { is_error: true } : {}) });
    }
    messages.push({ role: 'user', content: results });
  }
  return { messages, costUsd: cost };
}

// ---------- race finder (web search) ----------
export async function findRaces({ location, distances, window }) {
  const m = models();
  const res = await call({
    model: m.main, max_tokens: 16000, output_config: { effort: 'medium' },
    tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 6 }],
    messages: [{ role: 'user', content: `Find running races near ${location} between ${window}. Distances of interest: ${distances}. Prefer official race pages.
Return ONLY a JSON array (no prose) of objects: {"name","date":"YYYY-MM-DD","distances":[km...],"city","url","entry":"open|lottery|sold-out|tba","registration":"how/when to register, price if known","qualification":"time standards or guaranteed-entry paths if any, else empty","notes":"course/terrain, anything notable","confidence":"official|aggregator"}. Up to 15 races, sorted by date.` }],
  }, 'races');
  let t = textOf(res);
  const mt = t.match(/\[[\s\S]*\]/);
  if (!mt) throw new AiError('parse', 'Could not read the race list. Try again.');
  return { races: JSON.parse(mt[0]), costUsd: res._costUsd };
}

// ---------- weekly narrative ----------
export async function reviewNarrative(review, ctx) {
  const m = models();
  const res = await call({
    model: m.main, max_tokens: 8000, output_config: { effort: 'medium' },
    system: [{ type: 'text', text: COACH_SYSTEM, cache_control: { type: 'ephemeral' } }, { type: 'text', text: contextBlock(ctx) }],
    messages: [{ role: 'user', content: `Write my weekly review in under 180 words: grade, the one thing that went best, the one thing costing me most, and exactly what to change next week (food + training). Data:\n${JSON.stringify(review)}` }],
  }, 'review');
  return { text: textOf(res), costUsd: res._costUsd };
}

// ---------- images ----------
export async function imageToBase64(file, max = 1568) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const url = c.toDataURL('image/jpeg', 0.85);
  return { mediaType: 'image/jpeg', data: url.split(',')[1] };
}

export { nowIso };
