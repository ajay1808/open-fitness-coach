// "Devices & apps": three quick questions (what you track with, your phone, what you already
// have), then a personal step-by-step guide with the actions inline: links that open the right
// page, a paste-and-connect box for intervals.icu, the file importer. Steps tick themselves off
// when the app can tell they're done (connected, key saved), or the user ticks them.
import { LOCALE } from '../lib/dates.js';
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as sync from '../sync.js';
import { TRACKERS, TRACKER_GROUPS, TRACKER_BY_ID, ACCOUNTS, buildGuide, guessPhone } from '../data/devices.js';
import { icuConfig, setIcuConfig, testIcu, syncIcu } from './devices.js';
import { garminWorkflow } from './garmin.js';
import { importSheet } from './import-ui.js';
import { APP_REPO } from '../config.js';
import { defaultProfile } from '../views/profile-form.js';
import { html, raw, esc } from '../lib/html.js';
import { icon, toast, busy, $, $$ } from '../ui.js';

// ---------- answers (saved in the profile, so they follow you across devices) ----------
export function answers() {
  const t = store.profile()?.tracking || {};
  return { trackers: t.trackers || [], phone: t.phone || guessPhone(), accounts: t.accounts || [], asked: !!t.trackers?.length };
}
async function saveAnswers(a) {
  const p = store.profile() || defaultProfile();
  await store.put({ ...p, tracking: { trackers: a.trackers, phone: a.phone, accounts: a.accounts } });
}

let editing = null; // null: open until first answered; true/false once the user chooses

// ---------- step state ----------
const ticks = () => store.local('guideDone', {}) || {};
const ICU_STEP = /^(icu-|companion-|healthsync-|healthfit-icu|fitbit-hc)/;
export function isDone(x, a = answers()) {
  if (x.have && a.accounts.includes(x.have)) return true;
  if (ICU_STEP.test(x.id) && icuConfig()?.key) return true;
  if (/^ai-[1-4]$/.test(x.id) && ai.apiKey()) return true;
  if (/^sync-/.test(x.id) && sync.config()?.token) return true;
  if (/^garmin-d-/.test(x.id) && store.all('workout').some((w) => w.source === 'garmin')) return true; // data arrived: every step worked
  return !!ticks()[x.id];
}
const TRACKED = new Set(['auto', 'files', 'coach', 'sync', 'mcp', 'garmin']);

// The user's data repository on GitHub, from Settings → Sync.
function repo() {
  const c = sync.config();
  if (!c?.owner || !c?.repo) return null;
  const base = `https://github.com/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}`;
  return { base, branch: c.branch || 'main', dir: c.dir || 'app-data' };
}
const workflowYaml = () => garminWorkflow({ appRepo: APP_REPO, dataDir: repo()?.dir });

// Next unfinished setup step across the guide, for the Today reminder.
export function nextStep(a = answers()) {
  if (!a.asked) return null;
  for (const s of buildGuide(a).filter((x) => x.kind === 'auto' || x.kind === 'files')) {
    const i = s.steps.findIndex((x) => !isDone(x, a));
    if (i >= 0) return { section: s, index: i, step: s.steps[i], total: s.steps.length };
  }
  return null;
}

// **bold** and `code` only; everything else escaped.
export const md = (t) => raw(esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>'));
const linkBtn = (l) => (l ? html`<a class="btn sm" href="${l[1]}" target="_blank" rel="noopener">${l[0]} ${icon('external', 14)}</a>` : '');

// ---------- questions ----------
function questions(a) {
  const accounts = ACCOUNTS.filter((x) => x.show(a));
  return html`<div class="dq">
    <div class="dq-q"><div class="dq-h"><span class="dq-n">1</span><div><b>What do you track workouts with?</b><div class="small muted">Pick all that apply.</div></div></div>
      ${TRACKER_GROUPS.map((g) => html`<div class="dq-group"><div class="dq-label">${g}</div><div class="chips">${TRACKERS.filter((t) => t.group === g).map((t) => html`<label class="chip"><input type="checkbox" data-dq="trackers" value="${t.id}" ${a.trackers.includes(t.id) ? 'checked' : ''}>${t.name}</label>`)}</div></div>`)}</div>
    <div class="dq-q"><div class="dq-h"><span class="dq-n">2</span><div><b>Which phone do you use?</b><div class="small muted">Some watches only work with one kind.</div></div></div>
      <div class="chips" role="radiogroup">${[['iphone', 'iPhone'], ['android', 'Android']].map(([v, l]) => html`<label class="chip"><input type="radio" name="dq-phone" data-dq="phone" value="${v}" ${a.phone === v ? 'checked' : ''}>${l}</label>`)}</div></div>
    <div class="dq-q"><div class="dq-h"><span class="dq-n">3</span><div><b>Which of these do you already have?</b><div class="small muted">None are required. This picks the easiest route for you.</div></div></div>
      <div class="chips">${accounts.map((x) => html`<label class="chip"><input type="checkbox" data-dq="accounts" value="${x.id}" ${a.accounts.includes(x.id) ? 'checked' : ''}>${x.name}<span class="chip-hint">${x.hint}</span></label>`)}</div></div>
    ${a.asked ? html`<button class="btn primary sm" data-dg="q-done" type="button" style="justify-self:start">${icon('check', 16)} Done</button>` : ''}
  </div>`;
}

function summary(a) {
  const names = [...a.trackers.map((id) => TRACKER_BY_ID[id]?.name), a.phone === 'iphone' ? 'iPhone' : a.phone === 'android' ? 'Android' : null, ...a.accounts.map((id) => ACCOUNTS.find((x) => x.id === id)?.name)].filter(Boolean);
  return html`<div class="row wrap dq-sum"><span class="small muted">You use:</span>${names.map((n) => html`<span class="pill">${n}</span>`)}<button class="btn sm ghost" data-dg="q-edit" type="button">${icon('edit', 14)} Change</button></div>`;
}

// ---------- guide ----------
function actHtml(act, done) {
  if (act === 'icu') {
    const c = icuConfig();
    if (c?.key) return html`<div class="gact"><div class="row wrap"><span class="pill good">${icon('check', 14)} Connected${c.name ? `: ${c.name}` : ''}</span><span class="small muted">${c.lastSync ? `Last sync ${new Date(c.lastSync).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'Not synced yet'}</span></div>
      <div class="row wrap"><button class="btn sm" data-dg="icu-sync" type="button">${icon('refresh', 16)} Sync now</button><button class="btn sm ghost" data-dg="icu-back" type="button">Re-import 12 weeks</button><button class="btn sm ghost" data-dg="icu-off" type="button">Disconnect</button></div></div>`;
    return html`<div class="gact"><input id="icu-key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="intervals.icu API key" aria-label="intervals.icu API key" style="width:100%">
      <div class="row wrap"><button class="btn sm" data-dg="paste" type="button">${icon('copy', 16)} Paste</button><button class="btn sm teal" data-dg="icu-connect" type="button">${icon('check', 16)} Connect</button></div>
      <span class="small muted">${icon('lock', 12)} The key stays on this device and is only sent to intervals.icu.</span></div>`;
  }
  if (act === 'import') return html`<div class="gact"><button class="btn sm teal" data-dg="import" type="button" style="justify-self:start">${icon('upload', 16)} Import files</button></div>`;
  if (act === 'log') return html`<div class="gact"><a class="btn sm" href="#/today" style="justify-self:start">Go to Today ${icon('right', 14)}</a></div>`;
  if (act === 'ai') return done ? '' : html`<div class="gact"><a class="btn sm" href="#/settings?s=ai" style="justify-self:start">Open AI coach settings ${icon('right', 14)}</a></div>`;
  if (act === 'sync') return done ? '' : html`<div class="gact"><a class="btn sm" href="#/settings?s=sync" style="justify-self:start">Open sync settings ${icon('right', 14)}</a></div>`;
  if (act?.startsWith('gh-')) {
    if (done) return '';
    const r = repo();
    // Without sync there's no repository to link to: say so once, on the first GitHub step.
    if (!r) return act === 'gh-secret' ? html`<div class="gact"><span class="small muted">Set up phone + laptop sync first, so the app knows your repository. The buttons for this step and the next two appear then.</span><a class="btn sm" href="#/settings?s=sync" style="justify-self:start">Open sync settings ${icon('right', 14)}</a></div>` : '';
    if (act === 'gh-secret') return html`<div class="gact"><div class="row wrap"><a class="btn sm" href="${r.base}/settings/secrets/actions/new" target="_blank" rel="noopener">Open repository secrets ${icon('external', 14)}</a><button class="btn sm ghost" data-dg="copy" data-copy="GARMIN_TOKEN" type="button">${icon('copy', 16)} Copy the name</button></div></div>`;
    if (act === 'gh-workflow') {
      const yaml = workflowYaml();
      const url = `${r.base}/new/${encodeURIComponent(r.branch)}?filename=${encodeURIComponent('.github/workflows/garmin-sync.yml')}&value=${encodeURIComponent(yaml)}`;
      return html`<div class="gact"><div class="row wrap"><a class="btn sm" href="${url}" target="_blank" rel="noopener">Add the job on GitHub ${icon('external', 14)}</a><button class="btn sm ghost" data-dg="copy" data-copy="${yaml}" type="button">${icon('copy', 16)} Copy the file</button></div>
        <details class="gmore"><summary>Show the file (if GitHub opens it empty, paste this)</summary><pre class="code">${yaml}</pre></details></div>`;
    }
    if (act === 'gh-run') return html`<div class="gact"><a class="btn sm" href="${r.base}/actions/workflows/garmin-sync.yml" target="_blank" rel="noopener" style="justify-self:start">Open the job ${icon('external', 14)}</a></div>`;
  }
  return '';
}

function stepHtml(x, i, { next, tickable, a }) {
  const done = tickable && isDone(x, a);
  return html`<li class="gstep ${done ? 'done' : ''} ${next ? 'next' : ''}">
    ${tickable ? html`<button class="gnum" type="button" data-gtick="${x.id}" aria-pressed="${done}" aria-label="Step ${i + 1}: mark as ${done ? 'not done' : 'done'}">${done ? icon('check', 16) : i + 1}</button>` : html`<span class="gnum dot" aria-hidden="true"></span>`}
    <div class="gbody">${next ? html`<span class="gnext">Next</span>` : ''}<div class="gtext">${md(x.t)}</div>
      ${x.link && !done ? html`<div class="gact">${linkBtn(x.link)}</div>` : ''}${done && x.act !== 'icu' ? '' : actHtml(x.act, done)}</div></li>`;
}

function stepsHtml(steps, { tickable, a }) {
  const next = tickable ? steps.find((x) => !isDone(x, a)) : null;
  return html`<ol class="gsteps">${steps.map((x, i) => stepHtml(x, i, { next: x === next, tickable, a }))}</ol>`;
}

function sectionHtml(s, a) {
  const tickable = TRACKED.has(s.kind);
  const done = tickable ? s.steps.filter((x) => isDone(x, a)).length : 0;
  const all = tickable && s.steps.length && done === s.steps.length;
  return html`<section class="gsec ${all ? 'complete' : ''}" id="g-${s.id}">
    <div class="gsec-h"><h4>${all ? html`${icon('check', 18)} ` : ''}${s.title}</h4>${s.badge ? html`<span class="pill ${s.kind === 'auto' ? 'good' : 'teal'}">${s.badge}</span>` : ''}</div>
    ${s.why ? html`<p class="small muted gwhy">${s.why}</p>` : ''}
    ${s.note ? html`<div class="msg small">${icon('info', 16, 'ic')}<div>${md(s.note)}</div></div>` : ''}
    ${tickable && s.steps.length > 1 ? html`<div class="gprog" aria-label="${done} of ${s.steps.length} steps done"><div class="bar"><i style="width:${(done / s.steps.length) * 100}%"></i></div><span class="small muted">${done} of ${s.steps.length} done</span></div>` : ''}
    ${s.steps.length ? stepsHtml(s.steps, { tickable, a }) : ''}
    ${s.bulk ? html`<details class="gmore"><summary>Your whole history at once</summary><p class="small">${md(s.bulk.t)}</p>${linkBtn(s.bulk.link)}</details>` : ''}
    ${s.facts ? html`<details class="gmore"><summary>${icon('lock', 14)} What this does and where your data goes</summary><ul class="small gfacts">${s.facts.map((f) => html`<li>${md(f)}</li>`)}</ul></details>` : ''}
    ${s.alt ? html`<details class="gmore"><summary>${s.alt.title}</summary>${s.alt.groups.map((g) => html`<div class="small" style="margin-top:8px"><b>${g.name}</b></div>${stepsHtml(g.steps, { tickable: false, a })}${g.bulk ? html`<p class="small muted">${md(g.bulk.t)}</p>` : ''}`)}</details>` : ''}
  </section>`;
}

export function guideHtml(a = answers()) {
  return html`<div class="guide">${buildGuide(a).map((s) => sectionHtml(s, a))}</div>`;
}

// The Settings card.
export function devicesCard() {
  const a = answers();
  const open = editing ?? !a.asked;
  return html`<div class="stack" id="dg">
    <p class="small muted" style="margin:0">No device needed: the plan works with workouts you log by hand. If you use a watch or an app, answer three quick questions and you’ll get the easiest way to bring your workouts in, step by step.</p>
    ${open ? questions(a) : summary(a)}
    ${a.asked ? html`<div id="dguide">${guideHtml(a)}</div>` : ''}
    <div class="row wrap"><button class="btn sm ghost" data-dg="import" type="button">${icon('upload', 16)} Import files (FIT, GPX, TCX, .zip)</button></div>
  </div>`;
}

// Onboarding step: the questions plus a short preview of what's next.
export function devicesStep() {
  const a = answers();
  const sections = a.asked ? buildGuide(a).filter((s) => s.kind !== 'hand') : [];
  return html`<div class="stack" id="dg">${questions({ ...a, asked: false })}
    ${a.asked ? html`<div class="card flat"><b>Your setup</b><ul class="small" style="margin:6px 0 0;padding-left:18px">${sections.map((s) => html`<li>${s.title}${s.badge ? html` <span class="muted">· ${s.badge}</span>` : ''}${TRACKED.has(s.kind) && s.steps.length ? html` <span class="muted">· ${s.steps.length} step${s.steps.length > 1 ? 's' : ''}</span>` : ''}</li>`)}</ul>
      <p class="small muted" style="margin:8px 0 0">After setup, the steps are in <b>Settings → Devices</b>, and Today reminds you until you’re done.</p></div>` : html`<p class="small muted" style="margin:0">Skip this if you’ll log workouts by hand.</p>`}</div>`;
}

// ---------- events (views call these from their own handlers; they return true when handled) ----------
export async function guideChange(e) {
  const t = e.target;
  if (!t.dataset?.dq) return false;
  const root = t.closest('#dg') || document;
  const a = answers();
  if (t.dataset.dq === 'trackers') {
    // "Nothing" and real devices exclude each other.
    if (t.value === 'none' && t.checked) $$('input[data-dq=trackers]', root).forEach((x) => { if (x !== t) x.checked = false; });
    else if (t.checked) { const n = $('input[data-dq=trackers][value=none]', root); if (n) n.checked = false; }
  }
  const picked = (k) => $$(`input[data-dq=${k}]`, root).filter((x) => x.checked).map((x) => x.value);
  const next = { trackers: picked('trackers'), phone: picked('phone')[0] || a.phone, accounts: picked('accounts') };
  // Keep answers that are hidden for this combination (e.g. HealthFit when Apple Watch is unticked).
  next.accounts = [...new Set([...next.accounts, ...a.accounts.filter((id) => !$(`input[data-dq=accounts][value="${id}"]`, root))])];
  editing = true;
  await saveAnswers(next);
  return true;
}

const redrawGuide = () => { const g = document.getElementById('dguide'); if (g) g.innerHTML = String(guideHtml()); };

export async function guideClick(e) {
  const tick = e.target.closest('[data-gtick]');
  if (tick) {
    const t = ticks(); const id = tick.dataset.gtick;
    if (t[id]) delete t[id]; else t[id] = true;
    store.setLocal('guideDone', t);
    redrawGuide();
    document.querySelector(`[data-gtick="${id}"]`)?.focus();
    return true;
  }
  const b = e.target.closest('[data-dg]');
  if (!b) return false;
  const act = b.dataset.dg;
  const root = b.closest('#dg') || document;
  if (act === 'q-edit') { editing = true; refreshCard(); return true; }
  if (act === 'q-done') { editing = false; refreshCard(); document.getElementById('dguide')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return true; }
  if (act === 'import') { importSheet(); return true; }
  if (act === 'copy') {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast(b.dataset.copy.length > 40 ? 'Copied the file' : `Copied ${b.dataset.copy}`); }
    catch { toast('Couldn’t copy here. Select the text and copy it yourself.'); }
    return true;
  }
  if (act === 'paste') {
    try {
      const txt = (await navigator.clipboard.readText()).trim();
      if (!txt) throw new Error('empty');
      $('#icu-key', root).value = txt;
      toast('Pasted. Now tap Connect.');
    } catch { $('#icu-key', root)?.focus(); toast('Press and hold the box, then tap Paste'); }
    return true;
  }
  if (act === 'icu-connect') {
    const key = $('#icu-key', root)?.value.trim() || '';
    if (!key) { $('#icu-key', root)?.focus(); toast('Paste the API key from intervals.icu first (step above)'); return true; }
    if (key.length < 15 || /\s/.test(key)) { toast('That doesn’t look like an API key. Copy it again from Developer Settings → API Key → View.'); return true; }
    await busy(b, async () => {
      const who = await testIcu(key);
      setIcuConfig({ key, name: who.name, athleteId: who.id, lastSync: null });
      const r = await syncIcu({ days: 84 });
      toast(r.added || r.wellness ? `Connected. ${r.added} activities and ${r.wellness} days of sleep/recovery came in${r.skippedStrava ? `; ${r.skippedStrava} from Strava skipped` : ''}.` : 'Connected. Nothing in the last 12 weeks yet: new activities arrive after your watch syncs.', { ms: 6000 });
      redrawGuide();
    }, 'Connecting…');
    return true;
  }
  if (act === 'icu-sync' || act === 'icu-back') {
    await busy(b, async () => {
      const r = await syncIcu(act === 'icu-back' ? { days: 84 } : {});
      toast(`${r.added} new, ${r.merged} merged, ${r.wellness} days of sleep/recovery${r.skippedStrava ? ` · ${r.skippedStrava} from Strava skipped` : ''}`);
      redrawGuide();
    }, 'Syncing…');
    return true;
  }
  if (act === 'icu-off') { setIcuConfig(null); toast('Disconnected. Activities already imported stay.'); redrawGuide(); return true; }
  return false;
}

function refreshCard() {
  const el = document.getElementById('dg');
  if (el) el.outerHTML = String(devicesCard());
}
