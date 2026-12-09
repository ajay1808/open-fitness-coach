// Food logging flows: quick text/photo/voice log (Claude when a key is set, a local parser
// otherwise), library search, barcode scan via Open Food Facts, label entry, and meal editing.
import * as store from '../store.js';
import * as i18n from '../i18n.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today, hhmm } from '../lib/dates.js';
import { DIET_PATTERNS } from '../data/foods.js';
import { itemTotals } from '../engine/nutrition.js';
import { ingredients } from '../engine/mealplan.js';
import { MEAL_BY_ID } from '../data/meals.js';
import { matchMeal } from '../engine/foodmatch.js';
import { askConsent } from '../privacy.js';
import { html, raw, icon, sheet, toast, busy, seg, bindSegs, segVal, round, loadScript, $, $$, usd, confirmSheet } from '../ui.js';

const SLOTS = [['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['snack', 'Snack'], ['drink', 'Drink']];
const MACRO_KEYS = ['kcal', 'protein', 'carbs', 'fat', 'fiber'];

// ---------- search ----------
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function searchFoods(q, limit = 30) {
  const list = app.libraryList();
  const diet = app.profile()?.diet;
  const toks = norm(q).split(' ').filter((t) => t.length > 1);
  const recent = new Set(app.recentFoods(20).map((i) => i.foodId));
  const pantry = app.pantryStatusMap();
  const scored = list.map((f) => {
    const n = norm(`${f.name} ${f.brand || ''} ${(f.aliases || []).join(' ')}`);
    let s = 0;
    // name starts with the word > word anywhere > part of a word
    for (const t of toks) { if (n.includes(t)) s += n.startsWith(t) ? 4 : n.includes(` ${t}`) ? 3 : 1.5; else if (t.length > 3 && n.includes(t.slice(0, -1))) s += 1; }
    if (!toks.length) s = 0.1;
    if (f.personal) s += 0.6;
    if (recent.has(f.id)) s += 0.8;
    if (pantry[f.id] === 'have' || pantry[f.id] === 'low') s += 0.7; // what's in your kitchen is the likelier match
    const excluded = diet && (f.contains || []).some((c) => new Set([...(DIET_PATTERNS[diet.pattern]?.excludes || []), ...(diet.allergies || [])]).has(c));
    return { f, s: excluded ? s - 5 : s, excluded };
  }).filter((x) => x.s > (toks.length ? 1 : 0)).sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => ({ ...x.f, excluded: x.excluded }));
}

// Local, free parser: "2 rotis, dal and a cup of curd" → library matches (engine/foodmatch.js).
// partial: also offer weaker matches (no AI key: better than nothing, and the review sheet shows them).
export function parseLocal(text, { partial = true } = {}) {
  const diet = app.profile()?.diet;
  const out = new Set([...(DIET_PATTERNS[diet?.pattern]?.excludes || []), ...(diet?.allergies || [])]);
  const recent = new Set(app.recentFoods(20).map((i) => i.foodId));
  const pantry = app.pantryStatusMap();
  const r = matchMeal(text, app.libraryList().filter((f) => !f.excluded), {
    partial, excluded: (f) => (f.contains || []).some((c) => out.has(c)),
    bonus: (f) => (f.personal ? 0.3 : 0) + (recent.has(f.id) ? 0.2 : 0) + (pantry[f.id] === 'have' || pantry[f.id] === 'low' ? 0.1 : 0) });
  return { items: r.items.map((x) => ({ ...perServing(x.food), servings: x.qty, confidence: x.confidence })), unmatched: r.unmatched, confident: r.confident };
}

// Meals you've confirmed after an AI estimate, by what you typed: the same words next time skip
// the AI (free and instant) and come back the way you saved them. On this device only, newest 150.
const parseKey = (text) => `${norm(text)}|${app.profile()?.diet?.pattern || ''}`;
const parseCache = () => store.local('parseCache') || {};
function cachedParse(text) {
  const hit = parseCache()[parseKey(text)];
  return hit && Date.now() - Date.parse(hit.at) < 180 * 864e5 ? hit : null;
}
function rememberParse(text, list) {
  const all = { ...parseCache(), [parseKey(text)]: { at: new Date().toISOString(), items: list.map(({ name, foodId, serving, servings, base, probiotic, tags, source }) => ({ name, foodId, serving, servings, base, probiotic, tags, source })) } };
  const keep = Object.entries(all).sort((a, b) => b[1].at.localeCompare(a[1].at)).slice(0, 150);
  store.setLocal('parseCache', Object.fromEntries(keep));
}

const perServing = (f) => ({ name: f.name, foodId: f.id, serving: f.serving, base: Object.fromEntries(MACRO_KEYS.map((k) => [k, f[k] || 0])), probiotic: !!f.probiotic, tags: f.tags || [], source: f.personal ? 'personal' : 'library' });
const scaled = (it) => ({ name: it.name, foodId: it.foodId || null, servings: it.servings, serving: it.serving, ...Object.fromEntries(MACRO_KEYS.map((k) => [k, round((it.base[k] || 0) * it.servings, 1)])), probiotic: it.probiotic, tags: it.tags || [], source: it.source, ...(it.confidence ? { confidence: it.confidence } : {}) });

// ---------- quick log entry point ----------
export async function quickLog({ text = '', files = [], date = today(), slot = null, btn = null }) {
  if (!text.trim() && !files.length) return;
  if (ai.hasKey() && !files.length) {
    // Everything matched your foods, or you've logged these exact words before: no AI call.
    const local = parseLocal(text, { partial: false });
    if (local.confident && !local.unmatched.length) return reviewSheet({ date, slot, text, items: local.items, via: 'local' });
    const hit = cachedParse(text);
    if (hit) return reviewSheet({ date, slot, text, items: hit.items, via: 'cache' });
  }
  if (ai.hasKey()) {
    return busy(btn, async () => {
      const images = await Promise.all(files.map((f) => ai.imageToBase64(f)));
      const p = app.profile();
      const r = await ai.parseMeal({ text, images, library: app.libraryList().filter((f) => !f.excluded), diet: p?.diet ? DIET_PATTERNS[p.diet.pattern]?.label : null });
      const lib = app.library();
      const items = r.items.map((i) => {
        const L = i.libraryId && lib[i.libraryId];
        const sv = i.servings > 0 ? i.servings : 1;
        return { name: i.name, foodId: L ? L.id : null, serving: L ? L.serving : i.serving, servings: sv,
          base: Object.fromEntries(MACRO_KEYS.map((k) => [k, L ? L[k] || 0 : (i[k] || 0) / sv])), probiotic: L ? !!L.probiotic : i.probiotic, tags: i.tags || [], source: L ? 'library' : 'ai', confidence: i.confidence };
      });
      return reviewSheet({ date, slot, text, items, note: r.assumptions, question: r.question, costUsd: r.costUsd, files, remember: !files.length && !r.question });
    }, 'Estimating…');
  }
  if (files.length) { toast('Photo logging needs the AI coach: add an API key in Settings. Search instead:'); return searchSheet({ date, slot, query: text }); }
  const { items, unmatched } = parseLocal(text);
  if (!items.length) return searchSheet({ date, slot, query: text });
  return reviewSheet({ date, slot, text, items, unmatched });
}

// ---------- review & save ----------
export function reviewSheet({ date, slot, text = '', items, note = '', question = '', costUsd = null, unmatched = [], files = [], mealId = null, time = null, via = null, remember = false }) {
  let list = items.map((x) => ({ ...x }));
  let saveMine = false;
  const body = () => {
    const tot = itemTotals(list.map(scaled));
    return html`
      ${question ? html`<div class="msg nudge">${icon('info', 18)}<div><b>Quick question:</b> ${question}<div class="row" style="margin-top:8px"><input id="q-answer" placeholder="Answer to re-estimate"><button class="btn sm" data-act="answer" type="button">Update</button></div></div></div>` : ''}
      ${unmatched.length ? html`<div class="msg nudge">${icon('search', 18)}<div>Not found in your library: <b>${unmatched.join(', ')}</b>. ${ai.hasKey() ? '' : 'Add them with search or “New food”, or add an API key for AI estimates.'}</div></div>` : ''}
      <div class="list" style="margin-top:8px">${list.map((it, i) => html`
        <div class="li">
          <div class="grow"><div class="t">${it.name} ${it.confidence && it.confidence !== 'high' ? html`<span class="pill ${it.confidence === 'low' ? 'warning' : ''}">${it.confidence} confidence</span>` : ''}</div>
            <div class="s">${round(it.servings, 2)} × ${it.serving || 'serving'} · <span class="num">${round(it.base.kcal * it.servings)}</span> kcal · ${round(it.base.protein * it.servings)} g protein · ${round(it.base.fiber * it.servings, 1)} g fiber${it.probiotic ? ' · probiotic' : ''}</div></div>
          <div class="row" style="gap:4px">
            <button class="icon-btn" data-act="dec" data-i="${i}" type="button" aria-label="Less">−</button>
            <button class="icon-btn" data-act="inc" data-i="${i}" type="button" aria-label="More">+</button>
            <button class="icon-btn" data-act="rm" data-i="${i}" type="button" aria-label="Remove">${icon('trash', 18)}</button>
          </div>
        </div>`)}</div>
      <button class="btn sm ghost" data-act="add" type="button">${icon('plus', 18)} Add item</button>
      <div class="card flat" style="margin-top:10px"><div class="grid3">
        <div class="stat"><span class="v">${round(tot.kcal)}</span><span class="l">kcal</span></div>
        <div class="stat"><span class="v">${round(tot.protein)}<small> g</small></span><span class="l">protein</span></div>
        <div class="stat"><span class="v">${round(tot.fiber, 1)}<small> g</small></span><span class="l">fiber</span></div></div></div>
      ${note ? html`<p class="small muted" style="margin-top:8px">Assumed: ${note}</p>` : ''}
      ${costUsd != null ? html`<p class="small muted">AI estimate · ${usd(costUsd)}</p>` : via === 'local' ? html`<p class="small muted">Matched to your foods: no AI needed.</p>` : via === 'cache' ? html`<p class="small muted">Same as last time you logged this: no AI needed. Adjust anything that’s different today.</p>` : ''}
      <div class="stack" style="margin-top:12px">
        ${seg('slot', SLOTS, slot || app.guessSlot(time || hhmm()))}
        <div class="grid2"><label class="field">Date<input type="date" id="m-date" value="${date}"></label><label class="field">Time<input type="time" id="m-time" value="${time || (date === today() ? hhmm() : '12:00')}"></label></div>
        ${list.some((x) => x.source === 'ai') ? html`<label class="row small"><input type="checkbox" id="save-mine" ${saveMine ? 'checked' : ''}> Save AI-estimated items to My foods for one-tap logging next time</label>` : ''}
      </div>`;
  };
  const footer = html`${mealId ? html`<button class="btn danger" data-act="delete" type="button">${icon('trash', 18)} Delete</button>` : ''}<button class="btn primary" data-act="save" type="button">${icon('check', 18)} ${mealId ? 'Save changes' : 'Log meal'}</button>`;
  const s = sheet({ title: mealId ? 'Edit meal' : 'Review & log', body: body(), footer,
    onMount: (el) => {
      bindSegs(el, (n, v) => { slot = v; });
      el.onclick = async (e) => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        const i = Number(b.dataset.i);
        const keep = () => { slot = segVal(el, 'slot') || slot; date = $('#m-date', el).value || date; time = $('#m-time', el).value || time; saveMine = $('#save-mine', el)?.checked || false; };
        if (b.dataset.act === 'inc') { keep(); list[i].servings = round(list[i].servings + (list[i].servings < 1 ? 0.25 : 0.5), 2); s.redraw(body(), footer); }
        if (b.dataset.act === 'dec') { keep(); list[i].servings = Math.max(0.25, round(list[i].servings - (list[i].servings <= 1 ? 0.25 : 0.5), 2)); s.redraw(body(), footer); }
        if (b.dataset.act === 'rm') { keep(); list.splice(i, 1); s.redraw(body(), footer); }
        if (b.dataset.act === 'add') { keep(); searchSheet({ date, slot, pick: (f, servings) => { list.push({ ...perServing(f), servings }); s.redraw(body(), footer); } }); }
        if (b.dataset.act === 'answer') {
          const ans = $('#q-answer', el).value.trim(); if (!ans) return;
          s.close(); quickLog({ text: `${text}\n(${question} → ${ans})`, files, date, slot });
        }
        if (b.dataset.act === 'delete') {
          const prev = store.get(mealId); s.close(); await store.remove(mealId);
          toast('Meal deleted', { action: 'Undo', onAction: () => store.put({ ...prev, deleted: undefined }) });
        }
        if (b.dataset.act === 'save') {
          keep();
          if (!list.length) { toast('Nothing to log'); return; }
          const itemsOut = list.map(scaled);
          if (saveMine) for (const it of list.filter((x) => x.source === 'ai')) await saveFood({ name: it.name, serving: `${it.serving}`, ...it.base, probiotic: it.probiotic, tags: it.tags, source: 'ai-estimate' });
          if (mealId) { const prev = store.get(mealId); await store.put({ ...prev, date, time, slot, items: itemsOut, totals: itemTotals(itemsOut) }); toast('Meal updated'); }
          else {
            if (remember || via === 'cache') rememberParse(text, list);
            await app.logMeal({ date, time, slot, items: itemsOut, text, source: costUsd != null || via === 'cache' ? 'ai' : 'manual' }); toast(`Logged ${round(itemTotals(itemsOut).kcal)} kcal · ${round(itemTotals(itemsOut).protein)} g protein`);
          }
          s.close();
        }
      };
    } });
  return s;
}

export function editMeal(meal) {
  const items = (meal.items || []).map((it) => ({ ...it, base: Object.fromEntries(MACRO_KEYS.map((k) => [k, (it[k] || 0) / (it.servings || 1)])), servings: it.servings || 1 }));
  reviewSheet({ date: meal.date, slot: meal.slot, text: meal.text, items, mealId: meal.id, time: meal.time });
}

// ---------- search & pick ----------
export function searchSheet({ date = today(), slot = null, query = '', pick = null }) {
  const recents = app.recentFoods(10);
  const results = (q) => {
    const list = q ? searchFoods(q) : [];
    return html`
      ${!q && recents.length ? html`<h3 style="margin:10px 0 4px">Recent</h3>` : ''}
      <div class="list">${(q ? list : recents.map((r) => app.library()[r.foodId] || null).filter(Boolean)).map((f) => html`
        <div class="li" data-act="pick" data-id="${f.id}" style="cursor:pointer">
          <div class="grow"><div class="t">${f.name} ${f.personal ? html`<span class="pill teal">mine</span>` : ''} ${f.excluded ? html`<span class="pill bad">not in your diet</span>` : ''}</div>
          <div class="s">${f.serving} · ${f.kcal} kcal · ${f.protein} g P · ${f.fiber} g fib${f.probiotic ? ' · probiotic' : ''}</div></div>
          <button class="icon-btn" type="button" aria-label="Add ${f.name}">${icon('plus', 20)}</button></div>`)}</div>
      ${q && !list.length ? html`<div class="empty small"><p>No match for “${q}”.</p></div>` : ''}
      <div class="row wrap" style="margin-top:10px"><button class="btn sm" data-act="new" type="button">${icon('edit', 16)} New food from label</button><button class="btn sm" data-act="scan" type="button">${icon('barcode', 16)} Scan barcode</button>
      ${q && ai.hasKey() ? html`<button class="btn sm" data-act="ai" type="button">${icon('sparkles', 16)} Estimate “${q}” with AI</button>` : ''}</div>`;
  };
  const s = sheet({ title: pick ? 'Add item' : 'Find food', body: html`<input type="search" id="fq" placeholder="Search foods (e.g. paneer, roti, kefir)" value="${query}" autofocus autocomplete="off"><div id="fr">${results(query)}</div>`,
    onMount: (el) => {
      const q = $('#fq', el);
      q.oninput = () => { $('#fr', el).innerHTML = String(results(q.value.trim())); };
      el.onclick = (e) => {
        const b = e.target.closest('[data-act]'); if (!b) return;
        if (b.dataset.act === 'pick') {
          const f = app.library()[b.dataset.id];
          s.close();
          if (pick) pick(f, 1); else reviewSheet({ date, slot, items: [{ ...perServing(f), servings: 1 }] });
        }
        if (b.dataset.act === 'new') { s.close(); foodSheet({ prefill: { name: q.value.trim() }, date, slot }); }
        if (b.dataset.act === 'scan') { s.close(); barcodeSheet({ date, slot }); }
        if (b.dataset.act === 'ai') { s.close(); quickLog({ text: q.value.trim(), date, slot }); }
      };
    } });
}

// ---------- personal foods ----------
export async function saveFood(f) {
  const id = f.foodId || f.id || `my-${norm(f.name).replace(/ /g, '-').slice(0, 40)}`;
  return store.put({ kind: 'food', id: `food-${id}`.replace(/^food-food-/, 'food-'), foodId: id, name: f.name, brand: f.brand || '', serving: f.serving || '1 serving',
    kcal: Number(f.kcal) || 0, protein: Number(f.protein) || 0, carbs: Number(f.carbs) || 0, fat: Number(f.fat) || 0, fiber: Number(f.fiber) || 0,
    probiotic: !!f.probiotic, contains: f.contains || [], tags: f.tags || [], barcode: f.barcode || null, source: f.source || 'label' });
}

const CONTAINS = ['dairy', 'egg', 'meat', 'fish', 'shellfish', 'gluten', 'soy', 'nuts', 'peanut', 'sesame', 'alcohol'];
export function foodSheet({ prefill = {}, date = today(), slot = null, then = null } = {}) {
  const f = prefill;
  const s = sheet({ title: f.foodId ? 'Edit food' : 'New food', body: html`
    <p class="small muted">Copy the numbers from the label once: every future log is exact.${ai.hasKey() ? ' Or snap the label and let Claude read it.' : ''}</p>
    ${ai.hasKey() ? html`<label class="btn block" style="margin-bottom:10px">${icon('camera', 18)} Read nutrition label from photo<input type="file" accept="image/*" capture="environment" id="lbl" hidden></label>` : ''}
    <form id="ff" class="stack">
      <label class="field">Name<input name="name" required value="${f.name || ''}" placeholder="e.g. Kirkland Greek yogurt"></label>
      <div class="grid2"><label class="field">Brand<input name="brand" value="${f.brand || ''}"></label><label class="field">Serving<input name="serving" value="${f.serving || ''}" placeholder="¾ cup (170 g)"></label></div>
      <div class="grid3">${MACRO_KEYS.map((k) => html`<label class="field">${{ kcal: 'Calories', protein: 'Protein g', carbs: 'Carbs g', fat: 'Fat g', fiber: 'Fiber g' }[k]}<input name="${k}" data-t="num" type="number" step="0.1" inputmode="decimal" value="${f[k] ?? ''}"></label>`)}</div>
      <label class="row"><input type="checkbox" name="probiotic" ${f.probiotic ? 'checked' : ''}> Live & active cultures (probiotic)</label>
      <fieldset class="card flat"><legend class="small muted">Contains</legend><div class="chips">${CONTAINS.map((c) => html`<label class="chip"><input type="checkbox" name="contains" data-multi value="${c}" ${(f.contains || []).includes(c) ? 'checked' : ''}> ${c}</label>`)}</div></fieldset>
      ${f.offNote ? html`<p class="small muted">${f.offNote}</p>` : ''}
    </form>`,
  footer: html`<button class="btn" data-act="save" type="button">Save</button><button class="btn primary" data-act="savelog" type="button">Save & log 1 serving</button>`,
  onMount: (el) => {
    const fill = (o) => { const form = $('#ff', el); for (const [k, v] of Object.entries(o)) { const inp = form.elements[k]; if (inp && v != null && inp.type !== 'checkbox') inp.value = v; } if (o.probiotic != null) form.elements.probiotic.checked = !!o.probiotic; };
    const lbl = $('#lbl', el);
    if (lbl) lbl.onchange = async () => {
      const file = lbl.files[0]; if (!file) return;
      await busy(lbl.parentElement, async () => { const r = await ai.readLabel(await ai.imageToBase64(file)); fill(r); toast(`Label read · ${usd(r.costUsd)}`); }, 'Reading…');
    };
    el.onclick = async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const form = $('#ff', el);
      if (!form.reportValidity()) return;
      const d = Object.fromEntries(new FormData(form));
      const rec = { ...f, ...d, contains: [...form.querySelectorAll('input[name=contains]:checked')].map((x) => x.value), probiotic: form.elements.probiotic.checked };
      MACRO_KEYS.forEach((k) => { rec[k] = Number(rec[k]) || 0; });
      const saved = await saveFood(rec);
      s.close();
      toast(`Saved “${saved.name}” to My foods`);
      if (b.dataset.act === 'savelog') reviewSheet({ date, slot, items: [{ ...perServing({ ...saved, id: saved.foodId, personal: true }), servings: 1 }] });
      then?.(saved);
    };
  } });
}

// ---------- barcode → Open Food Facts ----------
const OFF_ALLERGENS = { 'en:milk': 'dairy', 'en:eggs': 'egg', 'en:gluten': 'gluten', 'en:soybeans': 'soy', 'en:nuts': 'nuts', 'en:peanuts': 'peanut', 'en:sesame-seeds': 'sesame', 'en:fish': 'fish', 'en:crustaceans': 'shellfish', 'en:molluscs': 'shellfish' };
export async function lookupBarcode(code) {
  const mine = store.all('food').find((f) => f.barcode === code);
  if (mine) return { ...mine, mine: true };
  const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}?fields=product_name,brands,nutriments,serving_size,serving_quantity,allergens_tags,ingredients_analysis_tags`);
  if (!res.ok) return null;
  const j = await res.json();
  if (j.status !== 1 || !j.product) return null;
  const p = j.product, n = p.nutriments || {};
  const hasServing = n['energy-kcal_serving'] != null;
  const per = (k) => (hasServing ? n[`${k}_serving`] : n[`${k}_100g`] != null && p.serving_quantity ? (n[`${k}_100g`] * p.serving_quantity) / 100 : n[`${k}_100g`]);
  const contains = [...new Set((p.allergens_tags || []).map((a) => OFF_ALLERGENS[a]).filter(Boolean))];
  if ((p.ingredients_analysis_tags || []).includes('en:non-vegetarian')) contains.push('meat');
  return {
    name: p.product_name || 'Unnamed product', brand: (p.brands || '').split(',')[0], barcode: code,
    serving: hasServing || p.serving_quantity ? p.serving_size || `${p.serving_quantity} g` : '100 g',
    kcal: round(per('energy-kcal') || 0), protein: round(per('proteins') || 0, 1), carbs: round(per('carbohydrates') || 0, 1), fat: round(per('fat') || 0, 1), fiber: round(per('fiber') || 0, 1),
    contains, source: 'openfoodfacts', offNote: 'From Open Food Facts (community data). Check it against your label: fiber is often missing.',
  };
}

export async function barcodeSheet({ date = today(), slot = null } = {}) {
  if (!(await askConsent('food'))) return;
  let stopScan = () => {};
  const s = sheet({ title: 'Scan barcode', body: html`
    <div style="position:relative;border-radius:16px;overflow:hidden;background:#000;aspect-ratio:4/3"><video id="bv" playsinline muted style="width:100%;height:100%;object-fit:cover"></video>
      <div style="position:absolute;inset:30% 12%;border:3px solid rgb(255 255 255 / .85);border-radius:12px"></div></div>
    <p class="small muted" id="bs" style="margin-top:8px">Point the camera at the barcode.</p>
    <div class="row"><input id="bc" inputmode="numeric" placeholder="Or type the barcode number"><button class="btn" data-act="go" type="button">Look up</button></div>`,
  onClose: () => stopScan(),
  onMount: async (el) => {
    const status = $('#bs', el);
    const found = async (code) => {
      stopScan();
      status.textContent = `Found ${code}. Looking it up…`;
      try {
        const f = await lookupBarcode(code);
        s.close();
        if (!f) { toast('Not in Open Food Facts: enter it from the label'); foodSheet({ prefill: { barcode: code }, date, slot }); return; }
        if (f.mine) { reviewSheet({ date, slot, items: [{ ...perServing({ ...f, id: f.foodId, personal: true }), servings: 1 }] }); return; }
        foodSheet({ prefill: f, date, slot });
      } catch (e) { status.textContent = `Lookup failed: ${e.message}`; }
    };
    el.onclick = (e) => { if (e.target.closest('[data-act=go]')) { const v = $('#bc', el).value.replace(/\D/g, ''); if (v) found(v); } };
    try { stopScan = await startScanner($('#bv', el), found); }
    catch (e) { status.textContent = `Camera unavailable (${e.message}). Type the number instead.`; }
  } });
}

async function startScanner(video, onCode) {
  let stopped = false;
  if ('BarcodeDetector' in window) {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream; await video.play();
    const det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
    const tick = async () => {
      if (stopped) return;
      try { const r = await det.detect(video); if (r[0]) { onCode(r[0].rawValue); return; } } catch { /* keep trying */ }
      setTimeout(tick, 250);
    };
    tick();
    return () => { stopped = true; stream.getTracks().forEach((t) => t.stop()); };
  }
  await loadScript('https://unpkg.com/@zxing/browser@0.2.1/umd/zxing-browser.min.js', 'sha384-HRtzk9lZgkbSgvUyQrnfC/GxiXZgwaNyD7hC9wcXlsBpDhkS80ISl73juef2FRuf');
  const reader = new window.ZXingBrowser.BrowserMultiFormatReader();
  const controls = await reader.decodeFromVideoDevice(undefined, video, (res) => { if (res && !stopped) { stopped = true; controls.stop(); onCode(res.getText()); } });
  return () => { stopped = true; controls.stop(); };
}

// ---------- quick-log bar (shared by Today and Food) ----------
// A text box that grows with what you type or dictate (long meals stay readable), Enter to log,
// Shift+Enter for a new line.
const canDictate = () => typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window);
export const quickBar = (placeholder = 'What did you eat?') => html`
  <form class="quick" data-quick>
    <textarea name="q" rows="1" data-grow placeholder="${placeholder}" autocomplete="off" enterkeyhint="send" aria-label="Log food"></textarea>
    ${canDictate() ? html`<button class="icon-btn" type="button" data-act="mic" aria-label="Dictate" aria-pressed="false">${icon('mic', 20)}</button>` : ''}
    <label class="icon-btn" aria-label="Photo of meal" style="cursor:pointer">${icon('camera', 20)}<input type="file" accept="image/*" capture="environment" data-photo hidden></label>
    <button class="icon-btn" type="button" data-act="scan" aria-label="Scan barcode">${icon('barcode', 20)}</button>
    <button class="btn primary sm" type="submit" aria-label="Log">${icon('send', 18)}</button>
  </form>
  <div class="mic-live" data-mic-live hidden><i></i><span>Listening… tap the mic to stop</span></div>`;

// Grow a textarea to fit its text, up to max px, then scroll.
export function fitText(ta, max = 200) {
  if (!ta) return;
  // Past one line, the text takes the full width and the buttons move under it.
  const box = ta.closest('.quick');
  if (box && !ta.value) box.classList.remove('grown');
  ta.style.height = 'auto';
  if (box && !box.classList.contains('grown') && ta.scrollHeight > 52) { box.classList.add('grown'); ta.style.height = 'auto'; }
  ta.style.height = `${Math.min(max, ta.scrollHeight + 2)}px`;
  ta.style.overflowY = ta.scrollHeight + 2 > max ? 'auto' : 'hidden';
}

// Voice dictation into a text box: tap to start, tap again (or pause) to stop. What you said is
// added after what's already typed, and the box grows with it. onState(listening) for the UI.
export function attachDictation(btn, ta, { onState = () => {}, max = 200 } = {}) {
  if (!btn || !ta) return;
  let rec = null;
  const set = (on) => { btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); btn.setAttribute('aria-label', on ? 'Stop dictation' : 'Dictate'); onState(on); };
  btn.onclick = async () => {
    if (rec) { rec.stop(); return; }
    if (!(await askConsent('voice'))) return;
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    rec = new R(); rec.lang = i18n.current() === 'es' ? 'es-ES' : navigator.language || 'en-US'; rec.interimResults = true; rec.continuous = true;
    const before = ta.value.trim();
    rec.onresult = (ev) => { const said = [...ev.results].map((x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); ta.value = [before, said].filter(Boolean).join(' '); fitText(ta, max); ta.scrollTop = ta.scrollHeight; };
    rec.onend = () => { rec = null; set(false); ta.focus(); };
    rec.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') toast('Dictation unavailable'); };
    set(true);
    rec.start();
  };
}

export function bindQuickBar(root, getDate = () => today()) {
  const form = root.querySelector('[data-quick]');
  if (!form) return;
  const ta = form.q;
  const live = root.querySelector('[data-mic-live]');
  const reset = () => { ta.value = ''; fitText(ta); };
  ta.addEventListener('input', () => fitText(ta));
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = (e) => { e.preventDefault(); const t = ta.value.trim(); if (!t) { searchSheet({ date: getDate() }); return; } quickLog({ text: t, date: getDate(), btn: form.querySelector('[type=submit]') }).then((ok) => { if (ok !== undefined) reset(); }); };
  form.querySelector('[data-photo]').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; quickLog({ text: ta.value.trim(), files, date: getDate(), btn: form.querySelector('[type=submit]') }).then((ok) => { if (ok !== undefined) reset(); }); };
  form.querySelector('[data-act=scan]').onclick = () => barcodeSheet({ date: getDate() });
  attachDictation(form.querySelector('[data-act=mic]'), ta, { onState: (on) => { form.classList.toggle('listening', on); if (live) live.hidden = !on; } });
}

// Meal list for a day.
export function mealList(meals) {
  if (!meals.length) return html`<div class="empty small"><p>Nothing logged yet.</p></div>`;
  return html`<div class="list">${meals.map((m) => html`
    <div class="li" data-meal="${m.id}" style="cursor:pointer">
      <div class="grow"><div class="t">${(m.items || []).map((i) => i.name).join(', ') || m.text}</div>
      <div class="s">${m.slot} · ${m.time || ''} · ${round(m.totals?.kcal || 0)} kcal · ${round(m.totals?.protein || 0)} g P · ${round(m.totals?.fiber || 0, 1)} g fib${m.source?.startsWith('ai') ? ' · AI estimate' : ''}</div></div>
      ${icon('right', 18, 'muted')}</div>`)}</div>`;
}
export function handleMealClick(e) {
  const m = e.target.closest('[data-meal]');
  if (!m) return false;
  const meal = store.get(m.dataset.meal);
  if (meal) editMeal(meal);
  return true;
}

// A planned or suggested meal. Tap it to see each ingredient and how much of it, scaled to the
// portion the plan picked. x: { templateId | id, title, slot?, scale?, macros, prep?, missing? }.
export function mealIdea(x, { lib = app.library(), pantry = app.pantryStatusMap(), extra = '' } = {}) {
  const id = x.templateId || x.id;
  const parts = ingredients(MEAL_BY_ID[id], x.scale || 1, lib);
  const mc = x.macros || {};
  const facts = [x.slot, `${round(mc.kcal)} kcal`, `${round(mc.protein)} g P`, `${round(mc.fiber, 1)} g fib`, mc.probiotic ? 'probiotic' : '', x.prep ? `${x.prep} min` : ''].filter(Boolean).join(' · ');
  const stock = { have: ['have', 'In stock'], low: ['low', 'Running low'], out: ['out', 'Out'] };
  return html`<details class="idea">
    <summary class="li"><span class="chev" aria-hidden="true">${icon('right', 16)}</span><div class="grow"><div class="t">${x.title}</div><div class="s">${facts}</div>${x.missing?.length ? html`<div class="s" style="color:var(--warn)">${x.missingLabel || 'Out of'}: ${x.missing.join(', ')}</div>` : ''}</div>
      <button class="btn sm" data-act="log-tpl" data-tpl="${id}" data-slot="${x.slot || x.slots?.[0] || 'snack'}" data-scale="${x.scale || 1}" type="button">Log</button></summary>
    ${parts.length ? html`<ul class="ingr" aria-label="Ingredients for ${x.title}">${parts.map((i) => { const st = stock[pantry[i.id]]; return html`<li><span class="q num">${i.amount}</span><span class="grow">${i.name}${i.mine ? html` <span class="small muted">(yours)</span>` : ''}${st ? html` <span class="dot-${st[0]}" title="${st[1]}" aria-label="${st[1]}"></span>` : ''}</span><span class="small muted num">${i.kcal} kcal · ${round(i.protein)} g P</span></li>`; })}</ul>
      <p class="small muted" style="margin:0 0 10px 28px">${x.scale && x.scale !== 1 ? `Amounts are for the ${x.scale}× portion. ` : ''}Weigh once with a kitchen scale and you’ll eyeball it after.</p>` : ''}
    ${MEAL_BY_ID[id]?.steps?.length ? html`<div class="steps"><b class="small">How to make it</b><ol class="small">${MEAL_BY_ID[id].steps.map((t) => html`<li>${t}</li>`)}</ol></div>` : ''}
    ${extra}
  </details>`;
}

// Log a planned meal template.
export async function logTemplate(date, meal, lib = app.library()) {
  const tpl = MEAL_BY_ID[meal.templateId];
  if (!tpl) return;
  const items = tpl.items.map(([id, q]) => { const f = lib[id]; return f ? { ...perServing(f), servings: q * (meal.scale || 1) } : null; }).filter(Boolean);
  reviewSheet({ date, slot: meal.slot, text: tpl.title, items });
}

export async function deleteFood(f) {
  if (await confirmSheet(`Remove “${f.name}” from My foods? Logged meals keep their numbers.`, { ok: 'Remove', danger: true })) await store.remove(`food-${f.foodId || f.id}`.replace(/^food-food-/, 'food-'));
}
export { SLOTS, perServing, raw };
