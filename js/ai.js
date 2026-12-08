// The AI coach. Uses the user's OWN key for Claude (Anthropic), OpenAI or Gemini (Google), kept on
// this device and sent only to that provider. Every call's token usage and estimated cost is
// recorded, so the app can show AI spend and stop at an optional monthly budget.
// The coach itself is a team of specialist agents: see ai-team.js.
import * as store from './store.js';
import { today, hhmm, nowIso } from './lib/dates.js';
import { round } from './lib/html.js';
import { PROVIDERS, ADAPTERS, adapter, detectProvider, AiError } from './ai-providers.js';

export { PROVIDERS, detectProvider, AiError };

// Claude prices in USD per million tokens (input, output, cache read). OpenAI and Gemini prices
// change too often to ship: the user can enter their model's price in Settings.
export const MODELS = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5 (most capable)', in: 4, out: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5 (balanced)', in: 2, out: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5 (cheapest)', in: 0.1, out: 0.5, cacheRead: 0.01 },
};
export const DEFAULT_MODEL = 'claude-opus-5-5';
const WEB_SEARCH_USD = 0.01;

// ---------- keys ----------
function migrateKeys() {
  const old = store.local('anthropicKey');
  if (!old) return;
  store.setLocal('aiKeys', { ...(store.local('aiKeys') || {}), anthropic: old });
  if (!store.local('aiProvider')) store.setLocal('aiProvider', 'anthropic');
  const m = store.local('models');
  if (m) store.setLocal('aiModels', { ...(store.local('aiModels') || {}), anthropic: m });
  store.setLocal('anthropicKey', null);
}
export const keys = () => { migrateKeys(); return store.local('aiKeys') || {}; };
export const provider = () => { const k = keys(); const p = store.local('aiProvider'); return p && k[p] ? p : Object.keys(PROVIDERS).find((x) => k[x]) || null; };
export const providerInfo = () => PROVIDERS[provider()] || null;
export const apiKey = () => keys()[provider()] || null;
export const hasKey = () => !!apiKey();

// Checks a key by listing the models it can use (free), then saves it and picks default models.
export async function connectKey(raw) {
  const key = (raw || '').trim();
  const pid = detectProvider(key);
  if (!pid) throw new AiError('format', 'That doesn’t look like a Claude (sk-ant-…), OpenAI (sk-…) or Gemini (AIza…) key.');
  const list = await ADAPTERS[pid].listModels(key);
  if (!list.length) throw new AiError('models', `The key works, but it can’t use any chat models yet. Check your ${PROVIDERS[pid].company} account.`);
  const defaults = ADAPTERS[pid].pickDefaults(list, (store.local('aiModels') || {})[pid]);
  store.setLocal('aiKeys', { ...keys(), [pid]: key });
  store.setLocal('aiProvider', pid);
  store.setLocal('aiModels', { ...(store.local('aiModels') || {}), [pid]: { ...defaults, list: list.slice(0, 80) } });
  return { provider: pid, info: PROVIDERS[pid], models: defaults, count: list.length };
}
export function removeKey(pid = provider()) {
  const k = { ...keys() }; delete k[pid];
  store.setLocal('aiKeys', k);
  if (store.local('aiProvider') === pid) store.setLocal('aiProvider', Object.keys(k)[0] || null);
}
export function useProvider(pid) { if (keys()[pid]) store.setLocal('aiProvider', pid); }

// ---------- models & prices ----------
export function models(pid = provider()) {
  const saved = (store.local('aiModels') || {})[pid] || {};
  const dflt = pid === 'anthropic' || !pid ? { main: DEFAULT_MODEL, quick: DEFAULT_MODEL } : {};
  return { ...dflt, ...saved };
}
export function setModels(m, pid = provider()) { const all = store.local('aiModels') || {}; store.setLocal('aiModels', { ...all, [pid]: { ...(all[pid] || {}), ...m } }); }
export const modelLabel = (id = '') => MODELS[id]?.label.replace(/ \(.*/, '') || id.replace(/^models\//, '');

export function priceOf(model) {
  if (MODELS[model]) return MODELS[model];
  const custom = (store.local('aiPrices') || {})[model];
  return custom && custom.in != null && custom.out != null ? { in: custom.in, out: custom.out, cacheRead: custom.in * 0.1 } : null;
}
export function setPrice(model, price) { store.setLocal('aiPrices', { ...(store.local('aiPrices') || {}), [model]: price }); }

// ---------- spend ----------
export function costOf(model, u = {}) {
  const p = priceOf(model);
  if (!p) return null;
  return ((u.input || 0) * p.in + (u.cacheWrite || 0) * p.in * 0.25 + (u.cacheRead || 0) * p.cacheRead + (u.output || 0) * p.out) / 1e6 + (u.searches || 0) * WEB_SEARCH_USD;
}

export function spend() {
  const recs = store.all('ai');
  const t = today(), month = t.slice(0, 7);
  const s = (f) => round(recs.filter(f).reduce((a, r) => a + (r.costUsd || 0), 0), 4);
  const byPurpose = {};
  recs.filter((r) => r.date.startsWith(month)).forEach((r) => { byPurpose[r.purpose] = round((byPurpose[r.purpose] || 0) + (r.costUsd || 0), 4); });
  const unpriced = recs.filter((r) => r.date.startsWith(month) && r.costUsd == null);
  return { today: s((r) => r.date === t), month: s((r) => r.date.startsWith(month)), total: s(() => true), calls: recs.length, monthCalls: recs.filter((r) => r.date.startsWith(month)).length,
    byPurpose, budget: store.prefs().aiBudgetUsd || null, unpriced: unpriced.length, unpricedModels: [...new Set(unpriced.map((r) => r.model))] };
}

async function recordUsage(purpose, pid, model, u) {
  const c = costOf(model, u);
  await store.put({ kind: 'ai', date: today(), time: hhmm(), purpose, provider: pid, model,
    input: u.input || 0, output: u.output || 0, cacheRead: u.cacheRead || 0, cacheWrite: u.cacheWrite || 0, searches: u.searches || 0, costUsd: c == null ? null : round(c, 5) });
  return c || 0;
}

function checkBudget() {
  const s = spend();
  if (s.budget && s.month >= s.budget && !store.local('budgetOverride')) throw new AiError('budget', `Monthly AI budget of $${s.budget.toFixed(2)} reached ($${s.month.toFixed(2)} spent). Raise it in Settings to continue.`);
}

// ---------- one model turn ----------
// tier: 'main' (coach, planning, races, reviews) or 'quick' (food and label logging).
export async function turn({ tier = 'main', purpose, system = [], messages, tools, schema, webSearch, maxTokens, effort }) {
  const pid = provider();
  const key = apiKey();
  if (!key) throw new AiError('no_key', 'Add an AI key (Claude, OpenAI or Gemini) in Settings → AI coach to use this.');
  checkBudget();
  const model = models(pid)[tier] || models(pid).main;
  const r = await adapter(pid).turn({ key, model, system, messages, tools, schema, webSearch, maxTokens, effort });
  r.costUsd = await recordUsage(purpose, pid, r.model || model, r.usage);
  r.provider = pid;
  if (r.stop === 'refusal') throw new AiError('refusal', 'The AI declined this request.');
  return r;
}
// Message builders in the active provider's format.
export const userMsg = (parts) => adapter(provider()).user(typeof parts === 'string' ? [{ type: 'text', text: parts }] : parts);
export const textMsg = (role, text) => adapter(provider()).text(role, text);
export const toolResultMsgs = (results) => adapter(provider()).toolResults(results);

function json(r) {
  const t = r.text.replace(/^```(?:json)?\s*|\s*```$/g, '');
  try { return JSON.parse(t); } catch { throw new AiError('parse', 'The AI’s answer couldn’t be read. Try again.'); }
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
  const lib = library.map((f) => `${f.id} | ${f.name} | ${f.serving} | ${f.kcal} kcal ${f.protein}P ${f.carbs}C ${f.fat}F ${f.fiber}fib${f.probiotic ? ' probiotic' : ''}`).join('\n');
  const parts = [...images.map((img) => ({ type: 'image', mediaType: img.mediaType, data: img.data })), { type: 'text', text: `Meal description: ${text || '(see photo)'}${diet ? `\nDiet: ${diet}` : ''}` }];
  const r = await turn({ tier: 'quick', purpose: 'food', maxTokens: 4000, effort: 'low', schema: MEAL_SCHEMA,
    system: [`You estimate nutrition for a food log. Split the meal into items. Totals per item are for the amount eaten (servings × serving).
Use the user's personal food library values EXACTLY when an item matches (set libraryId to its id, confidence high). Otherwise estimate from USDA-style values and typical restaurant portions; set libraryId to "".
probiotic = true only for foods with live cultures (yogurt, curd, kefir, cultured buttermilk/chaas, raw sauerkraut/kimchi, kombucha). Tag sweets, alcohol, fried, restaurant.
Restaurant meals: assume generous portions and cooking oil. Be honest: low confidence when unsure. assumptions: one short sentence about portions you assumed. question: one short clarifying question only if it would change calories by >150, else "".`,
      `Personal food library (id | name | serving | macros):\n${lib || '(empty)'}`],
    messages: [userMsg(parts)] });
  return { ...json(r), costUsd: r.costUsd, model: r.model };
}

// ---------- nutrition label from a photo ----------
const LABEL_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['name', 'serving', 'kcal', 'protein', 'carbs', 'fat', 'fiber', 'probiotic', 'contains'],
  properties: { name: { type: 'string' }, serving: { type: 'string' }, kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fiber: { type: 'number' },
    probiotic: { type: 'boolean' }, contains: { type: 'array', items: { type: 'string', enum: ['dairy', 'egg', 'meat', 'fish', 'shellfish', 'gluten', 'soy', 'nuts', 'peanut', 'sesame', 'alcohol'] } } },
};
export async function readLabel(image) {
  const r = await turn({ tier: 'quick', purpose: 'label', maxTokens: 2000, effort: 'low', schema: LABEL_SCHEMA,
    system: ['You read nutrition facts labels.'],
    messages: [userMsg([{ type: 'image', mediaType: image.mediaType, data: image.data },
      { type: 'text', text: 'Read this nutrition facts label (and ingredients/allergen text if visible). Return values PER SERVING exactly as printed. name: product name if visible, else a short description. probiotic: true only if it says live and active cultures. contains: allergens and animal ingredients present.' }])] });
  return { ...json(r), costUsd: r.costUsd };
}

// ---------- race finder (web search) ----------
export async function findRaces({ location, distances, window }) {
  const r = await turn({ tier: 'main', purpose: 'races', maxTokens: 16000, effort: 'medium', webSearch: true,
    system: ['You find running races with web search and report only what official or reliable pages say.'],
    messages: [userMsg(`Find running races near ${location} between ${window}. Distances of interest: ${distances}. Prefer official race pages.
Return ONLY a JSON array (no prose) of objects: {"name","date":"YYYY-MM-DD","distances":[km...],"city","url","entry":"open|lottery|sold-out|tba","registration":"how/when to register, price if known","qualification":"time standards or guaranteed-entry paths if any, else empty","notes":"course/terrain, anything notable","confidence":"official|aggregator"}. Up to 15 races, sorted by date.`)] });
  const mt = r.text.match(/\[[\s\S]*\]/);
  if (!mt) throw new AiError('parse', 'Could not read the race list. Try again.');
  return { races: JSON.parse(mt[0]), costUsd: r.costUsd };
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

// The coach team (chat, weekly review, first-week draft) lives in ai-team.js.
export { coachChat, reviewNarrative, draftWeek, TEAM } from './ai-team.js';
export { nowIso };
