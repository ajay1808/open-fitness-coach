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

export function dailyTargets(profile, { dayType = 'training', weightKg = null, date = null } = {}) {
  const p = profile || {};
  const w = weightKg || p.weightKg;
  const age = p.birthYear ? (date ? Number(date.slice(0, 4)) : new Date().getFullYear()) - p.birthYear : null;
  const o = p.targets || {};
  let kcal = null;
  const b = bmr({ sex: p.sex, weightKg: w, heightCm: p.heightCm, age });
  if (b) {
    const activity = 1.35 + Math.min(0.3, (p.sessionsPerWeek || 4) * 0.04);
    kcal = b * activity + (GOAL_ADJ[p.bodyGoal] ?? 0);
  }
  if (o.kcal) kcal = (o.kcal[0] + o.kcal[1]) / 2;
  if (!kcal) kcal = 2200;
  const adj = DAY_ADJ[dayType] ?? 0;
  kcal += adj;
  // Your own range keeps its width and shifts with the day's training load; otherwise ±100 kcal.
  const kcalRange = o.kcal ? [round(o.kcal[0] + adj, -1), round(o.kcal[1] + adj, -1)] : [round(kcal - 100, -1), round(kcal + 100, -1)];

  let protein;
  if (o.protein) protein = o.protein;
  else if (w) protein = [round(w * (p.bodyGoal === 'lose' || p.bodyGoal === 'recomp' ? 1.8 : 1.6)), round(w * 2.2)];
  else protein = [120, 150];

  const fiberMin = o.fiber ? o.fiber[0] : Math.max(25, round((kcal / 1000) * 14));
  const fiber = [fiberMin, o.fiber ? o.fiber[1] : fiberMin + 10];
  const water = o.waterL || (w ? round(w * 0.035 + (dayType === 'rest' ? 0 : 0.5), 1) : 2.75);

  return {
    dayType,
    kcal: kcalRange,
    protein,
    fiber,
    probiotic: o.probiotic ?? 2,
    waterL: water,
    sleepH: o.sleepH || [7.5, 9],
    carbsNote: dayType === 'long' || dayType === 'race' ? 'Carb-forward day: add rice/roti/oats around the run; 30–60 g carbs per hour for runs over 75 min.' : null,
  };
}

// Training paces & nutrition are personal; this explains where numbers came from.
export function targetsExplainer(profile, weightKg) {
  if (profile?.targets?.protein) return 'Using the targets you set in your profile.';
  if (weightKg) return `Protein ${round(weightKg * 1.6)}–${round(weightKg * 2.2)} g = 1.6–2.2 g per kg at ${round(weightKg, 1)} kg.`;
  return 'Log your weight to personalise targets.';
}
