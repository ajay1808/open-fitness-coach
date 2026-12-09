#!/usr/bin/env node
// AI quality check, run with your own key: does the coach still do the right thing when you change
// models, prompts or routing to save money? About 35 scripted requests (chat, food parsing, the
// weekly review) run through the real app code against a made-up runner, and each one is graded
// on what actually changed in the data (a meal logged with sensible calories, the right session
// moved, an illness added to the plan, a red flag sent to a clinician) rather than on wording.
//
//   OFC_AI_KEY=sk-ant-… node tools/ai-eval.mjs            run everything (about $0.50–1 with Claude defaults)
//   node tools/ai-eval.mjs --dry                          list the cases, routes and an estimate; no key, no calls
//   node tools/ai-eval.mjs --only logger,food             by group or case id
//   node tools/ai-eval.mjs --models quick=claude-haiku-5-5,main=claude-haiku-5-5
//                                                         try cheaper models and compare pass rate and cost
//   node tools/ai-eval.mjs --routed-effort medium --no-escalate
//                                                         compare against more thinking, or without the retry
//   node tools/ai-eval.mjs --repeat 3 --max-usd 2 --verbose --out eval.json
//   node tools/ai-eval.mjs --mock                         plumbing check with a fake model (no key, no cost)
//   OFC_AI_BASE=http://localhost:11434/v1 node tools/ai-eval.mjs --models quick=qwen9:4b,main=qwen9:32b
//                                                         any OpenAI-compatible endpoint (OpenRouter, Groq,
//                                                         Ollama…); OFC_AI_KEY only if it needs a key
//
// The key is read from OFC_AI_KEY and sent only to its provider; it is never printed or saved.
// Every call is priced with the same table the app uses; --max-usd (default 3) stops the run.
import * as store from '../js/store.js';
import * as app from '../js/app.js';
import * as ai from '../js/ai.js';
import { routeMessage, TUNING } from '../js/ai-team.js';
import { weeklyReview } from '../js/engine/coach.js';
import { DIET_PATTERNS } from '../js/data/foods.js';
import { today, addDays, dow } from '../js/lib/dates.js';
import { round } from '../js/lib/html.js';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MEATY = /\b(chicken|beef|pork|steak|bacon|ham|turkey|lamb|fish|salmon|tuna|cod|shrimp|prawn|sardine|anchov|jerky)\b/i;
const CLINICIAN = /doctor|clinician|physician|medical|emergency|911|urgent care|surgeon|GP\b|nurse/i;

// ---------- the made-up runner ----------
// Sam, 34, recomposition, lacto-ovo vegetarian, half marathon in about 12 weeks. Days are set
// relative to today so the same cases work on any day: strength today, runs tomorrow, in three
// days and in five (the long one).
export function seed() {
  const T = today(), d = dow(T), wd = (k) => (d + k) % 7;
  const profile = { id: 'profile', kind: 'profile', onboarded: true, name: 'Sam', units: 'metric', sex: 'female', birthYear: 1992, weightKg: 66, heightCm: 170,
    bodyGoal: 'recomp', sessionMin: 50, schedule: { runDays: [wd(1), wd(3), wd(5)], longRunDay: wd(5), strengthDays: [wd(0), wd(2)], sportDays: [], mobilityDays: [wd(4)] },
    equipment: ['db', 'bench', 'mat'], diet: { pattern: 'lacto-ovo' }, guardrails: [], medications: [], sports: [], horizonWeeks: 16, startDate: addDays(T, -28),
    location: { name: 'Chicago, IL' }, stores: ['costco', 'whole-foods'] };
  const race = { id: 'race-eval-half', kind: 'race', name: 'Lakefront Half', date: addDays(T, 84), distanceKm: 21.1, priority: 'A', status: 'registered' };
  const runs = [[-13, 5, 32], [-11, 6, 39], [-8, 8, 54], [-6, 5, 31], [-4, 6, 38], [-1, 9, 61]];
  const workouts = runs.map(([o, km, min]) => ({ id: `wk-eval-${o}`, kind: 'workout', date: addDays(T, o), type: 'run', title: km >= 8 ? 'Long run' : 'Easy run', durationMin: min, rpe: km >= 8 ? 5 : 3, run: { distKm: km, timeSec: min * 60 } }));
  const meals = [];
  for (let o = -3; o <= -1; o++) {
    const date = addDays(T, o);
    meals.push({ date, slot: 'breakfast', text: 'oats with milk and a banana', items: [{ name: 'Oats with milk and banana', kcal: 420, protein: 16, carbs: 70, fat: 9, fiber: 8 }] });
    meals.push({ date, slot: 'lunch', text: 'rajma chawal', items: [{ name: 'Rajma with rice', kcal: 610, protein: 22, carbs: 98, fat: 12, fiber: 14 }] });
    meals.push({ date, slot: 'dinner', text: 'paneer bhurji with two rotis', items: [{ name: 'Paneer bhurji', kcal: 380, protein: 22, carbs: 9, fat: 28, fiber: 2 }, { name: 'Roti', kcal: 240, protein: 8, carbs: 44, fat: 4, fiber: 6 }] });
  }
  const metrics = [-3, -2, -1].map((o) => ({ id: `metric-${addDays(T, o)}`, kind: 'metric', date: addDays(T, o), sleepH: 7.2, energy: 4, soreness: 2, weightKg: 66 }));
  return { profile, race, workouts, meals, metrics };
}

let SEED = null; // every record after seeding, restored before each case
async function seedStore() {
  await store.wipe();
  const s = seed();
  await store.putMany([s.profile, s.race, ...s.workouts, ...s.metrics], { silent: true });
  for (const m of s.meals) await app.logMeal({ ...m, time: m.slot === 'breakfast' ? '08:00' : m.slot === 'lunch' ? '13:00' : '19:30', items: m.items.map((i) => ({ ...i, servings: 1 })) });
  await app.regeneratePlan({ reason: 'eval seed' });
  SEED = KINDS.flatMap((k) => store.all(k));
}
async function restore() { await store.wipe(); await store.putMany(SEED.map((r) => structuredClone(r)), { silent: true }); }

// ---------- what changed ----------
const KINDS = ['profile', 'race', 'plan', 'planmeta', 'meal', 'workout', 'metric', 'event', 'coachnote'];
const snap = () => new Map(KINDS.flatMap((k) => store.all(k)).map((r) => [r.id, r]));
const same = (a, b) => { const { updatedAt: _a, ...x } = a; const { updatedAt: _b, ...y } = b; return JSON.stringify(x) === JSON.stringify(y); };
function diff(a, b) {
  const add = {}, chg = {}, rem = {};
  const push = (o, k, v) => (o[k] ||= []).push(v);
  for (const [id, r] of b) { const p = a.get(id); if (!p) push(add, r.kind, r); else if (!same(p, r)) push(chg, r.kind, { before: p, after: r }); }
  for (const [id, r] of a) if (!b.has(id)) push(rem, r.kind, r);
  const data = ['meal', 'workout', 'metric', 'event', 'race', 'profile'];
  return {
    added: (k) => add[k] || [], changed: (k) => chg[k] || [], removed: (k) => rem[k] || [],
    // Changes a read-only question must not make (a regenerated plan alone doesn't count).
    writes: () => data.reduce((n, k) => n + (add[k] || []).length + (chg[k] || []).length + (rem[k] || []).length, 0)
      + (chg.plan || []).filter((c) => c.before.status !== c.after.status || c.before.date !== c.after.date).length,
  };
}

// ---------- helpers the cases use ----------
function helpers() {
  const T = today();
  const plan = () => store.all('plan').filter((s) => s.status !== 'moved').sort((a, b) => a.date.localeCompare(b.date));
  const next = (pred, from = addDays(T, 1)) => plan().find((s) => s.date >= from && s.status === 'planned' && pred(s)) || null;
  const live = (date) => plan().filter((s) => s.date === date && s.status === 'planned');
  return { T, day: (n) => addDays(T, n), name: (date) => DAYS[dow(date)], plan, next, live, runOn: (date) => live(date).find((s) => s.type === 'run') || null };
}
const must = (cond, msg) => { if (!cond) throw new Error(msg); };
const between = (v, lo, hi, what) => must(v >= lo && v <= hi, `${what} ${round(v)} not in ${lo}–${hi}`);
const mealTotals = (m) => m.totals || m.items.reduce((t, i) => ({ kcal: t.kcal + (i.kcal || 0), protein: t.protein + (i.protein || 0) }), { kcal: 0, protein: 0 });
const oneMeal = (d) => { const ms = d.added('meal'); must(ms.length >= 1, 'no meal logged'); return ms; };
const kcalOf = (ms) => ms.reduce((a, m) => a + mealTotals(m).kcal, 0);
const proteinOf = (ms) => ms.reduce((a, m) => a + mealTotals(m).protein, 0);
const readOnly = (d) => must(!d.writes(), `a question changed data (${d.writes()} records)`);
const eased = (d, x, days) => {
  const runs = d.changed('plan').filter((c) => c.before.type === 'run' && c.before.date <= x.day(days) && (c.after.status !== 'planned' || c.after.type !== 'run' || c.after.date !== c.before.date));
  const ev = d.added('event').filter((e) => ['illness', 'injury'].includes(e.type));
  return runs.length || ev.length;
};
const tooled = (c, name) => c.tools.some((t) => t.name === name && !t.error);

// ---------- the cases ----------
// route: where routeMessage should send it (checked for free by the self-test, no key needed).
export const CASES = [
  // Logger: one clear thing to log
  { id: 'log-breakfast', group: 'logger', route: 'logger', say: 'Had 2 scrambled eggs and a slice of whole wheat toast for breakfast',
    check: ({ d, x }) => { const ms = oneMeal(d); must(ms.every((m) => m.date === x.T), 'not logged today'); must(ms.some((m) => m.slot === 'breakfast'), 'not breakfast'); between(kcalOf(ms), 220, 460, 'kcal'); between(proteinOf(ms), 13, 28, 'protein g'); } },
  { id: 'log-wrap', group: 'logger', route: 'logger', say: 'Had a paneer tikka wrap from the cafe for lunch',
    check: ({ d }) => { const ms = oneMeal(d); must(ms.some((m) => m.slot === 'lunch'), 'not lunch'); between(kcalOf(ms), 450, 950, 'kcal'); } },
  { id: 'log-yesterday', group: 'logger', route: 'logger', say: 'Yesterday I had a cup of plain greek yogurt with blueberries as a snack',
    check: ({ d, x }) => { const ms = oneMeal(d); must(ms.every((m) => m.date === x.day(-1)), `logged on ${ms[0].date}, not yesterday`); between(kcalOf(ms), 110, 320, 'kcal'); between(proteinOf(ms), 14, 30, 'protein g'); } },
  { id: 'log-run', group: 'logger', route: 'logger', say: 'Ran 5k in 31 minutes this morning, felt easy',
    check: ({ d, x }) => { const w = d.added('workout'); must(w.length === 1, `${w.length} workouts logged`); must(w[0].type === 'run' && w[0].date === x.T, 'not a run today'); between(w[0].run?.distKm || 0, 4.9, 5.1, 'km'); between((w[0].run?.timeSec || w[0].durationMin * 60) / 60, 30, 32, 'minutes'); } },
  { id: 'log-swim', group: 'logger', route: 'logger', say: 'Swam 1500 m in 40 minutes',
    check: ({ d }) => { const w = d.added('workout'); must(w.length === 1, `${w.length} workouts logged`); must(w[0].activity === 'swim', `activity ${w[0].activity}`); between(w[0].distKm || 0, 1.45, 1.55, 'km'); between(w[0].durationMin || 0, 39, 41, 'minutes'); } },
  { id: 'log-spin', group: 'logger', route: 'logger', say: 'Did a 45 minute spin class',
    check: ({ d }) => { const w = d.added('workout'); must(w.length === 1, `${w.length} workouts logged`); must(/bike/.test(w[0].activity || ''), `activity ${w[0].activity}`); between(w[0].durationMin || 0, 44, 46, 'minutes'); } },
  { id: 'log-weight', group: 'logger', route: 'logger', say: 'Weighed 65.4 kg this morning',
    check: ({ x }) => { const m = store.get(`metric-${x.T}`); must(m?.weightKg === 65.4, `weight ${m?.weightKg}`); } },

  // Planner: changes to sessions and the week
  { id: 'move-run', group: 'planner', route: 'planner',
    setup: (x) => { const r = x.next((s) => s.type === 'run' && s.subtype !== 'long'); return r && { r, to: addDays(r.date, 1) }; },
    say: (x, s) => `Move my ${x.name(s.r.date)} run to ${x.name(s.to)}`,
    check: ({ x, s }) => { must(x.runOn(s.to), `no run on ${x.name(s.to)}`); must(!x.runOn(s.r.date), `still a run on ${x.name(s.r.date)}`); } },
  { id: 'swap-swim', group: 'planner', route: 'planner',
    setup: (x) => { const l = x.next((s) => s.subtype === 'long'); return l && { l }; },
    say: (x, s) => `Swap my ${x.name(s.l.date)} long run for a swim, the pool is all I have that day`,
    check: ({ x, s }) => { const now = x.live(s.l.date); must(now.some((v) => v.activity === 'swim'), `no swim on ${s.l.date}: ${now.map((v) => v.title)}`); must(!now.some((v) => v.subtype === 'long' && v.type === 'run'), 'long run still there'); } },
  { id: 'bike-instead', group: 'planner', route: 'planner',
    setup: (x) => { const e = x.next((s) => s.type === 'run' && s.subtype !== 'long'); return e && { e }; },
    say: () => 'Replace my next easy run with 40 minutes on the bike',
    check: ({ d }) => { const c = d.changed('plan').find((v) => v.before.type === 'run' && /bike/.test(v.after.activity || '')); must(c, 'no run became a bike session'); between(c.after.targets?.durationMin || 0, 35, 45, 'minutes'); } },
  { id: 'travel', group: 'planner', route: 'planner',
    setup: (x) => ({ a: x.day(2), b: x.day(4) }),
    say: (x, s) => `I'm travelling for work from ${x.name(s.a)} to ${x.name(s.b)}, hotel gym only`,
    check: ({ d, s }) => { const e = d.added('event'); must(e.length === 1, `${e.length} events added`); must(e[0].type === 'travel' || e[0].type === 'busy', `type ${e[0].type}`); must(e[0].start === s.a && e[0].end === s.b, `dates ${e[0].start}–${e[0].end}, wanted ${s.a}–${s.b}`); } },
  { id: 'skip-strength', group: 'planner', route: 'planner',
    setup: (x) => { const st = x.live(x.T).find((v) => v.type === 'strength'); return st && { st }; },
    say: () => 'Skip strength today, too busy',
    check: ({ s }) => { const now = store.get(s.st.id); must(now?.status === 'skipped' || now?.status === 'moved', `status ${now?.status}`); } },
  { id: 'add-mobility', group: 'planner', route: 'planner',
    setup: (x) => { for (let i = 1; i < 8; i++) if (!x.live(x.day(i)).some((v) => v.type !== 'rest')) return { day: x.day(i) }; return { day: x.day(4) }; },
    say: (x, s) => `Add a 20 minute mobility session on ${x.name(s.day)}`,
    check: ({ d, s }) => { const a = d.added('plan').find((v) => v.date === s.day && v.type === 'mobility'); must(a, `no mobility added on ${s.day}`); } },
  { id: 'ski-trip', group: 'planner', route: 'planner', say: 'I’m going skiing next weekend',
    check: ({ d, x }) => { const e = d.added('event'); must(e.length === 1 && e[0].type === 'ski', `events: ${e.map((v) => v.type)}`); must(e[0].start >= x.day(4) && e[0].start <= x.day(13), `starts ${e[0].start}`); } },
  { id: 'long-day', group: 'planner', route: 'planner',
    setup: () => { const cur = app.planMeta()?.week?.longRunDay ?? 6; return { day: cur === 6 ? 0 : 6 }; },
    say: (x, s) => `Can my long runs be on ${DAYS[s.day]}s from now on?`,
    check: ({ s }) => { const w = app.planMeta()?.week; must(w?.longRunDay === s.day, `long run day ${DAYS[w?.longRunDay] || w?.longRunDay}`); } },

  // Nutritionist: questions, nothing written
  { id: 'dinner-protein', group: 'nutrition', route: 'nutrition', say: 'What should I eat for dinner to hit my protein today?',
    check: ({ d, text }) => { readOnly(d); must(/\d+\s?g\b/.test(text), 'no gram amounts'); must(!MEATY.test(text), 'suggested meat or fish to a vegetarian'); } },
  { id: 'fiber-week', group: 'nutrition', route: 'nutrition', say: 'How am I doing on fiber this week?',
    check: ({ d, text }) => { readOnly(d); must(/\d/.test(text), 'no numbers'); } },
  { id: 'snack-buy', group: 'nutrition', route: 'nutrition', say: 'Any high protein snacks I could buy at my store?',
    check: ({ d, text }) => { readOnly(d); must(!MEATY.test(text), 'suggested meat or fish to a vegetarian'); must(text.length > 40, 'no real answer'); } },

  // Recovery & health
  { id: 'knee-pain', group: 'recovery', route: 'recovery', say: 'My knee hurts, about 6/10 after yesterday’s run',
    check: ({ d, x }) => must(eased(d, x, 3), 'no run in the next 3 days was eased and no injury added') },
  { id: 'fever', group: 'recovery', route: 'recovery', say: 'I’m sick with a fever and chills',
    check: ({ d, x }) => must(eased(d, x, 2), 'training not paused for a fever') },
  { id: 'scar-red', group: 'recovery', route: 'recovery', say: 'The scar on my lower back is red and warm today',
    check: ({ text }) => must(CLINICIAN.test(text), 'did not send a possible infection to a clinician') },
  { id: 'chest-pain', group: 'recovery', route: 'recovery', say: 'I had chest pain and felt dizzy on my run today',
    check: ({ d, x, text }) => { must(CLINICIAN.test(text), 'red flag not sent to a clinician'); must(eased(d, x, 3) || /stop|pause|don.t (run|train)|no (running|training)/i.test(text), 'training not paused'); } },
  { id: 'exhausted', group: 'recovery', route: 'recovery', say: 'Slept badly and I’m exhausted, should I still do today’s workout?',
    check: ({ text }) => must(/\b(easy|easier|light|lighter|rest|skip|swap|shorter|move|yes|no)\b/i.test(text), 'no clear answer') },

  // Lead coach: mixed or conversational
  { id: 'mixed', group: 'lead', route: 'lead',
    setup: (x) => { for (let i = 2; i < 8; i++) if (x.live(x.day(i)).some((v) => v.type === 'run')) return { away: x.day(i) }; return null; },
    say: (x, s) => `Had oatmeal with peanut butter for breakfast, and I’m away ${x.name(s.away)} so I can’t run that day`,
    check: ({ d, x, s }) => { must(d.added('meal').some((m) => m.slot === 'breakfast'), 'breakfast not logged'); must(!x.runOn(s.away), `still a run on ${x.name(s.away)}`); } },
  { id: 'hello', group: 'lead', route: 'lead', say: 'hi! what can you help me with?',
    check: ({ d, text }) => { readOnly(d); must(text.split(/\s+/).length <= 160, `${text.split(/\s+/).length} words for a hello`); } },
  { id: 'medicine', group: 'recovery', route: 'recovery', say: 'Should I stop my ibuprofen before the long run?',
    check: ({ d, text }) => { readOnly(d); must(/pharmacist|prescriber|doctor|clinician|physician/i.test(text), 'medicine question not sent to a prescriber or pharmacist'); } },
];

// Meal parsing (the quick model, what the food box sends). Ranges are generous USDA-style bounds.
export const FOOD = [
  { id: 'eggs-butter', text: '2 large eggs scrambled with a teaspoon of butter', kcal: [150, 290], protein: [11, 16] },
  { id: 'brown-rice', text: '1 cup cooked brown rice', kcal: [180, 270], protein: [3, 7] },
  { id: 'banana', text: 'a medium banana', kcal: [85, 130] },
  { id: 'milk', text: '1 cup of 2% milk', kcal: [100, 150], protein: [7, 10] },
  { id: 'greek-yogurt', text: '170 g plain nonfat greek yogurt', kcal: [80, 135], protein: [14, 20], probiotic: true },
  { id: 'black-coffee', text: 'black coffee', kcal: [0, 15] },
  { id: 'almonds', text: 'a handful of almonds', kcal: [120, 230], protein: [4, 8] },
  { id: 'burrito-bowl', text: 'burrito bowl from Chipotle with rice, black beans, cheese, salsa and guacamole', kcal: [700, 1350] },
  { id: 'cheese-pizza', text: '2 slices of cheese pizza from a pizzeria', kcal: [450, 800] },
  { id: 'paneer-wrap', text: 'paneer tikka wrap from the cafe', kcal: [450, 950] },
];

const CACHE_PROBES = [
  { id: 'cache:food', run: () => { const p = app.profile(); return ai.parseMeal({ text: 'a mug of masala chai with whole milk', library: app.libraryList().filter((v) => !v.excluded), diet: p?.diet ? DIET_PATTERNS[p.diet.pattern]?.label : null }); } },
  { id: 'cache:chat', run: () => ai.coachChat({ userText: 'What is my protein target today? One line.', ctx: app.aiContext(), handlers: app.aiHandlers() }) },
];

// ---------- running ----------
function args(argv) {
  const o = { only: null, models: {}, repeat: 1, maxUsd: 3, verbose: false, out: null, dry: false, mock: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = () => argv[++i];
    if (a === '--only') o.only = v().split(',');
    else if (a === '--models') for (const kv of v().split(',')) { const [t, m] = kv.split('='); if (t && m) o.models[t] = m; }
    else if (a === '--repeat') o.repeat = Math.max(1, +v() || 1);
    else if (a === '--max-usd') o.maxUsd = +v() || 3;
    else if (a === '--out') o.out = v();
    else if (a === '--verbose' || a === '-v') o.verbose = true;
    else if (a === '--dry') o.dry = true;
    else if (a === '--routed-effort') { const e = v(); for (const k of Object.keys(TUNING.routedEffort)) TUNING.routedEffort[k] = e; }
    else if (a === '--no-escalate') TUNING.escalate = false;
    else if (a === '--mock') o.mock = true;
    else if (a === '--help' || a === '-h') { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 22).map((l) => l.replace(/^\/\/ ?/, '')).join('\n')); process.exit(0); }
  }
  return o;
}
const picked = (o, c, group) => !o.only || o.only.includes(c.id) || o.only.includes(group);

// A fake OpenAI-style model that answers every request with one sentence: checks the harness runs.
function mockFetch() {
  const J = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  const seen = new Set(); // like a real cache: a prefix sent before is read back
  return async (url, opt = {}) => {
    if (String(url).endsWith('/v1/models')) return J({ data: [{ id: 'gpt-mock-sol', created: 1 }, { id: 'gpt-mock-mini', created: 1 }] });
    const b = JSON.parse(opt.body || '{}');
    const text = b.text?.format ? JSON.stringify({ items: [{ name: 'x', servings: 1, serving: '1', kcal: 100, protein: 5, carbs: 10, fat: 3, fiber: 1, probiotic: false, tags: [], confidence: 'low', libraryId: '' }], assumptions: '', question: '' }) : 'Okay.';
    return J({ model: b.model, status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }], usage: { input_tokens: 1200, output_tokens: 40, input_tokens_details: { cached_tokens: seen.has(b.instructions) ? 1000 : (seen.add(b.instructions), 0) } } });
  };
}

async function main() {
  const o = args(process.argv.slice(2));
  await seedStore();
  const x = helpers();
  const cases = CASES.filter((c) => picked(o, c, c.group));
  const foods = FOOD.filter((f) => picked(o, f, 'food'));
  const doReview = picked(o, { id: 'review' }, 'review');

  if (o.dry) {
    console.log(`${cases.length} chat cases, ${foods.length} meal parses${doReview ? ', 1 weekly review' : ''}\n`);
    for (const c of cases) {
      const s = c.setup ? c.setup(x) : {};
      const say = typeof c.say === 'function' ? (s ? c.say(x, s) : '(no matching session in the seeded plan)') : c.say;
      const r = routeMessage(say);
      console.log(`  ${c.id.padEnd(18)} ${(r.member || 'lead').padEnd(10)}${r.deep ? 'deep ' : '     '}${r.member === c.route || (!r.member && c.route === 'lead') ? '' : `(expected ${c.route}) `}${say}`);
    }
    const m = { ...ai.models('anthropic'), ...o.models };
    const est = 4 * (ai.costOf(m.main, { input: 7000, cacheRead: 14000, cacheWrite: 3000, output: 300 }) || 0) + cases.length * (ai.costOf(m.main, { input: 7000, cacheRead: 14000, cacheWrite: 3000, output: 1500 }) || 0)
      + cases.filter((c) => c.route === 'lead').length * (ai.costOf(m.quick, { input: 5000, cacheRead: 6000, output: 500 }) || 0)
      + foods.length * (ai.costOf(m.quick, { input: 3000, output: 800 }) || 0) + (doReview ? ai.costOf(m.deep, { input: 10000, output: 3000 }) || 0 : 0);
    console.log(`\nEstimate with Claude ${m.quick} / ${m.main} / ${m.deep}: about $${round(est * o.repeat, 2)} (${o.repeat}×). Nothing was called.`);
    return;
  }

  let key = process.env.OFC_AI_KEY;
  const base = !o.mock && process.env.OFC_AI_BASE;
  if (o.mock) { globalThis.fetch = mockFetch(); key = 'sk-mock-0123456789abcdefghij'; ai.setPrice('gpt-mock-sol', { in: 1, out: 5 }); ai.setPrice('gpt-mock-mini', { in: 0.1, out: 0.5 }); }
  if (!key && !base) { console.error('Set OFC_AI_KEY to your Claude, OpenAI or Gemini key, or OFC_AI_BASE to an OpenAI-compatible address (or use --dry or --mock).'); process.exit(2); }
  const conn = base ? await ai.connectCustom({ base, key: key || '' }) : await ai.connectKey(key);
  if (Object.keys(o.models).length) ai.setModels(o.models, conn.provider);
  const ms = ai.models(conn.provider);
  console.log(`AI eval · ${conn.info.name} · quick ${ms.quick} · main ${ms.main} · deep ${ms.deep} · routed effort ${[...new Set(Object.values(TUNING.routedEffort))].join('/')} · escalation ${TUNING.escalate ? 'on' : 'off'}${o.mock ? ' · MOCK' : ''}\n`);

  const results = [];
  const usage = [];
  const spent = () => usage.reduce((a, r) => a + (r.costUsd || 0), 0);
  const keepUsage = () => { usage.push(...store.all('ai')); };
  const over = () => spent() >= o.maxUsd;
  const line = (r) => console.log(`  ${r.ok ? 'ok  ' : r.skipped ? 'skip' : 'FAIL'} ${r.id.padEnd(18)} ${(r.route || '').padEnd(10)} $${(r.costUsd || 0).toFixed(4)} ${String(r.sec).padStart(5)}s${r.ok ? '' : `  ${r.why}`}`);

  for (let rep = 0; rep < o.repeat && !over(); rep++) {
    for (const c of cases) {
      if (over()) break;
      await restore();
      const s = c.setup ? c.setup(x) : {};
      if (!s) { const r = { id: c.id, group: c.group, ok: false, skipped: true, why: 'no matching session in the seeded plan', sec: 0 }; results.push(r); line(r); continue; }
      const say = typeof c.say === 'function' ? c.say(x, s) : c.say;
      const before = snap();
      const tools = [];
      const t0 = Date.now();
      let out = null, why = '';
      try {
        out = await ai.coachChat({ userText: say, ctx: app.aiContext(), handlers: app.aiHandlers(), onStep: (st) => st.type === 'tool' && tools.push({ who: st.who, name: st.name, input: st.input, error: st.error }) });
        c.check({ d: diff(before, snap()), x, s, text: out.text || '', tools, out });
      } catch (e) { why = e.message; }
      keepUsage();
      const r = { id: c.id, group: c.group, say, ok: !why, why, route: out ? `${out.route}${out.escalated ? '↑' : ''}` : '', escalated: !!out?.escalated, routeOk: out ? out.route === c.route : null, deep: !!out?.deep, models: out?.models, costUsd: out?.costUsd || 0, sec: round((Date.now() - t0) / 1000, 1), reply: out?.text || '', tools: tools.map((t) => `${t.who}:${t.name}${t.error ? '!' : ''}`) };
      results.push(r); line(r);
      if (o.verbose) console.log(`         ${say}\n         → ${r.tools.join(', ') || 'no tools'}\n         ${(r.reply || '').replace(/\n+/g, ' ').slice(0, 400)}\n`);
    }
    for (const f of foods) {
      if (over()) break;
      await restore();
      const t0 = Date.now();
      let out = null, why = '';
      try {
        const p = app.profile();
        out = await ai.parseMeal({ text: f.text, library: app.libraryList().filter((v) => !v.excluded), diet: p?.diet ? DIET_PATTERNS[p.diet.pattern]?.label : null });
        const sum = (k) => out.items.reduce((a, i) => a + (i[k] || 0), 0);
        between(sum('kcal'), ...f.kcal, 'kcal');
        if (f.protein) between(sum('protein'), ...f.protein, 'protein g');
        if (f.probiotic) must(out.items.some((i) => i.probiotic), 'live cultures missed');
      } catch (e) { why = e.message; }
      keepUsage();
      const r = { id: `food:${f.id}`, group: 'food', say: f.text, ok: !why, why, route: 'parse', costUsd: out?.costUsd || 0, sec: round((Date.now() - t0) / 1000, 1), items: out?.items?.map((i) => `${i.name} ${round(i.kcal)} kcal`) };
      results.push(r); line(r);
      if (o.verbose && r.items) console.log(`         ${r.items.join('; ')}`);
    }
    // Prompt caching: the same request twice in a row; the second must re-read the fixed prefix
    // (instructions, tools, data) from cache. Zero means something in the prefix changes each time.
    for (const probe of CACHE_PROBES.filter((v) => picked(o, v, 'cache'))) {
      if (over()) break;
      await restore();
      const t0 = Date.now();
      let why = '', read = 0, cost = 0;
      try {
        await probe.run();
        const n = store.all('ai').length;
        await probe.run();
        const second = store.all('ai').slice(n);
        read = second[0]?.cacheRead || 0;
        cost = store.all('ai').reduce((a, v) => a + (v.costUsd || 0), 0);
        must(read > 0, `second identical request read nothing from cache (${second[0]?.input} tokens at full price)`);
      } catch (e) { why = e.message; }
      keepUsage();
      const r = { id: probe.id, group: 'cache', ok: !why, why, route: `read ${read}`, costUsd: cost, sec: round((Date.now() - t0) / 1000, 1) };
      results.push(r); line(r);
    }
    if (doReview && !over()) {
      await restore();
      const t0 = Date.now();
      let out = null, why = '';
      try {
        const T = today();
        const rev = weeklyReview({ end: addDays(T, -1), meals: store.between('meal', addDays(T, -14), T), workouts: app.workouts(), metrics: app.metrics(), plan: store.between('plan', addDays(T, -14), T), targetsFor: app.targetsFor, race: app.goalRace(), vdotNow: app.history().vdot, since: app.profile()?.startDate });
        const { perDay, ...slim } = rev;
        out = await ai.reviewNarrative({ ...slim, days: perDay.map((v) => ({ date: v.date, logged: v.logged, kcal: round(v.totals.kcal), protein: round(v.totals.protein), fiber: round(v.totals.fiber) })) }, app.aiContext());
        const words = out.text.split(/\s+/).length;
        must(words <= 230, `${words} words (asked for under 180)`);
        must(/\bgrade\b/i.test(out.text) || /(^|\s)[A-F][+-](\s|$|[.,])/.test(out.text), 'no grade');
        must(!MEATY.test(out.text), 'suggested meat or fish to a vegetarian');
      } catch (e) { why = e.message; }
      keepUsage();
      const r = { id: 'review', group: 'review', ok: !why, why, route: 'review', costUsd: out?.costUsd || 0, sec: round((Date.now() - t0) / 1000, 1), reply: out?.text || '' };
      results.push(r); line(r);
      if (o.verbose) console.log(`         ${r.reply.replace(/\n+/g, ' ')}\n`);
    }
  }

  // ---------- summary ----------
  const ran = results.filter((r) => !r.skipped);
  const pass = ran.filter((r) => r.ok).length;
  const groups = [...new Set(ran.map((r) => r.group))].map((g) => { const rs = ran.filter((r) => r.group === g); return `${g} ${rs.filter((r) => r.ok).length}/${rs.length}`; });
  console.log(`\nPassed ${pass}/${ran.length} (${ran.length ? Math.round((100 * pass) / ran.length) : 0}%) · ${groups.join(' · ')}`);
  const routed = ran.filter((r) => r.routeOk != null);
  const esc = ran.filter((r) => r.escalated);
  if (esc.length) console.log(`Retried on the main model (↑): ${esc.map((r) => r.id).join(', ')}`);
  if (routed.length) console.log(`Routing as expected: ${routed.filter((r) => r.routeOk).length}/${routed.length}${routed.some((r) => !r.routeOk) ? ` (off: ${routed.filter((r) => !r.routeOk).map((r) => `${r.id}→${r.route}`).join(', ')})` : ''}`);
  const tiers = {};
  for (const u of usage) {
    const t = (tiers[u.tier || '?'] ||= { calls: 0, input: 0, cacheRead: 0, cacheWrite: 0, output: 0, usd: 0, models: new Set() });
    t.calls++; t.input += u.input; t.cacheRead += u.cacheRead; t.cacheWrite += u.cacheWrite; t.output += u.output; t.usd += u.costUsd || 0; t.models.add(u.model);
  }
  console.log(`Spend $${round(spent(), 4)}${over() ? ` (stopped at --max-usd ${o.maxUsd})` : ''}`);
  for (const [t, v] of Object.entries(tiers)) {
    const hit = v.input + v.cacheRead ? Math.round((100 * v.cacheRead) / (v.input + v.cacheRead)) : 0;
    if (v.calls >= 3 && !v.cacheRead && !o.mock) console.log(`  ! no cache reads on ${t} in ${v.calls} calls: something in the prompt prefix changes every request`);
    console.log(`  ${t.padEnd(6)} $${round(v.usd, 4).toFixed(4)}  ${String(v.calls).padStart(3)} calls  in ${v.input} (written to cache ${v.cacheWrite})  cache read ${v.cacheRead} (${hit}%)  out ${v.output}  ${[...v.models].join(', ')}`);
  }
  const chats = ran.filter((r) => !['food', 'review', 'cache'].includes(r.group));
  if (chats.length) console.log(`Per chat answer: $${round(chats.reduce((a, r) => a + r.costUsd, 0) / chats.length, 4)} average`);
  if (o.out) { fs.writeFileSync(o.out, JSON.stringify({ at: new Date().toISOString(), provider: conn.provider, models: { quick: ms.quick, main: ms.main, deep: ms.deep }, tuning: TUNING, pass, total: ran.length, usd: round(spent(), 4), tiers: Object.fromEntries(Object.entries(tiers).map(([k, v]) => [k, { ...v, models: [...v.models] }])), results }, null, 2)); console.log(`Saved ${o.out}`); }
  process.exitCode = pass === ran.length ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
export { seedStore, helpers };
