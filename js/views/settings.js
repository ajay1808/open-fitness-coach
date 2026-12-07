// Settings: profile & preferences, health guardrails & medications, AI coach (key, models, budget,
// spend), private GitHub sync, data export/import, appearance, disclaimer.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import * as sync from '../sync.js';
import { DISCLAIMER } from '../data/legal.js';
import { html, icon, seg, bindSegs, toast, busy, $, usd, download, confirmSheet, formData, round } from '../ui.js';
import { devicesSection, devicesClick } from '../flows/import-ui.js';
import { secAbout, secGoals, secHealth, secTraining, secEquipment, secFood, secPlace, bindProfileForm, profileClick, defaultProfile } from './profile-form.js';

export const title = 'Settings';
const PURPOSE = { food: 'Food logging', label: 'Label reading', coach: 'Coach chat', races: 'Race finder', review: 'Weekly review' };
const SECTIONS = [['about', 'You'], ['goals', 'Goals'], ['health', 'Health'], ['training', 'Schedule'], ['equipment', 'Equipment'], ['food', 'Food'], ['location', 'Location'], ['devices', 'Devices'], ['ai', 'AI coach'], ['sync', 'Sync'], ['data', 'Data'], ['legal', 'About']];

const card = (id, h, body) => html`<section class="card" id="s-${id}" style="margin-top:12px;scroll-margin-top:120px"><h3 style="margin-bottom:10px">${h}</h3>${body}</section>`;

function aiSection() {
  const s = ai.spend();
  const m = ai.models();
  const key = ai.apiKey();
  const opts = (sel) => Object.entries(ai.MODELS).map(([k, v]) => html`<option value="${k}" ${sel === k ? 'selected' : ''}>${v.label}: $${v.in}/$${v.out} per M tokens</option>`);
  return html`<div class="stack">
    ${key ? html`<div class="row"><div class="grow small">${icon('lock', 14)} Key saved on this device only (…${key.slice(-4)}). It is sent only to api.anthropic.com and never synced.</div><button class="btn danger sm" data-act="rm-key" type="button">Remove</button></div>`
      : html`<p class="small muted" style="margin:0">Optional. Get a key at console.anthropic.com → API keys, and set a spend limit there too. The key stays on this device (it is never synced). Every call’s cost is tracked below.</p>
        <div class="row"><input type="password" id="key" placeholder="sk-ant-…" autocomplete="off" spellcheck="false"><button class="btn primary" data-act="save-key" type="button">Save</button></div>`}
    <label class="field">Coach, races & reviews<select id="m-main">${opts(m.main)}</select></label>
    <label class="field">Food & label logging<select id="m-quick">${opts(m.quick)}</select></label>
    <p class="small muted" style="margin:0">Opus is the most capable; Sonnet is about half the price; Haiku is cheapest and fine for food logging. If a model is briefly unavailable, the API falls back automatically.</p>
    <div class="card flat"><div class="row"><b class="grow">AI spend</b><span class="small muted">${s.calls} calls total</span></div>
      <div class="grid3" style="margin-top:8px"><div class="stat"><span class="v">${usd(s.today)}</span><span class="l">today</span></div><div class="stat"><span class="v">${usd(s.month)}</span><span class="l">this month${s.budget ? ` of ${usd(s.budget)}` : ''}</span></div><div class="stat"><span class="v">${usd(s.total)}</span><span class="l">all time</span></div></div>
      ${s.budget ? html`<div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, (s.month / s.budget) * 100)}%;background:${s.month > s.budget * 0.8 ? 'var(--bad)' : 'var(--lagoon)'}"></i></div>` : ''}
      ${Object.keys(s.byPurpose).length ? html`<table class="t" style="margin-top:10px"><tr><th>This month</th><th class="r">Cost</th></tr>${Object.entries(s.byPurpose).map(([k, v]) => html`<tr><td>${PURPOSE[k] || k}</td><td class="r">${usd(v)}</td></tr>`)}</table>` : ''}
      <p class="small muted" style="margin-top:8px">Typical costs with Opus: food log $0.01–0.03, coach reply $0.03–0.15, race search $0.10–0.30. Costs are estimates from token counts; your Anthropic console is the source of truth.</p></div>
    <label class="field">Monthly budget (USD, blank = none)<input type="number" id="budget" min="0" step="1" value="${s.budget ?? ''}"></label>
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
  ${card('about', 'About you', secAbout(p))}
  ${card('goals', 'Goals & sports', secGoals(p))}
  ${card('health', 'Health guardrails & medications', secHealth(p))}
  ${card('training', 'Training schedule', secTraining(p))}
  ${card('equipment', 'Equipment', secEquipment(p))}
  ${card('food', 'Food preferences & targets', secFood(p))}
  ${card('location', 'Location, weather & store', secPlace(p))}
  ${card('devices', 'Devices & apps (optional)', devicesSection())}
  ${card('ai', 'AI coach (optional)', aiSection())}
  ${card('sync', 'Private sync (optional)', syncSection())}
  ${card('data', 'Your data', html`<div class="stack">
    <p class="small muted" style="margin:0">Everything is stored on this device${sync.config()?.token ? ' and in your private repository' : ''}. Nothing is sent anywhere else.</p>
    <div class="row wrap"><button class="btn sm" data-act="export" type="button">${icon('download', 16)} Export backup (JSON)</button>
    <label class="btn sm">${icon('upload', 16)} Import backup<input type="file" id="imp" accept="application/json,.json" hidden></label>
    <button class="btn ghost sm" data-act="regen" type="button">${icon('refresh', 16)} Rebuild plan</button></div>
    <div class="field"><span>Appearance</span>${seg('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], theme)}</div>
    <button class="btn danger sm" data-act="wipe" type="button" style="justify-self:start">${icon('trash', 16)} Erase all data on this device</button></div>`)}
  ${card('legal', 'About & disclaimer', html`<div class="small">${DISCLAIMER.map((x) => html`<p>${x}</p>`)}
    <p class="muted">Open Fitness Coach is open source (MIT). Data and services: Open-Meteo (CC BY 4.0), OpenStreetMap contributors (ODbL), OpenFreeMap, OSRM / FOSSGIS, BRouter, Open Food Facts (ODbL), MapLibre, ZXing, Lucide icons, Anthropic Claude API.</p></div>`)}
  <div style="height:24px"></div>`;
}

export function bind(root, params) {
  if (params.s) requestAnimationFrame(() => document.getElementById(`s-${params.s}`)?.scrollIntoView({ block: 'start' }));
  bindProfileForm(root);
  const prevSeg = root._segChange;
  bindSegs(root, (name, v, b) => { if (name === 'theme') { store.setLocal('theme', v === 'auto' ? null : v); import('../main.js').then((m) => m.applyTheme()); return; } prevSeg?.(name, v, b); });
  const onchangeProfile = root.onchange;
  root.onchange = async (e) => {
    const t = e.target;
    if (t.id === 'm-main' || t.id === 'm-quick') { ai.setModels({ ...ai.models(), [t.id === 'm-main' ? 'main' : 'quick']: t.value }); toast('Model saved'); return; }
    if (t.id === 'budget') { const pr = app.prefs(); await store.put({ ...pr, aiBudgetUsd: t.value === '' ? null : Number(t.value) }); toast('Budget saved'); return; }
    if (t.id === 'imp') {
      const f = t.files[0]; if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        if (!Array.isArray(j.records)) throw new Error('Not an Open Fitness Coach backup');
        const n = await store.applyIncoming(j.records, { markShardsDirty: true });
        toast(`Imported ${n} records`);
      } catch (err) { toast(`Import failed: ${err.message}`); }
      return;
    }
    return onchangeProfile?.(e);
  };
  root.onclick = async (e) => {
    if (await profileClick(e, root)) return;
    if (await devicesClick(e, root, () => { const el = document.getElementById('s-devices'); if (el) el.outerHTML = String(card('devices', 'Devices & apps (optional)', devicesSection())); })) return;
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'save-key') {
      const k = $('#key', root).value.trim();
      if (!/^sk-ant-/.test(k)) { toast('That doesn’t look like an Anthropic key (sk-ant-…)'); return; }
      await busy(b, async () => { await ai.testKey(k); ai.setApiKey(k); toast('Key works and is saved on this device'); root.innerHTML = String(render(params)); bind(root, params); }, 'Checking…');
    }
    if (a === 'rm-key') { if (await confirmSheet('Remove the API key from this device?', { ok: 'Remove' })) { ai.setApiKey(null); root.innerHTML = String(render(params)); bind(root, params); } }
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
    if (a === 'export') download(`open-fitness-coach-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store.exportAll(), null, 1));
    if (a === 'regen') await busy(b, async () => { await app.regeneratePlan({ reason: 'manual rebuild' }); toast('Plan rebuilt'); }, 'Rebuilding…');
    if (a === 'wipe') {
      if (!(await confirmSheet('This permanently erases every log, plan and setting on this device, plus the saved API key and sync token. Your private repository (if any) is not touched. Export a backup first if you might want it.', { ok: 'Erase everything', danger: true, title: 'Erase all data?' }))) return;
      await store.wipe();
      Object.keys(localStorage).filter((k) => k.startsWith('ofc.')).forEach((k) => localStorage.removeItem(k));
      location.hash = '#/welcome'; location.reload();
    }
  };
}
export { round };
