// Shopping list: planned meals for the next N days → food servings → store packs,
// minus what the pantry already has, routed around items marked unavailable at the store.
import { MEAL_BY_ID } from '../data/meals.js';
import { FOOD_BY_ID } from '../data/foods.js';
import { STORES } from '../data/stores.js';

const CAT_SECTION = { dairy: 'Dairy & eggs', produce: 'Produce', frozen: 'Frozen', bakery: 'Bakery', pantry: 'Pantry', drinks: 'Drinks', supplements: 'Supplements', meat: 'Meat & fish', meal: 'Pantry' };

// For cooked dishes (dal, chole, sabzi) shop for the base ingredient.
const COOKED_TO_RAW = { 'dal-toor': 'lentils', 'dal-moong': 'lentils', chole: 'chickpeas', rajma: 'black-beans', sabzi: 'mixed-veg', palak: 'spinach', 'egg-white-dosa': 'egg-whites', poha: 'oats', idli: 'basmati-rice', dosa: 'basmati-rice' };

export function servingsNeeded(mealPlans) {
  const need = {};
  for (const mp of mealPlans) {
    for (const meal of mp.meals || []) {
      const tpl = MEAL_BY_ID[meal.templateId];
      const items = meal.items || tpl?.items || [];
      for (const [foodId, qty] of items) {
        const id = COOKED_TO_RAW[foodId] || foodId;
        need[id] = (need[id] || 0) + qty * (meal.scale || 1);
      }
    }
  }
  return need;
}

// pantry: { foodId: { status: 'have'|'low'|'out', servingsLeft? } }; availability: { itemId: 'out' }
export function buildList({ mealPlans, pantry = {}, storeId = 'supermarket', availability = {}, extraFoods = {} }) {
  const store = STORES[storeId] || STORES.supermarket;
  const need = servingsNeeded(mealPlans);
  const foods = { ...FOOD_BY_ID, ...extraFoods };
  const lines = [];
  for (const [foodId, servings] of Object.entries(need)) {
    const p = pantry[foodId];
    let short = servings;
    if (p?.status === 'have') short = p.servingsLeft != null ? servings - p.servingsLeft : servings > 10 ? servings - 10 : 0;
    if (p?.status === 'low') short = Math.max(short, 1);
    if (short <= 0.25) continue;
    const candidates = store.items.filter((i) => i.foodId === foodId);
    const item = candidates.find((i) => availability[i.id] !== 'out') || null;
    const f = foods[foodId];
    if (item) {
      lines.push({ foodId, itemId: item.id, name: item.name, section: item.section, packs: Math.max(1, Math.ceil(short / item.servings)), servings: Math.round(short * 10) / 10, why: `${Math.round(servings * 10) / 10} servings planned` });
    } else {
      const alt = candidates.length ? alternativeFor(foodId, store, availability) : null;
      lines.push({ foodId, itemId: alt?.id || null, name: alt ? `${alt.name} (instead of ${f?.name || foodId})` : f?.name || foodId, section: alt?.section || CAT_SECTION[f?.cat] || 'Other', packs: alt ? Math.max(1, Math.ceil(short / alt.servings)) : null, servings: Math.round(short * 10) / 10, unavailable: candidates.length > 0 && !alt, alt: !!alt, why: `${Math.round(servings * 10) / 10} servings planned` });
    }
  }
  // Pantry staples marked low/out that aren't already on the list
  for (const [foodId, p] of Object.entries(pantry)) {
    if ((p.status === 'low' || p.status === 'out') && !lines.some((l) => l.foodId === foodId)) {
      const item = store.items.find((i) => i.foodId === foodId && availability[i.id] !== 'out');
      const f = foods[foodId];
      lines.push({ foodId, itemId: item?.id || null, name: item?.name || f?.name || foodId, section: item?.section || CAT_SECTION[f?.cat] || 'Other', packs: 1, staple: true, why: p.status === 'out' ? 'Out at home' : 'Running low' });
    }
  }
  const sections = store.sections.concat(['Other']);
  lines.sort((a, b) => sections.indexOf(a.section) - sections.indexOf(b.section) || a.name.localeCompare(b.name));
  return lines;
}

// Similar-role substitutes when an item is unavailable.
const SUBS = {
  'tofu-firm': ['tempeh', 'paneer', 'edamame'], paneer: ['tofu-firm', 'paneer-lowfat', 'cottage-cheese'], 'greek-yogurt-nf': ['greek-yogurt-2', 'cottage-cheese', 'kefir'],
  kefir: ['greek-yogurt-nf', 'buttermilk'], chickpeas: ['black-beans', 'lentils'], 'black-beans': ['chickpeas', 'lentils'], quinoa: ['brown-rice'], 'brown-rice': ['quinoa', 'basmati-rice'],
  'berries-frozen': ['blueberries'], blueberries: ['berries-frozen'], 'plant-burger': ['tofu-firm', 'tempeh'], chapati: ['high-fiber-tortilla', 'whole-grain-bread'], 'ciabatta-roll': ['whole-grain-bread', 'chapati'],
  'egg-whites': ['egg'], edamame: ['chickpeas', 'tofu-firm'], 'high-fiber-tortilla': ['chapati'], 'plant-protein-30': ['whey', 'protein-shake-rtd'],
};
export function alternativeFor(foodId, store, availability = {}) {
  for (const alt of SUBS[foodId] || []) {
    const item = store.items.find((i) => i.foodId === alt && availability[i.id] !== 'out');
    if (item) return item;
  }
  return null;
}

export function listAsText(lines, title = 'Shopping list') {
  const out = [title];
  let sec = null;
  for (const l of lines) {
    if (l.section !== sec) { sec = l.section; out.push('', sec.toUpperCase()); }
    out.push(`☐ ${l.name}${l.packs ? ` × ${l.packs}` : ''}`);
  }
  return out.join('\n');
}
