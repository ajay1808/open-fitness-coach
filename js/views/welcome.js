// Setup, AI first: connect a coach (optional), then a few short steps, then "Your first week",
// drafted by the training planner and checked by the app against safe limits. Every answer saves
// straight away, so setup can be left and resumed. Everything can be changed later in Settings.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today } from '../lib/dates.js';
import { mainActivity } from '../data/activities.js';
import { DISCLAIMER, DISCLAIMER_SHORT } from '../data/legal.js';
import { html, icon, toast, busy, usd } from '../ui.js';
import { secAbout, secGoals, secHealth, secTraining, secEquipment, secFoodBasics, secPlace, secShop, bindProfileForm, profileClick, defaultProfile } from './profile-form.js';
import { devicesStep, guideChange, guideClick } from '../flows/device-guide.js';
import { privacyPanel, privacyMounted, privacyChange, privacyClick } from '../flows/privacy-ui.js';
import { aiPanel, aiInput, aiChange, aiClick } from '../flows/ai-ui.js';
import { backupChange } from '../flows/backup-ui.js';
import { weekStrip, aiPlanWeek } from '../flows/week-ui.js';

export const title = 'Welcome';

const hasDays = (p) => {
  const s = p.schedule || {};
  return s.mode === 'custom' ? (s.runDays?.length || s.strengthDays?.length) : s.availableDays?.length;
};

const STEPS = [
  { id: 'coach', h: 'Your AI coach', sub: 'Recommended. A small AI team (lead coach, training planner, nutritionist, logger, recovery specialist and race scout) drafts your plan from your answers and changes it when life gets in the way.',
    body: () => html`${aiPanel({ setup: true })}${ai.hasKey() ? '' : html`<p class="small muted" style="margin:12px 0 0">No key yet? Skip this: the app still builds a safe plan from your answers, and you can add a key any time in Settings → AI coach.</p>`}` },
  { id: 'privacy', h: 'Privacy & permissions', sub: 'What leaves your device, and when. Change it any time in Settings.', body: () => privacyPanel({ setup: true }) },
  { id: 'you', h: 'You & your goal', sub: 'For calorie and protein targets, and a plan that starts at your level.', body: (p) => html`${secAbout(p)}<div class="divider"></div>${secGoals(p)}` },
  { id: 'week', h: 'Your week', sub: 'When you can train, games you play, and what you have at home.',
    body: (p) => html`${secTraining(p)}<div class="divider"></div>${secEquipment(p)}<details class="gmore"><summary>${mainActivity(p).outdoor === false ? 'Where you live (optional: weather, events)' : `Where you ${mainActivity(p).view === 'run' ? 'run' : 'train'} (optional: weather, routes, events)`}</summary><div style="margin-top:8px">${secPlace(p)}</div></details>`,
    check: (p) => (hasDays(p) ? null : 'Tick at least one day you can train.') },
  { id: 'health', h: 'Health & food', sub: 'Injuries, recent surgery and medicines shape the plan. What you eat shapes meal ideas.', body: (p) => html`${secHealth(p)}<div class="divider"></div>${secFoodBasics(p)}<details class="gmore"><summary>Where you buy food (optional: region, stores, pack sizes)</summary><div style="margin-top:8px">${secShop(p)}</div></details>` },
  { id: 'devices', h: 'Devices & apps', sub: 'Optional. What you use, and the easiest way to bring your workouts in.', body: () => devicesStep() },
  { id: 'review', h: 'Your first week', sub: '', body: () => reviewBody() },
];
const WEEK_STEP = STEPS.findIndex((s) => s.id === 'week') + 1;

// ---------- "Your first week" ----------
// The draft is kept (here and on the device) per set of answers, so redrawing the screen or
// reopening the app doesn't ask the AI again; changing your days or goal does.
let draft = { sig: null, state: 'idle', result: null, error: null };

function answersSig(p) {
  const s = p.schedule || {};
  const days = s.mode === 'custom' && s.by === 'user' ? ['own', s.runDays, s.longRunDay, s.strengthDays, s.mobilityDays] : ['free', s.availableDays];
  return JSON.stringify([days, p.focus, p.fitness, p.sports, p.guardrails, p.medications, p.sessionMin, p.birthYear, p.bodyGoal, ai.hasKey() ? ai.provider() : null]);
}

async function prepareWeek({ force = false } = {}) {
  const p = app.profile();
  const sig = answersSig(p);
  if (!force && draft.sig === sig) return;
  const saved = store.local('setupWeekDraft');
  if (!force && saved?.sig === sig) { draft = { sig, state: 'done', result: saved.result, error: null, ai: true }; redraw(); return; }
  const ownDays = p.schedule?.mode === 'custom' && p.schedule?.by === 'user';
  draft = { sig, state: 'working', result: null, error: null, ai: ai.hasKey() && !ownDays };
  redraw();
  try {
    if (draft.ai) draft.result = await aiPlanWeek();
    else draft.result = { notes: (await app.regeneratePlan({ reason: 'setup' }))?.notes || [] };
  } catch (e) {
    draft.error = e.message;
    // The app's own week from the free days, so setup never stalls on the AI.
    const cur = app.profile();
    if (cur.schedule?.by === 'ai') await app.saveProfilePatch({ schedule: { ...cur.schedule, mode: 'auto', by: 'auto' } });
    draft.result = { notes: (await app.regeneratePlan({ reason: 'setup' }))?.notes || [] };
  }
  draft.state = 'done';
  draft.sig = answersSig(app.profile());
  if (!draft.error && draft.ai) store.setLocal('setupWeekDraft', { sig: draft.sig, result: draft.result }); // only AI drafts cost money to redo
  redraw();
}
const redraw = () => import('../main.js').then((m) => m.render()).catch(() => {});

function reviewBody() {
  if (draft.state !== 'done') {
    return html`<div class="stack" aria-live="polite">
      <div class="row"><span class="typing" aria-hidden="true"><i></i><i></i><i></i></span><b>${draft.ai ? 'Your training planner is drafting your week…' : 'Building your week…'}</b></div>
      ${draft.ai ? html`<p class="small muted" style="margin:0">It reads your goal, level, health notes and free days. Then the app checks the draft against safe limits: rest days, runs for your level, no hard days back to back.</p>` : ''}
      <div class="skeleton" style="min-height:88px"></div></div>`;
  }
  const meta = app.planMeta();
  const r = draft.result || {};
  return html`<div class="stack">
    ${weekStrip(meta?.week)}
    ${r.summary ? html`<div class="msg info">${icon('coach', 18, 'ic')}<div><b>Your coach:</b> ${r.summary}</div></div>` : ''}
    ${(r.cautions || []).map((c) => html`<div class="msg nudge">${icon('alert', 18, 'ic')}<div>${c}</div></div>`)}
    ${(r.notes || meta?.notes || []).map((n) => html`<p class="small muted" style="margin:0">${n}</p>`)}
    ${draft.error ? html`<div class="msg warning">${icon('alert', 18, 'ic')}<div>Your AI coach couldn’t draft the week (${draft.error}), so this is the app’s own week from your free days. You can ask again later in Settings → Week.</div></div>` : ''}
    ${!ai.hasKey() ? html`<p class="small muted" style="margin:0">Want a coach to draft and explain your week? <a href="#/welcome?step=1">Connect an AI key</a>.</p>` : ''}
    ${r.costUsd ? html`<p class="small muted" style="margin:0">This draft cost about ${usd(r.costUsd)}.</p>` : ''}
    <p class="small muted" style="margin:0">Weeks build gradually from here. Tell your coach about trips, bad nights or sore legs, and the plan moves sessions instead of stacking them.</p>
  </div>`;
}

// ---------- screens ----------
function startScreen(p) {
  return html`
    <div class="hero" style="margin-top:12px"><div class="kicker">Open Fitness Coach</div><h1 style="margin:6px 0">Let’s set up your coach</h1>
      <p style="margin:0;opacity:.95">About 3 minutes. Running, strength, sport and food, planned around your life and health, and it stays on your devices.</p></div>
    <div class="card" style="margin-top:14px"><h3>Before you start</h3>
      <p class="small" style="margin:8px 0 0">${DISCLAIMER_SHORT} <b>Chest pain, fainting or severe shortness of breath: stop and get medical help.</b></p>
      <details class="small" style="margin-top:6px"><summary class="muted" style="cursor:pointer">Read the full note</summary>${DISCLAIMER.slice(0, 3).map((x) => html`<p>${x}</p>`)}</details>
      <label class="row" style="margin-top:6px;cursor:pointer"><input type="checkbox" id="ack" ${p?.disclaimerAcceptedAt ? 'checked' : ''}><b>I understand: this is general information, not medical advice.</b></label></div>
    <div class="stack" style="margin-top:14px">
      <button class="btn primary block" data-act="start" type="button">${p ? 'Continue setup' : 'Start'} ${icon('right', 18)}</button>
      <details class="card flat"><summary><b>Already have your data somewhere?</b></summary><div class="stack" style="margin-top:10px">
        <label class="btn block">${icon('upload', 18)} Restore a backup file<input type="file" id="bk-file" accept="application/json,.json" hidden></label>
        <a class="btn block" href="#/settings?s=sync">${icon('refresh', 18)} Bring it in from sync (private GitHub repo)</a>
        <p class="small muted" style="margin:0">Using the app on another device already? There, open Settings → Account → Add a device, and open that link here instead.</p></div></details>
    </div>`;
}

export function render(params) {
  const p = app.profile();
  const step = Math.min(Number(params.step || 0), STEPS.length);
  if (!p || step === 0) return startScreen(p);
  const st = STEPS[step - 1];
  const last = step === STEPS.length;
  return html`
    <div class="wizard-steps" aria-hidden="true">${STEPS.map((_, i) => html`<i class="${i < step ? 'on' : ''}"></i>`)}</div>
    <div class="small muted">Step ${step} of ${STEPS.length}</div>
    <h1 style="margin:4px 0">${st.h}</h1>${st.sub ? html`<p class="muted">${st.sub}</p>` : ''}
    <div class="card">${st.body(p)}</div>
    <p class="small" id="step-err" role="alert" style="color:var(--bad);margin:10px 0 0" hidden></p>
    ${last ? html`<div class="row wrap" style="margin-top:14px"><a class="btn ghost" href="#/welcome?step=${WEEK_STEP}">${icon('left', 18)} Change my days</a>
        ${draft.ai && draft.state === 'done' ? html`<button class="btn ghost" data-act="redraft" type="button">${icon('refresh', 16)} Draft again</button>` : ''}<span class="grow"></span>
        <button class="btn primary" data-act="finish" type="button" ${draft.state === 'done' ? '' : 'disabled'}>${icon('check', 18)} Start</button></div>`
    : html`<div class="row" style="margin-top:14px"><a class="btn ghost" href="#/welcome?step=${step - 1}">${icon('left', 18)} Back</a><span class="grow"></span>
        <button class="btn primary" data-act="next" type="button">${st.id === 'coach' && !ai.hasKey() ? 'Skip for now' : 'Next'} ${icon('right', 18)}</button></div>`}
    <p class="disclaimer">Everything here can be changed later in Settings.</p>`;
}

export function bind(root, params) {
  const step = Math.min(Number(params.step || 0), STEPS.length);
  if (step === 0) {
    root.onchange = async (e) => { if (await backupChange(e)) { if (app.profile()?.onboarded) location.hash = '#/today'; } };
  } else {
    bindProfileForm(root);
    privacyMounted(root);
    const prev = root.onchange;
    root.onchange = async (e) => { if ((await aiChange(e)) || (await privacyChange(e)) || (await guideChange(e))) return; return prev?.(e); };
    root.oninput = (e) => { aiInput(e); };
    if (STEPS[step - 1].id === 'review') prepareWeek();
  }
  root.onclick = async (e) => {
    if (step > 0) {
      if (await aiClick(e, redraw)) return;
      if ((await privacyClick(e)) || (await guideClick(e)) || (await profileClick(e, root))) return;
    }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'start') {
      if (!root.querySelector('#ack').checked) { toast('Please confirm you understand the disclaimer'); return; }
      const p = app.profile() || defaultProfile();
      await store.put({ ...p, disclaimerAcceptedAt: p.disclaimerAcceptedAt || new Date().toISOString() });
      location.hash = '#/welcome?step=1';
    }
    if (act === 'next') {
      const err = STEPS[step - 1].check?.(app.profile());
      if (err) { const el = root.querySelector('#step-err'); el.textContent = err; el.hidden = false; el.scrollIntoView({ block: 'nearest' }); return; }
      location.hash = `#/welcome?step=${step + 1}`;
    }
    if (act === 'redraft') prepareWeek({ force: true });
    if (act === 'finish') {
      await busy(b, async () => {
        const p = app.profile();
        await store.put({ ...p, onboarded: true, startDate: p.startDate || today() });
        await app.regeneratePlan({ reason: 'first plan' });
        store.setLocal('setupWeekDraft', null);
        location.hash = '#/today';
        toast('Your plan is ready. Check in each morning and log as you go.');
      }, 'Starting…');
    }
  };
}
