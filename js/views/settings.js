// Settings: profile & preferences, health guardrails & medications, AI coach (key, models, budget,
// spend), private GitHub sync, data export/import, appearance, disclaimer.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import * as sync from '../sync.js';
import { DISCLAIMER } from '../data/legal.js';
import { html, icon, seg, bindSegs, toast, busy, $, usd, confirmSheet, formData, round } from '../ui.js';
import { devicesCard, guideChange, guideClick } from '../flows/device-guide.js';
import { backupCard, backupMounted, backupChange, backupClick } from '../flows/backup-ui.js';
import { privacyPanel, privacyMounted, privacyChange, privacyClick } from '../flows/privacy-ui.js';
import { aiPanel, aiInput, aiChange, aiClick } from '../flows/ai-ui.js';
import { accountCard, accountClick, eraseMine } from '../flows/account-ui.js';
import { installCard, installClick } from '../flows/install.js';
import { weekStrip, aiPlanWeek } from '../flows/week-ui.js';
import { secAbout, secGoals, secHealth, secTraining, secEquipment, secFood, secPlace, bindProfileForm, profileClick, defaultProfile } from './profile-form.js';

export const title = 'Settings';
const PURPOSE = { food: 'Food logging', label: 'Label reading', coach: 'Coach chat', races: 'Race finder', review: 'Weekly review' };
const SECTIONS = [['account', 'Account'], ['ai', 'AI coach'], ['about', 'You'], ['training', 'Week'], ['health', 'Health'], ['food', 'Food'], ['location', 'Place'], ['devices', 'Devices'], ['sync', 'Sync'], ['data', 'Backups'], ['privacy', 'Privacy'], ['legal', 'About']];

const card = (id, h, body) => html`<section class="card" id="s-${id}" style="margin-top:12px;scroll-margin-top:120px"><h3 style="margin-bottom:10px">${h}</h3>${body}</section>`;

const aiSection = () => aiPanel();

// The usual week as the plan has it, and "ask my coach" when there's an AI key.
let weekNote = '';
function weekCard() {
  const meta = app.planMeta();
  const sch = app.profile()?.schedule || {};
  return html`<div class="stack">
    <div class="row"><b class="grow">Your usual week</b><span class="small muted">${sch.by === 'ai' ? 'drafted by your coach' : sch.mode === 'auto' ? 'from your free days' : 'your own days'}</span></div>
    ${weekStrip(meta?.week)}
    <div id="wk-note" aria-live="polite">${weekNote}</div>
    ${ai.hasKey() ? html`<button class="btn sm teal" data-act="plan-week" type="button" style="justify-self:start">${icon('coach', 16)} Ask my coach to plan my week</button>`
      : html`<p class="small muted" style="margin:0">With an <a href="#/settings?s=ai">AI key</a>, your training planner can draft this week from your answers and explain it.</p>`}
  </div>`;
}

function syncSection() {
  const c = sync.config() || {};
  const st = sync.getStatus();
  return html`<div class="stack">
    <p class="small muted" style="margin:0">Use the app on your phone and laptop with the same data, and keep a history of every change, in a <b>private</b> GitHub repository you own. Without sync, data stays on this device only.</p>
    <details class="card flat"><summary style="cursor:pointer"><b>How to set it up (5 min)</b></summary><ol class="small" style="padding-left:18px">
      <li>Create a new <b>private</b> repository on GitHub (e.g. <code>fitness-coach-data</code>).</li>
      <li>GitHub → Settings → Developer settings → Fine-grained tokens → Generate. Repository access: <b>only that repository</b>. Permissions: <b>Contents: Read and write</b>. Pick an expiry.</li>
      <li>Paste the owner, repository name and token below and press Test. Repeat on each device.</li>
      <li>Optional: open that repository in Claude Code for a free coach that reads and edits the same files.</li></ol></details>
    <form id="sf" class="stack" autocomplete="off">
      <div class="grid2"><label class="field">Owner<input name="owner" value="${c.owner || ''}" placeholder="your-github-username" spellcheck="false"></label><label class="field">Repository<input name="repo" value="${c.repo || ''}" placeholder="fitness-coach-data" spellcheck="false"></label></div>
      <div class="grid2"><label class="field">Branch<input name="branch" value="${c.branch || 'main'}"></label><label class="field">Folder<input name="dir" value="${c.dir || 'app-data'}"></label></div>
      <label class="field">Fine-grained token ${c.token ? html`<span class="small muted">(saved …${c.token.slice(-4)})</span>` : ''}<input name="token" type="password" placeholder="${c.token ? 'Leave blank to keep the saved token' : 'github_pat_…'}" spellcheck="false"></label>
    </form>
    <div class="row wrap"><button class="btn primary sm" data-act="sync-save" type="button">Test & connect</button>${c.token ? html`<button class="btn sm" data-act="sync-now" type="button">${icon('refresh', 16)} Sync now</button><button class="btn ghost sm danger" data-act="sync-off" type="button">Disconnect</button>` : ''}</div>
    <div class="small ${st.state === 'error' ? '' : 'muted'}" style="${st.state === 'error' ? 'color:var(--bad)' : ''}">Status: ${st.message || st.state}${st.at ? ` · ${new Date(st.at).toLocaleString()}` : ''}</div>
  </div>`;
}

export function render(params) {
  const p = app.profile() || defaultProfile();
  const theme = store.local('theme', 'auto');
  return html`
  <div class="row" style="margin:8px 0 6px"><h1 class="grow">Settings</h1></div>
  <nav class="set-nav" aria-label="Settings sections">${SECTIONS.map(([id, l]) => html`<a class="chip ${params.s === id ? 'on' : ''}" href="#/settings?s=${id}">${l}</a>`)}</nav>
  ${card('account', 'Account', accountCard())}
  ${card('ai', 'AI coach', aiSection())}
  ${card('about', 'You & your goals', html`${secAbout(p)}<hr class="sep">${secGoals(p)}`)}
  ${card('training', 'Your week & equipment', html`${weekCard()}<hr class="sep">${secTraining(p)}<hr class="sep">${secEquipment(p)}`)}
  ${card('health', 'Health guardrails & medicines', secHealth(p))}
  ${card('food', 'Food preferences & targets', secFood(p))}
  ${card('location', 'Location, weather & store', secPlace(p))}
  ${card('devices', 'Devices & apps', devicesCard())}
  ${card('sync', 'Phone + laptop sync', syncSection())}
  ${card('data', 'Backups & your data', html`<div class="stack">${backupCard()}
    <hr class="sep">
    <div class="row wrap"><button class="btn ghost sm" data-act="regen" type="button">${icon('refresh', 16)} Rebuild plan</button></div>
    <div class="field"><span>Appearance</span>${seg('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], theme)}</div>
    <button class="btn danger sm" data-act="wipe" type="button" style="justify-self:start">${icon('trash', 16)} Remove my profile and data from this device</button></div>`)}
  ${card('privacy', 'Privacy & permissions', privacyPanel())}
  ${card('legal', 'About & install', html`${installCard()}<div class="small" style="margin-top:10px">${DISCLAIMER.map((x) => html`<p>${x}</p>`)}
    <p class="muted">Open Fitness Coach is open source (MIT). Data and services: Open-Meteo (CC BY 4.0), OpenStreetMap contributors (ODbL), OpenFreeMap, OSRM / FOSSGIS, BRouter, Open Food Facts (ODbL), MapLibre, ZXing, Lucide icons; AI by Anthropic, OpenAI or Google with your own key.</p></div>`)}
  <div style="height:24px"></div>`;
}

export function bind(root, params) {
  if (params.s) requestAnimationFrame(() => document.getElementById(`s-${params.s}`)?.scrollIntoView({ block: 'start' }));
  bindProfileForm(root);
  backupMounted(root);
  privacyMounted(root);
  const prevSeg = root._segChange;
  bindSegs(root, (name, v, b) => { if (name === 'theme') { store.setLocal('theme', v === 'auto' ? null : v); import('../main.js').then((m) => m.applyTheme()); return; } prevSeg?.(name, v, b); });
  const oninputPrev = root.oninput;
  root.oninput = (e) => { if (aiInput(e)) return; return oninputPrev?.(e); };
  const onchangeProfile = root.onchange;
  root.onchange = async (e) => {
    const t = e.target;
    if (await aiChange(e)) return;
    if (await backupChange(e)) return;
    if (await privacyChange(e)) return;
    if (await guideChange(e)) return;
    return onchangeProfile?.(e);
  };
  root.onclick = async (e) => {
    if (await profileClick(e, root)) return;
    if (await guideClick(e)) return;
    if (await backupClick(e)) return;
    if (await privacyClick(e)) return;
    if (await accountClick(e)) return;
    if (await installClick(e)) return;
    if (await aiClick(e, () => { const sec = document.getElementById('s-ai'); if (sec) { sec.querySelector('#aip').outerHTML = String(aiPanel()); } })) return;
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'sync-save') {
      const d = formData($('#sf', root));
      const prev = sync.config() || {};
      const cfg = { owner: d.owner, repo: d.repo, branch: d.branch || 'main', dir: d.dir || 'app-data', token: d.token || prev.token };
      if (!cfg.owner || !cfg.repo || !cfg.token) { toast('Owner, repository and token are required'); return; }
      await busy(b, async () => {
        const info = await sync.testConnection(cfg);
        if (!info.private) throw new Error('That repository is PUBLIC. Your health data must go in a private repository: make it private on GitHub, then try again.');
        if (!info.canPush) throw new Error('The token can read but not write. Give it Contents: Read and write.');
        sync.setConfig({ ...cfg, branch: d.branch || info.defaultBranch || 'main' });
        sync.startAutoSync();
        await sync.syncNow({ reason: 'connected' });
        toast(sync.getStatus().state === 'ok' ? 'Connected and synced' : sync.getStatus().message);
        root.innerHTML = String(render(params)); bind(root, params);
      }, 'Testing…');
    }
    if (a === 'sync-now') await busy(b, async () => { await sync.syncNow({ reason: 'manual' }); toast(sync.getStatus().message); }, 'Syncing…');
    if (a === 'sync-off') { if (await confirmSheet('Disconnect sync on this device? Your data stays here and in the repository.', { ok: 'Disconnect' })) { sync.setConfig(null); location.reload(); } }
    if (a === 'plan-week') {
      await busy(b, async () => {
        try {
          const r = await aiPlanWeek();
          weekNote = html`<div class="stack">${r.summary ? html`<div class="msg info">${icon('coach', 18, 'ic')}<div><b>Your coach:</b> ${r.summary}</div></div>` : ''}${r.cautions.map((c) => html`<div class="msg nudge">${icon('alert', 18, 'ic')}<div>${c}</div></div>`)}${r.notes.map((n) => html`<p class="small muted" style="margin:0">${n}</p>`)}</div>`;
          toast('Week updated');
        } catch (err) { weekNote = html`<div class="msg warning">${icon('alert', 18, 'ic')}<div>${err.message}</div></div>`; }
        const el = document.getElementById('wk-note'); if (el) el.innerHTML = String(weekNote);
      }, 'Planning…');
    }
    if (a === 'regen') await busy(b, async () => { await app.regeneratePlan({ reason: 'manual rebuild' }); toast('Plan rebuilt'); }, 'Rebuilding…');
    if (a === 'wipe') {
      if (!(await confirmSheet('This permanently removes your profile, every log, plan and setting from this device, plus the saved AI key and sync token. It can’t be undone. Your private repository and backup files (if any) are not touched. Back up first (above) if you might want it.', { ok: 'Remove everything', danger: true, title: 'Remove your data from this device?' }))) return;
      const account = await import('../account.js');
      if (account.currentUser()) { await eraseMine(); return; }
      await store.wipe();
      Object.keys(localStorage).filter((k) => k.startsWith('ofc.')).forEach((k) => localStorage.removeItem(k));
      location.hash = '#/welcome'; location.reload();
    }
  };
}
export { round };
