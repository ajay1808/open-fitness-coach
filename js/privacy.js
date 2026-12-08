// What this app connects to, and the user's choices. Outside services stay off until the user
// allows them: setup asks up front, and anything still off is asked for in place, with what it
// sends and to whom. Connections the user sets up themselves (AI coach, sync, intervals.icu,
// Garmin, Google Drive) count as consent by setup; Settings → Privacy lists them and how to stop
// each. The app itself has no server, no account, no analytics and no ads.
import * as store from './store.js';
import { html } from './lib/html.js';

export const PRIVACY_URL = 'https://github.com/ajay1808/open-fitness-coach/blob/main/PRIVACY.md';

export const SERVICES = [
  { id: 'weather', name: 'Weather and air quality', who: 'Open-Meteo (Switzerland)', sends: 'the coordinates of your home location (no name or account)',
    for: 'the best time to run, what to wear, and heat, wind and air-quality advice', policy: ['Open-Meteo terms & privacy', 'https://open-meteo.com/en/terms'] },
  { id: 'maps', name: 'Maps, routes and place search', who: 'OpenFreeMap (map tiles), FOSSGIS and BRouter (route finding), OpenStreetMap Nominatim (place search), Open-Meteo (hills) and unpkg.com (the map code)',
    sends: 'the map area you look at, the points of routes you plan, and places you search for', for: 'the route planner and finding your home by name',
    policy: ['OpenStreetMap privacy policy', 'https://osmfoundation.org/wiki/Privacy_Policy'] },
  { id: 'food', name: 'Barcode lookup', who: 'Open Food Facts (France), and unpkg.com for the scanner code on browsers without a built-in one',
    sends: 'the barcode number you scan', for: 'nutrition facts for packaged food', policy: ['Open Food Facts privacy', 'https://world.openfoodfacts.org/privacy'] },
  { id: 'voice', name: 'Voice typing', who: 'your browser’s speech service (Google for Chrome, Apple for Safari)',
    sends: 'what you say while the microphone is on', for: 'dictating meals instead of typing', policy: null },
];
export const SERVICE_BY_ID = Object.fromEntries(SERVICES.map((s) => [s.id, s]));

const choices = () => store.prefs().privacy || {};
export const allowed = (id) => choices()[id] === true;
export const decided = () => !!choices().decidedAt;

export async function setChoices(next) {
  const pr = store.prefs();
  await store.put({ ...pr, privacy: { ...choices(), ...next, decidedAt: new Date().toISOString() } });
}

// One line for the consent sheet and the settings list.
export const describe = (s) => `Sends ${s.sends} to ${s.who}, for ${s.for}.`;

// Ask in place. Resolves true if allowed (now or before).
export async function askConsent(id) {
  if (allowed(id)) return true;
  const s = SERVICE_BY_ID[id];
  const { sheet } = await import('./ui.js');
  return new Promise((resolve) => {
    let answer = false;
    const sh = sheet({ title: `Turn on ${s.name.toLowerCase()}?`,
      body: html`<div class="stack"><p style="margin:0">${describe(s)}</p>
        <p class="small muted" style="margin:0">Like any website, the service also sees your IP address (an approximate location). Nothing else from your log is sent. You can turn this off any time in Settings → Privacy.</p>
        ${s.policy ? html`<a class="small" href="${s.policy[1]}" target="_blank" rel="noopener">${s.policy[0]}</a>` : ''}</div>`,
      footer: html`<button class="btn ghost" data-close type="button">Not now</button><button class="btn primary" data-ok type="button">Turn on</button>`,
      onMount: (el) => { el.querySelector('[data-ok]').onclick = async () => { answer = true; await setChoices({ [id]: true }); sh.close(); }; },
      onClose: () => resolve(answer) });
  });
}

// A placeholder where an outside service would show something, with a button to turn it on.
export const consentLine = (id, what) => html`<div class="consent-line small"><span class="muted">${what} is off: it needs ${SERVICE_BY_ID[id].who.split(' (')[0]}.</span> <button class="btn sm ghost" data-consent="${id}" type="button">Turn on</button></div>`;

// Any [data-consent] button anywhere: ask, then the store change re-renders the view.
export function installConsentButtons() {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-consent]');
    if (!b) return;
    e.stopPropagation();
    askConsent(b.dataset.consent);
  }, true);
}

// Browser permissions the app may ask for, and when. Used by the setup step and Settings.
export const BROWSER_PERMISSIONS = [
  { id: 'persistent-storage', name: 'Keep data safe from cleanup', when: 'Now, if you tap the button', why: 'Stops the browser from deleting your log when the device runs low on space.' },
  { id: 'geolocation', name: 'Location', when: 'Only if you tap “Use my current location”', why: 'Sets your home area once, for weather and routes. The app never tracks you.' },
  { id: 'camera', name: 'Camera', when: 'When you scan a barcode or photograph a meal or label', why: 'Images stay on the device, except a meal photo you choose to send to the AI coach.' },
  { id: 'clipboard', name: 'Clipboard', when: 'Only when you tap Paste or Copy', why: 'To paste a key you copied, or copy a file to set something up.' },
];

export async function permissionState(id) {
  try {
    if (id === 'persistent-storage') return (await navigator.storage?.persisted?.()) ? 'granted' : 'prompt';
    if (id === 'clipboard') return 'prompt';
    const r = await navigator.permissions.query({ name: id });
    return r.state;
  } catch { return 'unknown'; }
}

export async function askPersistence() {
  try { const ok = await navigator.storage?.persist?.(); store.setLocal('persistAsked', true); return !!ok; } catch { return false; }
}
