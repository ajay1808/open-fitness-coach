#!/usr/bin/env node
// Seven made-up people with different goals, bodies, diets, injuries and devices, run through the
// whole engine: training plan, guardrails, nutrition targets, a day of meals, the shopping list and
// the device guide. `node tools/personas.mjs` prints a readable report; tools/selftest.mjs checks
// the same runs for problems. None of these is anyone real.
import { generatePlan } from '../js/engine/plan.js';
import { dailyTargets } from '../js/engine/targets.js';
import { planDay } from '../js/engine/mealplan.js';
import { buildList } from '../js/engine/shopping.js';
import { activeRestrictions } from '../js/data/guardrails.js';
import { medicationGuardrails } from '../js/data/medications.js';
import { EXERCISES } from '../js/data/exercises.js';
import { FOOD_BY_ID, foodAllowed } from '../js/data/foods.js';
import { MEAL_BY_ID } from '../js/data/meals.js';
import { buildGuide } from '../js/data/devices.js';
import { fileURLToPath } from 'node:url';

const FROM = '2027-01-04';
const base = (o) => ({ id: 'profile', kind: 'profile', units: 'metric', sessionMin: 45, guardrails: [], medications: [], sports: [], horizonWeeks: 16, startDate: FROM, ...o });
const sched = (o) => ({ runDays: [], longRunDay: null, strengthDays: [], sportDays: [], mobilityDays: [], ...o });

export const PERSONAS = [
  { id: 'first-5k', who: 'First 5K, never run before (34, F)',
    profile: base({ sex: 'female', birthYear: 1992, weightKg: 68, heightCm: 165, bodyGoal: 'maintain', schedule: sched({ runDays: [1, 3, 6], longRunDay: 6, strengthDays: [2], mobilityDays: [4] }), equipment: ['mat', 'wall'], diet: { pattern: 'omnivore' }, guardrails: [{ templateId: 'new-to-running', start: FROM }] }),
    races: [{ id: 'race-5k', kind: 'race', name: 'Park 5K', date: '2027-03-27', distanceKm: 5, priority: 'A' }], history: { longestRecentKm: 0 },
    devices: { trackers: ['phone'], phone: 'iphone', accounts: [] } },
  { id: 'weight-loss', who: 'Lose 10 kg, walking and dumbbells, sore back (45, M)',
    profile: base({ units: 'imperial', sex: 'male', birthYear: 1981, weightKg: 102, heightCm: 180, bodyGoal: 'lose', schedule: sched({ strengthDays: [1, 3, 5], mobilityDays: [2, 4] }), equipment: ['db', 'bench', 'mat', 'band'], diet: { pattern: 'omnivore', noAlcohol: true }, guardrails: [{ templateId: 'low-back', start: FROM }] }),
    races: [], history: {}, devices: { trackers: ['fitbit'], phone: 'android', accounts: [] } },
  { id: 'muscle', who: 'Build muscle, no running, vegan (25, M)',
    profile: base({ sex: 'male', birthYear: 2001, weightKg: 70, heightCm: 178, bodyGoal: 'gain', schedule: sched({ strengthDays: [1, 2, 4, 5] }), equipment: ['barbell', 'db', 'bench', 'pullup', 'cable', 'mat'], diet: { pattern: 'vegan' } }),
    races: [], history: {}, devices: { trackers: ['none'], phone: 'android', accounts: ['claude-key'] } },
  { id: 'marathoner', who: 'Experienced marathoner, pescatarian (38, F)',
    profile: base({ sex: 'female', birthYear: 1988, weightKg: 57, heightCm: 168, bodyGoal: 'maintain', schedule: sched({ runDays: [1, 2, 3, 5, 6], longRunDay: 6, strengthDays: [1, 4], mobilityDays: [0] }), equipment: ['db', 'mat', 'band'], diet: { pattern: 'pescatarian' }, horizonWeeks: 20 }),
    races: [{ id: 'race-mar', kind: 'race', name: 'Spring Marathon', date: '2027-05-02', distanceKm: 42.195, priority: 'A' }], history: { longestRecentKm: 24, vdot: 48 },
    devices: { trackers: ['garmin', 'strava'], phone: 'iphone', accounts: ['icu', 'strava-sub', 'claude-plan', 'github'] } },
  { id: 'older', who: 'Stay strong at 68, sensitive knees, blood-pressure medicine (F)',
    profile: base({ sex: 'female', birthYear: 1958, weightKg: 70, heightCm: 160, bodyGoal: 'maintain', schedule: sched({ strengthDays: [1, 4], mobilityDays: [0, 2, 3, 5] }), equipment: ['band', 'mat', 'wall'], diet: { pattern: 'lacto-ovo' },
      guardrails: [{ templateId: 'knee-sensitive', start: FROM }], medications: [{ id: 'med-1', name: 'metoprolol' }] }),
    races: [], history: {}, devices: { trackers: ['apple'], phone: 'iphone', accounts: [] } },
  { id: 'footballer', who: 'Weekend football, recent ankle sprain (22, M)',
    profile: base({ sex: 'male', birthYear: 2004, weightKg: 74, heightCm: 176, bodyGoal: 'maintain', schedule: sched({ runDays: [2], longRunDay: 2, strengthDays: [1, 4], sportDays: [3, 6] }), equipment: ['db', 'mat', 'band'], diet: { pattern: 'omnivore', allergies: ['peanut'] },
      sports: [{ name: 'Football', days: [3, 6], active: true }], guardrails: [{ templateId: 'ankle-sprain', start: FROM }] }),
    races: [], history: { longestRecentKm: 6 }, devices: { trackers: ['samsung'], phone: 'android', accounts: ['healthsync'] } },
  { id: 'vegan-recomp', who: 'Vegan, nut allergy, recomposition, half marathon (29, nonbinary)',
    profile: base({ sex: '', birthYear: 1997, weightKg: 64, heightCm: 170, bodyGoal: 'recomp', schedule: sched({ runDays: [2, 4, 6], longRunDay: 6, strengthDays: [1, 3] }), equipment: ['db', 'bench', 'mat'], diet: { pattern: 'vegan', allergies: ['nuts', 'peanut'] } }),
    races: [{ id: 'race-half', kind: 'race', name: 'Autumn Half', date: '2027-04-25', distanceKm: 21.1, priority: 'A' }], history: { longestRecentKm: 10, vdot: 40 },
    devices: { trackers: ['polar'], phone: 'android', accounts: [] } },
];

const EX = Object.fromEntries(EXERCISES.map((x) => [x.id, x]));
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export function runPersona(x) {
  const { sessions, meta } = generatePlan({ profile: x.profile, races: x.races, history: x.history, from: FROM, horizonWeeks: x.profile.horizonWeeks });
  const guards = [...x.profile.guardrails, ...medicationGuardrails(x.profile.medications)];
  // Exercises that break a guardrail on the day they're planned.
  const blocked = [];
  for (const s of sessions) {
    const r = activeRestrictions(guards, s.date);
    for (const e of s.exercises || []) for (const t of EX[e.exId]?.tags || []) if (r.avoid.has(t)) blocked.push(`${s.date} ${e.name} (${t})`);
  }
  const byType = sessions.reduce((a, s) => ({ ...a, [s.type]: (a[s.type] || 0) + 1 }), {});
  const longs = (meta.phases || []).map((w) => w.longKm);
  const targets = { training: dailyTargets(x.profile, { dayType: 'training' }), rest: dailyTargets(x.profile, { dayType: 'rest' }), long: dailyTargets(x.profile, { dayType: 'long' }) };
  const day = planDay({ targets: targets.training, diet: x.profile.diet });
  const foods = (day?.meals || []).flatMap((m) => (MEAL_BY_ID[m.templateId]?.items || []).map(([id]) => FOOD_BY_ID[id]).filter(Boolean));
  const dietBreaks = foods.filter((f) => !foodAllowed(f, x.profile.diet)).map((f) => f.name);
  const shopping = day ? buildList({ mealPlans: [day], pantry: {}, storeId: x.profile.store }) : null;
  const guide = buildGuide(x.devices);
  const always = new Set(['none', 'wall', 'mat', 'anchor', 'ball']);
  const equipmentMisses = sessions.flatMap((s) => (s.exercises || []).filter((e) => EX[e.exId] && !EX[e.exId].equip.every((q) => always.has(q) || x.profile.equipment.includes(q))).map((e) => e.name));
  const firstWeek = sessions.filter((s) => s.date < addDays(FROM, 7));
  return { x, sessions, meta, byType, longs, blocked, targets, day, dietBreaks, shopping, guide, equipmentMisses, firstWeek };
}

function report(r) {
  const { x, meta, byType, targets: t, day } = r;
  const out = [`\n## ${x.who}`];
  out.push(`Plan: ${Object.entries(byType).map(([k, v]) => `${v} ${k}`).join(', ')}${meta.race ? ` · goal ${meta.race.name}, long run ${r.longs[0]} → ${meta.peakLong} km` : ''}`);
  out.push(`First week: ${r.firstWeek.map((s) => `${s.date.slice(5)} ${s.title}`).join(' | ')}`);
  if (meta.warnings.length) out.push(`Warnings: ${meta.warnings.join(' / ')}`);
  out.push(`Targets (training day): ${t.training.kcal?.join('–')} kcal, protein ${t.training.protein.join('–')} g, fiber ${t.training.fiber[0]}+ g · rest day ${t.rest.kcal?.join('–')} kcal`);
  if (!day) out.push('Meals: NO MEAL PLAN POSSIBLE');
  else {
    out.push(`Meals: ${day.meals.map((m) => m.title).join(' · ')}`);
    out.push(`Meal totals: ${Math.round(day.totals.kcal)} kcal, ${Math.round(day.totals.protein)} g protein, ${Math.round(day.totals.fiber)} g fiber${r.dietBreaks.length ? ` · DIET BREAKS: ${r.dietBreaks.join(', ')}` : ''}`);
    out.push(`Shopping: ${r.shopping?.items?.length ?? r.shopping?.length ?? 0} items`);
  }
  out.push(`Device guide: ${r.guide.map((s) => s.title).join(' · ')}`);
  if (r.blocked.length) out.push(`GUARDRAIL BREAKS: ${r.blocked.slice(0, 5).join('; ')}`);
  if (r.equipmentMisses.length) out.push(`MISSING EQUIPMENT: ${[...new Set(r.equipmentMisses)].join(', ')}`);
  return out.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log('# Persona run-through');
  for (const p of PERSONAS) console.log(report(runPersona(p)));
}
