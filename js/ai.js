// The AI coach. Uses the user's OWN key for Claude (Anthropic), OpenAI or Gemini (Google), kept on
// this device and sent only to that provider. Every call's token usage and estimated cost is
// recorded, so the app can show AI spend and stop at an optional monthly budget.
// The coach itself is a team of specialist agents: see ai-team.js.
import * as store from './store.js';
import { today, hhmm, nowIso, addDays } from './lib/dates.js';
import { round } from './lib/html.js';
import * as i18n from './i18n.js';
import { PROVIDERS, ADAPTERS, adapter, detectProvider, AiError, keepKnown, setCustom, isLocalBase, CUSTOM_PRESETS } from './ai-providers.js';

export { PROVIDERS, detectProvider, AiError, CUSTOM_PRESETS, isLocalBase };

// Prices in USD per million tokens (input, output, cache read), standard paid tier, checked on each
// company's pricing page on PRICES_CHECKED. They change: anyone can enter their own model price in
// Settings, and a pull request that updates this table is welcome.
export const PRICES_CHECKED = '2026-12-08';
export const MODELS = {
  'claude-opus-5-5': { label: 'Claude Opus 5.5 (most capable)', in: 4, out: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { label: 'Claude Sonnet 5.5 (balanced)', in: 2, out: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { label: 'Claude Haiku 5.5 (cheapest)', in: 0.1, out: 0.5, cacheRead: 0.01 },
};
const P = (i, o, c, extra = {}) => ({ in: i, out: o, cacheRead: c, ...extra });
const KNOWN_PRICES = {
  // OpenAI: developers.openai.com/api/docs/pricing
  'gpt-6.2-astra': P(8, 40, 0.4), 'gpt-6.2-sol': P(2, 10, 0.1), 'gpt-6.1-sol': P(2, 10, 0.1), 'gpt-6.1-terra': P(1, 5, 0.05), 'gpt-6-astra': P(10, 50, 1), 'gpt-6-sol': P(2, 10, 0.2), 'gpt-6-luna': P(0.1, 0.5, 0.01),
  'gpt-5.6-sol': P(5, 30, 0.5), 'gpt-5.6-terra': P(2, 12, 0.2), 'gpt-5.6-luna': P(0.2, 1.2, 0.02), 'gpt-5.5': P(5, 30, 0.5), 'gpt-5.5-pro': P(30, 180, 30), 'gpt-5.4': P(2.5, 15, 0.25), 'gpt-5.4-pro': P(30, 180, 30),
  'gpt-5.4-mini': P(0.75, 4.5, 0.075), 'gpt-5.4-nano': P(0.2, 1.25, 0.02), 'gpt-5.2': P(1.75, 14, 0.175), 'gpt-5.2-pro': P(21, 168, 21), 'gpt-5.1': P(1.25, 10, 0.125), 'gpt-5': P(1.25, 10, 0.125), 'gpt-5-pro': P(15, 120, 15),
  'gpt-5-mini': P(0.25, 2, 0.025), 'gpt-5-nano': P(0.05, 0.4, 0.005),
  // Gemini: ai.google.dev/gemini-api/docs/pricing (paid tier; prompts up to 200K). free: has a free tier.
  'gemini-4-carbon': P(4, 20, 0.2), 'gemini-4-neon': P(3, 15, 0.15), 'gemini-4-hydrogen': P(1.5, 7.5, 0.075, { free: true }),
  'gemini-3.8-flash': P(1.5, 7.5, 0.15, { free: true, promo: { in: 0.75, out: 3.75, cacheRead: 0.075, until: '2026-12-31' } }),
  'gemini-3.6-flash': P(1.5, 7.5, 0.15, { free: true, promo: { in: 0.75, out: 3.75, cacheRead: 0.075, until: '2026-12-31' } }),
  'gemini-3.5-flash-lite': P(0.3, 2.5, 0.03, { free: true }), 'gemini-3.1-flash-lite': P(0.25, 1.5, 0.025, { free: true }), 'gemini-3.1-pro-preview': P(2, 12, 0.2),
  'gemini-3-flash-preview': P(0.5, 3, 0.05, { free: true }), 'gemini-2.5-flash-lite': P(0.1, 0.4, 0.01, { free: true }),
};
// Web search: $10 per 1,000 on Claude and OpenAI; Gemini includes 5,000 a month.
const searchUsd = (model = '') => (/gemini/.test(model) ? 0 : 0.01);
export const DEFAULT_MODEL = 'claude-sonnet-5-5';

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
export const customConfig = () => store.local('aiCustom');
export const provider = () => { setCustom(customConfig()); const k = keys(); const p = store.local('aiProvider'); return p && k[p] ? p : Object.keys(PROVIDERS).find((x) => k[x]) || null; };
export const providerInfo = () => PROVIDERS[provider()] || null;
export const apiKey = () => keys()[provider()] || null;
export const hasKey = () => !!apiKey();

// Checks a key by listing the models it can use (free), then saves it and picks default models.
export async function connectKey(raw) {
  const key = (raw || '').trim();
  const pid = detectProvider(key);
  if (/^sk-or-/.test(key)) throw new AiError('format', 'That’s an OpenRouter key: connect it under “Another service or a model on your computer”, with OpenRouter picked.');
  if (/^gsk_/.test(key)) throw new AiError('format', 'That’s a Groq key: connect it under “Another service or a model on your computer”, with Groq picked.');
  if (!pid) throw new AiError('format', 'That doesn’t look like a Claude (sk-ant-…), OpenAI (sk-…) or Gemini (AIza…) key.');
  const list = await ADAPTERS[pid].listModels(key);
  if (!list.length) throw new AiError('models', `The key works, but it can’t use any chat models yet. Check your ${PROVIDERS[pid].company} account.`);
  const defaults = ADAPTERS[pid].pickDefaults(list, (store.local('aiModels') || {})[pid]);
  store.setLocal('aiKeys', { ...keys(), [pid]: key });
  store.setLocal('aiProvider', pid);
  store.setLocal('aiModels', { ...(store.local('aiModels') || {}), [pid]: { ...defaults, list: list.slice(0, 80) } });
  return { provider: pid, info: PROVIDERS[pid], models: defaults, count: list.length };
}
// Any OpenAI-compatible server (OpenRouter, Groq, Ollama, LM Studio…): its address, and a key if
// it needs one. Checked by listing its models. Your data goes to that address and nowhere else.
export async function connectCustom({ base: raw, key: rawKey = '' }) {
  const base = String(raw || '').trim().replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  let url;
  try { url = new URL(base); } catch { throw new AiError('format', 'That isn’t a web address. It looks like https://openrouter.ai/api/v1 or http://localhost:11434/v1.'); }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalBase(base))) throw new AiError('format', 'Use an https:// address (plain http only for a server on this computer or your home network).');
  const key = String(rawKey || '').trim() || 'none';
  const prev = customConfig();
  setCustom({ base });
  let list;
  try { list = await ADAPTERS.custom.listModels(key, base); } catch (e) { setCustom(prev); throw e; }
  if (!list.length) { setCustom(prev); throw new AiError('models', 'It answered, but lists no chat models. Load or pull a model first.'); }
  const local = isLocalBase(base);
  if (local) list = list.map((m) => ({ ...m, price: { in: 0, out: 0 } })); // your own computer: free
  const known = prev?.base === base ? (store.local('aiModels') || {}).custom : null;
  const defaults = ADAPTERS.custom.pickDefaults(list, known);
  store.setLocal('aiCustom', { base, local });
  store.setLocal('aiKeys', { ...keys(), custom: key });
  store.setLocal('aiProvider', 'custom');
  store.setLocal('aiModels', { ...(store.local('aiModels') || {}), custom: { ...defaults, list: list.slice(0, 400) } });
  return { provider: 'custom', info: PROVIDERS.custom, models: defaults, count: list.length, local };
}
export const canBatch = (pid = provider()) => !!ADAPTERS[pid]?.batchSubmit;

export function removeKey(pid = provider()) {
  const k = { ...keys() }; delete k[pid];
  store.setLocal('aiKeys', k);
  if (pid === 'custom') { store.setLocal('aiCustom', null); setCustom(null); }
  if (store.local('aiProvider') === pid) store.setLocal('aiProvider', Object.keys(k)[0] || null);
}
export function useProvider(pid) { if (keys()[pid]) store.setLocal('aiProvider', pid); }

// ---------- models & prices ----------
// Three tiers, so each job runs on the cheapest model that does it well:
//   quick  logging food, labels and workouts; routing a chat message (small, fast model)
//   main   the specialists: planning, food advice, recovery, race search (balanced model)
//   deep   weekly reviews, big replans, injuries and race changes (most capable model)
export const TIERS = {
  quick: { label: 'Quick jobs', desc: 'Logging food, labels and workouts; routing your message' },
  main: { label: 'Coaching', desc: 'Plan changes, food advice, recovery, race search' },
  deep: { label: 'Deep thinking', desc: 'Weekly review, big replans, injuries and race decisions' },
};
export function models(pid = provider()) {
  const all = store.local('aiModels') || {};
  const saved = all[pid] || {};
  const pr = PROVIDERS[pid || 'anthropic']?.prefer;
  const ids = saved.list?.length ? saved.list.map((x) => x.id) : pid === 'anthropic' || !pid ? Object.keys(MODELS) : null;
  const first = (k) => (ids ? pr[k].find((x) => ids.includes(x)) : null) || pr[k][0];
  const dflt = pr ? { quick: first('quick'), main: first('main'), deep: first('deep') } : {};
  if (saved.main && !saved.deep && pid) { // chosen before jobs were routed by difficulty
    const m = { ...saved, ...keepKnown(ids || [saved.main, saved.quick, ...Object.values(dflt)], saved, dflt), routedFrom: saved.main };
    store.setLocal('aiModels', { ...all, [pid]: m });
    return m;
  }
  return { ...dflt, ...saved };
}
export function setModels(m, pid = provider()) { const all = store.local('aiModels') || {}; store.setLocal('aiModels', { ...all, [pid]: { ...(all[pid] || {}), ...m } }); }
export const modelLabel = (id = '') => MODELS[id]?.label.replace(/ \(.*/, '') || id.replace(/^models\//, '');

// Your own price first, then the table (a dated snapshot like gpt-6.2-sol-2026-11-20 uses its base).
export function priceOf(model) {
  const custom = (store.local('aiPrices') || {})[model];
  if (custom && custom.in != null && custom.out != null) return { in: custom.in, out: custom.out, cacheRead: custom.in * 0.1, custom: true };
  const id = String(model || '').replace(/^models\//, '');
  const listed = (store.local('aiModels') || {}).custom?.list?.find((x) => x.id === id)?.price; // OpenRouter's list, or free on your own computer
  if (listed && customConfig()) return { in: listed.in, out: listed.out, cacheRead: listed.in * 0.1, ...(listed.in === 0 && listed.out === 0 ? { local: true } : {}) };
  const table = { ...MODELS, ...KNOWN_PRICES };
  const k = table[id] || table[Object.keys(table).filter((x) => id.startsWith(`${x}-`)).sort((a, b) => b.length - a.length)[0]];
  if (!k) return null;
  return k.promo && today() <= k.promo.until ? { ...k, ...k.promo, promoUntil: k.promo.until } : k;
}
export function setPrice(model, price) { store.setLocal('aiPrices', { ...(store.local('aiPrices') || {}), [model]: price }); }

// ---------- spend ----------
// u.batch: run through the batch API, where every company charges half.
export function costOf(model, u = {}) {
  const p = priceOf(model);
  if (!p) return null;
  return (((u.input || 0) * p.in + (u.cacheWrite || 0) * p.in * 0.25 + (u.cacheRead || 0) * p.cacheRead + (u.output || 0) * p.out) / 1e6) * (u.batch ? 0.5 : 1) + (u.searches || 0) * searchUsd(model);
}

// ---------- what a month costs ----------
// Typical tokens per action, sized from this app's own prompts (system + your recent data + tools,
// thinking included), and how often light / typical / heavy users do each. Once you've used the
// coach for a few days, projectMonth() uses your real spend instead.
export const USAGE = {
  light: { label: 'Light', desc: 'a meal or two a day, a few questions a week', food: 30, labels: 2, chat: 8, week: 2, races: 0 },
  typical: { label: 'Typical', desc: 'most meals, a question a day, a weekly plan', food: 90, labels: 4, chat: 30, week: 4, races: 1 },
  heavy: { label: 'Heavy', desc: 'every meal, several chats a day', food: 180, labels: 10, chat: 90, week: 8, races: 3 },
};
// chat: one specialist answering (most messages go straight to one); route: the quick lead coach
// that hands mixed messages on (about 4 in 10); week: the weekly review.
const PER_ACTION = {
  food: { tier: 'quick', input: 3000, output: 800 },
  labels: { tier: 'quick', input: 2500, output: 500 },
  chat: { tier: 'main', input: 7000, cacheRead: 14000, cacheWrite: 3000, output: 1500 },
  route: { tier: 'quick', input: 5000, cacheRead: 6000, output: 500, share: 'chat', times: 0.4 },
  week: { tier: 'deep', input: 10000, output: 3000, batch: true }, // half price: the review waits for the batch API
  races: { tier: 'main', input: 20000, output: 6000, searches: 4 },
};
// pid: whose models these are. A custom endpoint has no web search (no race finder) and no batch API.
export function estimateMonthly(m = models(), level = 'typical', pid = provider()) {
  const u = USAGE[level];
  let usd = 0; const missing = new Set();
  for (const [k, a] of Object.entries(PER_ACTION)) {
    if (a.searches && pid === 'custom') continue;
    const model = m[a.tier] || m.main;
    const c = costOf(model, { ...a, batch: a.batch && pid !== 'custom' });
    if (c == null) missing.add(model); else usd += c * (u[a.share || k] || 0) * (a.times || 1);
  }
  return { usd: round(usd, 2), missing: [...missing] };
}
// Your own pace: the last 14 days of real spend, scaled to 30 days (needs 3+ days of use).
export function projectMonth() {
  const from = addDays(today(), -13);
  const recs = store.all('ai').filter((r) => r.date >= from && r.purpose !== 'setup');
  const days = new Set(recs.map((r) => r.date)).size;
  if (days < 3) return null;
  const first = recs.reduce((a, r) => (r.date < a ? r.date : a), today());
  const span = Math.max(7, Math.round((new Date(today()) - new Date(first)) / 864e5) + 1);
  return round((recs.reduce((a, r) => a + (r.costUsd || 0), 0) / span) * 30, 2);
}

export function spend() {
  const recs = store.all('ai');
  const t = today(), month = t.slice(0, 7);
  const s = (f) => round(recs.filter(f).reduce((a, r) => a + (r.costUsd || 0), 0), 4);
  const byPurpose = {};
  recs.filter((r) => r.date.startsWith(month)).forEach((r) => { byPurpose[r.purpose] = round((byPurpose[r.purpose] || 0) + (r.costUsd || 0), 4); });
  const unpriced = recs.filter((r) => r.date.startsWith(month) && r.costUsd == null);
  return { today: s((r) => r.date === t), month: s((r) => r.date.startsWith(month)), total: s(() => true), calls: recs.length, monthCalls: recs.filter((r) => r.date.startsWith(month)).length,
    byPurpose, budget: store.prefs().aiBudgetUsd || null, unpriced: unpriced.length, unpricedModels: [...new Set(unpriced.map((r) => r.model))],
    cache: cacheStats(recs.filter((r) => r.date.startsWith(month))) };
}

// Prompt caching at work: the share of prompt tokens read from cache, and what that saved after the
// cache-write premium (Claude bills writes at 1.25×). Zero reads across many calls means something
// in the prompt prefix changes every time: tools/ai-eval.mjs has a probe for it.
export function cacheStats(recs) {
  let input = 0, read = 0, saved = 0;
  for (const r of recs) {
    input += r.input || 0; read += r.cacheRead || 0;
    const p = priceOf(r.model);
    if (p) saved += ((r.cacheRead || 0) * (p.in - p.cacheRead) - (r.cacheWrite || 0) * p.in * 0.25) / 1e6;
  }
  return { readShare: input + read ? read / (input + read) : 0, savedUsd: round(saved, 4), calls: recs.length };
}

async function recordUsage(purpose, pid, model, u, tier = null, batch = false) {
  const c = costOf(model, { ...u, batch });
  await store.put({ kind: 'ai', date: today(), time: hhmm(), purpose, provider: pid, model, ...(tier ? { tier } : {}), ...(batch ? { batch: true } : {}),
    input: u.input || 0, output: u.output || 0, cacheRead: u.cacheRead || 0, cacheWrite: u.cacheWrite || 0, searches: u.searches || 0, costUsd: c == null ? null : round(c, 5) });
  return c || 0;
}

function checkBudget() {
  const s = spend();
  if (s.budget && s.month >= s.budget && !store.local('budgetOverride')) throw new AiError('budget', `Monthly AI budget of $${s.budget.toFixed(2)} reached ($${s.month.toFixed(2)} spent). Raise it in Settings to continue.`);
}

// ---------- one model turn ----------
// tier: 'quick', 'main' or 'deep' (see TIERS).
function prepare(tier, system) {
  const pid = provider();
  const key = apiKey();
  if (!key) throw new AiError('no_key', 'Add an AI key (Claude, OpenAI or Gemini) in Settings → AI coach to use this.');
  checkBudget();
  const ms = models(pid);
  const lang = i18n.current();
  if (lang !== 'en') system = [...system, `Write everything the person reads (replies, notes, explanations, summaries) in ${i18n.label(lang)} (language code ${lang}). Keep JSON keys, ids, enum values and units exactly as specified.`];
  return { pid, key, model: ms[tier] || ms.main, system, base: pid === 'custom' ? customConfig()?.base : undefined };
}
export async function turn({ tier = 'main', purpose, system = [], messages, tools, schema, webSearch, maxTokens, effort }) {
  if (!TIERS[tier]) tier = 'main';
  const { pid, key, model, system: sys, base } = prepare(tier, system);
  system = sys;
  const r = await adapter(pid).turn({ key, base, model, system, messages, tools, schema, webSearch, maxTokens, effort });
  r.costUsd = await recordUsage(purpose, pid, r.model || model, r.usage, tier);
  r.tier = tier;
  r.provider = pid;
  if (r.stop === 'refusal') throw new AiError('refusal', 'The AI declined this request.');
  return r;
}
// ---------- jobs that can wait: half price through the batch API ----------
// One request goes to the AI company's batch queue (usually done within the hour, at most a day)
// and is collected the next time the app checks (on open, or when you ask). The queue is kept on
// this device only (settings, not synced): the key that submitted a job is needed to collect it.
const jobs = () => store.local('aiJobs') || [];
export const pendingJobs = (purpose) => jobs().filter((j) => !purpose || j.purpose === purpose);
export async function submitJob({ tier = 'main', purpose, system = [], messages, maxTokens = 8000, effort, ref = null }) {
  const p = prepare(tier, system);
  if (!canBatch(p.pid)) throw new AiError('unsupported', 'Half price needs a Claude, OpenAI or Gemini key.');
  const id = `${purpose}-${Date.now().toString(36)}`;
  const { batchId } = await adapter(p.pid).batchSubmit({ key: p.key, model: p.model, system: p.system, messages, maxTokens, effort, id });
  const job = { id, purpose, provider: p.pid, model: p.model, tier, batchId, at: nowIso(), ref };
  store.setLocal('aiJobs', [...jobs(), job]);
  return job;
}
// Checks every queued job; returns the finished ones ({ job, text, costUsd }) and the failed ones.
// A job still waiting after 26 hours is dropped as failed (batches end within 24).
export async function checkJobs() {
  const done = [], failed = [];
  const k = keys();
  for (const job of jobs()) {
    if (!k[job.provider] || !canBatch(job.provider)) continue;
    let r;
    try { r = await adapter(job.provider).batchCheck({ key: k[job.provider], batchId: job.batchId, id: job.id, model: job.model }); }
    catch (e) { if (e.code === 'network' || e.code === 'rate') continue; r = { state: 'failed', error: e.message }; }
    if (r.state === 'pending' && Date.now() - Date.parse(job.at) < 26 * 3600e3) continue;
    store.setLocal('aiJobs', jobs().filter((x) => x.id !== job.id));
    if (r.state === 'done') {
      const costUsd = await recordUsage(job.purpose, job.provider, r.model || job.model, r.usage, job.tier, true);
      done.push({ job, text: r.text, costUsd });
    } else failed.push({ job, error: r.error || 'timed out' });
  }
  return { done, failed };
}

// Message builders in the active provider's format.
export const userMsg = (parts) => adapter(provider()).user(typeof parts === 'string' ? [{ type: 'text', text: parts }] : parts);
export const textMsg = (role, text) => adapter(provider()).text(role, text);
export const toolResultMsgs = (results) => adapter(provider()).toolResults(results);

export function readJson(r) {
  const t = r.text.replace(/^```(?:json)?\s*|\s*```$/g, '');
  try { return JSON.parse(t); } catch { /* some models add words around the JSON */ }
  const m = t.match(/\{[\s\S]*\}/);
  try { if (m) return JSON.parse(m[0]); } catch { /* fall through */ }
  throw new AiError('parse', 'The AI’s answer couldn’t be read. Try again.');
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
  return { ...readJson(r), costUsd: r.costUsd, model: r.model };
}

// ---------- a health condition that isn't on the list ----------
// The person describes it in their own words; the AI turns it into the same shape as the built-in
// conditions (movement tags to avoid, care tips, warning signs, check-in items), or points to a
// listed one that matches. Shown for review before anything is saved.
export async function describeCondition({ text, tags, checkIns, conditions, allergens }) {
  const schema = {
    type: 'object', additionalProperties: false,
    required: ['matchId', 'label', 'weeks', 'avoid', 'caution', 'care', 'food', 'redFlags', 'checkIns', 'foodAvoid', 'seeClinician'],
    properties: {
      matchId: { type: 'string', description: 'id of a listed condition that is the same thing, else ""' },
      label: { type: 'string', description: 'short plain name, max 60 characters' },
      weeks: { type: 'integer', description: 'how many weeks the avoid list applies from the start date; 0 = for as long as it is ticked' },
      avoid: { type: 'array', items: { type: 'string', enum: tags } },
      caution: { type: 'array', items: { type: 'string', enum: tags } },
      care: { type: 'array', items: { type: 'string' }, description: '2-4 practical training tips, one short sentence each' },
      food: { type: 'array', items: { type: 'string' }, description: '0-3 eating tips, only if relevant' },
      redFlags: { type: 'array', items: { type: 'string' }, description: '1-3 warning signs that mean stop and get medical help' },
      checkIns: { type: 'array', items: { type: 'string', enum: checkIns } },
      foodAvoid: { type: 'array', items: { type: 'string', enum: allergens } },
      seeClinician: { type: 'string', description: 'one sentence: who to ask before training, or ""' },
    },
  };
  const r = await turn({ tier: 'main', purpose: 'condition', maxTokens: 3000, effort: 'low', schema,
    system: [`You turn a health condition, injury or surgery that a person describes into conservative training guardrails for a fitness app. You are not diagnosing; you choose safe defaults that their own clinician can override.
Prefer "caution" over "avoid" unless guidance is clear. Use "avoid" with weeks > 0 for recovering injuries and surgery, weeks = 0 for ongoing conditions. Keep every text short and plain, no jargon. Never recommend medicines or doses.
Movement tags (choose from these only): ${tags.join(', ')}.
Daily check-in items (choose 0-2 that would actually change a day's training): ${checkIns.join(', ')}.
Listed conditions (id | name). If the description is the same thing as one of these, set matchId to its id:
${conditions}`],
    messages: [userMsg(`My condition, in my words: ${String(text).slice(0, 600)}`)] });
  return { ...readJson(r), costUsd: r.costUsd };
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
  return { ...readJson(r), costUsd: r.costUsd };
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
