// App shell: hash router, re-render on data changes (never while you're typing), sync status, theme.
import * as store from './store.js';
import { installConsentButtons } from './privacy.js';
import './flows/install.js'; // listens for the browser's install prompt from the start
import * as sync from './sync.js';
import * as app from './app.js';
import { today, addDays, LOCALE } from './lib/dates.js';
import { html, icon, $, toast } from './ui.js';
import * as todayView from './views/today.js';
import * as foodView from './views/food.js';
import * as trainView from './views/train.js';
import * as runView from './views/run.js';
import * as activityView from './views/activity.js';
import { mainActivity } from './data/activities.js';
import * as progressView from './views/progress.js';
import * as coachView from './views/coach.js';
import * as shopView from './views/shop.js';
import * as racesView from './views/races.js';
import * as settingsView from './views/settings.js';
import * as welcomeView from './views/welcome.js';
import * as reportView from './views/report.js';
import { updateBadge } from './flows/reminders.js';
import * as i18n from './i18n.js';

const VIEWS = { today: todayView, food: foodView, train: trainView, run: runView, activity: activityView, progress: progressView, coach: coachView, shop: shopView, races: racesView, settings: settingsView, report: reportView, welcome: welcomeView };
const TABS = [['today', 'Today', 'today'], ['food', 'Food', 'food'], ['train', 'Train', 'train'], ['run', 'Run', 'run'], ['progress', 'Progress', 'progress'], ['coach', 'Coach', 'coach']];
const TAB_OF = { shop: 'food', races: 'train', report: 'progress' };

const main = () => $('#view');
let current = null;
let pending = false;
let timer = null;
let lastDay = today();

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, q] = h.split('?');
  return { name: name || 'today', params: Object.fromEntries(new URLSearchParams(q || '')) };
}

const typing = () => { const a = document.activeElement; return !!a && main().contains(a) && a.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]),textarea,select'); };

function render({ enter = false } = {}) {
  const { name, params } = parseHash();
  const p = store.profile();
  if ((!p || !p.onboarded) && name !== 'welcome' && name !== 'settings') { location.replace('#/welcome'); return; }
  const view = VIEWS[name] || todayView;
  const el = main();
  try { current?.cleanup?.(); } catch (e) { console.error(e); }
  el.onclick = el.onchange = el.oninput = el.onsubmit = el.onkeydown = null;
  el._segChange = null;
  const y = window.scrollY;
  try {
    el.innerHTML = String(view.render(params));
  } catch (e) {
    console.error(e);
    el.innerHTML = String(html`<div class="empty"><h3>Something broke on this screen</h3><p class="small">${e.message}</p><a class="btn" href="#/today">Back to Today</a></div>`);
    current = { name, params, view: {}, cleanup: null };
    return;
  }
  if (enter) { el.classList.remove('view-enter'); void el.offsetWidth; el.classList.add('view-enter'); window.scrollTo(0, 0); } else window.scrollTo(0, y);
  let cleanup = null;
  try { cleanup = view.bind?.(el, params, { enter }); } catch (e) { console.error(e); }
  current = { name, params, view, cleanup };
  drawNav();
  const tab = TAB_OF[name] || name;
  document.querySelectorAll('.tab').forEach((t) => { if (t.dataset.tab === tab) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current'); });
  document.title = `${i18n.t(view.title || 'Coach')} · Open Fitness Coach`;
  $('#nav').hidden = name === 'welcome';
}

function scheduleRender() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (current?.view?.live === false) return;
    if (typing()) { pending = true; return; }
    render();
  }, 90);
}

// The fourth tab follows your main activity: Run, Badminton, Ride, Fitness…
let navKey = '';
function drawNav() {
  const a = mainActivity(store.profile() || {});
  const tabs = TABS.map((t) => (t[0] === 'run' ? (a.view === 'run' ? ['run', a.tab, 'run'] : ['activity', a.tab, a.icon]) : t));
  const key = JSON.stringify(tabs);
  if (key === navKey) return;
  navKey = key;
  $('#nav').innerHTML = String(html`${tabs.map(([id, label, ic]) => html`<a class="tab" data-tab="${id}" href="#/${id}">${icon(ic, 22)}<span>${label}</span></a>`)}`);
}

function buildChrome() {
  drawNav();
  $('#settings-btn').innerHTML = String(icon('settings', 22));
  const top = $('#top');
  addEventListener('scroll', () => top.classList.toggle('scrolled', scrollY > 4), { passive: true });
  $('#sync-btn').onclick = () => {
    if (!sync.config()?.token) { location.hash = '#/settings?s=sync'; return; }
    sync.syncNow({ reason: 'manual' }).then(() => { const s = sync.getStatus(); toast(s.state === 'ok' ? 'Synced with your private repo' : s.message); });
  };
  drawSync(sync.getStatus());
  sync.onStatus(drawSync);
}

function drawSync(s) {
  const label = { off: 'Sync off: data is on this device only', ok: `Synced ${s.at ? new Date(s.at).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' }) : ''}`, syncing: 'Syncing…', error: `Sync error: ${s.message}`, offline: 'Offline: saved on this device' }[s.state] || s.message;
  const b = $('#sync-btn');
  b.innerHTML = String(html`${icon('cloud', 22)}<span class="sync-dot ${s.state}"></span>`);
  b.title = label; b.setAttribute('aria-label', label);
}

export function applyTheme() {
  const t = store.local('theme', 'auto');
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
}

// Keep the plan rolling forward without user effort.
async function maintainPlan() {
  const p = store.profile();
  if (!p?.onboarded) return;
  const t = today();
  const future = store.all('plan').filter((s) => s.date >= t);
  const last = future.reduce((m, s) => (s.date > m ? s.date : m), '');
  const meta = app.planMeta();
  const stale = !meta || !meta.generatedAt || (Date.now() - Date.parse(meta.generatedAt)) > 7 * 864e5;
  if (!future.length || last < addDays(t, 21) || stale) await app.regeneratePlan({ from: t, reason: 'rolling update' });
}

async function boot() {
  applyTheme();
  await i18n.init(); // before the sign-in screen, so it's in the right language too
  // Each person's data is encrypted until they sign in (views/gate.js).
  await (await import('./views/gate.js')).run();
  buildChrome();
  if (!store.isPersistent()) toast('Private browsing? Data can’t be saved on this device.', { ms: 8000 });
  if (store.local('persistAsked')) navigator.storage?.persist?.().catch(() => {}); // only once the user has asked for it (setup step)
  installConsentButtons();
  render({ enter: true });
  addEventListener('hashchange', () => render({ enter: true }));
  store.subscribe(() => scheduleRender());
  let badgeTimer = null;
  const badge = () => { clearTimeout(badgeTimer); badgeTimer = setTimeout(() => updateBadge(), 500); };
  store.subscribe(badge);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') badge(); });
  badge();
  document.addEventListener('focusout', () => { if (pending) setTimeout(() => { if (pending && !typing()) { pending = false; render(); } }, 120); });
  setInterval(() => { if (today() !== lastDay) { lastDay = today(); maintainPlan().then(() => render()); backupOnOpen(); updateBadge(); } }, 60000);
  if (sync.config()?.token) { sync.startAutoSync(); await sync.syncNow({ reason: 'open' }).catch(() => {}); }
  else sync.startAutoSync();
  maintainPlan().catch((e) => console.error(e));
  devicesOnOpen();
  backupOnOpen();
  aiJobsOnOpen();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') aiJobsOnOpen({ resume: true }); });
  if ('serviceWorker' in navigator && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
}

// Activity files shared from another app (Android), then a quiet intervals.icu sync if connected.
async function devicesOnOpen() {
  try {
    const dev = await import('./flows/devices.js');
    if (/import=shared/.test(location.hash)) {
      const files = await dev.takeSharedFiles();
      if (files.length) (await import('./flows/import-ui.js')).importSheet({ files });
    }
    const r = await dev.autoSyncDevices();
    if (r && r.added + r.merged > 0) toast(`${r.added + r.merged} new activit${r.added + r.merged === 1 ? 'y' : 'ies'} from intervals.icu`);
  } catch (e) { console.warn(e); }
}

// Half-price AI jobs (the weekly review): collect what's ready, and queue Monday's review if that's on.
let jobsChecked = 0;
async function aiJobsOnOpen({ resume = false } = {}) {
  if (resume && Date.now() - jobsChecked < 5 * 60e3) return;
  jobsChecked = Date.now();
  try {
    const ai = await import('./ai.js');
    if (!ai.hasKey() || (resume && !ai.pendingJobs().length)) return;
    const got = await (await import('./flows/review.js')).onOpen();
    if (got?.done) toast('Your coach’s weekly review is ready in Progress.', { ms: 6000 });
  } catch (e) { console.warn('ai jobs', e); }
}

// Daily backup to the folder the user picked (computers), only if the browser still allows it.
function backupOnOpen() {
  import('./flows/backup.js').then((b) => b.autoBackup()).catch((e) => console.warn('backup', e));
}

// Desktop: drop activity files anywhere on the app to import them.
const ACTIVITY_FILE = /\.(fit|gpx|tcx|zip|gz)$/i;
addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) e.preventDefault(); });
addEventListener('drop', async (e) => {
  const files = [...(e.dataTransfer?.files || [])].filter((f) => ACTIVITY_FILE.test(f.name));
  if (!files.length) return;
  e.preventDefault();
  if (store.profile()?.onboarded) (await import('./flows/import-ui.js')).importSheet({ files });
});

boot();
export { render };
