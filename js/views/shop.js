// Shop: a shopping list built from the next days' meal plans, minus the pantry, routed around
// items you couldn't find at your store, plus a pantry tracker.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, range } from '../lib/dates.js';
import { STORES } from '../data/stores.js';
import { buildList, listAsText } from '../engine/shopping.js';
import { html, icon, seg, bindSegs, copyText, toast, $, $$ } from '../ui.js';

export const title = 'Shopping';
const STATUS = [['have', 'Have'], ['low', 'Low'], ['out', 'Out']];
const keyOf = (l) => l.itemId || l.foodId;

function compute(days) {
  const p = app.profile() || {};
  const storeId = p.store || 'costco';
  const plans = range(today(), addDays(today(), days - 1)).map((d) => app.mealPlanFor(d));
  const lines = buildList({ mealPlans: plans, pantry: app.pantryMap(), storeId, availability: app.availabilityMap(), extraFoods: app.library() });
  return { storeId, store: STORES[storeId] || STORES.costco, lines };
}

export function render(params) {
  const days = Number(params.days || 7);
  const { store: S, lines } = compute(days);
  const checked = store.local('shopChecked', {});
  const pantry = app.pantryMap();
  const lib = app.library();
  const pantryFoods = [...new Set(S.items.map((i) => i.foodId))].filter((id) => lib[id]).sort((a, b) => lib[a].name.localeCompare(lib[b].name));
  const outItems = Object.entries(app.availabilityMap()).filter(([, v]) => v === 'out').map(([k]) => S.items.find((i) => i.id === k)).filter(Boolean);
  let sec = null;

  return html`
  <div class="row" style="margin:8px 0 6px"><a class="icon-btn" href="#/food" aria-label="Back to Food">${icon('left')}</a><h1 class="grow">Shopping</h1></div>
  <div class="row wrap" style="gap:8px">${seg('days', [['3', '3 days'], ['5', '5 days'], ['7', '7 days'], ['14', '2 weeks']], String(days))}</div>
  <p class="small muted" style="margin-top:8px">${S.label}: ${S.note}</p>

  <div class="card" style="margin-top:8px">
    ${lines.length ? lines.map((l) => {
      const head = l.section !== sec ? ((sec = l.section), html`<div class="small muted" style="font-weight:700;margin-top:10px">${l.section.toUpperCase()}</div>`) : '';
      const done = !!checked[keyOf(l)];
      return html`${head}<div class="check-line ${done ? 'done' : ''}">
        <input type="checkbox" data-check="${keyOf(l)}" ${done ? 'checked' : ''} aria-label="Got ${l.name}">
        <div class="grow"><div class="t">${l.name}${l.packs ? html` <b class="num">× ${l.packs}</b>` : ''}</div>
          <div class="small muted">${l.why}${l.unavailable ? ' · marked not in stock and no substitute: try another store' : ''}${l.alt ? ' · substitute' : ''}</div></div>
        ${l.itemId ? html`<button class="btn ghost sm" data-out="${l.itemId}" type="button" title="Couldn’t find it at the store">Not in stock</button>` : ''}
        <button class="btn ghost sm" data-have="${l.foodId}" type="button">Have it</button></div>`;
    }) : html`<div class="empty small"><h3>Nothing to buy</h3><p>Your pantry covers the next ${days} days of planned meals.</p></div>`}
  </div>
  <div class="row wrap" style="margin-top:10px"><button class="btn primary sm" data-act="copy" type="button">${icon('copy', 16)} Copy list</button>
    ${navigator.share ? html`<button class="btn sm" data-act="share" type="button">${icon('share', 16)} Share</button>` : ''}
    <button class="btn ghost sm" data-act="reset" type="button">Uncheck all</button></div>
  ${outItems.length ? html`<p class="small muted" style="margin-top:8px">Marked not in stock: ${outItems.map((i) => i.name).join(', ')}. <button class="btn ghost sm" data-act="restock" type="button">Clear marks</button></p>` : ''}
  <p class="small muted">No store publishes live shelf stock. Marking an item “not in stock” swaps in a substitute next time. For live availability, check same-day delivery in the store’s own app.</p>

  <div class="section"><h2>Pantry</h2></div>
  <div class="card"><p class="small muted" style="margin-top:0">Keep this rough: “have / low / out” is enough for the list and the meal planner, which prefers what you already have.</p>
    <div class="list">${pantryFoods.map((id) => html`<div class="li"><div class="grow t">${lib[id].name}</div>${seg(`p:${id}`, STATUS, pantry[id]?.status || '')}</div>`)}</div></div>`;
}

export function bind(root, params) {
  const days = Number(params.days || 7);
  bindSegs(root, async (name, v) => {
    if (name === 'days') { location.hash = `#/shop?days=${v}`; return; }
    if (name.startsWith('p:')) { const foodId = name.slice(2); await store.put({ id: `pantry-${foodId}`, kind: 'pantry', foodId, status: v }); }
  });
  root.onchange = (e) => {
    const c = e.target.closest('[data-check]'); if (!c) return;
    const m = store.local('shopChecked', {});
    if (c.checked) m[c.dataset.check] = true; else delete m[c.dataset.check];
    store.setLocal('shopChecked', m);
    c.closest('.check-line').classList.toggle('done', c.checked);
  };
  root.onclick = async (e) => {
    const o = e.target.closest('[data-out]');
    if (o) { await store.put({ id: `storeitem-${o.dataset.out}`, kind: 'storeitem', itemId: o.dataset.out, availability: 'out' }); toast('Marked not in stock: list re-routed to a substitute'); return; }
    const h = e.target.closest('[data-have]');
    if (h) { await store.put({ id: `pantry-${h.dataset.have}`, kind: 'pantry', foodId: h.dataset.have, status: 'have' }); toast('Moved to pantry'); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const { lines } = compute(days);
    const text = listAsText(lines.filter((l) => !store.local('shopChecked', {})[keyOf(l)]), `Shopping list (${days} days)`);
    if (b.dataset.act === 'copy') copyText(text);
    if (b.dataset.act === 'share') navigator.share({ title: 'Shopping list', text }).catch(() => {});
    if (b.dataset.act === 'reset') { store.setLocal('shopChecked', {}); $$('[data-check]', root).forEach((c) => { c.checked = false; c.closest('.check-line').classList.remove('done'); }); }
    if (b.dataset.act === 'restock') { for (const s of store.all('storeitem')) await store.remove(s.id); toast('Cleared'); }
  };
}
