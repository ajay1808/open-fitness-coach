// Shop: a shopping list built from the next days' meal plans, minus the pantry, split across your
// stores and routed around items you couldn't find, plus a pantry tracker.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, range } from '../lib/dates.js';
import { myStores, regionOf, storeItems, storeNote, REGIONS } from '../data/stores.js';
import { buildList, listAsText, servingsNeeded } from '../engine/shopping.js';
import { html, icon, seg, bindSegs, copyText, toast, $, $$ } from '../ui.js';

export const title = 'Shopping';
const STATUS = [['have', 'Have'], ['low', 'Low'], ['out', 'Out']];
const keyOf = (l) => l.itemId || l.foodId;

function compute(days) {
  const p = app.profile() || {};
  const stores = myStores(p), region = regionOf(p);
  const plans = range(today(), addDays(today(), days - 1)).map((d) => app.mealPlanFor(d));
  const lines = buildList({ mealPlans: plans, pantry: app.pantryMap(), stores, region, availability: app.availabilityMap(), extraFoods: app.library(), storeFor: p.storeFor || {} });
  return { stores, region, lines, plans };
}
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const labels = (stores) => Object.fromEntries(stores.map((s) => [s.id, s.label]));

export function render(params) {
  const days = Number(params.days || 7);
  const { stores, region, lines, plans } = compute(days);
  const at = stores.some((s) => s.id === params.at) ? params.at : 'all';
  const multi = stores.length > 1;
  const shown = at === 'all' ? lines : lines.filter((l) => l.storeId === at);
  const checked = store.local('shopChecked', {});
  const pantry = app.pantryMap();
  const lib = app.library();
  // Pantry: what's planned, what you track already, and the hand-made store lists' staples.
  const ids = new Set([...Object.keys(servingsNeeded(plans)), ...Object.keys(pantry), ...stores.filter((s) => s.items && s.itemsRegion === region).flatMap((s) => s.items.map((i) => i.foodId))]);
  const pantryFoods = [...ids].filter((id) => lib[id]).sort((a, b) => lib[a].name.localeCompare(lib[b].name));
  const allItems = stores.flatMap((s) => storeItems(s, region).map((i) => ({ ...i, store: s.label })));
  const outItems = Object.entries(app.availabilityMap()).filter(([, v]) => v === 'out').map(([k]) => allItems.find((i) => i.id === k)).filter(Boolean);
  const where = (l) => (multi ? html`<select class="sm-select" data-move="${l.foodId}" aria-label="Where to buy ${l.name}">${stores.map((s) => html`<option value="${s.id}" ${s.id === l.storeId ? 'selected' : ''}>${s.label}</option>`)}</select>` : '');
  let st = null, sec = null;
  const head = (l) => {
    const out = [];
    if (multi && at === 'all' && l.storeId !== st) { st = l.storeId; sec = null; const s = stores.find((x) => x.id === st); out.push(html`<div class="shop-store"><b>${s?.label || st}</b> <span class="small muted">${plural(lines.filter((x) => x.storeId === st).length, 'item')}</span></div>`); }
    if (l.section !== sec) { sec = l.section; out.push(html`<div class="small muted" style="font-weight:700;margin-top:10px">${l.section.toUpperCase()}</div>`); }
    return out;
  };
  const one = at === 'all' ? (multi ? null : stores[0]) : stores.find((s) => s.id === at);

  return html`
  <div class="row" style="margin:8px 0 6px"><a class="icon-btn" href="#/food" aria-label="Back to Food">${icon('left')}</a><h1 class="grow">Shopping</h1><a class="btn ghost sm" href="#/settings?s=shop">${icon('cart', 16)} Stores</a></div>
  <div class="row wrap" style="gap:8px">${seg('days', [['3', '3 days'], ['5', '5 days'], ['7', '7 days'], ['14', '2 weeks']], String(days))}</div>
  ${multi ? html`<div class="chips" style="margin-top:8px" role="group" aria-label="Which store">${[['all', 'All stores'], ...stores.map((s) => [s.id, s.label])].map(([id, l]) => html`<a class="chip ${id === at ? 'on' : ''}" href="#/shop?days=${days}${id === 'all' ? '' : `&at=${encodeURIComponent(id)}`}">${l}${id === 'all' ? '' : html` <span class="muted">${lines.filter((x) => x.storeId === id).length}</span>`}</a>`)}</div>` : ''}
  <p class="small muted" style="margin-top:8px">${one ? html`${one.label}: ${storeNote(one, region)}` : html`Each item goes to the first of your stores that carries it. Change where with the store menu on an item.`} Pack sizes for ${REGIONS[region]?.label || 'your region'}.</p>

  <div class="card" style="margin-top:8px">
    ${shown.length ? shown.map((l) => {
      const done = !!checked[keyOf(l)];
      return html`${head(l)}<div class="check-line ${done ? 'done' : ''}">
        <input type="checkbox" data-check="${keyOf(l)}" ${done ? 'checked' : ''} aria-label="Got ${l.name}">
        <div class="grow"><div class="t">${l.name}${l.packs ? html` <b class="num">× ${l.packs}</b>` : ''}</div>
          <div class="small muted">${l.why}${l.unavailable ? ' · marked not in stock at your stores and no substitute' : ''}${l.alt ? ' · substitute' : ''}</div>
          <div class="shop-acts">${where(l)}${l.itemId ? html`<button class="btn ghost sm" data-out="${l.itemId}" type="button" title="Couldn’t find it at the store">Not in stock</button>` : ''}<button class="btn ghost sm" data-have="${l.foodId}" type="button">Have it</button></div></div></div>`;
    }) : html`<div class="empty small"><h3>Nothing to buy${at === 'all' ? '' : ' here'}</h3><p>${at === 'all' ? `Your pantry covers the next ${days} days of planned meals.` : 'Everything on your list goes to your other stores.'}</p></div>`}
  </div>
  <div class="row wrap" style="margin-top:10px"><button class="btn primary sm" data-act="copy" type="button">${icon('copy', 16)} Copy list</button>
    ${navigator.share ? html`<button class="btn sm" data-act="share" type="button">${icon('share', 16)} Share</button>` : ''}
    <button class="btn ghost sm" data-act="reset" type="button">Uncheck all</button></div>
  ${outItems.length ? html`<p class="small muted" style="margin-top:8px">Marked not in stock: ${outItems.map((i) => (multi ? `${i.name} (${i.store})` : i.name)).join(', ')}. <button class="btn ghost sm" data-act="restock" type="button">Clear marks</button></p>` : ''}
  <p class="small muted">No store publishes live shelf stock. Marking an item “not in stock” moves it to your next store${multi ? '' : ' (add more in Stores)'}, or swaps in a substitute. For live availability, check the store’s own app.</p>

  <div class="section"><h2>Pantry</h2></div>
  <div class="card"><p class="small muted" style="margin-top:0">Keep this rough: “have / low / out” is enough for the list and the meal planner, which prefers what you already have.</p>
    ${pantryFoods.length ? html`<div class="list">${pantryFoods.map((id) => html`<div class="li"><div class="grow t">${lib[id].name}</div>${seg(`p:${id}`, STATUS, pantry[id]?.status || '')}</div>`)}</div>` : html`<p class="small muted" style="margin:0">Foods from your planned meals show up here.</p>`}</div>`;
}

export function bind(root, params) {
  const days = Number(params.days || 7);
  bindSegs(root, async (name, v) => {
    if (name === 'days') { location.hash = `#/shop?days=${v}${params.at ? `&at=${encodeURIComponent(params.at)}` : ''}`; return; }
    if (name.startsWith('p:')) { const foodId = name.slice(2); await store.put({ id: `pantry-${foodId}`, kind: 'pantry', foodId, status: v }); }
  });
  root.onchange = async (e) => {
    const mv = e.target.closest('[data-move]');
    if (mv) { const p = app.profile(); await app.saveProfilePatch({ storeFor: { ...(p.storeFor || {}), [mv.dataset.move]: mv.value } }); mv.blur(); toast(`Moved to ${mv.selectedOptions[0]?.textContent || 'that store'}`); return; }
    const c = e.target.closest('[data-check]'); if (!c) return;
    const m = store.local('shopChecked', {});
    if (c.checked) m[c.dataset.check] = true; else delete m[c.dataset.check];
    store.setLocal('shopChecked', m);
    c.closest('.check-line').classList.toggle('done', c.checked);
  };
  root.onclick = async (e) => {
    const o = e.target.closest('[data-out]');
    if (o) { await store.put({ id: `storeitem-${o.dataset.out}`, kind: 'storeitem', itemId: o.dataset.out, availability: 'out' }); toast('Marked not in stock: moved to your next store or a substitute'); return; }
    const h = e.target.closest('[data-have]');
    if (h) { await store.put({ id: `pantry-${h.dataset.have}`, kind: 'pantry', foodId: h.dataset.have, status: 'have' }); toast('Moved to pantry'); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const { lines, stores } = compute(days);
    const at = stores.some((s) => s.id === params.at) ? params.at : null;
    const left = lines.filter((l) => !store.local('shopChecked', {})[keyOf(l)] && (!at || l.storeId === at));
    const text = listAsText(left, `Shopping list (${days} days)${at ? `: ${stores.find((s) => s.id === at).label}` : ''}`, stores.length > 1 && !at ? labels(stores) : null);
    if (b.dataset.act === 'copy') copyText(text);
    if (b.dataset.act === 'share') navigator.share({ title: 'Shopping list', text }).catch(() => {});
    if (b.dataset.act === 'reset') { store.setLocal('shopChecked', {}); $$('[data-check]', root).forEach((c) => { c.checked = false; c.closest('.check-line').classList.remove('done'); }); }
    if (b.dataset.act === 'restock') { for (const s of store.all('storeitem')) await store.remove(s.id); toast('Cleared'); }
  };
}
