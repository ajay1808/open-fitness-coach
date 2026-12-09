// Domain actions shared by the views and the AI coach's tools.
import * as store from './store.js';
import { REGIONS, regionOf, myStores } from './data/stores.js';
import { today, addDays, diffDays, hhmm, mondayOf, range } from './lib/dates.js';
import { round } from './lib/html.js';
import { FOODS, FOOD_BY_ID } from './data/foods.js';
import { generatePlan, dayTypeFor } from './engine/plan.js';
import { dailyTargets, currentWeight, formulaExpenditure } from './engine/targets.js';
import { estimateExpenditure } from './engine/expenditure.js';
import { findPatterns } from './engine/patterns.js';
import { currentVdot, trainingPaces, predictTime } from './engine/paces.js';
import { buildSession } from './engine/sessions.js';
import { WORKOUT_BY_ID, activeKcal } from './data/activities.js';
import { planDay } from './engine/mealplan.js';
import { itemTotals, dayTotals } from './engine/nutrition.js';
import { TEMPLATE_BY_ID, activeRestrictions } from './data/guardrails.js';
import { medicationGuardrails } from './data/medications.js';
import { myCheckIns, CHECKIN_BY_KEY } from './data/checkins.js';
import { readiness } from './engine/coach.js';
import { adaptDay, easeNext } from './engine/adapt.js';
import { recoveryScore, recoveryTrend, sleepStats, hoursBetween } from './engine/recovery.js';
import { fitnessSeries, acwr } from './engine/load.js';
import { weekLimits } from './engine/week.js';
import { injuryRisk, shoeStatus, shoeOf, defaultShoe } from './engine/risk.js';
import { reportCard, streaks } from './engine/weekcard.js';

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
  return dailyTargets(p, { dayType: dayTypeFor(planFor(date)), weightKg: weightNow(), date, expenditure: p?.adaptiveKcal ? expenditureFor(date) : null });
}

// ---------- adaptive calories ----------
// What you burn, learned from the 4 weeks of food logs and weigh-ins before this week's Monday, so
// the number (and an adaptive target) changes once a week, the same on every device.
const expCache = new Map();
store.subscribe(() => expCache.clear());
export function expenditureFor(date = today()) {
  const end = addDays(mondayOf(date), -1);
  if (expCache.has(end)) return expCache.get(end);
  const intakeByDate = {};
  for (const d of range(addDays(end, -27), end)) { const ms = mealsFor(d); if (ms.length) intakeByDate[d] = dayTotals(ms).kcal; }
  const f = formulaExpenditure(profile(), { weightKg: weightNow(), date: end });
  const r = estimateExpenditure({ intakeByDate, metrics: store.between('metric', addDays(end, -27), end), formula: f?.kcal, end });
  expCache.set(end, r);
  return r;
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

// What the session builders need for a date: paces, the goal race, guardrails, equipment, phase.
export function sessionCtx(date, phase = null) {
  const p = profile() || {};
  const h = history();
  const race = goalRace();
  const raceSec = race?.goalTimeSec || (h.vdot && race ? predictTime(h.vdot, race.distanceKm * 1000) : null);
  return { paces: trainingPaces(h.vdot), racePace: raceSec ? [Math.round(raceSec / race.distanceKm) - 3, Math.round(raceSec / race.distanceKm) + 3] : null, raceKm: race?.distanceKm || null,
    restrictions: restrictions(date), equipment: p.equipment || [], sessionMin: p.sessionMin, phase: phase || planFor(date).find((s) => s.phase)?.phase || 'Base', returning: (h.longestRecentKm ?? 0) < 8 };
}
const LIVE = (s) => !['moved'].includes(s.status);
const strip = ({ updatedAt, original, ...s }) => s;
const sameSlot = (s, type) => type === 'any' || s.type === type || (type === 'run' && s.type === 'race');

// One planned session: skip it, move it, replace it (spec: built exactly like the plan's own
// sessions, see engine/sessions.js), add one, or restore the plan's original. Finds it by id, else
// by date and type. Returns the record the change produced.
export async function editSession({ id = '', date, sessionType = 'any', action, toDate, spec = null, title = '', details = '', newType = '', reason = '' }) {
  if (action === 'add') {
    const d = toDate || date;
    const built = buildSession(spec || { kind: newType === 'strength' ? 'strength-full' : newType === 'mobility' ? 'mobility' : 'easy' }, sessionCtx(d));
    return store.put({ kind: 'plan', id: `plan-${d}-add-${Date.now().toString(36)}`, date: d, phase: planFor(d)[0]?.phase, status: 'planned', source: 'coach', locked: true, ...built,
      ...(title ? { title } : {}), ...(details ? { subtitle: details } : {}), notes: [...(built.notes || []), ...(reason ? [reason] : [])] });
  }
  const s = (id && store.get(id)) || planFor(date).find((x) => LIVE(x) && sameSlot(x, sessionType));
  if (!s) throw new Error(`No ${sessionType === 'any' ? '' : `${sessionType} `}session on ${date}`);
  if (action === 'restore') return restoreSession(s);
  if (action === 'skip') return store.put({ ...s, status: 'skipped', skipReason: reason || 'skipped', locked: true });
  if (action === 'move') {
    if (!toDate || toDate === s.date) throw new Error('Pick another date to move it to');
    // A session that was already moved just changes day; otherwise the plan's copy stays, marked moved.
    if (s.movedFrom) return store.put({ ...s, date: toDate, notes: [...(s.notes || []).filter((n) => !/^Moved from/.test(n)), `Moved from ${store.get(s.movedFrom)?.date || s.date}${reason ? `: ${reason}` : ''}`] });
    await store.put({ ...s, status: 'moved', locked: true, movedTo: toDate });
    return store.put({ ...strip(s), id: `${s.id.replace(s.date, toDate)}-m`, date: toDate, status: 'planned', locked: true, source: 'user', movedFrom: s.id, notes: [...(s.notes || []), `Moved from ${s.date}${reason ? `: ${reason}` : ''}`] });
  }
  // replace: a full session, so it shows and works like the plan's own (targets, steps, exercises)
  const sp = spec || { kind: { strength: 'strength-full', mobility: 'mobility', rest: 'rest', cross: 'cross' }[newType] || 'easy', activity: 'elliptical' };
  const built = buildSession(sp, sessionCtx(s.date, s.phase));
  return store.put({ kind: 'plan', id: s.id, date: s.date, phase: s.phase, week: s.week, status: 'planned', ...built, ...(title ? { title } : {}), ...(details && !spec ? { subtitle: details } : {}),
    source: 'coach', locked: true, original: s.original || strip(s), movedFrom: s.movedFrom, notes: [...(built.notes || []), ...(reason ? [reason] : [])] });
}

// Put a session back as the plan had it: un-skip, undo a replacement or a move.
export async function restoreSession(s) {
  if (s.status === 'moved') { const copy = store.all('plan').find((x) => x.movedFrom === s.id); if (copy) s = copy; }
  if (s.movedFrom) {
    const orig = store.get(s.movedFrom);
    await store.remove(s.id);
    if (orig) { const { updatedAt, movedTo, ...o } = orig; return store.put({ ...o, status: 'planned', locked: !!o.original, ...(o.original ? {} : { source: 'engine' }) }); }
    return null;
  }
  if (s.original) return store.put({ ...s.original, id: s.id, status: 'planned', locked: false });
  return store.put({ ...s, status: 'planned', skipReason: undefined, locked: false });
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

// Log a workout. It counts toward the session it was logged from (planId), else that day's planned
// session of the same type. A session done on another day than planned moves to the day it was
// done, and the session planned for that day takes its old slot (if that's not in the past).
// Returns the workout; swap: what moved, for the toast.
const COUNTS = (s, w) => s.type === w.type || (s.type === 'race' && w.type === 'run') || (s.type === 'rest' && ['walk', 'mobility'].includes(w.type)) || (s.type === 'cross' && ['cross', 'walk'].includes(w.type));
export async function logWorkout(w) {
  const shoe = (w.type === 'run' || w.type === 'race') && !w.shoeId ? defaultShoe(shoes()) : null;
  const rec = await store.put({ kind: 'workout', date: today(), ...(shoe ? { shoeId: shoe.id } : {}), ...w });
  const link = await linkWorkout(rec);
  return Object.assign(rec, { swap: link?.swap || null, session: link?.session || null });
}

export async function linkWorkout(rec) {
  let s = rec.planId ? store.get(rec.planId) : null;
  if (s?.status === 'moved') s = store.all('plan').find((x) => x.movedFrom === s.id) || null;
  if (s && s.status === 'done' && s.workoutId && s.workoutId !== rec.id) s = null;
  if (!s) s = planFor(rec.date).find((x) => LIVE(x) && x.status !== 'done' && x.status !== 'skipped' && COUNTS(x, rec)) || null;
  if (!s) { if (rec.planId) await store.put({ ...rec, planId: null }); return null; }
  let swap = null, swappedWith;
  if (s.date !== rec.date) {
    const from = s.date;
    const other = from >= today() ? planFor(rec.date).find((x) => LIVE(x) && x.id !== s.id && !['done', 'skipped'].includes(x.status) && !['event', 'rest', 'race'].includes(x.type)) : null;
    s = { ...(await editSession({ id: s.id, action: 'move', toDate: rec.date, reason: 'done on this day' })), movedBy: 'log' };
    if (other) { const o = await editSession({ id: other.id, action: 'move', toDate: from, reason: `swapped with ${s.title}` }); swap = { session: other.title, to: from }; swappedWith = o.id; }
  }
  s = await store.put({ ...s, status: 'done', workoutId: rec.id, ...(swappedWith ? { swappedWith } : {}) });
  if (rec.planId !== s.id) await store.put({ ...rec, planId: s.id });
  return { session: s, swap };
}

// Take a workout off the session it counted for: the session is planned again, back on its own
// day if logging had moved it, and a session swapped out for it goes back too.
export async function unlinkWorkout(w) {
  for (const s of store.all('plan').filter((x) => (w.id && x.workoutId === w.id) || (w.planId && x.id === w.planId && x.status === 'done'))) {
    const { swappedWith, movedBy, ...rest } = s;
    const back = await store.put({ ...rest, status: 'planned', workoutId: null });
    if (swappedWith) { const o = store.get(swappedWith); if (o && o.status !== 'done') await restoreSession(o); }
    if (movedBy === 'log') await restoreSession(back);
  }
}
export async function deleteWorkout(w) { await unlinkWorkout(w); await store.remove(w.id); }
// Change a logged workout (date, what it was, numbers) and count it toward the right session.
export async function updateWorkout(w, patch) {
  await unlinkWorkout(w);
  const rec = await store.put({ ...w, ...patch, planId: patch.planId !== undefined ? patch.planId : w.date === (patch.date || w.date) ? w.planId : null });
  const link = await linkWorkout(rec);
  return Object.assign(rec, { swap: link?.swap || null, session: link?.session || null });
}

export async function saveMetric(date, patch) {
  const prev = metricFor(date) || { id: `metric-${date}`, kind: 'metric', date };
  return store.put({ ...prev, ...patch });
}

// ---------- check-in → plan ----------
export function restrictions(date = today()) {
  const p = profile() || {};
  return activeRestrictions([...(p.guardrails || []), ...medicationGuardrails(p.medications || [])], date);
}
export const checkInItems = (date = today()) => myCheckIns(profile() || {}, restrictions(date).checkIns);
export function readinessFor(date = today()) {
  const m = metricFor(date);
  return m ? readiness(m, checkInItems(date), store.between('metric', addDays(date, -21), date), { recovery: recoveryFor(date) }) : null;
}

// ---------- recovery, sleep and training load ----------
const sleepNeed = (date) => targetsFor(date).sleepH?.[0] || 7.5;

// ---------- weekly report card and streaks ----------
// start: a Monday; the week runs to Sunday, or to today for the current week.
export function reportCardFor(start = addDays(mondayOf(today()), -7)) {
  const t = today();
  const end = addDays(start, 6) < t ? addDays(start, 6) : t;
  const since = profile()?.startDate || null;
  if (since && end < since) return null;
  return reportCard({ start, end, today: t, meals: store.between('meal', start, end), workouts: store.between('workout', start, end), metrics: store.between('metric', start, end), plan: store.between('plan', start, end), targetsFor, need: sleepNeed(end), since });
}
export function streaksFor() {
  const t = today(), from = addDays(t, -400);
  return streaks({ meals: store.between('meal', from, t), metrics: store.between('metric', from, t), workouts: store.between('workout', from, t), plan: store.between('plan', from, t), today: t });
}

// ---------- shoes and injury-risk checks ----------
export const shoes = () => store.all('shoe').sort((a, b) => (a.retiredOn ? 1 : 0) - (b.retiredOn ? 1 : 0) || (b.since || '').localeCompare(a.since || ''));
const runKmLast4 = (date) => store.between('workout', addDays(date, -27), date).filter((w) => w.type === 'run' || w.type === 'race').reduce((a, w) => a + (Number(w.run?.distKm) || 0), 0) / 4;
export function shoeStatusFor(date = today()) { return shoeStatus(shoes(), workouts(), { today: date, weeklyKm: runKmLast4(date), raceDate: goalRace()?.date }); }
// Before changing which pair is the default (or retiring one), pin every run to the pair it counts
// toward now, so its history doesn't move to the new pair.
export async function pinShoes() {
  const all = shoes();
  const puts = workouts().filter((w) => !w.shoeId && (w.type === 'run' || w.type === 'race') && w.run?.distKm).map((w) => ({ w, s: shoeOf(w, all) })).filter((x) => x.s).map(({ w, s }) => ({ ...w, shoeId: s.id }));
  if (puts.length) await store.putMany(puts, { silent: true });
}
export async function saveShoe(s) {
  await pinShoes();
  const rec = await store.put({ kind: 'shoe', since: today(), ...s, id: s.id || `shoe-${Date.now().toString(36)}` });
  if (rec.isDefault) for (const o of shoes().filter((x) => x.id !== rec.id && x.isDefault)) await store.put({ ...o, isDefault: false });
  return rec;
}
const riskFamily = (id) => id.replace(/-\d{4}-\d{2}-\d{2}$/, '');
export function riskFor(date = today()) {
  const pain = checkInItems(date).filter((i) => i.type === 'scale' && /pain/i.test(i.label || '')).map((i) => ({ key: i.key, label: i.label }));
  const snooze = profile()?.riskSnooze || {};
  return injuryRisk({ workouts: store.between('workout', addDays(date, -60), date), metrics: store.between('metric', addDays(date, -10), date), pain, today: date, need: sleepNeed(date), shoes: shoes() })
    .filter((x) => !(snooze[riskFamily(x.id)] && diffDays(snooze[riskFamily(x.id)], date) < 7));
}
export async function snoozeRisk(id) {
  const p = profile();
  const keep = Object.fromEntries(Object.entries(p.riskSnooze || {}).filter(([, d]) => diffDays(d, today()) < 14));
  return store.put({ ...p, riskSnooze: { ...keep, [riskFamily(id)]: today() } });
}
function recoveryInputs(date, days = 35) {
  const metrics = Object.fromEntries(store.between('metric', addDays(date, -days), date).map((m) => [m.date, m]));
  return { date, metrics, workouts: store.between('workout', addDays(date, -days), date), need: sleepNeed(date) };
}
export function recoveryFor(date = today()) { return recoveryScore(recoveryInputs(date)); }
export function recoveryTrendFor(date = today(), days = 7) { return recoveryTrend({ ...recoveryInputs(date, 35 + days), days }); }
export function sleepStatsFor(date = today(), days = 14) { const x = recoveryInputs(date, days); return sleepStats({ ...x, days }); }
export function fitnessFor(date = today(), days = 90) { return fitnessSeries(store.between('workout', addDays(date, -(days + 120)), date), { to: date, days }); }
// ---------- what the app has learned from your weeks ----------
export function insights(date = today()) {
  const from = addDays(date, -63);
  return findPatterns({ plan: store.between('plan', from, addDays(date, -1)), workouts: store.between('workout', from, date), metrics: store.between('metric', from, date), profile: profile() || {}, today: date, need: sleepNeed(date) });
}
// Apply a finding's change, give it 4 weeks to show before raising that kind again, and rebuild the plan.
export async function applyInsight(x) {
  const p = structuredClone(profile());
  if (x.patch) Object.assign(p, structuredClone(x.patch));
  p.insightsSnooze = { ...(p.insightsSnooze || {}), [x.family]: today() };
  await store.put(p);
  if (x.patch) await regeneratePlan({ reason: `learned: ${x.title.toLowerCase()}` });
}
export async function dismissInsight(x) {
  const p = structuredClone(profile());
  p.insightsOff = [...new Set([...(p.insightsOff || []), x.id])].slice(-60);
  await store.put(p);
}
export function loadRatioFor(date = today()) { return acwr(store.between('workout', addDays(date, -28), date), date); }

// After a check-in: put back what an earlier check-in for this day changed, then change today's
// sessions (and ease tomorrow's hard one on a red day) to match. Same answers, same result.
// Returns the changes, for the toast. Off when the person turned it off or pressed Undo.
export async function adaptToCheckIn(date = today()) {
  const p = profile() || {};
  const m = metricFor(date);
  const restore = [date, addDays(date, 1)].flatMap((d) => planFor(d)).filter((s) => s.adapted?.on === date && s.status !== 'done');
  for (const s of restore) await store.put({ ...s.adapted.original, id: s.id });
  if (!m || m.adaptOff || p.checkInAdapt === 'off') return [];
  const r = readinessFor(date);
  const why = (r?.issues || []).slice(0, 2).join(', ');
  const changes = [
    ...adaptDay(planFor(date), r, { guard: restrictions(date).avoid, why, equipment: p.equipment || [] }),
    ...easeNext(planFor(addDays(date, 1)), r, { guard: restrictions(addDays(date, 1)).avoid, why, equipment: p.equipment || [] }),
  ];
  for (const c of changes) {
    const { adapted, updatedAt, ...original } = c.before;
    await store.put({ ...c.after, locked: true, adapted: { on: date, mode: r.mode, why, change: c.change, original } });
  }
  return changes;
}
// Undo: keep the plan as it was for this day, even if the check-in is edited again.
export async function undoAdapt(date = today()) {
  await saveMetric(date, { adaptOff: true });
  return adaptToCheckIn(date);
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
    planNext14: store.between('plan', t, addDays(t, 13)).filter((s) => s.status !== 'moved').map((s) => ({ id: s.id, date: s.date, type: s.type, ...(s.runKind ? { kind: s.runKind } : {}), ...(s.activity ? { activity: s.activity } : {}), title: s.title, subtitle: s.subtitle, status: s.status, phase: s.phase, ...(s.original ? { edited: true } : {}) })),
    last14: {
      meals: store.between('meal', addDays(t, -13), t).map((m) => ({ date: m.date, slot: m.slot, text: m.text || (m.items || []).map((i) => i.name).join(', '), totals: { kcal: m.totals?.kcal, protein: m.totals?.protein, fiber: m.totals?.fiber } })),
      workouts: store.between('workout', addDays(t, -13), t).map(slim).map(({ track, ...w }) => w), // GPS tracks stay on the device
      metrics: store.between('metric', addDays(t, -13), t).map(slim),
    },
    shopping: { region: REGIONS[regionOf(p)]?.label, stores: myStores(p).map((s) => s.label) }, // main store first
    checkInItems: checkInItems(t).map((c) => ({ key: c.key, label: c.label, type: c.type, options: c.options?.map((o) => o.v) })),
    readinessToday: (() => { const r = readinessFor(t); return r && { level: r.level, text: r.text }; })(),
    recoveryToday: (() => { const r = recoveryFor(t); return r && { score: r.score, band: r.band.label, advice: r.advice, parts: r.parts.map((p) => `${p.label}: ${p.value} (${p.score}/100, ${p.note})`), sevenDayAvg: recoveryTrendFor(t).avg }; })(),
    sleepLast14: sleepStatsFor(t, 14),
    learnedPatterns: insights(t).map((x) => ({ title: x.title, evidence: x.why, change: x.action || null, tip: x.tip || null })),
    expenditure: (() => { const e = expenditureFor(t); return { kcalPerDay: e.expenditure, learnedFromLogs: e.observed != null, confidence: e.confidence, intakeAvg: e.intakeAvg ?? null, weightTrendKgPerWeek: e.trendKgPerWeek ?? null, adaptiveTargetOn: !!profile()?.adaptiveKcal, stillNeeded: e.need }; })(),
    trainingLoad: (() => { const f = fitnessFor(t, 1).at(-1); return f && { fitnessCTL: f.ctl, fatigueATL: f.atl, formTSB: f.tsb, acuteChronicRatio: loadRatioFor(t) }; })(),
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
    edit_session: async (i) => {
      const w = i.workout || {};
      const spec = ['replace', 'add'].includes(i.action) ? { kind: w.kind || 'easy', activity: w.activity || '', effort: w.effort || 'easy', durationMin: w.durationMin || null, distKm: w.distKm || null, reps: w.reps || null } : null;
      const r = await editSession({ id: i.sessionId || '', date: i.date, sessionType: i.sessionType || 'any', action: i.action, toDate: i.toDate, spec, reason: i.reason || '' });
      return { ok: true, session: r && { id: r.id, date: r.date, title: r.title, subtitle: r.subtitle } };
    },
    upsert_race: async (r) => {
      const ex = races().find((x) => x.name.toLowerCase() === r.name.toLowerCase() && x.date.slice(0, 4) === r.date.slice(0, 4));
      await store.put({ ...(ex || {}), kind: 'race', ...r });
      await regeneratePlan({ reason: `race: ${r.name}` });
      return { ok: true, warnings: planMeta()?.warnings };
    },
    log_meal: async ({ date, slot, description, items }) => { await logMeal({ date, slot, text: description, items: items.map((i) => ({ ...i, servings: 1, source: 'ai' })), source: 'ai-chat' }); return { ok: true }; },
    log_workout: async ({ date, activity, type, title, distKm, durationMin, rpe, notes }) => {
      const k = WORKOUT_BY_ID[activity] || WORKOUT_BY_ID[type] || null;
      const t = k?.type || type || 'cross';
      const kcal = activeKcal(k, { min: durationMin, kg: weightNow(), rpe });
      const w = await logWorkout({ date: date || today(), type: t, title: title || k?.label || 'Workout', durationMin: durationMin || null, rpe: rpe || null, notes,
        ...(['cross', 'walk', 'mobility'].includes(t) && k ? { activity: k.id } : {}), ...(k?.sport && t === 'sport' ? { sport: k.sport } : {}), ...(kcal ? { kcal, kcalEst: true } : {}),
        ...(distKm ? (t === 'run' || t === 'walk' ? { run: { distKm, timeSec: durationMin ? durationMin * 60 : null } } : { distKm }) : {}) });
      return { ok: true, countedFor: w.session?.title || null, swapped: w.swap || null };
    },
    set_targets: async ({ kcalMin, kcalMax, proteinMin, proteinMax, fiberMin, reason }) => {
      const p = profile();
      await store.put({ ...p, targets: { ...(p.targets || {}), kcal: [kcalMin, kcalMax], protein: [proteinMin, proteinMax], fiber: [fiberMin, fiberMin + 10] }, targetsReason: reason });
      return { ok: true };
    },
    save_coach_note: async ({ date, text }) => { await store.put({ kind: 'coachnote', date: date || today(), text, source: 'ai' }); return { ok: true }; },
    // The week an AI planner asks for is checked against the same safe limits (engine/week.js).
    set_week: async (w) => { const meta = await setWeek(w, 'ai'); return { ok: true, kept: meta?.schedule && { runDays: meta.schedule.runDays, longRunDay: meta.schedule.longRunDay, strengthDays: meta.schedule.strengthDays, mobilityDays: meta.schedule.mobilityDays }, notes: meta?.notes, warnings: meta?.warnings }; },
    log_checkin: async ({ date, weightKg, sleepH, bedtime, wakeTime, sleepQ, energy, soreness, waterL, note, ill, illType, symptoms }) => {
      const d = date || today();
      const clock = (x) => (/^\d{1,2}:\d{2}$/.test(x || '') ? x.padStart(5, '0') : null);
      const patch = Object.fromEntries(Object.entries({ weightKg, sleepH, bedtime: clock(bedtime), wakeTime: clock(wakeTime), sleepQ, energy, soreness, waterL }).filter(([, v]) => v));
      if (!patch.sleepH && patch.bedtime && patch.wakeTime) patch.sleepH = hoursBetween(patch.bedtime, patch.wakeTime);
      if (note) patch.note = note;
      if (ill != null) { patch.ill = !!ill; if (illType) patch.illType = illType; }
      for (const { key: k, value } of symptoms || []) {
        const it = checkInItems(d).find((c) => c.key === k) || CHECKIN_BY_KEY[k];
        if (!it || value === '' || value == null) continue;
        patch[k] = ['scale', 'glucose', 'number'].includes(it.type) ? Number(value) : it.type === 'yesno' ? /^(y|yes|true|1)$/i.test(value) : value;
      }
      await saveMetric(d, patch);
      const changes = await adaptToCheckIn(d);
      const r = readinessFor(d);
      return { ok: true, saved: patch, readiness: r && { level: r.level, text: r.text }, planChanges: changes.map((c) => c.change) };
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
