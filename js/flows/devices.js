// Activity data from watches, phones and apps, without any server:
//  1. Files: FIT, TCX, GPX (one, many, or a whole export .zip). Works with every brand.
//  2. intervals.icu: a free training log that Garmin, Polar, Suunto, COROS, Wahoo, Oura and others
//     sync to. You paste your personal API key; it is stored on this device only.
// Imported activities become normal workouts: they tick off planned sessions and feed paces,
// weekly load and progress. Device wellness (sleep, resting HR, HRV, weight) fills check-ins.
import * as store from '../store.js';
import * as app from '../app.js';
import { fitActivity } from '../lib/fit.js';
import { unzip, gunzip } from '../lib/unzip.js';
import { lineLength, simplify, climb } from '../engine/routing.js';
import { addDays, today } from '../lib/dates.js';
import { round } from '../lib/html.js';
import { parseWellnessCsv } from '../lib/wellness-csv.js';

// ---------- normalizing ----------
const TYPE_OF = {
  running: 'run', walking: 'walk', hiking: 'walk', training: 'strength', fitness_equipment: 'cross', cycling: 'cross', swimming: 'cross', rowing: 'cross',
  soccer: 'sport', basketball: 'sport', tennis: 'sport', cross_country_skiing: 'cross', alpine_skiing: 'sport', snowboarding: 'sport', paddling: 'cross',
};
const SUB_TYPE = { strength_training: 'strength', flexibility_training: 'mobility', yoga: 'mobility', pilates: 'mobility', indoor_walking: 'walk', elliptical: 'cross', stair_climbing: 'cross', indoor_rowing: 'cross', cardio_training: 'cross' };
const LABEL = { run: 'Run', walk: 'Walk', strength: 'Strength', mobility: 'Mobility', sport: 'Sport', cross: 'Cardio' };

const pad = (n) => String(n).padStart(2, '0');
function localParts(start, offsetSec) {
  // Use the device's own local-time offset when the file has one, else this phone's time zone.
  const d = offsetSec != null ? new Date(start.getTime() + offsetSec * 1000) : start;
  const get = offsetSec != null ? (k) => d[`getUTC${k}`]() : (k) => d[`get${k}`]();
  return { date: `${get('FullYear')}-${pad(get('Month') + 1)}-${pad(get('Date'))}`, time: `${pad(get('Hours'))}:${pad(get('Minutes'))}` };
}

// a = { start: Date, localOffsetSec?, sport, subSport?, name?, distKm, timeSec, elapsedSec, ascentM, avgHr, maxHr, kcal, coords, device, source }
export function toWorkout(a) {
  if (!a.start || Number.isNaN(a.start.getTime())) return null;
  let type = SUB_TYPE[a.subSport] || TYPE_OF[a.sport] || 'cross';
  if (type === 'strength' && a.distKm > 0.5) type = 'run';
  const { date, time } = localParts(a.start, a.localOffsetSec);
  const indoor = a.subSport === 'treadmill' || a.subSport === 'indoor_walking' || a.indoor;
  const rec = {
    id: `workout-dev-${Math.round(a.start.getTime() / 60000)}`, // same start minute = same activity, from any source
    kind: 'workout', date, time, type,
    title: a.name || `${indoor && type === 'run' ? 'Treadmill run' : LABEL[type]}${a.device ? ` · ${a.device}` : ''}`,
    durationMin: a.timeSec ? round(a.timeSec / 60) : a.elapsedSec ? round(a.elapsedSec / 60) : null,
    device: a.device || null, source: a.source, indoor: !!indoor,
  };
  if ((type === 'run' || type === 'walk') && (a.distKm || a.timeSec)) rec.run = { distKm: a.distKm ? round(a.distKm, 2) : null, timeSec: a.timeSec ? Math.round(a.timeSec) : null };
  if (a.ascentM != null) rec.ascentM = Math.round(a.ascentM);
  if (a.avgHr || a.maxHr) rec.hr = { avg: a.avgHr ? Math.round(a.avgHr) : null, max: a.maxHr ? Math.round(a.maxHr) : null };
  if (a.kcal) rec.kcal = Math.round(a.kcal);
  if (a.coords?.length > 1) rec.track = simplify(a.coords, 6).slice(0, 400).map((c) => [round(c[0], 5), round(c[1], 5)]);
  if (a.externalId) rec.externalId = a.externalId;
  return rec;
}

// ---------- file parsers ----------
const text = (el, sel) => el?.querySelector(sel)?.textContent?.trim() || null;

export function parseTcx(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const act = doc.querySelector('Activity');
  if (!act) return null;
  const laps = [...act.querySelectorAll('Lap')];
  const pts = [...act.querySelectorAll('Trackpoint')];
  const coords = pts.map((p) => [Number(text(p, 'LongitudeDegrees')), Number(text(p, 'LatitudeDegrees'))]).filter((c) => c[0] && c[1]);
  const alts = pts.map((p) => Number(text(p, 'AltitudeMeters'))).filter((x) => !Number.isNaN(x) && x !== 0);
  const hrs = pts.map((p) => Number(text(p, 'HeartRateBpm Value'))).filter((x) => x > 0);
  const lapSum = (sel) => laps.reduce((a, l) => a + (Number(text(l, `:scope > ${sel}`)) || 0), 0);
  const sport = (act.getAttribute('Sport') || '').toLowerCase();
  return {
    start: new Date(text(act, 'Id') || laps[0]?.getAttribute('StartTime')),
    sport: sport === 'running' ? 'running' : sport === 'biking' ? 'cycling' : 'generic',
    distKm: lapSum('DistanceMeters') / 1000 || (coords.length > 1 ? lineLength(coords) / 1000 : null),
    timeSec: lapSum('TotalTimeSeconds') || null,
    kcal: lapSum('Calories') || null,
    avgHr: hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
    ascentM: alts.length > 2 ? climb(alts, 2) : null,
    coords, device: text(doc, 'Creator > Name') || text(doc, 'Author > Name'),
  };
}

export function parseGpxActivity(xml) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const pts = [...doc.querySelectorAll('trkpt')];
  if (pts.length < 2) return null;
  const coords = pts.map((p) => [Number(p.getAttribute('lon')), Number(p.getAttribute('lat'))]);
  const times = pts.map((p) => text(p, 'time')).filter(Boolean).map((t) => new Date(t));
  const eles = pts.map((p) => Number(text(p, 'ele'))).filter((x) => !Number.isNaN(x));
  const hrs = pts.map((p) => Number(p.querySelector('hr')?.textContent)).filter((x) => x > 0); // Garmin TrackPointExtension
  const type = (text(doc, 'trk > type') || '').toLowerCase();
  const creator = doc.documentElement.getAttribute('creator') || '';
  return {
    start: times[0] || null,
    sport: /run/.test(type) ? 'running' : /walk|hik/.test(type) ? 'walking' : /ride|cycl|bik/.test(type) ? 'cycling' : 'running',
    name: text(doc, 'trk > name') || null,
    distKm: lineLength(coords) / 1000,
    timeSec: times.length > 1 ? (times.at(-1) - times[0]) / 1000 : null,
    avgHr: hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null,
    maxHr: hrs.length ? Math.max(...hrs) : null,
    ascentM: eles.length > 2 ? climb(eles, 2) : null,
    coords, device: /garmin/i.test(creator) ? 'Garmin' : /strava/i.test(creator) ? 'Strava' : /coros/i.test(creator) ? 'COROS' : null,
  };
}

async function parseOne(name, bytes) {
  const n = name.toLowerCase();
  if (n.endsWith('.gz')) return parseOne(name.slice(0, -3), await gunzip(bytes));
  const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  if (n.endsWith('.fit')) return { ...fitActivity(ab), source: 'fit' };
  const xml = new TextDecoder().decode(bytes);
  if (n.endsWith('.tcx')) { const a = parseTcx(xml.trim()); return a && { ...a, source: 'tcx' }; }
  if (n.endsWith('.gpx')) { const a = parseGpxActivity(xml); return a && { ...a, source: 'gpx' }; }
  return null;
}
const ACTIVITY_FILE = /\.(fit|tcx|gpx)(\.gz)?$/i;

// files: File[] (any mix of .fit/.tcx/.gpx/.gz/.zip). Only activities on/after `since` are kept.
// Sleep / recovery CSVs: any loose .csv, and inside a zip only the ones that look like sleep or wellness.
const WELLNESS_IN_ZIP = /(sleep|wellness|readiness|recovery|hrv|heart.?rate|physiolog|oura|whoop|autosleep)[^/]*\.csv$/i;
export async function readFiles(files, { since = addDays(today(), -84), onProgress = () => {} } = {}) {
  const acts = [], errors = [], wellness = [], csv = [];
  let seen = 0, older = 0;
  const handle = async (name, bytes, depth = 0) => {
    if (/\.zip$/i.test(name)) {
      if (depth > 2) return;
      for await (const e of unzip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), (nm) => ACTIVITY_FILE.test(nm) || WELLNESS_IN_ZIP.test(nm) || /\.zip$/i.test(nm))) await handle(e.name, e.bytes, depth + 1);
      return;
    }
    if (/\.csv$/i.test(name) && (depth === 0 || WELLNESS_IN_ZIP.test(name))) {
      const r = parseWellnessCsv(new TextDecoder().decode(bytes));
      const short = name.split('/').pop();
      if (r.rows.length) { wellness.push(...r.rows.filter((x) => x.date >= since)); csv.push({ name: short, found: r.found, rows: r.rows.length }); older += r.rows.filter((x) => x.date < since).length; }
      else if (depth === 0) errors.push(`${short}: no date and sleep or heart-rate columns found`);
      return;
    }
    if (!ACTIVITY_FILE.test(name)) return;
    seen++; if (seen % 20 === 0) onProgress(seen);
    try {
      const a = await parseOne(name, bytes);
      if (!a?.start) { errors.push(`${name}: no start time`); return; }
      const w = toWorkout(a);
      if (w && w.date >= since) acts.push(w); else if (w) older++;
    } catch (e) { errors.push(`${name.split('/').pop()}: ${e.message}`); }
  };
  for (const f of files) await handle(f.name, new Uint8Array(await f.arrayBuffer()));
  const unique = [...new Map(acts.map((w) => [w.id, w])).values()]; // the same run exported twice counts once
  // the same night in two files: later files fill in what earlier ones lacked
  const nights = new Map();
  for (const w of wellness) nights.set(w.date, { ...w, ...(nights.get(w.date) || {}) });
  return { workouts: unique, wellness: [...nights.values()].sort((a, b) => a.date.localeCompare(b.date)), csv, errors, seen, older, duplicates: acts.length - unique.length };
}

// ---------- saving ----------
// Merges with what you already logged by hand (keeps your notes, RPE and sets) and ticks off the plan.
export async function saveImported(list) {
  let added = 0, merged = 0, same = 0;
  const puts = [];
  const deleted = new Set(store.allRaw().filter((r) => r.deleted).map((r) => r.id)); // you deleted it: don't bring it back
  for (const w of list) {
    if (deleted.has(w.id)) { same++; continue; }
    const existing = store.get(w.id);
    if (existing) { if (existing.source === w.source || existing.device) { same++; continue; } }
    const manual = !existing && app.workoutsFor(w.date).find((x) => !x.device && x.type === w.type && (!x.run?.distKm || !w.run?.distKm || Math.abs(x.run.distKm - w.run.distKm) / w.run.distKm < 0.15));
    if (manual) { puts.push({ ...w, ...manual, id: manual.id, run: w.run || manual.run, hr: w.hr, ascentM: w.ascentM ?? manual.ascentM, kcal: w.kcal, device: w.device, source: w.source, track: w.track, time: manual.time || w.time }); merged++; }
    else { puts.push({ ...(existing || {}), ...w }); added++; }
  }
  await store.putMany(puts);
  for (const w of puts) {
    const planned = app.planFor(w.date).find((s) => s.status !== 'done' && (s.type === w.type || (s.type === 'race' && w.type === 'run')));
    if (planned) await store.put({ ...planned, status: 'done', workoutId: w.id });
  }
  return { added, merged, same };
}

// Wellness from devices fills only what you didn't enter yourself.
export async function saveWellness(rows) {
  let n = 0;
  for (const r of rows) {
    const prev = app.metricFor(r.date) || {};
    const own = new Set(Object.keys(prev).filter((k) => !(prev.deviceFields || []).includes(k)));
    const patch = {}; const fields = new Set(prev.deviceFields || []);
    for (const [k, v] of Object.entries(r)) if (k !== 'date' && v != null && !own.has(k)) { patch[k] = v; fields.add(k); }
    if (Object.keys(patch).length) { await app.saveMetric(r.date, { ...patch, deviceFields: [...fields] }); n++; }
  }
  // Watch or ring data for today (sleep, HRV, resting HR) can ease today's plan like a check-in.
  if (rows.some((r) => r.date === today())) await app.adaptToCheckIn(today()).catch(() => {});
  return n;
}

// ---------- intervals.icu ----------
const ICU = 'https://intervals.icu/api/v1/athlete/0';
export const icuConfig = () => store.local('intervals', null);
export const setIcuConfig = (c) => store.setLocal('intervals', c);

async function icu(path, key) {
  let res;
  try { res = await fetch(`${ICU}${path}`, { headers: { Authorization: `Basic ${btoa(`API_KEY:${key}`)}` } }); }
  catch { throw new Error('Couldn’t reach intervals.icu. Check your connection and try again.'); }
  if (res.status === 401 || res.status === 403) throw new Error('intervals.icu refused the key. Copy it again from intervals.icu → Settings → Developer Settings.');
  if (res.status === 429) throw new Error('intervals.icu is busy (too many requests). Try again in a minute.');
  if (!res.ok) throw new Error(`intervals.icu error ${res.status}. Try again later.`);
  return res.json();
}

export async function testIcu(key) {
  const a = await icu('', key);
  return { name: a.name || a.firstname || 'your account', id: a.id };
}

const ICU_TYPE = { Run: 'running', VirtualRun: 'running', TrailRun: 'running', Walk: 'walking', Hike: 'hiking', Ride: 'cycling', VirtualRide: 'cycling', GravelRide: 'cycling', MountainBikeRide: 'cycling', EBikeRide: 'cycling', Swim: 'swimming', OpenWaterSwim: 'swimming', Rowing: 'rowing', Soccer: 'soccer', Tennis: 'tennis', Basketball: 'basketball', NordicSki: 'cross_country_skiing', AlpineSki: 'alpine_skiing', Snowboard: 'snowboarding' };
const ICU_SUB = { WeightTraining: 'strength_training', Yoga: 'yoga', Pilates: 'pilates', Elliptical: 'elliptical', StairStepper: 'stair_climbing', Workout: 'cardio_training', Crossfit: 'strength_training', HighIntensityIntervalTraining: 'cardio_training' };

export function icuToWorkout(x) {
  const start = x.start_date ? new Date(x.start_date) : x.start_date_local ? new Date(x.start_date_local) : null;
  const local = x.start_date_local ? x.start_date_local.slice(0, 16) : null;
  const w = toWorkout({
    start, sport: ICU_TYPE[x.type] || 'generic', subSport: ICU_SUB[x.type] || (x.trainer && /Run/.test(x.type) ? 'treadmill' : null), indoor: !!x.trainer,
    name: x.name || null, distKm: x.distance ? x.distance / 1000 : null, timeSec: x.moving_time || null, elapsedSec: x.elapsed_time || null,
    ascentM: x.total_elevation_gain ?? null, avgHr: x.average_heartrate || null, maxHr: x.max_heartrate || null, kcal: x.calories || null,
    device: x.device_name || null, source: 'intervals.icu', externalId: x.id,
  });
  if (w && local) { w.date = local.slice(0, 10); w.time = local.slice(11, 16); } // their local time wins
  return w;
}

export function icuWellness(r) {
  return {
    date: r.id,
    weightKg: r.weight ?? null,
    restingHr: r.restingHR ?? null,
    hrv: r.hrv ?? null,
    sleepH: r.sleepSecs ? round(r.sleepSecs / 3600, 1) : null,
    sleepScore: r.sleepScore ?? null,
    steps: r.steps ?? null,
  };
}

export async function syncIcu({ days = null } = {}) {
  const cfg = icuConfig();
  if (!cfg?.key) throw new Error('Connect intervals.icu first');
  const oldest = days ? addDays(today(), -days) : addDays(cfg.lastSync ? cfg.lastSync.slice(0, 10) : today(), -3);
  const newest = today();
  const [acts, well] = await Promise.all([icu(`/activities?oldest=${oldest}&newest=${newest}`, cfg.key), icu(`/wellness?oldest=${oldest}&newest=${newest}`, cfg.key).catch(() => [])]);
  // Strava-sourced activities are not available through intervals.icu's API (Strava's terms): skip them.
  const usable = (acts || []).filter((x) => x.type && x.source !== 'STRAVA' && (x.distance || x.moving_time));
  const r = await saveImported(usable.map(icuToWorkout).filter(Boolean));
  const wn = await saveWellness((well || []).map(icuWellness));
  setIcuConfig({ ...cfg, lastSync: new Date().toISOString() });
  return { ...r, wellness: wn, skippedStrava: (acts || []).filter((x) => x.source === 'STRAVA').length };
}

// Called on app open: at most every 6 hours, silently.
export async function autoSyncDevices() {
  const cfg = icuConfig();
  if (!cfg?.key || !navigator.onLine) return null;
  if (cfg.lastSync && Date.now() - new Date(cfg.lastSync).getTime() < 6 * 3600e3) return null;
  try { return await syncIcu(); } catch (e) { console.warn('intervals.icu sync failed', e); return null; }
}

// ---------- files shared to the installed app (Android share sheet) ----------
export async function takeSharedFiles() {
  if (!('caches' in window)) return [];
  const cache = await caches.open('ofc-share');
  const keys = await cache.keys();
  const files = [];
  for (const k of keys) {
    const res = await cache.match(k);
    files.push(new File([await res.blob()], decodeURIComponent(k.url.split('/').pop()).replace(/^\d+-/, '')));
    await cache.delete(k);
  }
  return files;
}
