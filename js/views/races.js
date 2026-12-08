// Races: your goal races, a researched regional race list with registration and qualification
// details, time standards, and an AI race finder (web search) for anywhere else.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today, fmtDate, diffDays, relDay, fmtDuration, LOCALE } from '../lib/dates.js';
import { RACE_PACKS } from '../data/races.js';
import { predictTime } from '../engine/paces.js';
import { html, icon, U, sheet, toast, busy, $, formData, confirmSheet, usd, round } from '../ui.js';
import { safeUrl } from '../lib/html.js';
import { racePlanSheet } from '../flows/raceplan.js';

export const title = 'Races';
const ENTRY = { open: ['good', 'Open'], lottery: ['warning', 'Lottery'], 'sold-out': ['bad', 'Sold out'], 'charity-only': ['bad', 'Charity / tour only'], closed: ['bad', 'Closed'], tba: ['', 'Opens later'] };
const STATUS = [['considering', 'Considering'], ['registered', 'Registered'], ['done', 'Done'], ['skipped', 'Skipped']];
const distName = (km) => (Math.abs(km - 42.2) < 0.3 ? 'Marathon' : Math.abs(km - 21.1) < 0.3 ? 'Half' : `${U.d(km)}`);

let found = null; // AI finder results for this session

async function saveRace(r, { quiet = false } = {}) {
  if (r.priority === 'A') {
    for (const o of app.races().filter((x) => x.priority === 'A' && x.id !== r.id && x.date >= today() && x.status !== 'skipped')) await store.put({ ...o, priority: 'B' });
  }
  await store.put({ kind: 'race', status: 'considering', ...r });
  await app.regeneratePlan({ reason: `race: ${r.name}` });
  if (!quiet) toast(`${r.name} saved as ${r.priority} race. Plan rebuilt.`);
}

function raceCard(r, pack) {
  const [cls, label] = ENTRY[r.entry] || ENTRY.tba;
  const url = safeUrl(r.url);
  return html`<div class="card" style="margin-bottom:8px">
    <div class="row" style="align-items:flex-start"><div class="grow"><div class="small muted">${fmtDate(r.date, 'full')}${r.status === 'tba' ? ' (estimated)' : ''} · ${r.city || ''}</div><h3>${r.name}</h3></div><span class="pill ${cls}">${label}</span></div>
    <div class="chips" style="margin:8px 0">${(r.distances || []).map((km) => html`<span class="pill ember">${distName(km)}</span>`)}${r.confidence === 'aggregator' ? html`<span class="pill warning">Confirm on official site</span>` : ''}</div>
    ${r.registration ? html`<p class="small"><b>Registration:</b> ${r.registration}</p>` : ''}
    ${r.qualification ? html`<p class="small"><b>Qualification:</b> ${r.qualification}</p>` : ''}
    ${r.notes ? html`<p class="small muted">${r.notes}</p>` : ''}
    <div class="row wrap">${url ? html`<a class="btn sm" href="${url}" target="_blank" rel="noopener noreferrer">${icon('external', 16)} Official page</a>` : ''}
      <button class="btn primary sm" data-add="${pack ? r.id : ''}" data-found="${pack ? '' : r._i}" type="button">${icon('plus', 16)} Add to my races</button></div></div>`;
}

export function render() {
  const mine = app.races();
  const h = app.history();
  const packId = app.profile()?.racePack;
  const pack = RACE_PACKS[packId];
  const upcoming = (pack?.races || []).filter((r) => r.date >= today());
  const months = [...new Set(upcoming.map((r) => r.date.slice(0, 7)))];

  return html`
  <div class="row" style="margin:8px 0 10px"><a class="icon-btn" href="#/train" aria-label="Back to Train">${icon('left')}</a><h1 class="grow">Races</h1><button class="btn sm" data-act="manual" type="button">${icon('plus', 16)} Add</button></div>

  <div class="section"><h2>Your races</h2></div>
  ${mine.length ? mine.map((r) => {
    const pred = h.vdot ? predictTime(h.vdot, r.distanceKm * 1000) : null;
    const past = r.date < today();
    return html`<div class="card" style="margin-bottom:8px">
      <div class="row"><span class="num" style="font-size:30px;width:34px;color:${r.priority === 'A' ? 'var(--ember)' : 'var(--muted)'}">${r.priority || 'C'}</span>
        <div class="grow"><b>${r.name}</b><div class="small muted">${fmtDate(r.date, 'full')} · ${distName(r.distanceKm)}${past ? '' : ` · ${diffDays(today(), r.date)} days`}${pred && !past ? html` · projected ${fmtDuration(pred)}` : ''}</div></div>
        <button class="icon-btn" data-edit="${r.id}" type="button" aria-label="Edit ${r.name}">${icon('edit', 18)}</button></div>
      <div class="row wrap" style="margin-top:8px;gap:6px">${STATUS.map(([k, l]) => html`<button class="chip ${r.status === k ? 'on' : ''}" data-status="${k}" data-id="${r.id}" type="button">${l}</button>`)}</div>
      ${past || r.status === 'skipped' ? '' : html`<button class="btn sm teal" data-plan="${r.id}" type="button" style="margin-top:10px">${icon('flag', 16)} Race plan: pacing & fueling</button>`}
    </div>`;
  }) : html`<div class="card flat small muted">No races yet. Add one below: an A race is the goal the whole plan builds toward; B races are tune-ups run as hard workouts.</div>`}

  <div class="section"><h2>Find races near you</h2></div>
  ${ai.hasKey() ? html`<form class="card stack" id="finder"><div class="grid2"><label class="field">Where<input name="location" value="${app.profile()?.location?.name?.split(',').slice(0, 2).join(',') || ''}" required></label><label class="field">When<input name="window" placeholder="Feb–Apr 2027" required></label></div>
    <label class="field">Distances<input name="distances" value="half marathon, marathon, 10K"></label>
    <button class="btn teal" type="submit">${icon('search', 18)} Search the web with Claude</button><span class="small muted">Uses web search: usually $0.05–0.20 per search.</span></form>` : html`<p class="small muted">Add an API key in Settings to search for races anywhere with Claude + web search.</p>`}
  ${found ? html`<div style="margin-top:10px">${found.length ? found.map((r, i) => raceCard({ ...r, _i: i }, null)) : html`<div class="card flat small muted">No races found.</div>`}</div>` : ''}

  ${pack ? html`<div class="section"><h2>${pack.label}</h2><span class="small muted">researched ${fmtDate(pack.researched, 'md')}</span></div>
  ${months.map((m) => html`<div class="small muted" style="font-weight:700;margin:14px 2px 6px">${new Date(`${m}-01T00:00`).toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' }).toUpperCase()}</div>${upcoming.filter((r) => r.date.startsWith(m)).map((r) => raceCard(r, pack))}`)}
  <div class="section"><h2>Qualifying standards</h2></div>
  <div class="card">${(pack.qualifiers || []).map((q) => html`<div class="li"><div class="grow"><div class="t">${q.race}</div><div class="s">${q.standard}${q.window ? ` · ${q.window}` : ''}</div>${q.note ? html`<div class="s">${q.note}</div>` : ''}</div>${safeUrl(q.url) ? html`<a class="icon-btn" href="${safeUrl(q.url)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${q.race} rules">${icon('external', 18)}</a>` : ''}</div>`)}
  <p class="small muted" style="margin-top:8px">Dates and entry rules change: always confirm on the official page before you register or book travel.</p></div>` : ''}`;
}

function addSheet(src) {
  const opts = src.distances?.length ? src.distances : [src.distanceKm || 21.1];
  sheet({ title: src.id && store.get(src.id) ? 'Edit race' : 'Add race', body: html`<form id="af" class="stack">
    <label class="field">Race<input name="name" required value="${src.name || ''}"></label>
    <div class="grid2"><label class="field">Date<input type="date" name="date" required value="${src.date || ''}"></label>
    <label class="field">Distance<select name="distanceKm">${[...new Set([...opts, 5, 10, 21.1, 42.2])].map((km) => html`<option value="${km}" ${km === (src.distanceKm || opts.find((x) => x >= 21) || opts[0]) ? 'selected' : ''}>${distName(km)}</option>`)}</select></label></div>
    <div class="field"><span>Priority</span><select name="priority"><option value="A" ${src.priority === 'A' ? 'selected' : ''}>A: the goal the plan builds to</option><option value="B" ${src.priority === 'B' || !src.priority ? 'selected' : ''}>B: tune-up, run as a hard workout</option><option value="C" ${src.priority === 'C' ? 'selected' : ''}>C: for fun</option></select></div>
    <label class="field">Link<input name="url" type="url" value="${src.url || ''}" placeholder="https://"></label>
    <label class="field">Notes<input name="notes" value="${src.notes || ''}"></label></form>`,
  footer: html`${store.get(src.id) ? html`<button class="btn danger" data-act="del" type="button">${icon('trash', 16)} Delete</button>` : ''}<button class="btn primary" data-act="ok" type="button">Save & rebuild plan</button>`,
  onMount: (el, api) => { el.onclick = async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'del') { if (await confirmSheet(`Delete ${src.name}?`, { ok: 'Delete', danger: true })) { api.close(); await store.remove(src.id); await app.regeneratePlan({ reason: 'race removed' }); toast('Race removed'); } return; }
    const f = $('#af', el); if (!f.reportValidity()) return;
    const d = formData(f);
    const km = Number(d.distanceKm);
    const rec = { ...(store.get(src.id) || {}), id: store.get(src.id) ? src.id : src.packId ? `race-${src.packId}-${String(km).replace('.', '_')}` : undefined, name: d.name, date: d.date, distanceKm: km, priority: d.priority, url: d.url, notes: d.notes,
      entry: src.entry, registration: src.registration, qualification: src.qualification, packId: src.packId || null };
    api.close();
    await busy(null, () => saveRace(rec));
  }; } });
}

export function bind(root, params = {}) {
  if (params.plan && store.get(params.plan)) { history.replaceState(null, '', '#/races'); racePlanSheet(params.plan); }
  root.onsubmit = async (e) => {
    if (e.target.id !== 'finder') return;
    e.preventDefault();
    const d = formData(e.target);
    await busy(e.target.querySelector('button'), async () => {
      const r = await ai.findRaces({ location: d.location, distances: d.distances, window: d.window });
      found = r.races;
      toast(`Found ${r.races.length} races · ${usd(r.costUsd)}`);
      root.innerHTML = String(render()); bind(root);
    }, 'Searching…');
  };
  root.onclick = async (e) => {
    const a = e.target.closest('[data-add]');
    if (a) {
      if (a.dataset.add) { const r = Object.values(RACE_PACKS).flatMap((p) => p.races).find((x) => x.id === a.dataset.add); addSheet({ ...r, packId: r.id, id: null }); }
      else { const r = found?.[Number(a.dataset.found)]; if (r) addSheet({ ...r, id: null }); }
      return;
    }
    const pl = e.target.closest('[data-plan]');
    if (pl) { racePlanSheet(pl.dataset.plan); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { addSheet(store.get(ed.dataset.edit)); return; }
    const st = e.target.closest('[data-status]');
    if (st) { const r = store.get(st.dataset.id); await store.put({ ...r, status: st.dataset.status }); if (['skipped', 'considering', 'registered'].includes(st.dataset.status)) await app.regeneratePlan({ reason: `race ${st.dataset.status}` }); toast(`${r.name}: ${st.dataset.status}`); return; }
    if (e.target.closest('[data-act=manual]')) addSheet({});
  };
}
export { relDay, round };
