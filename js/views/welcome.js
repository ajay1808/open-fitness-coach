// Onboarding: disclaimer, then a short wizard. Every answer saves immediately, so it can be
// left and resumed. Anything can be changed later in Settings.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, fmtDate } from '../lib/dates.js';
import { DISCLAIMER } from '../data/legal.js';
import { RACE_PACKS } from '../data/races.js';
import { html, icon, toast, busy, U } from '../ui.js';
import { secAbout, secGoals, secHealth, secTraining, secEquipment, secFood, secPlace, bindProfileForm, profileClick, defaultProfile } from './profile-form.js';

export const title = 'Welcome';
const STEPS = [
  ['About you', 'Used for calorie and protein targets. Nothing leaves your device unless you turn on sync.', (p) => secAbout(p)],
  ['Goals', 'What you want and where you’re starting from.', (p) => html`${secGoals(p)}${racePick()}`],
  ['Health', 'Recent surgery, sore knees, medicines: the plan works around them.', (p) => secHealth(p)],
  ['Your week', 'When you can train and what you have.', (p) => html`${secTraining(p)}<div class="divider"></div>${secEquipment(p)}`],
  ['Food', 'Meal ideas, targets and shopping lists follow these.', (p) => secFood(p)],
  ['Where you run & shop', 'For weather, routes, races and your shopping list.', (p) => secPlace(p)],
];

function racePick() {
  const pack = RACE_PACKS[app.profile()?.racePack || 'nyc-metro'];
  if (!pack) return '';
  const goal = app.goalRace();
  const opts = pack.races.filter((r) => r.date > today() && r.distances.some((d) => d >= 21) && ['open', 'tba'].includes(r.entry)).slice(0, 6);
  return html`<div class="card flat" style="margin-top:12px"><b>Goal race (optional)</b><p class="small muted">${goal ? html`Current goal: <b>${goal.name}</b>, ${fmtDate(goal.date, 'md')}.` : `Open-entry races from ${pack.label}. More options, with registration details, in Races.`}</p>
    <div class="chips">${opts.map((r) => html`<button class="chip ${goal?.packId === r.id ? 'on' : ''}" data-race="${r.id}" type="button">${r.name.replace(/ Half Marathon| Marathon & Half/, '')} · ${fmtDate(r.date, 'md')}</button>`)}</div></div>`;
}

export function render(params) {
  const p = app.profile();
  const step = Number(params.step || 0);
  if (!p || step === 0) return html`
    <div class="hero" style="margin-top:12px"><div class="kicker">Open Fitness Coach</div><h1 style="margin:6px 0">Train smarter. Eat better. Own your data.</h1>
      <p style="margin:0;opacity:.95">A free coach for running, strength, sport and nutrition that adapts to your life: trips, illness, injuries, medicines and all. It runs on your phone, works offline, and keeps your data on your device or in your own private repository.</p></div>
    <div class="card" style="margin-top:14px"><h3>Before you start</h3>
      <div class="small" style="margin-top:8px">${DISCLAIMER.slice(0, 3).map((x) => html`<p>${x}</p>`)}</div>
      <label class="row" style="margin-top:6px;cursor:pointer"><input type="checkbox" id="ack" ${p?.disclaimerAcceptedAt ? 'checked' : ''}><b>I understand: this is general information, not medical advice.</b></label></div>
    <div class="stack" style="margin-top:14px">
      <button class="btn primary block" data-act="start" type="button">${p ? 'Continue setup' : 'Set up (about 3 minutes)'} ${icon('right', 18)}</button>
      <a class="btn block" href="#/settings?s=sync">I use it on another device: connect sync</a>
      <label class="btn ghost block">${icon('upload', 18)} Restore a backup file<input type="file" id="restore" accept="application/json,.json" hidden></label>
    </div>`;
  const [h, sub, body] = STEPS[step - 1];
  return html`
    <div class="wizard-steps" aria-hidden="true">${STEPS.map((_, i) => html`<i class="${i < step ? 'on' : ''}"></i>`)}</div>
    <div class="small muted">Step ${step} of ${STEPS.length}</div>
    <h1 style="margin:4px 0">${h}</h1><p class="muted">${sub}</p>
    <div class="card">${body(p)}</div>
    <div class="row" style="margin-top:14px"><a class="btn ghost" href="#/welcome?step=${step - 1}">${icon('left', 18)} Back</a><span class="grow"></span>
      ${step < STEPS.length ? html`<a class="btn primary" href="#/welcome?step=${step + 1}">Next ${icon('right', 18)}</a>` : html`<button class="btn primary" data-act="finish" type="button">${icon('check', 18)} Build my plan</button>`}</div>
    <p class="disclaimer">You can change everything later in Settings.</p>`;
}

export function bind(root, params) {
  const step = Number(params.step || 0);
  if (step > 0) bindProfileForm(root);
  root.onchange = step > 0 ? root.onchange : async (e) => {
    if (e.target.id !== 'restore') return;
    const f = e.target.files[0]; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      if (!Array.isArray(j.records)) throw new Error('Not an Open Fitness Coach backup');
      await store.applyIncoming(j.records, { markShardsDirty: true });
      toast('Backup restored');
      location.hash = '#/today';
    } catch (err) { toast(`Restore failed: ${err.message}`); }
  };
  root.onclick = async (e) => {
    if (step > 0 && (await profileClick(e, root))) return;
    const r = e.target.closest('[data-race]');
    if (r) {
      const src = Object.values(RACE_PACKS).flatMap((pk) => pk.races).find((x) => x.id === r.dataset.race);
      const km = src.distances.find((d) => d >= 21) || src.distances[0];
      for (const o of app.races().filter((x) => x.priority === 'A')) await store.put({ ...o, priority: 'B' });
      await store.put({ id: `race-${src.id}-${String(km).replace('.', '_')}`, kind: 'race', name: src.name, date: src.date, distanceKm: km, priority: 'A', status: 'considering', url: src.url, entry: src.entry, registration: src.registration, qualification: src.qualification, packId: src.id });
      toast(`${src.name} set as your goal (${U.d(km)})`);
      return;
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'start') {
      if (!root.querySelector('#ack').checked) { toast('Please confirm you understand the disclaimer'); return; }
      const p = app.profile() || defaultProfile();
      await store.put({ ...p, disclaimerAcceptedAt: p.disclaimerAcceptedAt || new Date().toISOString() });
      location.hash = '#/welcome?step=1';
    }
    if (b.dataset.act === 'finish') {
      await busy(b, async () => {
        const p = app.profile();
        await store.put({ ...p, onboarded: true, startDate: p.startDate || today() });
        await app.regeneratePlan({ reason: 'first plan' });
        location.hash = '#/today';
        toast('Your plan is ready. Check in each morning and log as you go.');
      }, 'Building…');
    }
  };
}
