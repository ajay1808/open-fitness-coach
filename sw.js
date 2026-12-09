// Offline support: the app shell is precached; same-origin files are served stale-while-revalidate
// so updates arrive on the next launch. API calls (weather, routing, Claude, GitHub) always go to the
// network and are never cached here. Bump VERSION when releasing.
const VERSION = 'ofc-2026-12-09-0128';
const SHARE = 'ofc-share'; // files shared from other apps wait here until the app opens
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'css/app.css',
  'css/fonts.css',
  'fonts/barlow-condensed-latin-600.woff2',
  'fonts/barlow-condensed-latin-700.woff2',
  'fonts/barlow-condensed-latin-ext-600.woff2',
  'fonts/barlow-condensed-latin-ext-700.woff2',
  'fonts/inter-latin-ext.woff2',
  'fonts/inter-latin.woff2',
  'js/account.js',
  'js/ai-providers.js',
  'js/ai-team.js',
  'js/ai.js',
  'js/app.js',
  'js/config.js',
  'js/data/activities.js',
  'js/data/checkins.js',
  'js/data/conditions.js',
  'js/data/devices.js',
  'js/data/exercises.js',
  'js/data/foods.js',
  'js/data/guardrails.js',
  'js/data/legal.js',
  'js/data/meals.js',
  'js/data/medications.js',
  'js/data/races.js',
  'js/data/stores.js',
  'js/engine/adapt.js',
  'js/engine/coach.js',
  'js/engine/events.js',
  'js/engine/expenditure.js',
  'js/engine/foodmatch.js',
  'js/engine/load.js',
  'js/engine/mealplan.js',
  'js/engine/nutrition.js',
  'js/engine/paces.js',
  'js/engine/patterns.js',
  'js/engine/plan.js',
  'js/engine/progression.js',
  'js/engine/raceday.js',
  'js/engine/recovery.js',
  'js/engine/reminders.js',
  'js/engine/risk.js',
  'js/engine/routing.js',
  'js/engine/sessions.js',
  'js/engine/shopping.js',
  'js/engine/targets.js',
  'js/engine/weather.js',
  'js/engine/week.js',
  'js/engine/weekcard.js',
  'js/flows/account-ui.js',
  'js/flows/ai-ui.js',
  'js/flows/backup-ui.js',
  'js/flows/backup.js',
  'js/flows/device-guide.js',
  'js/flows/devices.js',
  'js/flows/food.js',
  'js/flows/garmin.js',
  'js/flows/gear.js',
  'js/flows/import-ui.js',
  'js/flows/insights.js',
  'js/flows/install.js',
  'js/flows/lang-ui.js',
  'js/flows/privacy-ui.js',
  'js/flows/raceplan.js',
  'js/flows/reminders.js',
  'js/flows/review.js',
  'js/flows/train.js',
  'js/flows/weather.js',
  'js/flows/week-ui.js',
  'js/flows/weekcard-ui.js',
  'js/i18n.js',
  'js/i18n/es.js',
  'js/lib/crypto.js',
  'js/lib/dates.js',
  'js/lib/fit.js',
  'js/lib/html.js',
  'js/lib/records.js',
  'js/lib/unzip.js',
  'js/lib/wellness-csv.js',
  'js/main.js',
  'js/privacy.js',
  'js/store.js',
  'js/sync.js',
  'js/ui.js',
  'js/vendor/anthropic.mjs',
  'js/views/activity.js',
  'js/views/coach.js',
  'js/views/food.js',
  'js/views/gate.js',
  'js/views/profile-form.js',
  'js/views/progress.js',
  'js/views/races.js',
  'js/views/report.js',
  'js/views/run.js',
  'js/views/settings.js',
  'js/views/shop.js',
  'js/views/today.js',
  'js/views/train.js',
  'js/views/welcome.js',
];
const CDN = /^https:\/\/(unpkg\.com\/(maplibre-gl|@zxing)|fonts\.(googleapis|gstatic)\.com)/;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== SHARE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Android share sheet → this app (manifest share_target): keep the files, open the import screen.
  if (req.method === 'POST' && url.origin === self.location.origin && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      const form = await req.formData();
      const cache = await caches.open(SHARE);
      let i = 0;
      for (const f of form.getAll('files')) if (f && typeof f !== 'string') await cache.put(new Request(`./shared/${Date.now()}${i++}-${encodeURIComponent(f.name)}`), new Response(f));
      return Response.redirect('./#/train?import=shared', 303);
    })());
    return;
  }
  if (req.method !== 'GET') return;
  const same = url.origin === self.location.origin;
  if (!same && !CDN.test(req.url)) return; // APIs: network only
  e.respondWith(caches.open(VERSION).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: same });
    const net = fetch(req).then((res) => { if (res.ok || res.type === 'opaque') cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
