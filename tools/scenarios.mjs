#!/usr/bin/env node
// Twelve everyday situations run through the real engine (the same code the app runs), to show how
// the plan, the sessions and the food targets change with what's going on in someone's life.
// `node tools/scenarios.mjs` prints a readable report; `--json` prints the data (used to build the
// scenarios page). Everyone here is made up.
import { generatePlan } from '../js/engine/plan.js';
import { dailyTargets, nutrientsToWatch } from '../js/engine/targets.js';
import { planDay } from '../js/engine/mealplan.js';
import { readiness } from '../js/engine/coach.js';
import { adaptDay } from '../js/engine/adapt.js';
import { safety } from '../js/engine/weather.js';
import { trainingPaces } from '../js/engine/paces.js';
import { runWorkout, buildSession, stepsText, runToCross, ZONES } from '../js/engine/sessions.js';
import { substitutes, activeKcal, WORKOUT_BY_ID } from '../js/data/activities.js';
import { activeRestrictions } from '../js/data/guardrails.js';
import { DIET_MODES } from '../js/engine/events.js';
import { routeMessage } from '../js/ai-team.js';
import { costOf } from '../js/ai.js';
import { addDays } from '../js/lib/dates.js';
import { fileURLToPath } from 'node:url';

const FROM = '2027-01-04'; // a Monday
const PACES = trainingPaces(42);
const base = (o) => ({ id: 'profile', kind: 'profile', units: 'metric', sex: 'female', birthYear: 1994, weightKg: 62, heightCm: 168, bodyGoal: 'recomp', sessionMin: 45,
  schedule: { runDays: [2, 4, 6], longRunDay: 6, strengthDays: [1, 3], sportDays: [], mobilityDays: [0] }, equipment: ['db', 'bench', 'mat'], diet: { pattern: 'lacto-ovo' },
  guardrails: [], medications: [], sports: [], horizonWeeks: 16, startDate: FROM, ...o });

// The workout bar: one segment per step and rep, width by minutes, colour by effort level 0–4.
const mins = (x) => x.min || (x.sec ? x.sec / 60 : 0) || (x.km ? x.km * 6.5 : 0) || (x.m ? x.m / 50 : 0) || 1;
const bar = (steps = []) => steps.flatMap((x) => {
  const one = { z: ZONES[x.z]?.level ?? 1, w: mins(x) };
  if (!x.reps) return [one];
  const rest = x.rest ? { z: ZONES[x.rest.z]?.level ?? 0, w: mins(x.rest) } : null;
  return Array.from({ length: x.reps }, (_, i) => (rest && i < x.reps - 1 ? [one, rest] : [one])).flat();
}).map((b) => ({ ...b, w: Math.round(b.w * 10) / 10 }));

// A session as the page shows it.
const card = (s) => s && ({
  bar: bar(s.steps),
  date: s.date, type: s.type, activity: s.activity || null, kind: s.runKind || s.subtype || null, title: s.title, subtitle: s.subtitle || '',
  steps: s.steps?.length ? stepsText(s.steps) : '', exercises: (s.exercises || []).map((e) => e.name), rpe: s.targets?.rpe || null,
  min: s.targets?.durationMin || null, km: s.targets?.distKm || null, notes: s.notes || [],
});
const planned = (s, date, extra = {}) => ({ id: `plan-${date}-run`, kind: 'plan', date, status: 'planned', source: 'engine', phase: 'Build', type: 'run', subtype: 'quality', ...s, ...extra });
const week = (sessions, from) => sessions.filter((s) => s.date >= from && s.date < addDays(from, 7)).map(card);

export const SCENARIOS = [
  {
    id: 'knee', title: 'Knee pain on a tempo day', group: 'Body',
    who: 'Half-marathon runner, tempo run planned. Morning check-in: knee 6/10.',
    run() {
      const s = planned(runWorkout('tempo', { min: 6, reps: 3, phase: 'Build', paces: PACES, raceKm: 21.1 }), FROM);
      const r = readiness({ date: FROM, knee: 6 });
      const kit = [['Pool and gym', ['pool', 'gym']], ['Bike at home', ['bike']], ['Nothing but shoes', []]];
      return {
        situation: r.text, before: card(s),
        variants: kit.map(([label, equipment]) => { const c = adaptDay([s], r, { equipment })[0]; return { label, after: card(c?.after), change: c?.change || 'No change' }; }),
        takeaway: 'Same effort, no impact. The substitute depends on what you have: pool running keeps the most running fitness, then the bike, then a brisk walk.',
      };
    },
  },
  {
    id: 'wound', title: 'Healing wound: the coach asks for a bike ride', group: 'Body',
    who: 'Three weeks after surgery near the tailbone. The chat is asked: “swap tomorrow’s run for a bike ride”.',
    run() {
      const guards = [{ templateId: 'tailbone-wound', start: addDays(FROM, -21) }];
      const restrictions = activeRestrictions(guards, FROM);
      const ctx = { paces: PACES, restrictions, equipment: ['gym', 'bike', 'pool'], sessionMin: 45, phase: 'Base' };
      const tries = ['bike', 'row', 'elliptical'].map((a) => { try { return { activity: WORKOUT_BY_ID[a].label, ok: true, after: card({ date: FROM, ...buildSession({ kind: 'cross', activity: a, durationMin: 40 }, ctx) }) }; } catch (e) { return { activity: WORKOUT_BY_ID[a].label, ok: false, said: e.message }; } });
      return {
        situation: `Guardrail active: avoid ${[...restrictions.avoid].join(', ')}.`, tries,
        takeaway: 'Saddles and rowing seats press and rub on the wound, so the app refuses them and says what fits. The elliptical is built as a full session instead.',
      };
    },
  },
  {
    id: 'trip', title: 'A three-day work trip', group: 'Life',
    who: 'Runner with a long run on Saturday. Work trip Wednesday to Friday.',
    run() {
      const p = base({});
      const ev = { id: 'ev-trip', kind: 'event', type: 'travel', title: 'Work trip', start: addDays(FROM, 2), end: addDays(FROM, 4) };
      const args = { profile: p, races: [], history: { longestRecentKm: 10, vdot: 42 }, from: FROM, horizonWeeks: 8 };
      const a = generatePlan({ ...args, events: [] }), b = generatePlan({ ...args, events: [ev] });
      return { situation: 'Logged as a life event (chat: “I’m travelling Wednesday to Friday”).', weeks: [{ label: 'Without the trip', sessions: week(a.sessions, FROM) }, { label: 'With the trip', sessions: week(b.sessions, FROM) }], warnings: b.meta.warnings,
        food: DIET_MODES.travel,
        takeaway: 'Trip days become a 20–30 min easy run or hotel circuit if you can. The long run the day after travel becomes an easy run instead of being squeezed in, nothing is doubled up, and food switches to travel mode.' };
    },
  },
  {
    id: 'ill', title: 'Head cold or fever', group: 'Body',
    who: 'Intervals planned. Two different mornings.',
    run() {
      const s = planned(runWorkout('intervals', { reps: 5, phase: 'Build', paces: PACES, raceKm: 10 }), FROM);
      const cases = [['Runny nose, no fever', { ill: true, illType: 'head' }], ['Fever and aches', { ill: true, illType: 'body' }]];
      return { before: card(s), variants: cases.map(([label, m]) => { const r = readiness({ date: FROM, ...m }); const c = adaptDay([s], r)[0]; return { label, said: r.text, after: card(c?.after), change: c?.change || 'No change' }; }),
        takeaway: 'The “above the neck” rule: a head cold turns intervals into an easy run; a fever means rest, then 24 h symptom-free before training again.' };
    },
  },
  {
    id: 'short-build', title: 'Not enough weeks for the goal race', group: 'Plan',
    who: 'Longest recent run 4 km. Options: a half marathon in 11 weeks, or another in 17.',
    run() {
      const p = base({});
      const go = (date) => { const r = generatePlan({ profile: p, races: [{ id: 'r', kind: 'race', name: 'Half marathon', date, distanceKm: 21.1, priority: 'A' }], events: [], history: { longestRecentKm: 4, vdot: 40 }, from: FROM, horizonWeeks: 20 });
        return { race: date, weeks: r.meta.phases?.length || null, longRuns: (r.meta.phases || []).map((w) => w.longKm), peakLong: r.meta.peakLong, warnings: r.meta.warnings }; };
      return { variants: [go('2027-03-21'), go('2027-05-02')],
        takeaway: 'The short build warns and caps the long run (run-walk is fine). If a week is missed or pain goes above 3/10, switching the A race to the later one gives room to build safely.' };
    },
  },
  {
    id: 'football', title: 'Football on weekends, plus a tournament', group: 'Life',
    who: 'Runs twice a week, plays football Wednesday and Saturday. A tournament fills next weekend.',
    run() {
      const p = base({ schedule: { runDays: [1, 4], longRunDay: 0, strengthDays: [2], sportDays: [3, 6], mobilityDays: [5] }, sports: [{ name: 'Football', days: [3, 6], active: true }] });
      const ev = { id: 'ev-cup', kind: 'event', type: 'competition', title: 'Football tournament', start: addDays(FROM, 12), end: addDays(FROM, 13) };
      const r = generatePlan({ profile: p, races: [], events: [ev], history: { longestRecentKm: 8, vdot: 44 }, from: FROM, horizonWeeks: 8 });
      return { weeks: [{ label: 'A normal week', sessions: week(r.sessions, FROM) }, { label: 'Tournament week', sessions: week(r.sessions, addDays(FROM, 7)) }],
        takeaway: 'Games count as hard days, so heavy legs and long runs sit away from them. The tournament weekend replaces those sessions and the days around it ease off.' };
    },
  },
  {
    id: 'ice', title: 'Freezing rain on the morning of a run', group: 'Life',
    who: 'Easy run planned outside. Forecast: freezing rain, feels like −6 °C.',
    run() {
      const s = planned(runWorkout('easy', { min: 40, paces: PACES }), FROM, { subtype: 'easy' });
      const flags = safety({ code: 56, feels: -6, temp: -3, dew: -7, gust: 25, pop: 80, precip: 1, aqi: 30 });
      const indoor = (equipment) => substitutes({ equipment, maxImpact: 3, outdoors: false, easy: true }).filter((x) => x.ok).slice(0, 3).map((x) => x.kind.label);
      return { before: card(s), flags: flags.map((f) => f.text), variants: [
        { label: 'Has a treadmill', after: { ...card(s), title: `${s.title} (treadmill, 1% incline)` }, change: 'Same run indoors' },
        { label: 'Gym membership', options: indoor(['gym']), after: card({ date: FROM, ...runToCross(s, { equipment: ['gym'], maxImpact: 1, outdoors: false, why: 'Icy roads' }) }) },
        { label: 'Nothing at home', options: indoor(['mat']), after: card({ date: FROM, ...buildSession({ kind: 'mobility' }, { restrictions: { avoid: new Set(), caution: new Set() }, equipment: ['mat'], sessionMin: 30, phase: 'Base' }) }), change: 'Mobility now; “Change → Move” puts the run on a clearer day' }],
        takeaway: 'Weather flags come with the session. With a treadmill the run moves indoors; at a gym, “Change → Do something else” builds an indoor session at the same effort; with nothing, do mobility and move the run.' };
    },
  },
  {
    id: 'food-days', title: 'Food on rest, training and long-run days', group: 'Food',
    who: 'Vegetarian (eggs and dairy), 62 kg, body recomposition.',
    run() {
      const p = base({});
      const day = (dayType) => { const t = dailyTargets(p, { dayType }); const plan = planDay({ targets: t, diet: p.diet });
        return { dayType, kcal: t.kcal, protein: t.protein, carbs: t.carbs, fat: t.fat, fiber: t.fiber, perMeal: t.proteinPerMeal, note: t.carbsNote,
          meals: plan.meals.map((m) => ({ slot: m.slot, title: m.title, protein: Math.round(m.macros.protein), kcal: Math.round(m.macros.kcal) })), totals: plan.totals }; };
      return { variants: ['rest', 'training', 'long'].map(day), travel: DIET_MODES.travel, watch: nutrientsToWatch(p.diet),
        takeaway: 'Calories and carbs rise with the day’s training; fat stays above 20% of calories; protein is spread across meals (about 0.4 g/kg each). Long-run days pick easy-to-digest, carb-forward meals.' };
    },
  },
  {
    id: 'chat', title: 'What the chat does with different messages, and what it costs', group: 'Coach',
    who: 'The same app with a Claude key.',
    run() {
      const msgs = ['Had dal, rice and a mango lassi for lunch', 'Swap Thursday’s run for a swim', 'What should I eat before Saturday’s long run?', 'My knee has hurt for a week, should I switch my race?', 'Yes, do that'];
      const NAME = { logger: 'Logger', planner: 'Training planner', nutrition: 'Nutritionist', recovery: 'Recovery & health', scout: 'Race scout' };
      // Cost of one answer with typical token counts, at the published Claude prices built into the app.
      const est = (model, u) => { try { return Math.round(costOf(model, u) * 10000) / 10000; } catch { return null; } };
      const costs = [
        { label: 'Before: lead coach + specialist, both on Opus', usd: est('claude-opus-5-5', { input: 28000, cacheRead: 32000, output: 5000 }) },
        { label: 'Now: straight to the specialist, Sonnet', usd: est('claude-sonnet-5-5', { input: 7000, cacheRead: 14000, cacheWrite: 3000, output: 1500 }) },
        { label: 'Now: a logged meal, Haiku', usd: est('claude-haiku-5-5', { input: 5000, cacheRead: 6000, output: 500 }) },
      ];
      return { costs, variants: msgs.map((m) => { const r = routeMessage(m); return { message: m, goesTo: r.member ? NAME[r.member] : 'Lead coach, who asks the team', model: r.member === 'logger' ? 'quick' : r.deep ? 'deep' : r.member ? 'main' : 'quick lead + team', deep: r.deep }; }),
        takeaway: 'One clear job goes straight to the specialist, with no extra model call; mixed or vague messages go to a quick lead coach. Only injuries, race switches and big replans use the top model.' };
    },
  },
  {
    id: 'wrong-day', title: 'Logged Thursday’s workout on Tuesday', group: 'Plan',
    who: 'Strength planned Thursday, easy run today (Tuesday). They do the strength session today and tap “Log it” on Thursday’s card.',
    async run() {
      const store = await import('../js/store.js');
      const app = await import('../js/app.js');
      const { today } = await import('../js/lib/dates.js');
      const t = today(), thu = addDays(t, 2);
      await store.wipe();
      await store.put(base({ onboarded: true }));
      await store.putMany([
        { kind: 'plan', id: `plan-${t}-run`, date: t, type: 'run', subtype: 'easy', title: 'Easy run 30 min', status: 'planned', source: 'engine', phase: 'Base', targets: { durationMin: 30 } },
        { kind: 'plan', id: `plan-${thu}-str`, date: thu, type: 'strength', title: 'Strength B: upper body & core', status: 'planned', source: 'engine', phase: 'Base', exercises: [] }]);
      const show = () => store.all('plan').filter((s) => s.status !== 'moved').sort((a, b) => a.date.localeCompare(b.date)).map((s) => `${s.date === t ? 'Today' : 'Thursday'}: ${s.title} (${s.status})`);
      const before = show();
      const { result: w, undo } = await store.undoable(() => app.logWorkout({ date: t, type: 'strength', title: 'Strength B', planId: `plan-${thu}-str`, durationMin: 40 }));
      const after = show();
      await undo();
      const undone = show();
      await store.wipe();
      return { before, after, toast: w.swap ? `Done. ${w.swap.session} moved to Thursday.` : 'Done.', undone,
        takeaway: 'Logging a session on another day moves it there and swaps the other one into the free slot. The toast has Undo, and the done card has “Edit” and “Not done”, which put everything back.' };
    },
  },
  {
    id: 'rotation', title: 'Which hard workouts each goal gets', group: 'Plan',
    who: 'Three runners, same schedule, different goal races.',
    run() {
      const p = base({});
      const race = (km, date) => [{ id: 'r', kind: 'race', name: `${km} km race`, date, distanceKm: km, priority: 'A' }];
      const go = (label, km) => { const r = generatePlan({ profile: p, races: race(km, '2027-05-02'), events: [], history: { longestRecentKm: km > 21 ? 20 : 10, vdot: 45 }, from: FROM, horizonWeeks: 17 });
        const by = {}; for (const s of r.sessions.filter((x) => x.subtype === 'quality' || /fast finish/.test(x.title))) (by[s.phase] ||= []).push(s.runKind === 'long' ? 'fast-finish long' : s.runKind);
        return { label, phases: Object.entries(by).map(([phase, ks]) => ({ phase, kinds: [...new Set(ks)] })), example: card(r.sessions.find((x) => x.subtype === 'quality' && x.phase === 'Build')) }; };
      return { variants: [go('5K', 5), go('Half marathon', 21.1), go('Marathon', 42.2)],
        takeaway: 'Easy running stays about 80% of the time (Seiler). The hard day rotates by goal and phase, as in Daniels and Pfitzinger: speed for a 5K, threshold and hills for a half, long tempo and race pace for a marathon. Cutback weeks go lighter.' };
    },
  },
  {
    id: 'hotel', title: 'Strength in a hotel room', group: 'Life',
    who: 'Strength day while away: no weights, just the floor.',
    run() {
      const ctx = { paces: PACES, restrictions: { avoid: new Set(), caution: new Set() }, sessionMin: 30, phase: 'Base' };
      const home = buildSession({ kind: 'strength-full' }, { ...ctx, equipment: ['db', 'bench', 'mat'] });
      const hotel = buildSession({ kind: 'strength-full' }, { ...ctx, equipment: [] });
      const kcal = activeKcal(WORKOUT_BY_ID.strength, { min: hotel.targets?.durationMin || 30, kg: 62, rpe: 6 });
      return { variants: [{ label: 'At home (dumbbells, bench)', after: card({ date: FROM, ...home }) }, { label: 'Hotel room (nothing)', after: card({ date: FROM, ...hotel }), kcal }],
        takeaway: 'The same session is rebuilt from the exercises that fit the equipment on hand, keeping the movement patterns (squat, hinge, push, pull, core).' };
    },
  },
];

export async function runAll() {
  const out = [];
  for (const s of SCENARIOS) {
    try { out.push({ id: s.id, title: s.title, group: s.group, who: s.who, ...(await s.run()) }); } catch (e) { out.push({ id: s.id, title: s.title, error: e.message }); }
  }
  return out;
}

function text(r) {
  const L = [`\n## ${r.title}`, r.who];
  if (r.error) return [...L, `ERROR: ${r.error}`].join('\n');
  const c = (x) => (x ? `${x.title}${x.subtitle ? ` · ${x.subtitle}` : ''}${x.steps ? `\n      ${x.steps}` : ''}${x.exercises?.length ? `\n      ${x.exercises.join(', ')}` : ''}` : '—');
  if (r.situation) L.push(`Situation: ${r.situation}`);
  if (r.before && !Array.isArray(r.before)) L.push(`Before: ${c(r.before)}`);
  if (Array.isArray(r.before)) L.push('Before:', ...r.before.map((x) => `  ${x}`));
  if (Array.isArray(r.after)) L.push('After:', ...r.after.map((x) => `  ${x}`));
  for (const w of r.weeks || []) L.push(`${w.label}:`, ...w.sessions.map((x) => `  ${x.date} ${x.title}`));
  for (const v of r.variants || []) L.push(`- ${v.label || v.message || v.dayType || v.race}: ${JSON.stringify(v.after ? c(v.after) : v).slice(0, 400)}`);
  for (const t of r.tries || []) L.push(`- ${t.activity}: ${t.ok ? c(t.after) : `refused: ${t.said}`}`);
  if (r.flags) L.push(`Weather: ${r.flags.join(' · ')}`);
  if (r.toast) L.push(`Toast: ${r.toast}`, 'After undo:', ...r.undone.map((x) => `  ${x}`));
  L.push(`→ ${r.takeaway}`);
  return L.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const res = await runAll();
  if (process.argv.includes('--json')) console.log(JSON.stringify(res, null, 1));
  else console.log(res.map(text).join('\n'));
}
