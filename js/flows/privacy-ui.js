// "Privacy & permissions": the setup step and the Settings card. Says plainly what stays on the
// device, what each outside service receives, which browser permissions the app may ask for and
// when, and (in Settings) which connections are on and how to stop each.
import * as store from '../store.js';
import * as ai from '../ai.js';
import * as sync from '../sync.js';
import { SERVICES, BROWSER_PERMISSIONS, PRIVACY_URL, allowed, setChoices, describe, permissionState, askPersistence } from '../privacy.js';
import { icuConfig } from './devices.js';
import * as bk from './backup.js';
import { html } from '../lib/html.js';
import { icon, toast, $$ } from '../ui.js';

const STATE = { granted: ['good', 'Allowed'], prompt: ['', 'Asks first'], denied: ['bad', 'Blocked in browser settings'], unknown: ['', ''] };

function connections() {
  const icu = icuConfig();
  const s = sync.config();
  const garmin = store.all('workout').some((w) => w.source === 'garmin');
  const list = [
    { name: `AI coach${ai.providerInfo() ? ` (${ai.providerInfo().company})` : ''}`, on: !!ai.apiKey(), detail: ai.providerInfo() ? `Your messages and the data each coach needs go to ${ai.providerInfo().host}, billed to your key.` : 'Claude, OpenAI or Gemini, with your own key. Each coach sees only the data its job needs.', stop: 'Settings → AI coach → Remove, and delete the key in your AI company’s account.' },
    { name: 'Private sync (GitHub)', on: !!s?.token, detail: s?.token ? `Your data is saved in ${s.owner}/${s.repo}.` : 'Saves your data in a private repository you own.', stop: 'Settings → Sync → Disconnect, and delete the token on GitHub.' },
    { name: 'intervals.icu', on: !!icu?.key, detail: 'Reads activities and sleep/recovery from your intervals.icu account.', stop: 'Settings → Devices → Disconnect, and delete the API key in intervals.icu.' },
    { name: 'Garmin direct (GitHub Action)', on: garmin, detail: 'A job in your repository fetches Garmin data; this app never sees the token.', stop: 'Delete .github/workflows/garmin-sync.yml and the GARMIN_TOKEN secret, and revoke the token in Garmin Connect.' },
    ...(bk.driveEnabled() ? [{ name: 'Google Drive backups', on: !!store.local('driveLinked'), detail: 'Backups in the folder this app created; it can’t see other files.', stop: 'Settings → Your data → Disconnect, and remove the app at myaccount.google.com/permissions.' }] : []),
    { name: 'Backup folder', on: !!bk.folder(), detail: bk.folder() ? `Daily backups to ${bk.folder().name} on this computer.` : 'Backups to a folder you pick.', stop: 'Settings → Your data → Stop.' },
  ];
  return html`<div class="pv-list">${list.map((c) => html`<div class="pv-row"><span class="pill ${c.on ? 'good' : ''}">${c.on ? 'On' : 'Off'}</span><div><b>${c.name}</b><div class="small muted">${c.detail}${c.on ? html` <b>To stop:</b> ${c.stop}` : ''}</div></div></div>`)}</div>`;
}

export function privacyPanel({ setup = false } = {}) {
  return html`<div class="stack" id="pv">
    <ul class="pv-promise small">
      <li>${icon('lock', 16)} <span>Your log stays <b>on your devices</b>, encrypted with your password. No server, no ads, no analytics, no tracking.</span></li>
      <li>${icon('check', 16)} <span>Nothing goes to an outside service unless you turn it on below, or set up a connection yourself.</span></li>
      <li>${icon('info', 16)} <span>Open source: anyone can check what it does. <a href="${PRIVACY_URL}" target="_blank" rel="noopener">Read the privacy policy</a>.</span></li>
    </ul>

    <div><h4 style="margin:0">Outside services</h4><p class="small muted" style="margin:2px 0 0">Off until you turn them on. Each gets only what it needs.</p></div>
    <div class="pv-list">${SERVICES.map((s) => (setup
      // Setup: one line each, the detail folded away.
      ? html`<div class="pv-row pv-svc"><input type="checkbox" class="switch" id="pv-${s.id}" data-pv="${s.id}" ${allowed(s.id) ? 'checked' : ''}>
        <div><label for="pv-${s.id}" style="cursor:pointer"><b>${s.name}</b><div class="small muted">Used for ${s.for}.</div></label>
          <details class="small muted"><summary style="cursor:pointer">What’s sent, and to whom</summary>${describe(s)}${s.policy ? html` <a href="${s.policy[1]}" target="_blank" rel="noopener">${s.policy[0]}</a>` : ''}</details></div></div>`
      : html`<label class="pv-row pv-svc"><input type="checkbox" class="switch" data-pv="${s.id}" ${allowed(s.id) ? 'checked' : ''}>
      <div><b>${s.name}</b><div class="small muted">${describe(s)}${s.policy ? html` <a href="${s.policy[1]}" target="_blank" rel="noopener">${s.policy[0]}</a>` : ''}</div></div></label>`))}</div>
    ${setup ? html`<div class="row wrap"><button class="btn sm" data-pvact="all" type="button">${icon('check', 16)} Turn all on</button><span class="small muted">Or leave them off: the app asks again where each is needed.</span></div>` : ''}

    <details class="gmore" ${setup ? '' : 'open'}><summary><b>Browser permissions</b>: asked only when you use the feature</summary>
    <div class="pv-list" style="margin-top:8px">${BROWSER_PERMISSIONS.map((p) => html`<div class="pv-row"><span class="pill" data-perm="${p.id}">…</span><div><b>${p.name}</b><div class="small muted">${p.when}. ${p.why}</div>
      ${p.id === 'persistent-storage' ? html`<button class="btn sm teal" data-pvact="persist" type="button" style="margin-top:6px">${icon('lock', 14)} Keep my data safe</button>` : ''}</div></div>`)}</div></details>

    ${setup ? '' : html`<div><h4 style="margin:0">Your connections</h4><p class="small muted" style="margin:2px 0 0">Ones you set up yourself. Keys and tokens stay on each device and are never in backups or synced data.</p></div>${connections()}`}
  </div>`;
}

export async function privacyMounted(root) {
  for (const el of $$('[data-perm]', root)) {
    const st = await permissionState(el.dataset.perm);
    const [cls, label] = STATE[st] || STATE.unknown;
    el.className = `pill ${cls}`;
    el.textContent = label || 'Asks first';
    if (el.dataset.perm === 'persistent-storage' && st === 'granted') { const b = root.querySelector('[data-pvact=persist]'); if (b) b.hidden = true; }
  }
}

export async function privacyChange(e) {
  const t = e.target;
  if (!t.dataset?.pv) return false;
  await setChoices({ [t.dataset.pv]: t.checked });
  toast(t.checked ? 'Turned on' : 'Turned off');
  return true;
}

export async function privacyClick(e) {
  const b = e.target.closest('[data-pvact]');
  if (!b) return false;
  if (b.dataset.pvact === 'all') { await setChoices(Object.fromEntries(SERVICES.map((s) => [s.id, true]))); toast('All turned on. Change any of them in Settings → Privacy.'); }
  if (b.dataset.pvact === 'persist') {
    const ok = await askPersistence();
    toast(ok ? 'Done: the browser will keep your data' : 'The browser said no for now. Installing the app to your home screen usually changes that.');
    privacyMounted(document);
  }
  return true;
}
