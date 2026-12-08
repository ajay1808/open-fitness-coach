// Shopping list: planned meals for the next N days → food servings → store packs, minus what the
// pantry already has. With several stores, each item goes to the first store that carries it (or the
// one you chose for it), and an item marked "not in stock" moves to the next store, then a substitute.
import { MEAL_BY_ID } from '../data/meals.js';
import { FOOD_BY_ID } from '../data/foods.js';
import { STORES, SECTIONS, CAT_SECTION, storeItems } from '../data/stores.js';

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

const r1 = (x) => Math.round(x * 10) / 10;
const packsOf = (short, item) => (item?.servings ? Math.max(1, Math.ceil(short / item.servings)) : null);

// pantry: { foodId: { status: 'have'|'low'|'out', servingsLeft? } }; availability: { itemId: 'out' }
// stores: store objects in your order (main first), or storeId for one built-in store.
// storeFor: { foodId: storeId } where you chose to buy something.
export function buildList({ mealPlans, pantry = {}, storeId = 'supermarket', stores = null, region = 'us', availability = {}, extraFoods = {}, storeFor = {} }) {
  const list = (stores?.length ? stores : [STORES[storeId] || STORES.supermarket]).filter(Boolean);
  const itemsOf = new Map(list.map((s) => [s.id, storeItems(s, region)]));
  const foods = { ...FOOD_BY_ID, ...extraFoods };
  const orderFor = (foodId) => { const i = list.findIndex((s) => s.id === storeFor[foodId]); return i > 0 ? [list[i], ...list.filter((_, j) => j !== i)] : list; };
  const find = (foodId) => {
    let carried = false;
    for (const s of orderFor(foodId)) {
      const c = itemsOf.get(s.id).filter((i) => i.foodId === foodId);
      if (c.length) carried = true;
      const item = c.find((i) => availability[i.id] !== 'out');
      if (item) return { store: s, item, carried };
    }
    return { carried };
  };
  const altFor = (foodId) => {
    for (const s of orderFor(foodId)) { const item = alternativeFor(foodId, { items: itemsOf.get(s.id) }, availability); if (item) return { store: s, item }; }
    return null;
  };
  const home = (foodId) => orderFor(foodId)[0];
  const lines = [];
  const add = (foodId, short, why, extra = {}) => {
    const f = foods[foodId];
    const hit = find(foodId);
    if (hit.item) { lines.push({ foodId, storeId: hit.store.id, itemId: hit.item.id, name: hit.item.name, section: hit.item.section, packs: packsOf(short, hit.item), servings: r1(short), why, ...extra }); return; }
    const alt = hit.carried ? altFor(foodId) : null;
    if (alt) { lines.push({ foodId, storeId: alt.store.id, itemId: alt.item.id, name: `${alt.item.name} (instead of ${f?.name || foodId})`, section: alt.item.section, packs: packsOf(short, alt.item), servings: r1(short), alt: true, why, ...extra }); return; }
    lines.push({ foodId, storeId: home(foodId).id, itemId: null, name: f?.name || foodId, section: CAT_SECTION[f?.cat] || 'Other', packs: null, servings: r1(short), unavailable: hit.carried, why, ...extra });
  };
  for (const [foodId, servings] of Object.entries(servingsNeeded(mealPlans))) {
    const p = pantry[foodId];
    let short = servings;
    if (p?.status === 'have') short = p.servingsLeft != null ? servings - p.servingsLeft : servings > 10 ? servings - 10 : 0;
    if (p?.status === 'low') short = Math.max(short, 1);
    if (short <= 0.25) continue;
    add(foodId, short, `${r1(servings)} servings planned`);
  }
  // Pantry staples marked low/out that aren't already on the list
  for (const [foodId, p] of Object.entries(pantry)) {
    if ((p.status === 'low' || p.status === 'out') && !lines.some((l) => l.foodId === foodId)) {
      add(foodId, 0, p.status === 'out' ? 'Out at home' : 'Running low', { staple: true });
      lines.at(-1).packs = 1;
    }
  }
  const sections = SECTIONS.concat(['Other']);
  const si = (id) => list.findIndex((s) => s.id === id);
  lines.sort((a, b) => si(a.storeId) - si(b.storeId) || sections.indexOf(a.section) - sections.indexOf(b.section) || a.name.localeCompare(b.name));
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

export function listAsText(lines, title = 'Shopping list', storeLabels = null) {
  const out = [title];
  let st = null, sec = null;
  for (const l of lines) {
    if (storeLabels && l.storeId !== st) { st = l.storeId; sec = null; out.push('', `== ${storeLabels[st] || st} ==`); }
    if (l.section !== sec) { sec = l.section; out.push('', sec.toUpperCase()); }
    out.push(`☐ ${l.name}${l.packs ? ` × ${l.packs}` : ''}`);
  }
  return out.join('\n');
}
