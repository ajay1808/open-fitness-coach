// Race day: a target time you can trust, how to pace it, run-walk, and what to eat and drink.
// Pure. Sources: Daniels' VDOT for the projection; carbohydrate, fluid and sodium ranges from the
// ACSM/AND/DC joint position on nutrition and athletic performance (Thomas et al. 2016), Jeukendrup
// 2014 and the ACSM fluid replacement stand (Sawka et al. 2007); caffeine from the ISSN position
// stand (Guest et al. 2021). General guidance: practise everything in long runs first.
import { predictTime } from './paces.js';

const WALK_SEC_PER_KM = 600; // a brisk walk, about 6 km/h
const KM_PER_MI = 1.609344;
const round = (v, d = 0) => Math.round(v * 10 ** d) / 10 ** d;

// Fitness says one thing, endurance another: VDOT projections assume you've trained for the
// distance. When the longest recent run is well short of what the distance needs, slow it down.
export function projection({ distKm, vdot, longestKm = null }) {
  if (!vdot || !distKm) return null;
  const base = predictTime(vdot, distKm * 1000);
  let extra = 0, why = null;
  const need = distKm >= 40 ? 30 : distKm >= 20 ? 16 : distKm >= 14 ? 11 : 0;
  if (need && longestKm != null && longestKm < need) {
    extra = Math.min(distKm >= 40 ? 0.15 : 0.12, ((need - longestKm) / need) * (distKm >= 40 ? 0.2 : 0.15));
    why = `your longest recent run is ${round(longestKm, 1)} km; the projection adds ${Math.round(extra * 100)}% until your long runs reach about ${need} km`;
  }
  return { timeSec: Math.round(base * (1 + extra)), fitnessOnly: Math.round(base), extraPct: Math.round(extra * 100), why };
}

// What to aim for: your goal, checked against what your training says.
export function target({ distKm, goalTimeSec = null, proj = null }) {
  if (!goalTimeSec && !proj) return null;
  const timeSec = goalTimeSec || proj.timeSec;
  const out = { timeSec, paceSec: timeSec / distKm, source: goalTimeSec ? 'goal' : 'projection', note: null, tone: 'info' };
  if (goalTimeSec && proj) {
    const gap = (proj.timeSec - goalTimeSec) / proj.timeSec; // > 0: goal is faster than projected
    if (gap > 0.03) {
      // plan the race your training supports; keep the goal as the stretch for a great day
      Object.assign(out, { timeSec: proj.timeSec, paceSec: proj.timeSec / distKm, stretchSec: goalTimeSec, source: 'projection', tone: 'warning',
        note: `Your goal is ${Math.round(gap * 100)}% faster than your training supports today, so the splits below are for what it does support. If you feel strong after halfway, speed up toward your goal.` });
    }
    else if (gap < -0.05) { out.tone = 'praise'; out.note = 'Your goal is comfortably within reach. Hold back early and enjoy a strong finish.'; }
    else { out.tone = 'praise'; out.note = 'Your goal matches your training. Even effort gets you there.'; }
  }
  return out;
}

// How hard each part should feel: a controlled start costs seconds and saves minutes later.
// The rest of the race is set so the total still matches the target.
export function strategy({ distKm, timeSec, startPaceSec = null }) {
  const pace = timeSec / distKm;
  const [startKm, slower, finish] = distKm <= 5.5 ? [1, 0.01, 'Last 800 m: go if you have it.']
    : distKm <= 12 ? [2, 0.015, 'Last 2 km: pick it up if you feel good.']
      : distKm <= 25 ? [3, 0.025, 'From 16 km: hold the pace; push the last 3 km only if you still feel strong.']
        : [5, 0.03, 'From 32 km: it gets hard here for everyone. Hold form, shorten your stride, keep fueling.'];
  const start = Math.max(startPaceSec || 0, pace * (1 + slower));
  const restKm = distKm - startKm;
  const rest = restKm > 0 ? (timeSec - start * startKm) / restKm : pace;
  return {
    phases: [
      { from: 0, to: startKm, paceSec: start },
      { from: startKm, to: distKm, paceSec: rest },
    ],
    finish,
    paceAt: (km) => (km <= startKm ? start : rest),
  };
}

// Elapsed time at each marker (km or mile), following the strategy. step in the chosen unit.
export function splits({ distKm, strat, units = 'metric', step = 1 }) {
  const unitKm = units === 'imperial' ? KM_PER_MI : 1;
  const out = [];
  let t = 0, at = 0;
  const marks = [];
  for (let u = step; u * unitKm < distKm - 0.05; u += step) marks.push(u * unitKm);
  marks.push(distKm);
  for (const m of marks) {
    // integrate the pace from `at` to `m` across the phase boundary
    for (const ph of strat.phases) {
      const a = Math.max(at, ph.from), b = Math.min(m, ph.to);
      if (b > a) t += (b - a) * ph.paceSec;
    }
    at = m;
    out.push({ km: m, label: m === distKm ? 'Finish' : units === 'imperial' ? `Mile ${round(m / unitKm, 1)}` : `${round(m, 1)} km`, elapsedSec: Math.round(t) });
  }
  return out;
}

// Run-walk: the running pace that still hits the target with the walk breaks in.
export function runWalk({ paceSec, runMin, walkSec }) {
  const r = runMin * 60, w = walkSec, c = r + w;
  const v = 1000 / paceSec, vw = 1000 / WALK_SEC_PER_KM;
  const vr = (c * v - w * vw) / r;
  if (!(vr > 0)) return null;
  return { runMin, walkSec, runPaceSec: 1000 / vr, label: `Run ${runMin} min / walk ${walkSec >= 60 ? `${walkSec / 60} min` : `${walkSec} s`}` };
}
export const RUN_WALK = [[2.5, 30], [4, 60], [4, 30], [5, 60], [8, 60]];
// A sensible starting ratio for the pace (Galloway's rule of thumb, in km).
export function suggestRunWalk(paceSec) {
  if (paceSec >= 480) return [2.5, 30];
  if (paceSec >= 420) return [4, 60];
  if (paceSec >= 360) return [5, 60];
  return [8, 60];
}

// ---- fueling ----
// carbs: grams per serving. contains: same words as the food library (+ honey, caffeine).
export const RACE_FUELS = [
  { id: 'gel', name: 'Energy gel', carbs: 23, note: 'Most are vegan; some have caffeine. Take with a few sips of water.', contains: [] },
  { id: 'chews', name: 'Energy chews (3 pieces)', carbs: 24, note: 'Many contain gelatin; pectin-based ones are vegetarian.', contains: ['gelatin'] },
  { id: 'drink', name: 'Sports drink, 500 ml', carbs: 30, note: 'Carbs, fluid and sodium in one. Usually at aid stations: check which brand.', contains: [] },
  { id: 'dates', name: '2 Medjool dates', carbs: 36, note: 'Real food; chew well.', contains: [] },
  { id: 'banana', name: 'Half a banana', carbs: 14, note: 'Easy on most stomachs; often at aid stations.', contains: [] },
  { id: 'honey', name: 'Honey sachet (1 tbsp)', carbs: 17, note: 'Cheap and fast.', contains: ['honey'] },
  { id: 'pretzels', name: 'Salted pretzels (30 g)', carbs: 22, note: 'Adds sodium; needs water.', contains: ['gluten'] },
];
export const PRE_RACE_MEALS = [
  { name: 'Oatmeal with banana and maple syrup or honey', carbs: 75, contains: [], alt: 'honey' },
  { name: 'Bagel with jam', carbs: 70, contains: ['gluten'] },
  { name: 'White toast with peanut butter, jam and a banana', carbs: 75, contains: ['gluten', 'peanut'] },
  { name: 'White rice with a little salt and a banana', carbs: 80, contains: [] },
  { name: 'Rice cakes with jam and a sports drink', carbs: 70, contains: [] },
  { name: 'Pancakes or waffles with syrup', carbs: 80, contains: ['gluten', 'egg', 'dairy'] },
];
const EXCLUDE = { omnivore: [], pescatarian: ['gelatin'], 'lacto-ovo': ['gelatin'], lacto: ['gelatin', 'egg'], ovo: ['gelatin', 'dairy'], vegan: ['gelatin', 'honey', 'dairy', 'egg'] };
const okFor = (diet = {}) => (x) => { const ex = new Set([...(EXCLUDE[diet.pattern] || []), ...(diet.allergies || [])]); return !(x.contains || []).some((c) => ex.has(c)); };

// timeSec: expected finish time. hot: forecast heat adds to sweat. weightKg for per-kg advice.
// noCaffeine: a condition or medicine where extra caffeine isn't wise.
export function fuelPlan({ timeSec, distKm, weightKg = null, hot = false, diet = {}, noCaffeine = false }) {
  const min = timeSec / 60;
  const kg = weightKg || 70;
  const perKg = (lo, hi) => (weightKg ? `${Math.round(lo * kg)}–${Math.round(hi * kg)} g` : `${lo}–${hi} g per kg of body weight`);
  const carbsH = min < 60 ? [0, 0] : min < 90 ? [20, 30] : min <= 150 ? [30, 60] : [60, 90];
  const aim = min < 60 ? 0 : min < 90 ? 25 : min <= 150 ? 45 : 60;
  const fluid = hot ? [600, 900] : [400, 800];
  const sodium = min >= 120 || hot ? [300, 600] : null;
  const fuels = RACE_FUELS.filter(okFor(diet));
  // a schedule of ~25 g servings: first at 30–45 min, none in the last 15 min
  const schedule = [];
  if (aim) {
    const every = Math.max(15, Math.round(60 / (aim / 25) / 5) * 5);
    for (let t = min < 90 ? 40 : 30; t <= min - 15; t += every) schedule.push({ min: t, km: round((t * 60 / timeSec) * distKm, 1) });
  }
  const before = [];
  if (min >= 90) before.push({ when: '36–48 hours before', text: `Carb-load: about 8–10 g of carbs per kg a day (${perKg(8, 10)}), mostly from rice, pasta, bread, potatoes, cereal and juice. Cut back on fiber and fat so it fits; feeling a little heavier is normal (it's stored water and glycogen).` });
  else before.push({ when: 'The day before', text: 'Eat normally, with a carb-rich dinner. No need to carb-load for a race this short.' });
  before.push({ when: '2–3 hours before', text: `Breakfast with about 1–2 g of carbs per kg (${perKg(1, 2)}), low in fiber and fat, plus 300–500 ml of water. Have exactly what you tried before your long runs.` });
  if (noCaffeine) before.push({ when: '45–60 minutes before', text: 'Skip extra caffeine as a race boost: one of your health conditions makes it a question for your clinician first.' });
  else before.push({ when: '45–60 minutes before', text: `If you normally drink coffee, your usual cup is fine (up to about 3 mg caffeine per kg, ${Math.round(3 * kg)} mg, helps). Don't try caffeine for the first time on race day.` });
  before.push({ when: '15 minutes before', text: min >= 75 ? 'Optional: a gel or a few sips of sports drink with water.' : 'A few sips of water.' });
  return {
    minutes: Math.round(min),
    carbsPerHour: carbsH, aim, fluid, sodium, schedule, fuels,
    meals: PRE_RACE_MEALS.filter(okFor(diet)).map((m) => { let name = diet.pattern === 'vegan' && m.alt === 'honey' ? m.name.replace(' or honey', '') : m.name; if ((diet.allergies || []).includes('gluten')) name = name.replace('Oatmeal', 'Oatmeal (certified gluten-free oats)'); return { ...m, name }; }),
    before,
    during: [
      aim ? `Carbs: ${carbsH[0]}–${carbsH[1]} g an hour; aim for about ${aim} g (one gel every ${schedule.length > 1 ? schedule[1].min - schedule[0].min : 40} minutes or so).` : 'No food needed during a race this short. Sip water if it’s hot.',
      `Fluid: drink to thirst, roughly ${fluid[0]}–${fluid[1]} ml an hour${hot ? ' (it will be warm)' : ''}. Don't drink so much that you gain weight during the race.`,
      sodium ? `Sodium: ${sodium[0]}–${sodium[1]} mg an hour from sports drink, salt tabs or salty snacks, more if you're a salty sweater.` : null,
      aim >= 60 ? 'Above 60 g an hour, use a mix of glucose and fructose (most gels and drinks say "2:1") and only if you have practised it.' : null,
    ].filter(Boolean),
    practice: 'Try this exact plan in your last 2–3 long runs: same breakfast, same gels, same timing. Nothing new on race day.',
  };
}

export function raceWeek({ distKm, days }) {
  const long = distKm >= 20;
  return [
    days > 7 ? null : 'Easy running only this week; the plan keeps a few short strides to stay sharp.',
    'Sleep: the night before is often restless. The two nights before that matter more, so bank them.',
    'Lay out your kit the night before: bib, pins, shoes you have run in, watch charged, weather layers.',
    long ? 'Fuel: pack the gels you trained with, and check what the aid stations serve.' : null,
    'Know the start: travel time, bag drop, toilets, corral. Arrive 45–60 minutes early.',
    'Nothing new: shoes, socks, breakfast, gels or clothes.',
    'Chafing: anti-chafe balm on feet, thighs and anywhere straps rub.',
  ].filter(Boolean);
}

export { KM_PER_MI };
