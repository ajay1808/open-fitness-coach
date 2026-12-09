// Meal planner: chooses breakfast/lunch/dinner/snacks from templates that fit the user's diet,
// allergies and cuisines, scoring each combination against the day's targets, what's in the
// pantry, and variety (no repeats of yesterday's meals).
import { MEALS } from '../data/meals.js';
import { FOOD_BY_ID, foodAllowed } from '../data/foods.js';
import { round } from '../lib/html.js';

export function mealMacros(tpl, foods = FOOD_BY_ID, scale = 1) {
  const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, probiotic: 0 };
  for (const [id, qty] of tpl.items) {
    const f = foods[id];
    if (!f) continue;
    const q = qty * scale;
    t.kcal += f.kcal * q; t.protein += f.protein * q; t.carbs += f.carbs * q; t.fat += f.fat * q; t.fiber += f.fiber * q;
    if (f.probiotic) t.probiotic += Math.min(1, q);
  }
  for (const k of Object.keys(t)) t[k] = round(t[k], 1);
  return t;
}

// ---------- what goes in a meal, and how much ----------
// Servings are written the way a label or recipe says them ("¾ cup (170 g)", "1 egg", "100 g");
// these scale one to a meal's quantity and portion: 1.5 × "¾ cup (170 g)" → "1¼ cups (255 g)".
const FRAC = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 };
const SAME = new Set(['g', 'ml', 'oz', 'lb', 'kg', 'tbsp', 'tsp', 'medium', 'large', 'small', 'fruit']);
const COUNTED = /^(egg|idli|dosa|roti|tortilla|slice|patty|roll|piece|square|scoop|bottle|can|bar)s?$/;
export function fracText(x, step = 0.25) {
  const v = Math.max(step, Math.round(x / step) * step);
  const w = Math.floor(v + 1e-9), f = v - w;
  const fc = f < 0.01 ? '' : f < 0.3 ? '¼' : f < 0.6 ? '½' : '¾';
  return `${w || !fc ? w : ''}${fc}`;
}
const plural = (w, n) => (n <= 1 || SAME.has(w) || /s$/.test(w) ? w : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`);
const metricRound = (v) => (v < 20 ? Math.round(v) : Math.round(v / 5) * 5);
export function portionText(serving = '', q = 1) {
  const m = String(serving).trim().match(/^(\d+(?:\.\d+)?|[¼½¾⅓⅔⅛])\s*(.*)$/);
  if (!m) return q === 1 ? serving : `${fracText(q)} × ${serving}`;
  let total = (FRAC[m[1]] ?? Number(m[1])) * q;
  const paren = m[2].match(/\((~?)(\d+(?:\.\d+)?)\s*(g|ml)([^)]*)\)/);
  let [unit = '', ...rest] = m[2].replace(/\(.*\)/, '').trim().split(/\s+/);
  // small amounts read better in spoons: ⅛ cup → 2 tbsp, ½ tbsp → 1½ tsp
  if (/^cups?$/.test(unit) && total < 0.25) { unit = 'tbsp'; total *= 16; }
  if (unit === 'tbsp' && total < 1) { unit = 'tsp'; total *= 3; }
  if (total <= 1 && !SAME.has(unit)) unit = unit.replace(/ies$/, 'y').replace(/([^s])s$/, '$1'); // "2 cups" × ½ → "1 cup"
  const metric = /^(g|ml)$/.test(unit);
  const amount = metric ? metricRound(total) : fracText(total, COUNTED.test(unit) ? 0.5 : unit === 'tsp' ? 0.5 : 0.25);
  const grams = paren ? ` (${paren[1]}${q === 1 ? paren[2] : metricRound(Number(paren[2]) * q)} ${paren[3]}${paren[4]})` : '';
  return [amount, plural(unit, total), ...rest].filter(Boolean).join(' ') + grams;
}
// [{ id, name, amount, kcal, protein }] for a meal template at a portion scale.
export function ingredients(tpl, scale = 1, foods = FOOD_BY_ID) {
  return (tpl?.items || []).map(([id, qty]) => {
    const f = foods[id];
    if (!f) return null;
    const q = qty * scale;
    return { id, name: f.name, amount: portionText(f.serving, q), kcal: Math.round(f.kcal * q), protein: round(f.protein * q, 1), mine: !!f.personal };
  }).filter(Boolean);
}

export function allowedMeals(diet, foods = FOOD_BY_ID) {
  const cuisines = diet?.cuisines?.length ? new Set(diet.cuisines) : null;
  // dislikes: comma-separated words ("mushroom, tofu"); maxPrepMin: skip meals that take longer
  const dislikes = String(diet?.dislikes || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const disliked = (m) => dislikes.some((w) => m.title.toLowerCase().includes(w) || m.items.some(([id]) => (foods[id]?.name || id).toLowerCase().includes(w)));
  return MEALS.filter((m) => m.items.every(([id]) => foods[id] && foodAllowed(foods[id], diet)) && !disliked(m) && (!diet?.maxPrepMin || (m.prep || 0) <= diet.maxPrepMin))
    .map((m) => ({ ...m, pref: !cuisines || m.cuisine === 'any' || cuisines.has(m.cuisine) ? 1 : 0 }));
}

function score(tot, targets, extras) {
  const [pLo, pHi] = targets.protein, [kLo, kHi] = targets.kcal, [fLo, fHi = fLo + 10] = targets.fiber;
  let s = 0;
  if (tot.protein < pLo) s += ((pLo - tot.protein) / pLo) * 40; else if (tot.protein > pHi + 20) s += ((tot.protein - pHi - 20) / pHi) * 6; // extra protein is harmless, just unneeded
  if (tot.kcal < kLo) s += ((kLo - tot.kcal) / kLo) * 50; else if (tot.kcal > kHi) s += ((tot.kcal - kHi) / kHi) * 45;
  if (tot.fiber < fLo) s += ((fLo - tot.fiber) / fLo) * 20;
  else { // a lot more fiber than usual upsets most stomachs, worst on a long run or race
    const big = ['long', 'race'].includes(targets.dayType), tol = big ? 5 : 15;
    if (tot.fiber > fHi + tol) s += ((tot.fiber - fHi - tol) / fHi) * (big ? 25 : 12);
  }
  if (tot.probiotic < targets.probiotic) s += (targets.probiotic - tot.probiotic) * 4;
  // Carbs and fat matter less than calories and protein (except carbs on long-run and race days): a
  // nudge toward the day's split, and fat
  // kept above its floor (under 20% of calories is too low for hormones and vitamin uptake).
  if (targets.carbs) { const [cLo, cHi] = targets.carbs; if (tot.carbs < cLo) s += ((cLo - tot.carbs) / cLo) * (['long', 'race'].includes(targets.dayType) ? 35 : 5); else if (tot.carbs > cHi * 1.15) s += ((tot.carbs - cHi * 1.15) / cHi) * 8; }
  if (targets.fat) { const [aLo, aHi] = targets.fat; if (tot.fat < aLo) s += ((aLo - tot.fat) / aLo) * 18; else if (tot.fat > aHi * 1.1) s += ((tot.fat - aHi * 1.1) / aHi) * 10; }
  return s + extras;
}

// Protein spread over the day builds more muscle than the same amount in one or two meals
// (Schoenfeld & Aragon 2018: ~0.4 g/kg a meal). A main meal well under that costs points.
const spreadPenalty = (protein, perMeal) => (perMeal && protein < perMeal * 0.75 ? ((perMeal * 0.75 - protein) / perMeal) * 8 : 0);

// remaining: targets minus what's already eaten (for "what should I eat next?")
// outCost: penalty per out-of-stock ingredient (high for today/tomorrow, low further out when you can still shop).
export function planDay({ targets, diet, pantry = {}, recent = [], slots = ['breakfast', 'lunch', 'dinner', 'snack', 'snack'], eaten = null, foods = FOOD_BY_ID, fixed = {}, outCost = 1.5 }) {
  const meals = allowedMeals(diet, foods);
  const bySlot = (slot) => meals.filter((m) => m.slots.includes(slot));
  const recentSet = new Set(recent);
  const pantryBonus = (m) => m.items.reduce((a, [id]) => a + (pantry[id] === 'have' ? -0.6 : pantry[id] === 'out' ? outCost : 0), 0);
  const fuelDay = ['long', 'race'].includes(targets.dayType);
  const extra = (m) => (recentSet.has(m.id) ? 6 : 0) + (m.pref ? 0 : 3) + pantryBonus(m) + (m.fuel ? (fuelDay ? -1.5 : 1) : 0);
  const base = eaten || { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, probiotic: 0 };
  const main = slots.filter((s) => s !== 'snack');
  const nSnacks = slots.filter((s) => s === 'snack').length;
  const pools = main.map((s) => (fixed[s] ? [meals.find((m) => m.id === fixed[s])].filter(Boolean) : bySlot(s)));
  const snacks = bySlot('snack');
  const snackSets = [[]];
  for (let i = 0; i < snacks.length; i++) {
    snackSets.push([snacks[i]]);
    if (nSnacks >= 2) for (let j = i + 1; j < snacks.length; j++) snackSets.push([snacks[i], snacks[j]]);
  }
  const macroCache = new Map();
  const mm = (m) => { if (!macroCache.has(m.id)) macroCache.set(m.id, mealMacros(m, foods)); return macroCache.get(m.id); };
  // Mix cuisines across the day unless the user picked just one.
  const mixing = (diet?.cuisines?.length || 0) !== 1;
  const sameCuisine = (chosen) => {
    if (!mixing) return 0;
    const n = {};
    for (const m of chosen) if (m.cuisine && m.cuisine !== 'any') n[m.cuisine] = (n[m.cuisine] || 0) + 1;
    return Object.values(n).reduce((a, c) => a + Math.max(0, c - 1) * 2.5, 0);
  };
  let best = null;
  const add = (a, b) => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat, fiber: a.fiber + b.fiber, probiotic: a.probiotic + b.probiotic });
  const walk = (i, acc, chosen, used) => {
    if (i === pools.length) {
      for (const ss of snackSets) {
        if (ss.some((s) => used.has(s.id))) continue;
        let tot = acc, ex = 0;
        for (const s of ss) { tot = add(tot, mm(s)); ex += extra(s); }
        const sc = score(tot, targets, ex + chosen.reduce((a, m) => a + extra(m) + spreadPenalty(mm(m).protein, targets.proteinPerMeal), 0) + sameCuisine(chosen));
        if (!best || sc < best.score) best = { score: sc, chosen: [...chosen], snacks: ss, totals: tot };
      }
      return;
    }
    for (const m of pools[i]) {
      if (used.has(m.id)) continue;
      used.add(m.id);
      walk(i + 1, add(acc, mm(m)), [...chosen, m], used);
      used.delete(m.id);
    }
  };
  walk(0, base, [], new Set());
  if (!best) return null;
  // Bigger or smaller eaters: templates are one portion, so scale the main meals when that lands
  // closer to the day's targets (¾ to 2 portions, in quarter steps).
  let scale = 1, totals = best.totals;
  const mainTot = best.chosen.reduce((a, m) => add(a, mm(m)), { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, probiotic: 0 });
  const withScale = (f) => { const t = { ...best.totals }; for (const k of Object.keys(t)) t[k] += mainTot[k] * (f - 1) * (k === 'probiotic' ? 0 : 1); return t; };
  if (best.chosen.length && !Object.keys(fixed).length) {
    let bestScore = score(totals, targets, 0);
    for (const f of [0.75, 1.25, 1.5, 1.75, 2]) {
      const t = withScale(f), sc = score(t, targets, 0);
      if (sc < bestScore - 0.3) { bestScore = sc; scale = f; totals = t; }
    }
  }
  const portion = (m) => (scale === 1 ? {} : { scale, title: `${m.title} (${scale}× portion)`, macros: mealMacros(m, foods, scale) });
  const out = best.chosen.map((m, i) => ({ slot: main[i], templateId: m.id, title: m.title, macros: mm(m), prep: m.prep, ...portion(m) }));
  best.snacks.forEach((m) => out.push({ slot: 'snack', templateId: m.id, title: m.title, macros: mm(m), prep: m.prep }));
  return { meals: out, totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, round(v, 1)])) };
}

// What you can cook from your pantry: meals that fit your diet, ranked by how many of their
// ingredients you have (in stock or running low). Cooking oil, salt and spices are assumed.
// slot: only meals for that slot. Returns [{ meal, have, missing, macros }].
const STAPLES = new Set(['olive-oil']);
export function pantryMatches({ diet, pantry = {}, foods = FOOD_BY_ID, slot = null, limit = 8 }) {
  const ok = (id) => pantry[id] === 'have' || pantry[id] === 'low' || STAPLES.has(id);
  return allowedMeals(diet, foods)
    .filter((m) => !slot || m.slots.includes(slot))
    .map((m) => {
      const have = m.items.filter(([id]) => ok(id)).map(([id]) => id);
      const missing = m.items.filter(([id]) => !ok(id)).map(([id]) => id);
      return { meal: m, have, missing, share: have.length / m.items.length, macros: mealMacros(m, foods) };
    })
    .filter((x) => x.have.filter((id) => !STAPLES.has(id)).length >= 1 && x.missing.length <= 2)
    .sort((a, b) => a.missing.length - b.missing.length || b.share - a.share || (b.meal.pref || 0) - (a.meal.pref || 0) || b.macros.protein - a.macros.protein)
    .slice(0, limit);
}

// Suggestions to close today's gaps, ranked.
// Share of a meal's ingredients you have: in stock 1, running low 0.7, not tracked 0.4, out 0.
const AVAIL = { have: 1, low: 0.7, out: 0 };
export function availability(m, pantry = {}) {
  if (!m.items.length) return 0.4;
  return m.items.reduce((a, [id]) => a + (AVAIL[pantry[id]] ?? 0.4), 0) / m.items.length;
}

export function gapFillers({ remaining, diet, pantry = {}, foods = FOOD_BY_ID, limit = 4 }) {
  const meals = allowedMeals(diet, foods);
  const need = { protein: Math.max(0, remaining.protein), fiber: Math.max(0, remaining.fiber), kcal: Math.max(0, remaining.kcal), probiotic: Math.max(0, remaining.probiotic) };
  return meals.map((m) => {
    const t = mealMacros(m, foods);
    const fit = (need.protein ? Math.min(t.protein, need.protein) / need.protein : 0) * 3 + (need.fiber ? Math.min(t.fiber, need.fiber) / need.fiber : 0) * 1.5 + (need.probiotic ? Math.min(t.probiotic, need.probiotic) : 0)
      - (t.kcal > need.kcal + 150 ? (t.kcal - need.kcal) / 300 : 0) + availability(m, pantry) * 1.2 - m.items.filter(([id]) => pantry[id] === 'out').length * 0.8 + (m.pref ? 0.2 : 0); // it's for eating now: what's in the kitchen wins
    return { ...m, macros: t, fit, missing: m.items.filter(([id]) => pantry[id] === 'out').map(([id]) => foods[id]?.name || id) };
  }).sort((a, b) => b.fit - a.fit).slice(0, limit);
}
