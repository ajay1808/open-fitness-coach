// Food: day totals vs targets, logging, the suggested meal plan, medication timing notes.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, fmtDate, relDay } from '../lib/dates.js';
import { scoreDay } from '../engine/nutrition.js';
import { dayTotals } from '../engine/nutrition.js';
import { DIET_MODES } from '../engine/events.js';
import { medicationNotes } from '../data/medications.js';
import { html, icon, meter, msgList, round, sheet, toast, busy } from '../ui.js';
import { pantryMatches, mealMacros } from '../engine/mealplan.js';
import { nutrientsToWatch } from '../engine/targets.js';
import { MEAL_BY_ID } from '../data/meals.js';
import * as ai from '../ai.js';
import { quickBar, bindQuickBar, mealList, handleMealClick, searchSheet, foodSheet, barcodeSheet, logTemplate, mealIdea, deleteFood, SLOTS } from '../flows/food.js';

export const title = 'Food';

export function render(params) {
  const d = params.date || today();
  const p = app.profile() || {};
  const meals = app.mealsFor(d);
  const t = app.targetsFor(d);
  const watch = nutrientsToWatch(app.profile()?.diet);
  const tot = dayTotals(meals);
  const m = app.metricFor(d) || {};
  const sc = scoreDay(tot, t, { partial: d === today(), waterL: m.waterL ?? 0 });
  const mp = app.mealPlanFor(d);
  const event = app.planFor(d).find((s) => s.type === 'event');
  const meds = medicationNotes(p.medications || [], d).filter((x) => x.food.length);
  const bySlot = SLOTS.map(([k, l]) => [l, meals.filter((x) => x.slot === k)]).filter(([, ms]) => ms.length);
  const msgs = sc.checks.filter((c) => !c.ok).map((c) => ({ tone: c.status === 'serious' && (d !== today() || c.key === 'kcal') ? 'warning' : 'nudge', text: c.msg })); // mid-day shortfalls are nudges, not alarms

  return html`
  <div class="row" style="margin:6px 0 4px">
    <a class="icon-btn" href="#/food?date=${addDays(d, -1)}" aria-label="Previous day">${icon('left')}</a>
    <div class="grow" style="text-align:center"><h1 style="font-size:30px">${relDay(d)}</h1><div class="small muted">${fmtDate(d, 'full')} · ${t.dayType} day</div></div>
    <a class="icon-btn" href="#/food?date=${addDays(d, 1)}" aria-label="Next day" ${d >= addDays(today(), 7) ? 'aria-disabled="true" style="visibility:hidden"' : ''}>${icon('right')}</a>
  </div>

  <div class="card stack">
    ${meter({ label: 'Protein', value: tot.protein, lo: t.protein[0], hi: t.protein[1], unit: ' g' })}
    ${meter({ label: 'Fiber', value: tot.fiber, lo: t.fiber[0], unit: ' g', max: t.fiber[1] * 1.2 })}
    ${meter({ label: 'Calories', value: tot.kcal, lo: t.kcal[0], hi: t.kcal[1], unit: '' })}
    ${t.probiotic > 0 ? meter({ label: 'Probiotic servings', value: tot.probiotic, lo: t.probiotic, unit: '', max: Math.max(4, tot.probiotic) }) : ''}
    ${meter({ label: 'Water', value: m.waterL || 0, lo: t.waterL, unit: ' L', max: t.waterL * 1.3 })}
    <div class="row wrap"><button class="btn sm" data-water="0.25" type="button">${icon('drop', 16)} +250 ml</button><button class="btn sm" data-water="0.5" type="button">+500 ml</button><button class="btn ghost sm" data-water="-0.25" type="button">−250 ml</button>
      </div>
    <div class="macro-mini small"><span>Carbs <b>${round(tot.carbs)}</b>${t.carbs ? html` / ${t.carbs[0]}–${t.carbs[1]} g` : ' g'}</span><span>Fat <b>${round(tot.fat)}</b>${t.fat ? html` / ${t.fat[0]}–${t.fat[1]} g` : ' g'}</span>${t.proteinPerMeal ? html`<span>Protein a meal <b>~${t.proteinPerMeal} g</b></span>` : ''}</div>
    ${t.carbsNote ? html`<div class="msg info">${icon('zap', 18)}<div>${t.carbsNote}</div></div>` : ''}
  </div>
  ${watch.length ? html`<details class="gmore card" style="margin-top:10px"><summary>Nutrients to watch on your diet</summary><ul class="small watch">${watch.map((x) => html`<li><b>${x.name}:</b> ${x.how}</li>`)}</ul><p class="small muted" style="margin:6px 0 0">Food first. Ask your doctor or a dietitian before supplements; a yearly blood test (B12, ferritin, vitamin D) shows what you actually need.</p></details>` : ''}
  ${msgs.length && meals.length ? html`<div style="margin-top:10px">${msgList(msgs)}</div>` : ''}

  <div class="section"><h2>Log</h2></div>
  ${quickBar()}
  <div class="row wrap" style="margin-top:8px"><button class="btn sm" data-act="search" type="button">${icon('search', 16)} Search foods</button><button class="btn sm" data-act="new" type="button">${icon('edit', 16)} From a label</button><button class="btn sm" data-act="mine" type="button">My foods (${store.all('food').length})</button></div>
  <p class="small muted" style="margin-top:6px">Most exact → least: barcode or label (exact) · your saved foods · library · AI estimate for restaurant meals. A $20 kitchen scale makes home portions exact.</p>

  <div class="section"><h2>Eaten</h2><span class="spacer"></span><span class="num">${round(tot.kcal)} kcal</span></div>
  ${bySlot.length ? bySlot.map(([l, ms]) => html`<div class="card" style="margin-bottom:8px"><b class="small muted">${l.toUpperCase()}</b>${mealList(ms)}</div>`) : html`<div class="card">${mealList([])}</div>`}

  ${meds.length ? html`<div class="card" style="margin-top:12px"><b>${icon('clock', 16)} Medication & food timing</b>${meds.map((x) => html`<p class="small" style="margin:8px 0 0"><b>${x.med.name}:</b> ${x.food.join(' · ')}</p>`)}<p class="small muted" style="margin-top:6px">General reminders, not medical advice. Confirm timing with your pharmacist.</p></div>` : ''}

  <div class="section wrap"><h2>Meal plan</h2><span class="spacer"></span>
    ${event ? '' : html`<button class="btn ghost sm" data-act="shuffle" type="button">${icon('refresh', 16)} Shuffle</button>`}<a class="btn ghost sm" href="#/shop">${icon('cart', 16)} Shopping</a></div>
  ${event ? html`<div class="card"><b>${event.title}: ${event.dietMode} mode</b><ul class="small" style="padding-left:18px">${(DIET_MODES[event.dietMode] || ['Eat normally, protein at every meal']).map((x) => html`<li>${x}</li>`)}</ul></div>`
    : mp.meals?.length ? html`<div class="card"><p class="small muted" style="margin:0 0 2px">Tap a meal for its ingredients and amounts.</p><div class="list">${mp.meals.map((x) => mealIdea(x))}</div>
      ${mp.totals ? html`<p class="small muted" style="margin-top:8px">Plan total: ${round(mp.totals.kcal)} kcal · ${round(mp.totals.protein)} g protein · ${round(mp.totals.fiber)} g fiber · ${round(mp.totals.probiotic, 1)} probiotic. ${mp.generated ? 'Built from your diet, cuisines and pantry.' : 'Saved plan.'}</p>` : ''}
      ${mp.generated ? html`<button class="btn sm" data-act="keep" type="button">${icon('lock', 16)} Keep this plan</button>` : ''}</div>`
      : html`<div class="card small muted">No meal templates fit your diet settings yet: check Settings → Food.</div>`}

  ${pantrySection(p)}`;
}

// Cook from your pantry: meals you can make now (or with one or two things), with steps.
function pantrySection(p) {
  const lib = app.library(), pantry = app.pantryStatusMap();
  const stocked = Object.values(pantry).filter((v) => v === 'have' || v === 'low').length;
  const head = html`<div class="section"><h2>Cook from your pantry</h2></div>`;
  if (stocked < 3) return html`${head}<div class="card small muted">Mark what’s in your kitchen in <a href="#/shop">Shopping → Pantry</a> and the meals you can make right now show up here, with steps.</div>`;
  const list = pantryMatches({ diet: p.diet, pantry, foods: lib, limit: 6 });
  const name = (id) => lib[id]?.name || id;
  return html`${head}
  <div class="card">${list.length ? html`<p class="small muted" style="margin:0 0 2px">Ready now, or with one or two things to buy. Tap for amounts and steps.</p>
    <div class="list">${list.map((x) => mealIdea({ templateId: x.meal.id, title: x.meal.title, slot: x.meal.slots[0], macros: x.macros, prep: x.meal.prep, missing: x.missing.map(name), missingLabel: 'To buy' }, { lib, pantry,
      extra: html`<div class="row wrap" style="margin:0 0 12px 28px;gap:6px">${x.missing.length ? html`<span class="grow"></span>` : html`<span class="small grow" style="color:var(--good)">${icon('check', 14)} You have everything</span>`}
        <button class="btn sm" data-act="plan-tpl" data-tpl="${x.meal.id}" data-slot="${x.meal.slots[0]}" type="button">${icon('calendar', 14)} Plan for tomorrow</button></div>` }))}</div>
    <p class="small muted" style="margin-top:8px">Planning a meal puts anything missing on your shopping list.</p>`
    : html`<p class="small muted" style="margin:0">Nothing in the library fits what you have yet. Add a few staples to the pantry, or ask the coach.</p>`}
    ${ai.hasKey() ? html`<button class="btn sm teal" data-act="pantry-ai" type="button" style="margin-top:8px">${icon('sparkles', 16)} Ask the coach for a recipe from my pantry</button>` : ''}</div>`;
}

// Put a template into tomorrow's meal plan, in its slot.
async function planTomorrow(templateId, slot) {
  const d = addDays(today(), 1);
  const tpl = MEAL_BY_ID[templateId];
  const mp = app.mealPlanFor(d);
  const entry = { slot, templateId, title: tpl.title, macros: mealMacros(tpl, app.library()), prep: tpl.prep };
  const meals = [...(mp.meals || [])];
  const i = meals.findIndex((m) => m.slot === slot);
  if (i >= 0) meals[i] = entry; else meals.push(entry);
  const totals = meals.reduce((a, m) => { for (const k of ['kcal', 'protein', 'carbs', 'fat', 'fiber', 'probiotic']) a[k] = round((a[k] || 0) + (m.macros?.[k] || 0), 1); return a; }, {});
  await app.saveMealPlan({ ...mp, meals, totals, generated: false });
  toast(`Planned for tomorrow’s ${slot}`);
}

function myFoodsSheet() {
  const foods = store.all('food').sort((a, b) => a.name.localeCompare(b.name));
  sheet({ title: 'My foods', body: foods.length ? html`<div class="list">${foods.map((f) => html`<div class="li"><div class="grow"><div class="t">${f.name}${f.brand ? html` <span class="small muted">${f.brand}</span>` : ''}</div><div class="s">${f.serving} · ${f.kcal} kcal · ${f.protein} g P · ${f.fiber} g fib${f.probiotic ? ' · probiotic' : ''}${f.barcode ? ' · barcode' : ''}</div></div>
      <button class="icon-btn" data-edit="${f.id}" type="button" aria-label="Edit">${icon('edit', 18)}</button><button class="icon-btn" data-del="${f.id}" type="button" aria-label="Delete">${icon('trash', 18)}</button></div>`)}</div>`
    : html`<div class="empty small"><p>Foods you save from labels, barcodes or AI estimates appear here and log with exact numbers.</p></div>`,
  onMount: (el, api) => { el.onclick = (e) => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) { api.close(); foodSheet({ prefill: store.get(ed.dataset.edit) }); }
    if (del) { api.close(); deleteFood(store.get(del.dataset.del)); }
  }; } });
}

export function bind(root, params) {
  const d = params.date || today();
  bindQuickBar(root, () => d);
  root.onclick = async (e) => {
    if (handleMealClick(e)) return;
    const w = e.target.closest('[data-water]');
    if (w) { const m = app.metricFor(d) || {}; await app.saveMetric(d, { waterL: Math.max(0, round((m.waterL || 0) + Number(w.dataset.water), 2)) }); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'search') searchSheet({ date: d });
    if (a === 'new') foodSheet({ date: d });
    if (a === 'mine') myFoodsSheet();
    if (a === 'scan') barcodeSheet({ date: d });
    if (a === 'log-tpl') logTemplate(d, { templateId: b.dataset.tpl, slot: b.dataset.slot, scale: Number(b.dataset.scale) || 1 });
    if (a === 'plan-tpl') await planTomorrow(b.dataset.tpl, b.dataset.slot);
    if (a === 'pantry-ai') { sessionStorage.setItem('ofc.coachDraft', 'What can I cook right now from my pantry? Check what I have, fit it to my diet and what I still need to eat today, and give me the steps.'); location.hash = '#/coach'; }
    if (a === 'shuffle') {
      const prev = app.mealPlanFor(d);
      const mp = app.mealPlanFor(d, { refresh: true });
      // force variety: avoid what was just shown
      const { planDay } = await import('../engine/mealplan.js');
      const p = app.profile();
      const r = planDay({ targets: app.targetsFor(d), diet: p?.diet, pantry: app.pantryStatusMap(), recent: (prev.meals || []).map((x) => x.templateId), foods: app.library(), slots: p?.diet?.slots || undefined });
      await app.saveMealPlan({ ...mp, meals: r?.meals || mp.meals, totals: r?.totals || mp.totals, generated: false });
      toast('New plan saved');
    }
    if (a === 'keep') { await app.saveMealPlan({ ...app.mealPlanFor(d), generated: false }); toast('Plan saved: it’s on your shopping list now'); }
  };
}
export { busy };
