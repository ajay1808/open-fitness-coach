// Daily nutrition targets.
// Protein 1.6–2.2 g/kg (Morton et al. 2018 meta-analysis; ISSN 2017 position stand).
// Fiber 14 g per 1,000 kcal (Dietary Guidelines for Americans), 25–38 g/day for most adults.
// Energy: Mifflin–St Jeor BMR × activity, adjusted by goal and by the day's training load
// (fuel long runs, eat a little less on rest days).
import { round } from '../lib/html.js';

export function bmr({ sex, weightKg, heightCm, age }) {
  if (!weightKg || !heightCm || !age) return null;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === 'female' ? base - 161 : sex === 'male' ? base + 5 : base - 78;
}

const GOAL_ADJ = { lose: -450, recomp: -250, maintain: 0, gain: 250 };
const DAY_ADJ = { long: 350, training: 120, rest: -150, event: 0, race: 400 };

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
    carbsNote: dayType === 'long' || dayType === 'race' ? 'Carb-forward day: add rice, bread, pasta, potatoes or oats around the run; 30–60 g carbs per hour for runs over 75 min.' : null,
  };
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
