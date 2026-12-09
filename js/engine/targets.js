// Daily nutrition targets.
// Protein 1.6–2.2 g/kg (Morton et al. 2018 meta-analysis; ISSN 2017 position stand), spread over
// the day: about 0.4 g/kg a meal across 3–4 meals (Schoenfeld & Aragon 2018).
// Fiber 14 g per 1,000 kcal (Dietary Guidelines for Americans), 25–38 g/day for most adults.
// Energy: Mifflin–St Jeor BMR × activity, adjusted by goal and by the day's training load
// (fuel long runs, eat a little less on rest days).
// Carbs follow the day's training (periodised: Burke et al. 2011; Thomas, Erdman & Burke 2016,
// ACSM/AND/DC position stand): the calories left after protein and fat, compared with the g/kg
// guideline for that kind of day. Fat stays at 20–35% of calories, never under 20%.
import { round } from '../lib/html.js';

export function bmr({ sex, weightKg, heightCm, age }) {
  if (!weightKg || !heightCm || !age) return null;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'female' ? base - 161 : sex === 'male' ? base + 5 : base - 78;
}

const GOAL_ADJ = { lose: -450, recomp: -250, maintain: 0, gain: 250 };
const DAY_ADJ = { long: 350, training: 120, rest: -150, event: 0, race: 400 };
// g carbs per kg by day (Thomas 2016): light/rest 3–5, moderate (~1 h) 5–7, 1–3 h a day 6–10.
// Recreational runners: training days sit between light and moderate, long-run days moderate.
export const CARB_GKG = { rest: [3, 5], event: [3, 5], training: [4, 6], long: [5, 7], race: [6, 8] };
// share of calories from fat by day: lower on big carb days, never below 20%.
const FAT_PCT = { rest: [0.25, 0.35], event: [0.25, 0.35], training: [0.22, 0.32], long: [0.2, 0.28], race: [0.2, 0.25] };

export function currentWeight(profile, metrics = []) {
  const withW = metrics.filter((m) => m.weightKg).sort((a, b) => b.date.localeCompare(a.date));
  return withW[0]?.weightKg || profile?.weightKg || null;
}

// Daily energy use from the formula: Mifflin–St Jeor BMR × an activity factor from training days.
export function formulaExpenditure(profile, { weightKg = null, date = null } = {}) {
  const p = profile || {};
  const w = weightKg || p.weightKg;
  const age = p.birthYear ? (date ? Number(date.slice(0, 4)) : new Date().getFullYear()) - p.birthYear : null;
  const b = bmr({ sex: p.sex, weightKg: w, heightCm: p.heightCm, age });
  if (!b) return null;
  const s = p.schedule || {};
  const perWeek = p.sessionsPerWeek || (s.runDays || s.strengthDays ? (s.runDays?.length || 0) + (s.strengthDays?.length || 0) + (p.sports || []).filter((x) => x.active !== false).reduce((a, x) => a + (x.days || s.sportDays || []).length, 0) : 4);
  const activity = 1.35 + Math.min(0.3, perWeek * 0.04);
  return { bmr: b, activity, kcal: b * activity };
}

// expenditure: estimateExpenditure() result (engine/expenditure.js). With adaptive calories on, the
// learned number replaces the formula once it's fair or better. Your own range always wins.
export function dailyTargets(profile, { dayType = 'training', weightKg = null, date = null, expenditure = null } = {}) {
  const p = profile || {};
  const w = weightKg || p.weightKg;
  const o = p.targets || {};
  let kcal = null;
  const f = formulaExpenditure(p, { weightKg: w, date });
  const learned = p.adaptiveKcal && ['fair', 'good'].includes(expenditure?.confidence) ? expenditure.expenditure : null;
  // adaptive on but not enough data yet: the range you had before stays until the learned number is ready
  const own = o.kcal || (p.adaptiveKcal && !learned ? p.targetsKcalBefore : null);
  if (learned || f) kcal = (learned || f.kcal) + (GOAL_ADJ[p.bodyGoal] ?? 0);
  if (own) kcal = (own[0] + own[1]) / 2;
  if (!kcal) kcal = 2200;
  const adj = DAY_ADJ[dayType] ?? 0;
  kcal += adj;
  // never plan below a safe floor, even on rest days: BMR × 1.1, and 1,200 / 1,500 kcal (women / men).
  // (A range you set yourself is yours.)
  if (!own) kcal = Math.max(kcal, 100 + Math.max(f ? f.bmr * 1.1 : 0, p.sex === 'female' ? 1200 : p.sex === 'male' ? 1500 : 1350));
  // Your own range keeps its width and shifts with the day's training load; otherwise ±100 kcal.
  const kcalRange = own ? [round(own[0] + adj, -1), round(own[1] + adj, -1)] : [round(kcal - 100, -1), round(kcal + 100, -1)];

  let protein;
  if (o.protein) protein = o.protein;
  else if (w) { const r = proteinRule(p, w); protein = [round(r.kg * r.lo), round(r.kg * r.hi)]; }
  else protein = [100, 140];

  // Fat 20–35% of calories; carbs fill what's left after protein and fat.
  const fp = FAT_PCT[dayType] || FAT_PCT.training;
  const fat = o.fat || [round((kcalRange[0] * fp[0]) / 9), round((kcalRange[1] * fp[1]) / 9)];
  const kMid = (kcalRange[0] + kcalRange[1]) / 2, pMid = (protein[0] + protein[1]) / 2;
  const cMid = Math.max(0, (kMid - pMid * 4 - ((kMid * (fp[0] + fp[1])) / 2)) / 4);
  const carbs = o.carbs || [Math.round((cMid * 0.88) / 5) * 5, Math.round((cMid * 1.12) / 5) * 5];
  const kgRef = w ? proteinRule(p, w).kg : null;
  const guide = kgRef ? (CARB_GKG[dayType] || CARB_GKG.training).map((x) => Math.round((x * kgRef) / 5) * 5) : null;
  const proteinPerMeal = kgRef ? Math.max(20, round(kgRef * 0.4)) : 25;

  const fiberMin = o.fiber ? o.fiber[0] : Math.max(25, round((kcal / 1000) * 14));
  const fiber = [fiberMin, o.fiber ? o.fiber[1] : fiberMin + 10];
  const water = o.waterL || (w ? round(w * 0.035 + (dayType === 'rest' ? 0 : 0.5), 1) : 2.75);

  return {
    dayType,
    kcal: kcalRange,
    protein,
    fiber,
    probiotic: o.probiotic || 0, // opt-in: 0 hides it
    waterL: water,
    sleepH: o.sleepH || [7.5, 9],
    carbs, fat, proteinPerMeal, carbsGuide: guide,
    carbsNote: carbsNote(dayType, carbs, guide, kgRef),
  };
}

// What to do with carbs today, in a sentence. Long and race days: fuel; training: around the
// session; rest: nothing to say.
function carbsNote(dayType, carbs, guide, kg) {
  const pre = kg ? `${Math.round(kg / 5) * 5}–${Math.round((kg * 2) / 5) * 5} g` : '1–2 g per kg';
  if (dayType === 'race') return `Race day: a carb-rich breakfast you’ve tried before, 2–4 h before the start (${pre} carbs), then 30–60 g carbs an hour after the first hour, 60–90 g if you’re out over 2½ hours.`;
  if (dayType === 'long') return `Long-run day: about ${carbs[0]}–${carbs[1]} g carbs${guide && carbs[1] < guide[0] * 0.85 ? ` (endurance guidance is ${guide[0]}–${guide[1]} g: today, take the extra from carbs rather than fat)` : ''}. Rice, bread, pasta, potatoes or oats before and after, and go easy on beans and bran the meal before; 30–60 g an hour for runs over 75 min.`;
  if (dayType === 'training') return 'Training day: put most of today’s carbs in the meals before and after the session, with 20–40 g protein in the meal after.';
  return null;
}

// Nutrients that are harder to get on a diet without meat or fish (Academy of Nutrition and
// Dietetics position, Melina et al. 2016; NIH Office of Dietary Supplements fact sheets).
// Food first; supplements only with a doctor or dietitian, and B12 is the one vegans need.
const WATCH = {
  b12: { name: 'Vitamin B12', how: 'Eggs, milk, yogurt, fortified cereal or nutritional yeast daily', vegan: 'Needs a supplement or fortified foods every day: no plant food has it' },
  iron: { name: 'Iron', how: 'Lentils, beans, tofu, spinach, fortified cereal, with vitamin C (citrus, peppers) in the same meal; coffee and tea an hour away from it. Runners lose more: ask for a ferritin test if you’re tired for weeks' },
  omega3: { name: 'Omega-3', how: 'Walnuts, ground flax or chia, canola oil most days; an algae-oil EPA/DHA supplement is the plant-based option' },
  calcium: { name: 'Calcium', how: 'Three servings of dairy or calcium-set tofu, fortified plant milk, almonds, greens' },
  vitd: { name: 'Vitamin D', how: 'Little comes from food: sun in summer, fortified milk; many people in northern winters need a supplement (ask for a blood test)' },
  iodine: { name: 'Iodine', how: 'Iodised salt at home, dairy; sea salt and most restaurant salt have little' },
  zinc: { name: 'Zinc', how: 'Beans, chickpeas, seeds, nuts, whole grains, cheese; soaking and sprouting help' },
};
export function nutrientsToWatch(diet = {}) {
  const pt = diet.pattern || 'omnivore';
  if (pt === 'omnivore') return [];
  const ids = pt === 'pescatarian' ? ['iron', 'zinc'] : pt === 'vegan' ? ['b12', 'iron', 'omega3', 'calcium', 'vitd', 'iodine', 'zinc'] : ['b12', 'iron', 'omega3', 'zinc', 'iodine', ...(pt === 'ovo' ? ['calcium'] : []), 'vitd'];
  return ids.map((id) => ({ id, name: WATCH[id].name, how: pt === 'vegan' && WATCH[id].vegan ? WATCH[id].vegan : WATCH[id].how }));
}

// Training paces & nutrition are personal; this explains where numbers came from.
export function targetsExplainer(profile, weightKg) {
  if (profile?.targets?.protein) return 'Using the targets you set in your profile.';
  if (!weightKg) return 'Log your weight to personalise targets.';
  const r = proteinRule(profile || {}, weightKg);
  return `Protein ${round(r.kg * r.lo)}–${round(r.kg * r.hi)} g = ${r.lo}–${r.hi} g per kg ${r.ref ? `of a reference weight (${round(r.kg)} kg, BMI 25 at your height), because protein needs follow lean mass` : `at ${round(weightKg, 1)} kg`}.`;
}

// Protein per kg by goal (ISSN 2017: 1.4–2.0 g/kg for active people; 1.6–2.2 g/kg while losing
// fat or building muscle, Morton 2018). Above BMI 27 the reference weight is BMI 25 at the
// person's height, since needs follow lean mass, not total weight.
export function proteinRule(p, w) {
  const h = p.heightCm ? p.heightCm / 100 : null;
  const ref = h && w / (h * h) > 27 ? 25 * h * h : null;
  const [lo, hi] = ['lose', 'recomp', 'gain'].includes(p.bodyGoal) ? [1.6, 2.2] : [1.4, 1.8];
  return { kg: ref || w, lo, hi, ref: !!ref };
}
