// Settings: profile & preferences, health guardrails & medications, AI coach (key, models, budget,
// spend), private GitHub sync, data export/import, appearance, disclaimer.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import * as sync from '../sync.js';
import { DISCLAIMER } from '../data/legal.js';
import { APP_REPO } from '../config.js';
import { html, icon, seg, bindSegs, toast, busy, $, usd, confirmSheet, formData, round, U } from '../ui.js';
import { devicesCard, guideChange, guideClick } from '../flows/device-guide.js';
import { backupCard, backupMounted, backupChange, backupClick } from '../flows/backup-ui.js';
import { privacyPanel, privacyMounted, privacyChange, privacyClick } from '../flows/privacy-ui.js';
import { aiPanel, aiInput, aiChange, aiClick } from '../flows/ai-ui.js';
import { accountCard, accountClick, eraseMine } from '../flows/account-ui.js';
import { installCard, installClick } from '../flows/install.js';
import { weekStrip, aiPlanWeek } from '../flows/week-ui.js';
import * as account from '../account.js';
import * as bk from '../flows/backup.js';
import { SERVICES, allowed } from '../privacy.js';
import { REGIONS, regionOf, myStores } from '../data/stores.js';
import { shoesPanel, shoesClick, shoesSubmit } from '../flows/gear.js';
import { remindersPanel, remindersChange, remindersClick, calendarState } from '../flows/reminders.js';
import { fmtDate } from '../lib/dates.js';
import * as i18n from '../i18n.js';
import { langField, langChange } from '../flows/lang-ui.js';
import { secAbout, secGoals, secHealth, secTraining, secEquipment, secFood, secPlace, secShop, bindProfileForm, profileClick, defaultProfile } from './profile-form.js';

export const title = 'Settings';
const PURPOSE = { food: 'Food logging', label: 'Label reading', coach: 'Coach chat', races: 'Race finder', review: 'Weekly review' };
// Settings is a short menu; each section opens on its own page (#/settings?s=<id>).
const GOALS = { lose: 'Lose fat', recomp: 'Lose fat + build muscle', maintain: 'Maintain', gain: 'Build muscle' };
const ago = (iso) => { if (!iso) return ''; const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const GROUPS = [
  ['You', [
    ['account', 'Account', 'user', () => (account.currentUser() ? `Signed in as ${account.currentUser()}` : 'No sign-in in this browser')],
    ['ai', 'AI coach', 'coach', () => (ai.hasKey() ? `${ai.providerInfo()?.name} · ${usd(ai.spend().month)} this month` : 'Not set up: free option, 2–5 min')],
    ['about', 'You & your goals', 'trophy', (p) => [p.name, GOALS[p.bodyGoal]].filter(Boolean).join(' · ') || 'Body, goal, fitness'],
    ['training', 'Your week & equipment', 'calendar', (p) => { const w = app.planMeta()?.week; if (!w) return 'Days, sports, equipment'; const sp = (p.sports || []).filter((x) => x.active !== false).reduce((a, x) => a + (x.days || []).length, 0); return [w.runDays?.length ? `${w.runDays.length} runs` : '', w.strengthDays?.length ? `${w.strengthDays.length} strength` : '', sp ? `${sp} sport` : ''].filter(Boolean).join(', ') + ' a week'; }],
    ['reminders', 'Reminders', 'bell', () => { const st = calendarState(); return !st ? 'Calendar alerts: sessions, check-in, bedtime' : st.stale ? 'Calendar out of date: download it again' : `Calendar file from ${fmtDate(st.at.slice(0, 10))}`; }],
    ['shoes', 'Shoes', 'shoe', () => { const live = app.shoeStatusFor().filter((x) => !x.shoe.retiredOn); const d = live.find((x) => x.shoe.isDefault) || live[0]; return d ? `${d.shoe.name}: ${U.d(d.km, 0)}${d.level !== 'ok' ? ' · time for new ones soon' : ''}` : 'Track running shoe mileage'; }],
    ['health', 'Health & check-in', 'heart', (p) => { const g = (p.guardrails || []).filter((x) => x.active !== false).length, m = (p.medications || []).length; return g || m ? `${g} condition${g === 1 ? '' : 's'} · ${m} medicine${m === 1 ? '' : 's'} · your check-in` : 'Conditions, injuries, medicines, daily check-in'; }],
    ['report', 'Report for your doctor or physio', 'file', () => 'Check-ins, pain, training, sleep: print or PDF'],
    ['food', 'Food', 'food', () => 'Diet, cuisines, targets'],
    ['shop', 'Region & stores', 'cart', (p) => `${REGIONS[regionOf(p)]?.label} · ${myStores(p).map((x) => x.label).join(', ')}`],
    ['location', 'Place & weather', 'pin', (p) => p.location?.name || 'Not set'],
  ]],
  ['Connections', [
    ['devices', 'Devices & apps', 'activity', (p) => ((p.tracking?.trackers || []).length ? 'Set up' : 'Watch, phone, apps, files')],
    ['sync', 'Phone + laptop sync', 'refresh', () => { const c = sync.config(), st = sync.getStatus(); return !c?.token ? 'Off' : st.state === 'error' ? 'Problem: tap to fix' : `On · ${c.owner}/${c.repo}${st.at ? ` · ${ago(st.at)}` : ''}`; }],
    ['data', 'Backups & your data', 'download', () => { const l = bk.lastBackup(); return l ? `Last backup ${ago(l.at)}` : 'No backup yet'; }],
    ['privacy', 'Privacy & permissions', 'lock', () => `${SERVICES.filter((x) => allowed(x.id)).length} of ${SERVICES.length} outside services on`],
  ]],
  ['App', [
    ['legal', 'Appearance, language & about', 'info', () => `Theme, ${i18n.label()}, home screen, disclaimer`],
  ]],
];
const ITEMS = Object.fromEntries(GROUPS.flatMap(([, list]) => list.map((x) => [x[0], x])));
const status = (fn, p) => { try { return fn(p); } catch { return ''; } };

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
      <li><a href="${sync.TOKEN_URL}" target="_blank" rel="noopener">Make a token on GitHub</a> (name and permission are filled in). Then set <b>Repository access → Only select repositories → your repository</b>: GitHub can’t fill that in, and without it the app can’t see a private repository. Generate, and copy the token.</li>
      <li>Paste the owner, repository name and token below and press Test. Repeat on each device.</li>
      <li>Optional: open that repository in Claude Code for a free coach that reads and edits the same files.</li></ol></details>
    <form id="sf" class="stack" autocomplete="off">
      <div class="grid2"><label class="field">Owner<input name="owner" value="${c.owner || ''}" placeholder="your-github-username" spellcheck="false" autocapitalize="off"></label><label class="field">Repository<input name="repo" value="${c.repo || ''}" placeholder="fitness-coach-data" spellcheck="false" autocapitalize="off"></label></div>
      <div class="grid2"><label class="field">Branch<input name="branch" value="${c.branch || 'main'}"></label><label class="field">Folder<input name="dir" value="${c.dir || 'app-data'}"></label></div>
      <label class="field">Fine-grained token ${c.token ? html`<span class="small muted">(saved …${c.token.slice(-4)})</span>` : ''}<input name="token" type="password" placeholder="${c.token ? 'Leave blank to keep the saved token' : 'github_pat_…'}" spellcheck="false" autocapitalize="off"></label>
    </form>
    <div id="sync-err" role="alert" aria-live="polite"></div>
    <div class="row wrap"><button class="btn primary sm" data-act="sync-save" type="button">Test & connect</button>${c.token ? html`<button class="btn sm" data-act="sync-now" type="button">${icon('refresh', 16)} Sync now</button><button class="btn ghost sm danger" data-act="sync-off" type="button">Disconnect</button>` : ''}</div>
    <div class="small ${st.state === 'error' ? '' : 'muted'}" style="${st.state === 'error' ? 'color:var(--bad)' : ''}">Status: ${st.message || st.state}${st.at ? ` · ${new Date(st.at).toLocaleString()}` : ''}</div>
  </div>`;
}

function sectionBody(id, p, theme) {
  switch (id) {
    case 'account': return accountCard();
    case 'ai': return aiSection();
    case 'about': return html`${secAbout(p)}<hr class="sep">${secGoals(p)}`;
    case 'training': return html`${weekCard()}<hr class="sep">${secTraining(p)}<hr class="sep">${secEquipment(p)}`;
    case 'health': return html`${secHealth(p)}<p class="small muted" style="margin-top:10px">Seeing a doctor or physio? <a href="#/report">Print a summary</a> of your conditions, check-ins, training and sleep.</p>`;
    case 'food': return secFood(p);
    case 'shop': return secShop(p);
    case 'location': return secPlace(p);
    case 'devices': return devicesCard();
    case 'sync': return syncSection();
    case 'data': return html`<div class="stack">${backupCard()}<hr class="sep">
      <button class="btn danger sm" data-act="wipe" type="button" style="justify-self:start">${icon('trash', 16)} Remove my profile and data from this device</button></div>`;
    case 'privacy': return privacyPanel();
    case 'shoes': return shoesPanel();
    case 'reminders': return remindersPanel();
    case 'legal': return html`<div class="stack">
      <div class="field"><span>Appearance</span>${seg('theme', [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], theme)}</div>
      ${langField()}
      <div class="row wrap"><button class="btn ghost sm" data-act="regen" type="button">${icon('refresh', 16)} Rebuild plan</button></div>
      ${installCard()}<div class="small">${DISCLAIMER.map((x) => html`<p>${x}</p>`)}
      <p class="muted">Open Fitness Coach is open source (MIT). Data and services: Open-Meteo (CC BY 4.0), OpenStreetMap contributors (ODbL), OpenFreeMap, OSRM / FOSSGIS, BRouter, Open Food Facts (ODbL), MapLibre, ZXing, Lucide icons; AI by Anthropic, OpenAI or Google with your own key.</p>
      <p class="muted">Version <span data-app-version>…</span> · <a href="https://github.com/${APP_REPO}" target="_blank" rel="noopener">Source code</a> · <a href="https://github.com/${APP_REPO}/issues/new/choose" target="_blank" rel="noopener">Report a problem or suggest an idea</a></p></div></div>`;
    default: return '';
  }
}

export function render(params) {
  const p = app.profile() || defaultProfile();
  const theme = store.local('theme', 'auto');
  const item = ITEMS[params.s];
  if (item) {
    return html`<a class="btn ghost sm" href="#/settings" style="margin:8px 0 2px;padding-left:4px">${icon('left', 16)} Settings</a>
      <h1 style="margin:2px 0 12px">${item[1]}</h1>
      <section class="card" id="s-${item[0]}">${sectionBody(item[0], p, theme)}</section>
      <div style="height:24px"></div>`;
  }
  return html`
  <h1 style="margin:8px 0 6px">Settings</h1>
  ${GROUPS.map(([name, list]) => html`<div class="set-group">${name}</div>
    <div class="card set-list">${list.map(([id, title, ic, fn]) => html`<a class="li set-row" href="${id === 'report' ? '#/report' : `#/settings?s=${id}`}">${icon(ic, 20)}<div class="grow"><div class="t">${title}</div><div class="s">${status(fn, p)}</div></div>${icon('right', 18)}</a>`)}</div>`)}
  <div style="height:24px"></div>`;
}

// The release is the offline cache's name (VERSION in sw.js); before that cache exists, read sw.js.
async function appVersion() {
  const re = /ofc-(\d{4}-\d{2}-\d{2}-\d{4})/;
  try {
    const k = (await globalThis.caches?.keys()) || [];
    const hit = k.map((x) => x.match(re)).find(Boolean);
    if (hit) return hit[1];
    const m = (await (await fetch('sw.js', { cache: 'no-store' })).text()).match(re);
    return m ? m[1] : 'unknown';
  } catch { return 'unknown'; }
}

export function bind(root, params) {
  bindProfileForm(root);
  backupMounted(root);
  privacyMounted(root);
  const ver = $('[data-app-version]', root);
  if (ver) appVersion().then((v) => { ver.textContent = v; });
  const prevSeg = root._segChange;
  bindSegs(root, (name, v, b) => { if (name === 'theme') { store.setLocal('theme', v === 'auto' ? null : v); import('../main.js').then((m) => m.applyTheme()); return; } prevSeg?.(name, v, b); });
  const oninputPrev = root.oninput;
  root.oninput = (e) => { if (aiInput(e)) return; return oninputPrev?.(e); };
  const onchangeProfile = root.onchange;
  root.onchange = async (e) => {
    const t = e.target;
    if (await langChange(e)) return;
    if (await remindersChange(e)) return;
    if (await aiChange(e)) return;
    if (await backupChange(e)) return;
    if (await privacyChange(e)) return;
    if (await guideChange(e)) return;
    return onchangeProfile?.(e);
  };
  root.onsubmit = async (e) => { if (await shoesSubmit(e)) return; };
  root.onclick = async (e) => {
    if (await shoesClick(e)) return;
    if (await remindersClick(e)) return;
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
      const { owner, repo } = sync.parseRepo(d.owner, d.repo);
      const cfg = { owner, repo, branch: d.branch || 'main', dir: d.dir || 'app-data', token: (d.token || prev.token || '').replace(/\s+/g, '') };
      const errEl = $('#sync-err', root);
      const showErr = (e) => { errEl.innerHTML = String(html`<div class="msg warning">${icon('alert', 18, 'ic')}<div>${e.message}${e.fix === 'access' || e.fix === 'token' ? html`<div style="margin-top:6px"><a href="${e.fix === 'access' ? sync.TOKENS_URL : sync.TOKEN_URL}" target="_blank" rel="noopener">${e.fix === 'access' ? 'Open your GitHub tokens' : 'Make a new token'} ${icon('external', 12)}</a></div>` : ''}</div></div>`); };
      errEl.innerHTML = '';
      if (!cfg.owner || !cfg.repo || !cfg.token) { showErr(new Error('Owner, repository and token are all needed.')); return; }
      await busy(b, async () => { try {
        const info = await sync.testConnection(cfg);
        if (!info.private) throw new Error('That repository is PUBLIC. Your health data must go in a private repository: make it private on GitHub, then try again.');
        if (!info.canPush) throw new Error('The token can read but not write. Give it Contents: Read and write.');
        sync.setConfig({ ...cfg, branch: d.branch || info.defaultBranch || 'main' });
        sync.startAutoSync();
        await sync.syncNow({ reason: 'connected' });
        toast(sync.getStatus().state === 'ok' ? 'Connected and synced' : sync.getStatus().message);
        root.innerHTML = String(render(params)); bind(root, params);
      } catch (e) { showErr(e); } }, 'Testing…');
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
