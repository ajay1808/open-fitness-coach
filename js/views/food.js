// Food: day totals vs targets, logging, the suggested meal plan, medication timing notes.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, fmtDate, relDay } from '../lib/dates.js';
import { scoreDay } from '../engine/nutrition.js';
import { dayTotals } from '../engine/nutrition.js';
import { DIET_MODES } from '../engine/events.js';
import { medicationNotes } from '../data/medications.js';
import { html, icon, meter, msgList, round, sheet, toast, busy } from '../ui.js';
import { quickBar, bindQuickBar, mealList, handleMealClick, searchSheet, foodSheet, barcodeSheet, logTemplate, deleteFood, SLOTS } from '../flows/food.js';

export const title = 'Food';

export function render(params) {
  const d = params.date || today();
  const p = app.profile() || {};
  const meals = app.mealsFor(d);
  const t = app.targetsFor(d);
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
      <span class="spacer grow"></span><span class="small muted">Carbs ${round(tot.carbs)} g · Fat ${round(tot.fat)} g</span></div>
    ${t.carbsNote ? html`<div class="msg info">${icon('zap', 18)}<div>${t.carbsNote}</div></div>` : ''}
  </div>
  ${msgs.length && meals.length ? html`<div style="margin-top:10px">${msgList(msgs)}</div>` : ''}

  <div class="section"><h2>Log</h2></div>
  ${quickBar()}
  <div class="row wrap" style="margin-top:8px"><button class="btn sm" data-act="search" type="button">${icon('search', 16)} Search foods</button><button class="btn sm" data-act="new" type="button">${icon('edit', 16)} From a label</button><button class="btn sm" data-act="mine" type="button">My foods (${store.all('food').length})</button></div>
  <p class="small muted" style="margin-top:6px">Most exact → least: barcode or label (exact) · your saved foods · library · AI estimate for restaurant meals. A $20 kitchen scale makes home portions exact.</p>

  <div class="section"><h2>Eaten</h2><span class="spacer"></span><span class="num">${round(tot.kcal)} kcal</span></div>
  ${bySlot.length ? bySlot.map(([l, ms]) => html`<div class="card" style="margin-bottom:8px"><b class="small muted">${l.toUpperCase()}</b>${mealList(ms)}</div>`) : html`<div class="card">${mealList([])}</div>`}

  ${meds.length ? html`<div class="card" style="margin-top:12px"><b>${icon('clock', 16)} Medication & food timing</b>${meds.map((x) => html`<p class="small" style="margin:8px 0 0"><b>${x.med.name}:</b> ${x.food.join(' · ')}</p>`)}<p class="small muted" style="margin-top:6px">General reminders, not medical advice. Confirm timing with your pharmacist.</p></div>` : ''}

  <div class="section"><h2>Suggested plan</h2><span class="spacer"></span>
    ${event ? '' : html`<button class="btn ghost sm" data-act="shuffle" type="button">${icon('refresh', 16)} Shuffle</button>`}<a class="btn ghost sm" href="#/shop">${icon('cart', 16)} Shopping</a></div>
  ${event ? html`<div class="card"><b>${event.title}: ${event.dietMode} mode</b><ul class="small" style="padding-left:18px">${(DIET_MODES[event.dietMode] || ['Eat normally, protein at every meal']).map((x) => html`<li>${x}</li>`)}</ul></div>`
    : mp.meals?.length ? html`<div class="card"><div class="list">${mp.meals.map((x) => html`<div class="li"><div class="grow"><div class="t">${x.title}</div><div class="s">${x.slot} · ${round(x.macros.kcal)} kcal · ${round(x.macros.protein)} g P · ${round(x.macros.fiber, 1)} g fib${x.macros.probiotic ? ' · probiotic' : ''}${x.prep ? ` · ${x.prep} min` : ''}</div></div><button class="btn sm" data-act="log-tpl" data-tpl="${x.templateId}" data-slot="${x.slot}" data-scale="${x.scale || 1}" type="button">Log</button></div>`)}</div>
      ${mp.totals ? html`<p class="small muted" style="margin-top:8px">Plan total: ${round(mp.totals.kcal)} kcal · ${round(mp.totals.protein)} g protein · ${round(mp.totals.fiber)} g fiber · ${round(mp.totals.probiotic, 1)} probiotic. ${mp.generated ? 'Built from your diet, cuisines and pantry.' : 'Saved plan.'}</p>` : ''}
      ${mp.generated ? html`<button class="btn sm" data-act="keep" type="button">${icon('lock', 16)} Keep this plan</button>` : ''}</div>`
      : html`<div class="card small muted">No meal templates fit your diet settings yet: check Settings → Food.</div>`}`;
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
