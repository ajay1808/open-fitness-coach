// Garmin Connect Personal API (Garmin's free tier for your own data, October 2026).
// Auth: an access token you generate at connect.garmin.com → Settings → Personal API, sent as
// "Authorization: Bearer <token>" (OAuth 2.0, RFC 6750). Endpoints from Garmin's published
// OpenAPI document: https://developer.garmin.com/gc-developer-program/personal/swagger-docs
//
// Garmin's API refuses browser requests (CORS), so this runs in Node: `fitctl garmin`, usually on
// a schedule by a GitHub Action in your private data repo (tools/garmin-sync.yml). The app then
// receives the data through its normal sync. Nothing here runs on anyone else's server.
import { addDays, today } from '../lib/dates.js';
import { readFiles, toWorkout, saveImported, saveWellness } from './devices.js';
import { GARMIN_TOKEN_PAGE } from '../data/devices.js';

export { GARMIN_TOKEN_PAGE };
export const GARMIN_API = 'https://personal.connectapi.garmin.com';

export class GarminError extends Error {}

async function call(path, token, { binary = false } = {}) {
  let res;
  try {
    res = await fetch(`${GARMIN_API}${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: binary ? '*/*' : 'application/json' } });
  } catch (e) { throw new GarminError(`Couldn't reach Garmin (${e.message}).`); }
  if (res.status === 401) throw new GarminError(`Garmin says the token isn't active (expired or revoked). Generate a new one at ${GARMIN_TOKEN_PAGE} and update the GARMIN_TOKEN secret.`);
  if (res.status === 403) throw new GarminError('Garmin refused this request (403). The token may lack this permission.');
  if (res.status === 429) throw new GarminError('Garmin rate limit reached. The next scheduled run will try again.');
  if (res.status === 204) return binary ? null : [];
  if (!res.ok) throw new GarminError(`Garmin error ${res.status} on ${path.split('?')[0]}`);
  return binary ? new Uint8Array(await res.arrayBuffer()) : res.json();
}

// Date ranges in chunks (sleep allows at most 31 days per request).
function chunks(from, to, days) {
  const out = [];
  for (let a = from; a <= to; a = addDays(a, days)) { const b = addDays(a, days - 1); out.push([a, b < to ? b : to]); }
  return out;
}

// Garmin activity type keys → the FIT-style sport names toWorkout understands.
const SPORT = {
  running: ['running'], trail_running: ['running', 'trail'], track_running: ['running', 'track'], treadmill_running: ['running', 'treadmill'], indoor_running: ['running', 'treadmill'], virtual_run: ['running', 'treadmill'],
  walking: ['walking'], casual_walking: ['walking'], speed_walking: ['walking'], indoor_walking: ['walking', 'indoor_walking'], hiking: ['hiking'],
  cycling: ['cycling'], road_biking: ['cycling'], mountain_biking: ['cycling'], gravel_cycling: ['cycling'], indoor_cycling: ['cycling', 'indoor_cycling'], virtual_ride: ['cycling', 'indoor_cycling'],
  lap_swimming: ['swimming'], open_water_swimming: ['swimming'], strength_training: ['training', 'strength_training'], hiit: ['training', 'cardio_training'], cardio: ['training', 'cardio_training'],
  indoor_cardio: ['training', 'cardio_training'], yoga: ['training', 'yoga'], pilates: ['training', 'pilates'], elliptical: ['fitness_equipment', 'elliptical'], stair_climbing: ['fitness_equipment', 'stair_climbing'],
  indoor_rowing: ['rowing', 'indoor_rowing'], rowing: ['rowing'], soccer: ['soccer'], tennis: ['tennis'], basketball: ['basketball'], resort_skiing_snowboarding_ws: ['alpine_skiing'], cross_country_skiing_ws: ['cross_country_skiing'],
};
const gmt = (s) => (s ? new Date(`${s.replace(' ', 'T')}Z`) : null);

// One activity summary (from the search endpoint) → workout record. Used when the FIT download
// isn't available; the FIT file is preferred because it carries the GPS route.
export function garminToWorkout(x) {
  const start = x.beginTimestamp ? new Date(x.beginTimestamp) : gmt(x.startTimeGMT);
  const local = x.startTimeLocal ? gmt(x.startTimeLocal) : null;
  const [sport, subSport] = SPORT[x.activityType?.typeKey] || ['generic'];
  return toWorkout({
    start, localOffsetSec: start && local ? Math.round((local - start) / 1000) : null, sport, subSport: subSport || null,
    name: x.activityName || null, distKm: x.distance ? x.distance / 1000 : null, timeSec: x.movingDuration || x.duration || null, elapsedSec: x.elapsedDuration || x.duration || null,
    ascentM: x.elevationGain ?? null, avgHr: x.averageHR || null, maxHr: x.maxHR || null, kcal: x.calories || null,
    device: 'Garmin', source: 'garmin', externalId: `garmin-${x.activityId}`,
  });
}

// Daily summaries + sleep + HRV + weight → one wellness row per day.
export function garminWellness({ daily = [], sleep = [], hrv = [], weight = [] }) {
  const rows = new Map();
  const row = (d) => { if (!rows.has(d)) rows.set(d, { date: d }); return rows.get(d); };
  for (const d of daily) {
    if (!d?.calendarDate) continue;
    const r = row(d.calendarDate);
    if (d.heartRate?.restingValue) r.restingHr = Math.round(d.heartRate.restingValue);
    const steps = d.movement?.steps?.value;
    if (steps != null) r.steps = Math.round(steps);
  }
  for (const s of sleep) {
    if (!s?.calendarDate || !s.sleepTimeSeconds) continue;
    const r = row(s.calendarDate);
    r.sleepH = Math.round((s.sleepTimeSeconds / 3600) * 10) / 10;
    const score = s.sleepScores?.overall?.value;
    if (score != null) r.sleepScore = score;
  }
  for (const h of hrv) if (h?.calendarDate && h.lastNightAvg) row(h.calendarDate).hrv = Math.round(h.lastNightAvg);
  for (const w of weight) {
    const kg = w?.latestWeight?.weight;
    if (!w?.summaryDate || !kg) continue;
    row(w.summaryDate).weightKg = Math.round((kg > 500 ? kg / 1000 : kg) * 10) / 10; // grams in older APIs, kg in this one
  }
  return [...rows.values()].filter((r) => Object.keys(r).length > 1);
}

// Pull the last `days` days and save them. Returns counts for the log.
export async function syncGarmin({ token, days = 3, log = () => {} }) {
  if (!token) throw new GarminError(`No Garmin token. Generate one at ${GARMIN_TOKEN_PAGE}.`);
  const to = today(), from = addDays(to, -(days - 1));

  // Activities: page through the search, then fetch each original file (FIT inside a zip).
  const acts = [];
  for (let start = 0; start < 2000; start += 100) {
    const page = await call(`/activitylist-service/activities/search/activities?startDate=${from}&endDate=${to}&limit=100&start=${start}&excludeChildren=true`, token);
    acts.push(...(page || []));
    if (!page || page.length < 100) break;
  }
  const workouts = [];
  let fromFit = 0;
  for (const x of acts) {
    let w = null;
    try {
      const zip = await call(`/download-service/files/activity/${x.activityId}`, token, { binary: true });
      if (zip?.length) {
        const r = await readFiles([new File([zip], `${x.activityId}.zip`)], { since: '1970-01-01' });
        if (r.workouts[0]) { w = { ...r.workouts[0], title: x.activityName || r.workouts[0].title, source: 'garmin', device: 'Garmin', externalId: `garmin-${x.activityId}` }; fromFit++; }
      }
    } catch (e) { log(`FIT download failed for ${x.activityId}: ${e.message}`); }
    w ||= garminToWorkout(x);
    if (w) workouts.push(w);
  }
  const saved = await saveImported(workouts);

  // Wellness: each source on its own, so one failing endpoint doesn't stop the rest.
  const safe = async (label, fn) => { try { return await fn(); } catch (e) { log(`${label}: ${e.message}`); if (e.message.includes('token')) throw e; return []; } };
  const daily = await safe('daily summaries', async () => (await call(`/usersummary-service/v2/dailysummaries?startDate=${from}&endDate=${to}`, token))?.data || []);
  const sleep = await safe('sleep', async () => (await Promise.all(chunks(from, to, 31).map(([a, b]) => call(`/sleep-service/sleep/dailySleepSummariesByDate?startDate=${a}&endDate=${b}`, token)))).flat());
  const hrv = await safe('HRV', async () => (await Promise.all(chunks(from, to, 28).map(([a, b]) => call(`/hrv-service/hrv/daily/${a}/${b}`, token)))).flatMap((r) => r?.hrvSummaries || []));
  const weight = await safe('weight', async () => (await Promise.all(chunks(from, to, 28).map(([a, b]) => call(`/weight-service/weight/range/${a}/${b}`, token)))).flatMap((r) => r?.dailyWeightSummaries || []));
  const wellness = await saveWellness(garminWellness({ daily, sleep, hrv, weight }));
  return { activities: acts.length, fromFit, ...saved, wellness };
}

// The GitHub Actions workflow for the private data repo, filled in for this app's repository.
// dataDir: the data folder inside that repo (Settings → Sync → folder), app-data by default.
export function garminWorkflow({ appRepo, dataDir = 'app-data', cron = '23 */6 * * *', days = 3 }) {
  const dir = (dataDir || 'app-data').replace(/\/$/, '');
  return `# Pulls your Garmin data every 6 hours with Garmin's free Personal API and commits it to
# app-data/, where Open Fitness Coach picks it up on its next sync. Needs a repository secret
# GARMIN_TOKEN (Settings → Secrets and variables → Actions). Runs on GitHub's servers, in your repo,
# using the open-source fitctl from ${appRepo}. Made by Open Fitness Coach; edit or delete freely.
name: Garmin sync
on:
  schedule:
    - cron: '${cron}'
  workflow_dispatch:
    inputs:
      days:
        description: 'Days to fetch'
        default: '${days}'
permissions:
  contents: write
concurrency: garmin-sync
jobs:
  sync:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/checkout@v4
        with:
          repository: ${appRepo}
          path: open-fitness-coach
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Fetch from Garmin
        run: node open-fitness-coach/tools/fitctl.mjs garmin --data "${dir}" --days "\${{ github.event.inputs.days || '${days}' }}"
        env:
          GARMIN_TOKEN: \${{ secrets.GARMIN_TOKEN }}
      - name: Commit
        run: |
          git config user.name "garmin-sync"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add "${dir}"
          git diff --cached --quiet && exit 0
          git commit -q -m "garmin: sync"
          # The app may have pushed meanwhile: rebase on top of it (one record per line, so this rarely conflicts).
          for i in 1 2 3; do git pull -q --rebase && git push -q && exit 0; sleep $((i * 5)); done
          exit 1
`;
}
