// Meal totals and honest daily scoring.
import { sum, round } from '../lib/html.js';
import { FOOD_BY_ID } from '../data/foods.js';

export const MACROS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

export function itemTotals(items = []) {
  const t = Object.fromEntries(MACROS.map((k) => [k, round(sum(items, (i) => i[k]), 1)]));
  t.probiotic = sum(items, (i) => (i.probiotic ? (i.servings ?? 1) : 0));
  t.tags = [...new Set(items.flatMap((i) => i.tags || []))];
  return t;
}

export function dayTotals(meals) {
  const items = meals.flatMap((m) => m.items || []);
  return itemTotals(items);
}

// Build a logged item from a library food and a number of servings.
export function itemFromFood(food, servings = 1) {
  const f = FOOD_BY_ID[food.id] && !food.kcal ? FOOD_BY_ID[food.id] : food;
  const k = (v) => round((v || 0) * servings, 1);
  return {
    name: f.name, foodId: f.id, servings, serving: f.serving,
    kcal: k(f.kcal), protein: k(f.protein), carbs: k(f.carbs), fat: k(f.fat), fiber: k(f.fiber),
    probiotic: !!f.probiotic, tags: f.tags || [], source: f.source || 'library',
  };
}

const status = (ok, near) => (ok ? 'good' : near ? 'warning' : 'serious');

// Returns checks with honest one-line messages. `partial` = day not finished yet.
export function scoreDay(totals, targets, { partial = false, waterL = null } = {}) {
  const checks = [];
  const [pLo, pHi] = targets.protein;
  const pOk = totals.protein >= pLo;
  checks.push({ key: 'protein', label: 'Protein', value: totals.protein, target: `${pLo}–${pHi} g`, ok: pOk, status: status(pOk, totals.protein >= pLo * 0.85),
    msg: pOk ? 'Protein target hit.' : `${round(pLo - totals.protein)} g protein short${partial ? ' so far' : ''}.` });
  const [fLo] = targets.fiber;
  const fOk = totals.fiber >= fLo;
  checks.push({ key: 'fiber', label: 'Fiber', value: totals.fiber, target: `${fLo}+ g`, ok: fOk, status: status(fOk, totals.fiber >= fLo * 0.8),
    msg: fOk ? 'Fiber target hit.' : `${round(fLo - totals.fiber)} g fiber short${partial ? ' so far' : ''}.` });
  const [kLo, kHi] = targets.kcal;
  const kOk = totals.kcal >= kLo && totals.kcal <= kHi;
  const over = totals.kcal - kHi;
  checks.push({ key: 'kcal', label: 'Calories', value: totals.kcal, target: `${kLo}–${kHi}`, ok: kOk || (partial && totals.kcal <= kHi),
    status: partial ? (over > 0 ? (over > 300 ? 'serious' : 'warning') : 'good') : status(kOk, Math.abs(totals.kcal - (kLo + kHi) / 2) < 350),
    msg: over > 0 ? `${round(over)} kcal over the top of your range.` : partial ? `${round(kHi - totals.kcal)} kcal left today.` : totals.kcal < kLo ? `${round(kLo - totals.kcal)} kcal under: under-eating stalls training too.` : 'Calories on target.' });
  const prOk = totals.probiotic >= targets.probiotic;
  if (targets.probiotic > 0) checks.push({ key: 'probiotic', label: 'Probiotic servings', value: totals.probiotic, target: `${targets.probiotic}+`, ok: prOk, status: status(prOk, totals.probiotic >= 1),
    msg: prOk ? 'Live-culture foods covered.' : 'Add a live-culture food: yogurt, kefir, kimchi, sauerkraut or a probiotic plant yogurt.' });
  if (waterL != null) {
    const wOk = waterL >= targets.waterL;
    checks.push({ key: 'water', label: 'Water', value: waterL, target: `${targets.waterL} L`, ok: wOk, status: status(wOk, waterL >= targets.waterL * 0.75), msg: wOk ? 'Hydrated.' : `${round(targets.waterL - waterL, 1)} L to go.` });
  }
  const weights = { protein: 35, fiber: 20, kcal: 30, probiotic: 10, water: 5 };
  const totalW = sum(checks, (c) => weights[c.key]);
  const score = round((sum(checks, (c) => (c.ok ? weights[c.key] : c.status === 'warning' ? weights[c.key] * 0.5 : 0)) / totalW) * 100);
  return { score, checks };
}
