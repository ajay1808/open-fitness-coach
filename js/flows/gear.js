// Shoes (Settings → Shoes) and injury-risk cards (Today, Progress).
import * as store from '../store.js';
import * as app from '../app.js';
import { today } from '../lib/dates.js';
import { SHOE_LIMIT_KM } from '../engine/risk.js';
import { html, icon, toast, U, $, formData, confirmSheet, round } from '../ui.js';

const TONE = { ok: 'var(--good)', soon: 'var(--warn)', over: 'var(--bad)' };

export function shoesPanel() {
  const list = app.shoeStatusFor();
  const live = list.filter((x) => !x.shoe.retiredOn), old = list.filter((x) => x.shoe.retiredOn);
  const def = live.find((x) => x.shoe.isDefault) || live[0];
  const row = (x) => html`<div class="card flat" style="margin-bottom:8px" data-shoe="${x.shoe.id}">
    <div class="row"><b class="grow">${x.shoe.name}</b>${x.shoe.id === def?.shoe.id && !x.shoe.retiredOn ? html`<span class="pill teal">Default</span>` : ''}${x.shoe.retiredOn ? html`<span class="pill">Retired</span>` : ''}</div>
    <div class="row" style="gap:8px;margin-top:6px"><span class="num">${U.d(x.km, 0)}</span><span class="small muted grow">of about ${U.d(x.limit, 0)} · ${x.runs} run${x.runs === 1 ? '' : 's'} logged</span></div>
    <div class="rp" style="grid-template-columns:1fr;margin-top:6px"><div class="bar"><i style="width:${Math.min(100, Math.round(x.pct * 100))}%;background:${TONE[x.level]}"></i></div></div>
    ${x.text && !x.shoe.retiredOn ? html`<p class="small" style="margin:6px 0 0;color:var(--warn)">${x.text}</p>` : ''}
    <div class="row wrap" style="margin-top:8px;gap:6px">
      ${!x.shoe.retiredOn && x.shoe.id !== def?.shoe.id ? html`<button class="btn sm" data-act="shoe-default" type="button">Make default</button>` : ''}
      <button class="btn sm ghost" data-act="shoe-retire" type="button">${x.shoe.retiredOn ? 'Back in use' : 'Retire'}</button>
      <button class="btn sm ghost" data-act="shoe-del" type="button">${icon('trash', 14)} Delete</button></div></div>`;
  return html`<p class="small muted" style="margin:0 0 10px">Runs count toward your default pair unless you pick another when you log. Many runners replace shoes at 500–800 km (300–500 mi); go by feel too.</p>
    ${live.length ? live.map(row) : html`<div class="card flat small muted" style="margin-bottom:8px">No shoes yet. Add the pair you run in to track their mileage.</div>`}
    <form class="card stack" id="shoe-add"><b>Add a pair</b>
      <label class="field">Name<input name="name" required maxlength="60" placeholder="e.g. Blue daily trainers"></label>
      <div class="grid2"><label class="field">Already on them (${U.dUnit()})<input name="startKm" type="number" inputmode="decimal" min="0" value="0"></label>
      <label class="field">Replace around (${U.dUnit()})<input name="limitKm" type="number" inputmode="decimal" min="100" value="${round(U.dOut(SHOE_LIMIT_KM), 0)}"></label></div>
      <label class="row" style="gap:8px"><input type="checkbox" name="isDefault" ${live.length ? '' : 'checked'}><span class="small">Use for my runs from now on (default)</span></label>
      <button class="btn primary" type="submit">${icon('plus', 16)} Add shoes</button></form>
    ${old.length ? html`<details style="margin-top:10px"><summary class="small muted">Retired (${old.length})</summary>${old.map(row)}</details>` : ''}`;
}

export async function shoesSubmit(e) {
  if (e.target.id !== 'shoe-add') return false;
  e.preventDefault();
  const d = formData(e.target);
  await app.saveShoe({ name: String(d.name).trim(), startKm: round(U.dIn(d.startKm) || 0, 1), limitKm: round(U.dIn(d.limitKm) || SHOE_LIMIT_KM, 0), isDefault: !!d.isDefault || !app.shoes().some((s) => !s.retiredOn) });
  toast('Shoes added');
  return true;
}

export async function shoesClick(e) {
  const b = e.target.closest('[data-act^=shoe-]');
  if (!b) return false;
  const s = store.get(b.closest('[data-shoe]')?.dataset.shoe);
  if (!s) return true;
  if (b.dataset.act === 'shoe-default') { await app.saveShoe({ ...s, isDefault: true }); toast(`${s.name}: your default pair now`); }
  if (b.dataset.act === 'shoe-retire') { await app.saveShoe({ ...s, retiredOn: s.retiredOn ? null : today(), isDefault: s.retiredOn ? s.isDefault : false }); toast(s.retiredOn ? 'Back in use' : 'Retired. Their runs stay counted.'); }
  if (b.dataset.act === 'shoe-del' && (await confirmSheet(`Delete ${s.name}? Runs logged with them stay, without a shoe.`, { ok: 'Delete', danger: true }))) { await app.pinShoes(); await store.remove(s.id); toast('Deleted'); }
  return true;
}

// For the workout log sheet: which pair, when there's a choice.
export function shoeField() {
  const live = app.shoes().filter((s) => !s.retiredOn);
  if (live.length < 2) return '';
  const def = live.find((s) => s.isDefault) || live[0];
  return html`<label class="field">Shoes<select name="shoeId">${live.map((s) => html`<option value="${s.id}" ${s.id === def.id ? 'selected' : ''}>${s.name}</option>`)}</select></label>`;
}

// ---- injury-risk cards ----
export function riskCard(x, { compact = false } = {}) {
  return html`<div class="card ${x.level === 'warning' ? 'nudge' : 'flat'}" style="margin-top:${compact ? 12 : 0}px;margin-bottom:${compact ? 0 : 8}px" data-risk="${x.id}">
    <div class="row" style="align-items:flex-start;gap:10px">${icon(x.id.startsWith('shoe') ? 'shoe' : 'alert', 20)}<div class="grow"><b>${x.title}</b>
      <p class="small" style="margin:4px 0 0">${x.why}</p><p class="small" style="margin:4px 0 0"><b>What to do:</b> ${x.action}</p>
      <button class="btn sm ghost" data-act="risk-off" data-id="${x.id}" type="button" style="margin-top:6px">Got it, hide for a week</button></div></div></div>`;
}
export async function riskClick(e) {
  const b = e.target.closest('[data-act=risk-off]');
  if (!b) return false;
  await app.snoozeRisk(b.dataset.id);
  toast('Hidden for a week');
  return true;
}
export { $ };
