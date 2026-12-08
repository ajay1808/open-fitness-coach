// Domain actions shared by the views and the AI coach's tools.
import * as store from './store.js';
import { REGIONS, regionOf, myStores } from './data/stores.js';
import { today, addDays, diffDays, hhmm, mondayOf } from './lib/dates.js';
import { round } from './lib/html.js';
import { FOODS, FOOD_BY_ID } from './data/foods.js';
import { generatePlan, dayTypeFor } from './engine/plan.js';
import { dailyTargets, currentWeight } from './engine/targets.js';
import { currentVdot, trainingPaces } from './engine/paces.js';
import { planDay } from './engine/mealplan.js';
import { itemTotals } from './engine/nutrition.js';
import { TEMPLATE_BY_ID } from './data/guardrails.js';
import { weekLimits } from './engine/week.js';

export const profile = () => store.get('profile');
export const prefs = () => store.prefs();
export const units = () => profile()?.units || 'metric';

// ---------- food library (starter + personal; personal wins) ----------
export function library() {
  const mine = store.all('food');
  const byId = { ...FOOD_BY_ID };
  mine.forEach((f) => { byId[f.foodId || f.id] = { ...f, id: f.foodId || f.id, personal: true }; });
  return byId;
}
export const libraryList = () => Object.values(library()).sort((a, b) => (b.personal ? 1 : 0) - (a.personal ? 1 : 0) || a.name.localeCompare(b.name));

export function recentFoods(limit = 12) {
  const counts = new Map();
  store.all('meal').filter((m) => m.date >= addDays(today(), -30)).forEach((m) => (m.items || []).forEach((i) => {
    const k = i.foodId || i.name.toLowerCase();
    const c = counts.get(k) || { n: 0, item: i };
    c.n++; c.item = i; counts.set(k, c);
  }));
  return [...counts.values()].sort((a, b) => b.n - a.n).slice(0, limit).map((c) => c.item);
}

// ---------- per-day reads ----------
export const planFor = (date) => store.byDate('plan', date).sort((a, b) => order(a) - order(b));
const ORDER = { race: 0, run: 1, sport: 2, strength: 3, mobility: 4, event: 5, rest: 6 };
const order = (s) => ORDER[s.type] ?? 9;
export const mealsFor = (date) => store.byDate('meal', date).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
export const workoutsFor = (date) => store.byDate('workout', date);
export const metricFor = (date) => store.get(`metric-${date}`);
export const metrics = () => store.all('metric').sort((a, b) => a.date.localeCompare(b.date));
export const workouts = () => store.all('workout').sort((a, b) => a.date.localeCompare(b.date));

export function weightNow() { return currentWeight(profile(), metrics()); }

export function targetsFor(date) {
  const p = profile();
  return dailyTargets(p, { dayType: dayTypeFor(planFor(date)), weightKg: weightNow(), date });
}

export function history() {
  const t = today();
  const runs = workouts().filter((w) => (w.type === 'run' || w.type === 'race') && w.date >= addDays(t, -42));
  const recentLong = Math.max(0, ...runs.filter((w) => w.date >= addDays(t, -21)).map((w) => w.run?.distKm || 0));
  return { longestRecentKm: recentLong || profile()?.fitness?.longestRunKm || 3, vdot: currentVdot(runs, profile()) };
}
export const paces = () => trainingPaces(history().vdot);

export const races = () => store.all('race').sort((a, b) => a.date.localeCompare(b.date));
export const goalRace = () => races().find((r) => r.priority === 'A' && r.date >= today() && r.status !== 'skipped') || null;
export const events = () => store.all('event').sort((a, b) => a.start.localeCompare(b.start));

// ---------- plan regeneration ----------
export async function regeneratePlan({ from = today(), reason = 'manual' } = {}) {
  const p = profile();
  if (!p) return null;
  const { sessions, meta } = generatePlan({ profile: p, races: races(), events: events(), history: history(), from, horizonWeeks: p.horizonWeeks || 20 });
  const existing = store.all('plan').filter((s) => s.date >= from);
  const keep = new Set(existing.filter((s) => s.locked || s.status === 'done' || s.source === 'coach' || s.source === 'user').map((s) => s.id));
  const newIds = new Set(sessions.map((s) => s.id));
  const same = (a, b) => { if (!b) return false; const { updatedAt: _a, ...x } = a; const { updatedAt: _b, ...y } = b; return JSON.stringify(x) === JSON.stringify(y); };
  const puts = sessions.filter((s) => !keep.has(s.id)).map((s) => {
    const prev = store.get(s.id);
    return { ...s, status: prev?.status === 'skipped' ? 'skipped' : 'planned' };
  }).filter((s) => !same(s, store.get(s.id))); // unchanged sessions aren't rewritten: quieter sync and git history
  for (const s of existing) if (!keep.has(s.id) && !newIds.has(s.id)) await store.remove(s.id);
  await store.putMany(puts);
  await store.put({ id: 'planmeta', kind: 'planmeta', generatedAt: new Date().toISOString(), from, reason, warnings: meta.warnings, notes: meta.notes || [], week: meta.schedule ? { runDays: meta.schedule.runDays, longRunDay: meta.schedule.longRunDay, strengthDays: meta.schedule.strengthDays, mobilityDays: meta.schedule.mobilityDays } : null, phases: meta.phases, peakLong: meta.peakLong ?? null, race: meta.race ? { id: meta.race.id, name: meta.race.name, date: meta.race.date } : null });
  return meta;
}

export const planMeta = () => store.get('planmeta');

export async function addEvent(ev) {
  const rec = await store.put({ kind: 'event', status: 'planned', ...ev });
  await regeneratePlan({ from: today() < ev.start ? today() : ev.start, reason: `event: ${ev.title}` });
  return rec;
}

export async function editSession({ date, sessionType = 'any', action, toDate, title, details, newType, reason }) {
  const s = planFor(date).find((x) => sessionType === 'any' || x.type === sessionType);
  if (!s) throw new Error(`No ${sessionType} session on ${date}`);
  if (action === 'skip') return store.put({ ...s, status: 'skipped', skipReason: reason || 'skipped', locked: true });
  if (action === 'move') {
    await store.put({ ...s, status: 'moved', locked: true, movedTo: toDate });
    return store.put({ ...s, id: `${s.id.replace(s.date, toDate)}-m`, date: toDate, status: 'planned', locked: true, source: 'user', notes: [...(s.notes || []), `Moved from ${date}${reason ? `: ${reason}` : ''}`] });
  }
  return store.put({ ...s, type: newType || s.type, subtype: undefined, title: title || s.title, subtitle: details || s.subtitle, exercises: [], locked: true, source: 'coach', notes: reason ? [reason] : [] });
}

export async function saveProfilePatch(patch) { const p = profile(); return store.put({ ...p, ...patch }); }

// Which days get what. by: 'ai' (the coach), 'user' (Settings) or 'auto' (from the days they're free).
export async function setWeek({ runDays = [], longRunDay = -1, strengthDays = [], mobilityDays = [] }, by = 'user') {
  const p = profile();
  const schedule = { ...(p.schedule || {}), mode: 'custom', by, runDays, longRunDay: longRunDay >= 0 ? longRunDay : null, strengthDays, mobilityDays };
  await store.put({ ...p, schedule });
  return regeneratePlan({ reason: `week set by ${by}` });
}

// ---------- logging ----------
export async function logMeal({ date = today(), time = hhmm(), slot, items, text = '', source = 'manual', note = '' }) {
  const totals = itemTotals(items);
  return store.put({ kind: 'meal', date, time, slot: slot || guessSlot(time), text, items, totals, source, note });
}
export function guessSlot(time = hhmm()) {
  const h = Number(time.slice(0, 2));
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 17 ? 'snack' : h < 22 ? 'dinner' : 'snack';
}

export async function logWorkout(w) {
  const rec = await store.put({ kind: 'workout', date: today(), ...w });
  const planned = planFor(rec.date).find((s) => s.type === rec.type || (s.type === 'race' && rec.type === 'run'));
  if (planned && planned.status !== 'done') await store.put({ ...planned, status: 'done', workoutId: rec.id });
  return rec;
}

export async function saveMetric(date, patch) {
  const prev = metricFor(date) || { id: `metric-${date}`, kind: 'metric', date };
  return store.put({ ...prev, ...patch });
}

// ---------- pantry / store ----------
export function pantryMap() {
  const out = {};
  store.all('pantry').forEach((p) => { out[p.foodId] = p; });
  return out;
}
export function pantryStatusMap() { const m = pantryMap(); return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v.status])); }
export function availabilityMap() {
  const out = {};
  store.all('storeitem').forEach((s) => { out[s.itemId] = s.availability; });
  return out;
}

// ---------- meal plans ----------
export function mealPlanFor(date, { refresh = false } = {}) {
  const id = `mealplan-${date}`;
  const existing = store.get(id);
  if (existing && !refresh) return existing;
  const p = profile();
  const t = targetsFor(date);
  const plan = planFor(date);
  if (plan.some((s) => s.type === 'event')) return { id, kind: 'mealplan', date, mode: plan.find((s) => s.type === 'event').dietMode, meals: [], targets: t };
  const recent = [1, 2].flatMap((k) => (store.get(`mealplan-${addDays(date, -k)}`)?.meals || []).map((m) => m.templateId));
  const r = planDay({ targets: t, diet: p?.diet, pantry: pantryStatusMap(), recent, foods: library(), slots: p?.diet?.slots || ['breakfast', 'lunch', 'dinner', 'snack', 'snack'], outCost: diffDays(today(), date) <= 1 ? 6 : 1.5 });
  return { id, kind: 'mealplan', date, meals: r?.meals || [], totals: r?.totals, targets: t, generated: true };
}
export async function saveMealPlan(mp) { return store.put(mp); }

// ---------- guardrails ----------
export function guardrails() { return (profile()?.guardrails || []).map((g) => ({ ...TEMPLATE_BY_ID[g.templateId], ...g })); }

// ---------- AI context & tool handlers ----------
export function aiContext() {
  const t = today();
  const p = profile() || {};
  const slim = (r) => { const { updatedAt, kind, ...rest } = r; return rest; };
  return {
    profile: { ...p, updatedAt: undefined },
    weightKgNow: weightNow(),
    targetsToday: targetsFor(t),
    paces: paces(),
    goalRace: goalRace(),
    races: races().filter((r) => r.date >= addDays(t, -30)).map(slim),
    events: events().filter((e) => e.end >= addDays(t, -7)).map(slim),
    planNext14: store.between('plan', t, addDays(t, 13)).map((s) => ({ date: s.date, type: s.type, subtype: s.subtype, title: s.title, subtitle: s.subtitle, status: s.status, phase: s.phase })),
    last14: {
      meals: store.between('meal', addDays(t, -13), t).map((m) => ({ date: m.date, slot: m.slot, text: m.text || (m.items || []).map((i) => i.name).join(', '), totals: { kcal: m.totals?.kcal, protein: m.totals?.protein, fiber: m.totals?.fiber } })),
      workouts: store.between('workout', addDays(t, -13), t).map(slim).map(({ track, ...w }) => w), // GPS tracks stay on the device
      metrics: store.between('metric', addDays(t, -13), t).map(slim),
    },
    shopping: { region: REGIONS[regionOf(p)]?.label, stores: myStores(p).map((s) => s.label) }, // main store first
    planWarnings: planMeta()?.warnings || [],
    week: { ...(planMeta()?.week || {}), limits: weekLimits(p, history(), { hasRace: !!goalRace() }), availableDays: p.schedule?.availableDays || null },
    history: history(),
  };
}

export function aiHandlers() {
  return {
    get_data: async ({ what, from, to }) => {
      if (what === 'profile') return profile();
      if (what === 'races') return races();
      if (what === 'events') return events();
      if (what === 'pantry') return store.all('pantry');
      const kind = { plan: 'plan', meals: 'meal', workouts: 'workout', metrics: 'metric' }[what];
      return store.between(kind, from || addDays(today(), -7), to || addDays(today(), 7)).map(({ track, ...r }) => r);
    },
    add_life_event: async (ev) => { await addEvent(ev); return { ok: true, plan: store.between('plan', addDays(ev.start, -3), addDays(ev.end, 3)).map((s) => `${s.date} ${s.title}`), warnings: planMeta()?.warnings }; },
    edit_session: async (i) => { await editSession(i); return { ok: true }; },
    upsert_race: async (r) => {
      const ex = races().find((x) => x.name.toLowerCase() === r.name.toLowerCase() && x.date.slice(0, 4) === r.date.slice(0, 4));
      await store.put({ ...(ex || {}), kind: 'race', ...r });
      await regeneratePlan({ reason: `race: ${r.name}` });
      return { ok: true, warnings: planMeta()?.warnings };
    },
    log_meal: async ({ date, slot, description, items }) => { await logMeal({ date, slot, text: description, items: items.map((i) => ({ ...i, servings: 1, source: 'ai' })), source: 'ai-chat' }); return { ok: true }; },
    log_workout: async ({ date, type, title, distKm, durationMin, rpe, notes }) => {
      await logWorkout({ date, type, title, durationMin, rpe, notes, ...(distKm ? { run: { distKm, timeSec: durationMin ? durationMin * 60 : null } } : {}) });
      return { ok: true };
    },
    set_targets: async ({ kcalMin, kcalMax, proteinMin, proteinMax, fiberMin, reason }) => {
      const p = profile();
      await store.put({ ...p, targets: { ...(p.targets || {}), kcal: [kcalMin, kcalMax], protein: [proteinMin, proteinMax], fiber: [fiberMin, fiberMin + 10] }, targetsReason: reason });
      return { ok: true };
    },
    save_coach_note: async ({ date, text }) => { await store.put({ kind: 'coachnote', date: date || today(), text, source: 'ai' }); return { ok: true }; },
    // The week an AI planner asks for is checked against the same safe limits (engine/week.js).
    set_week: async (w) => { const meta = await setWeek(w, 'ai'); return { ok: true, kept: meta?.schedule && { runDays: meta.schedule.runDays, longRunDay: meta.schedule.longRunDay, strengthDays: meta.schedule.strengthDays, mobilityDays: meta.schedule.mobilityDays }, notes: meta?.notes, warnings: meta?.warnings }; },
    log_checkin: async ({ date, weightKg, sleepH, energy, soreness, waterL, note }) => {
      const patch = Object.fromEntries(Object.entries({ weightKg, sleepH, energy, soreness, waterL }).filter(([, v]) => v));
      if (note) patch.note = note;
      await saveMetric(date || today(), patch);
      return { ok: true, saved: patch };
    },
    meal_ideas: async ({ date }) => {
      const mp = mealPlanFor(date || today());
      return mp ? { targets: mp.targets, meals: (mp.meals || []).map((m) => ({ slot: m.slot, title: m.title, kcal: Math.round(m.kcal || m.totals?.kcal || 0), protein: Math.round(m.protein || m.totals?.protein || 0) })), totals: mp.totals } : { meals: [], note: 'No meal plan possible with the current diet settings.' };
    },
    search_races: async (q) => { const { findRaces } = await import('./ai.js'); const r = await findRaces(q); return r.races; },
  };
}

export const daysToRace = () => { const r = goalRace(); return r ? diffDays(today(), r.date) : null; };
export { round, mondayOf };
