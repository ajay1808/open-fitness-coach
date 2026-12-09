#!/usr/bin/env node
// Self-tests for the engine and data layer. No dependencies: `node tools/selftest.mjs` (or npm test).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { mergeLists, shardFile, parseShard, shardOf } from '../js/lib/records.js';
import { generatePlan } from '../js/engine/plan.js';
import { planDay, gapFillers, portionText, ingredients } from '../js/engine/mealplan.js';
import { MEALS } from '../js/data/meals.js';
import { buildList } from '../js/engine/shopping.js';
import { STORES, storeItems, storesIn, myStores, regionOf, keepStoresFor, guessRegion, packFor } from '../js/data/stores.js';
import { FOODS } from '../js/data/foods.js';
import { medicationGuardrails, matchMedication } from '../js/data/medications.js';
import { dailyTargets } from '../js/engine/targets.js';
import { fmtPace, vdot, predictTime } from '../js/engine/paces.js';
import { climb } from '../js/engine/routing.js';
import { clothing, paceAdjust, bestWindow, rankRoutes } from '../js/engine/weather.js';
import { readiness, weeklyReview } from '../js/engine/coach.js';
import { addDays, range, today } from '../js/lib/dates.js';
import { fitActivity } from '../js/lib/fit.js';
import { unzip, gunzip } from '../js/lib/unzip.js';
import { makeFit, makeZip } from './fixtures/make-fit.mjs';
import * as store from '../js/store.js';
import { MEAL_BY_ID } from '../js/data/meals.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log(`  ok  ${name}`); } catch (e) { fail++; console.log(`  FAIL ${name}\n       ${e.message}`); }
}
const eq = (a, b, msg = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (c, msg) => { if (!c) throw new Error(msg || 'assertion failed'); };

const profile = (o = {}) => ({ id: 'profile', kind: 'profile', units: 'metric', sex: 'male', bodyGoal: 'recomp', schedule: { runDays: [2, 4, 6], longRunDay: 6, strengthDays: [1, 4], sportDays: [0], mobilityDays: [3, 5] }, equipment: ['db', 'bench', 'mat'], diet: { pattern: 'lacto-ovo' }, guardrails: [], medications: [], sports: [], horizonWeeks: 20, startDate: '2026-12-01', ...o });

console.log('records & sync');
await test('newer edit wins, tombstones win when newer', () => {
  const l = [{ id: 'a', updatedAt: '2026-01-02', v: 1 }, { id: 'b', updatedAt: '2026-01-01' }];
  const r = [{ id: 'a', updatedAt: '2026-01-01', v: 0 }, { id: 'b', updatedAt: '2026-01-03', deleted: true }, { id: 'c', updatedAt: '2026-01-01' }];
  const m = mergeLists(l, r);
  const by = Object.fromEntries(m.merged.map((x) => [x.id, x]));
  eq(by.a.v, 1); eq(by.b.deleted, true); ok(by.c, 'remote-only record kept'); ok(m.localChanged && m.remoteChanged);
});
await test('shard files round-trip, one record per line', () => {
  const recs = [{ id: 'm1', kind: 'meal', date: '2026-12-02', updatedAt: 'x' }, { id: 'w1', kind: 'workout', date: '2026-12-01', updatedAt: 'x' }];
  const txt = shardFile('log/2026-12.json', recs);
  eq(parseShard(txt).map((r) => r.id), ['w1', 'm1']);
  eq(txt.split('\n').length, 5);
  eq(shardOf(recs[0]), 'log/2026-12.json'); eq(shardOf({ id: 'p', kind: 'profile' }), 'core.json');
});

console.log('training plan');
const race = { id: 'r', kind: 'race', name: 'Spring Half', date: '2027-03-21', distanceKm: 21.1, priority: 'A', status: 'considering' };
await test('builds to the race with a race-day session and taper', () => {
  const { sessions, meta } = generatePlan({ profile: profile(), races: [race], history: { longestRecentKm: 6, vdot: 38 }, from: '2026-12-07', horizonWeeks: 20 });
  ok(sessions.some((s) => s.date === race.date && s.type === 'race'), 'race day missing');
  ok(meta.phases.some((p) => p.phase === 'Taper'), 'no taper');
  const longs = sessions.filter((s) => s.subtype === 'long').map((s) => s.targets.distKm);
  ok(Math.max(...longs) >= 16, `peak long run too short: ${Math.max(...longs)}`);
});
await test('warns honestly about a short build', () => {
  const { meta } = generatePlan({ profile: profile(), races: [{ ...race, date: '2027-02-07' }], history: { longestRecentKm: 3.5, vdot: 33 }, from: '2026-12-07' });
  ok(meta.warnings.some((w) => /Short build|Only .* reachable|Aggressive/.test(w)), `no warning: ${meta.warnings}`);
});
await test('an injury guardrail that blocks running removes runs', () => {
  const p = profile({ guardrails: [{ templateId: 'custom', label: 'Doctor says no running', start: '2026-12-01', always: ['running'], active: true }] });
  const { sessions } = generatePlan({ profile: p, races: [], history: { longestRecentKm: 5 }, from: '2026-12-07', horizonWeeks: 4 });
  ok(!sessions.some((s) => s.type === 'run'), 'runs scheduled despite guardrail');
});
await test('medications: class match and timed guardrail', () => {
  eq(matchMedication('Cipro 500mg')?.id, 'fluoroquinolone');
  eq(matchMedication('Lipitor')?.id, 'statin');
  const g = medicationGuardrails([{ name: 'ciprofloxacin', start: '2026-12-01', end: '2026-12-08' }]);
  ok(g.length === 1 && g[0].until > '2026-12-08', 'fluoroquinolone caution should outlast the course');
});

console.log('nutrition');
await test('food box matches your foods without AI only when every word fits', async () => {
  const { matchMeal } = await import('../js/engine/foodmatch.js');
  const veg = (f) => (f.contains || []).some((c) => ['meat', 'fish', 'shellfish'].includes(c));
  const m = (t) => matchMeal(t, FOODS, { excluded: veg });
  const ids = (r) => r.items.map((i) => `${i.qty}×${i.food.id}`);
  eq(ids(m('black coffee')), ['1×coffee-black'], 'not black beans:'); ok(m('black coffee').confident);
  eq(ids(m('2 eggs')), ['2×egg'], 'plurals:');
  const thali = m('2 rotis, dal and a cup of curd');
  eq(ids(thali), ['2×chapati', '1×dal-toor', '1×curd']); ok(thali.confident, 'logged with no AI call');
  eq(ids(m('moong dal and rice')), ['1×dal-moong', '1×brown-rice'], 'the more specific dal:');
  const wrap = m('paneer tikka wrap from the cafe');
  ok(!wrap.confident && !wrap.items.length, 'a dish is not its first ingredient');
  ok(!m('2 scrambled eggs').confident, 'cooking changes it: ask the AI');
  ok(!m('coffee with milk').confident && m('oats with a cup of milk').confident, 'a splash of milk is not a cup, a cup is');
  ok(!m('chicken breast').items.length, 'diet respected');
  eq(ids(matchMeal('2 scrambled eggs', FOODS, { partial: true })), ['2×egg'], 'without a key, a close match is offered:');
});
await test('targets keep your own calorie range width and shift by day', () => {
  const p = profile({ targets: { kcal: [2000, 2300] } });
  const rest = dailyTargets(p, { dayType: 'rest' }), long = dailyTargets(p, { dayType: 'long' });
  eq(rest.kcal[1] - rest.kcal[0], 300); ok(long.kcal[0] > rest.kcal[0]);
});
await test('meal plan respects a vegan pattern and lands near targets', () => {
  const t = dailyTargets(profile({ diet: { pattern: 'vegan' } }), { dayType: 'training' });
  const r = planDay({ targets: t, diet: { pattern: 'vegan' } });
  ok(r?.meals.length >= 3, 'no plan');
  ok(r.totals.kcal > t.kcal[0] - 400 && r.totals.kcal < t.kcal[1] + 400, `kcal off: ${r.totals.kcal}`);
});
await test('meal ingredients scale to the portion, in kitchen units', () => {
  eq(portionText('¾ cup (170 g)', 1.5), '1¼ cups (255 g)');
  eq(portionText('2 cups (60 g)', 0.5), '1 cup (30 g)');
  eq(portionText('1 egg', 2), '2 eggs');
  eq(portionText('¼ cup', 0.5), '2 tbsp');
  eq(portionText('1 can (113 g drained)', 1), '1 can (113 g drained)');
  eq(portionText('100 g', 1.5), '150 g');
  const bad = MEALS.flatMap((m) => [0.75, 1, 2].flatMap((sc) => ingredients(m, sc))).filter((i) => !i.amount || /NaN|undefined|^0\b/.test(i.amount));
  ok(!bad.length, `odd amounts: ${bad.slice(0, 3).map((i) => `${i.name}: ${i.amount}`)}`);
});
await test('gap fillers prefer what is in stock', () => {
  const f = gapFillers({ remaining: { protein: 40, fiber: 15, kcal: 900, probiotic: 1 }, diet: { pattern: 'lacto-ovo' }, pantry: { lentils: 'out', chickpeas: 'out', 'greek-yogurt-nf': 'have', egg: 'have' }, limit: 3 });
  ok(f.every((m) => !m.missing.length), `suggested out-of-stock meal: ${f.map((m) => m.title)}`);
});
await test('shopping list skips what you have', () => {
  const mp = [planDay({ targets: dailyTargets(profile(), {}), diet: { pattern: 'lacto-ovo' } })];
  const all = buildList({ mealPlans: mp, pantry: {} });
  const have = Object.fromEntries(all.slice(0, 2).map((l) => [l.foodId, { status: 'have', servingsLeft: 99 }]));
  const some = buildList({ mealPlans: mp, pantry: have });
  ok(some.length === all.length - 2, `pantry ignored: ${all.length} vs ${some.length}`);
});

await test('shopping across stores: next store when out, your choice wins', () => {
  const plans = [{ meals: [{ items: [['paneer', 2], ['besan', 1], ['banana', 2]] }] }];
  const stores = [STORES.costco, STORES['indian-grocery']];
  const at = (l, id) => l.find((x) => x.foodId === id)?.storeId;
  let l = buildList({ mealPlans: plans, stores, region: 'us' });
  eq([at(l, 'paneer'), at(l, 'besan'), at(l, 'banana')], ['costco', 'indian-grocery', 'costco']);
  l = buildList({ mealPlans: plans, stores, region: 'us', availability: { 'c-paneer': 'out' } });
  eq(at(l, 'paneer'), 'indian-grocery', 'out at Costco:');
  l = buildList({ mealPlans: plans, stores, region: 'us', storeFor: { banana: 'indian-grocery' } });
  eq(at(l, 'banana'), 'indian-grocery', 'your choice:');
  eq(l.map((x) => x.storeId), [...l.filter((x) => x.storeId === 'costco'), ...l.filter((x) => x.storeId !== 'costco')].map((x) => x.storeId), 'grouped by store:');
  eq(myStores({ store: 'costco' }).map((s) => s.id), ['costco']); eq(regionOf({ store: 'costco' }), 'us'); // profiles from before
  eq(myStores({ stores: ['my-1', 'tesco'], customStores: [{ id: 'my-1', label: 'Corner shop', kind: 'market' }] }).map((s) => s.label), ['Corner shop', 'Tesco']);
});
await test('regions set pack units, local staples and chains', () => {
  const name = (st, region, id) => storeItems(STORES[st], region).find((i) => i.foodId === id)?.name || '';
  ok(/oz/.test(name('walmart', 'us', 'greek-yogurt-nf')), 'US packs in oz');
  ok(/kg/.test(name('tesco', 'uk', 'greek-yogurt-nf')) && !/\b(oz|lb)\b/.test(storeItems(STORES.tesco, 'uk').map((i) => i.name).join(' ')), 'UK packs in g/kg');
  ok(/atta/i.test(name('bigbasket', 'in', 'chapati')), 'India buys atta, not rotis');
  ok(!name('indian-grocery', 'us', 'whey') && name('indian-grocery', 'us', 'besan'), 'specialty stores carry part of the list');
  ok(storesIn('in').some((s) => s.id === 'bigbasket') && !storesIn('in').some((s) => s.id === 'costco'), 'chains by region');
  eq(keepStoresFor(['costco', 'trader-joes', 'my-1', 'indian-grocery'], 'in', [{ id: 'my-1' }]), ['my-1', 'indian-grocery']);
  eq(keepStoresFor(['trader-joes'], 'uk'), ['supermarket']);
  eq(['en-GB|Europe/London', 'en|Asia/Kolkata', 'de-DE|', 'en-US|', 'es-MX|America/Mexico_City', 'en|America/Toronto'].map((x) => guessRegion(...x.split('|'))), ['uk', 'in', 'eu', 'us', 'other', 'ca']);
  const shop = FOODS.filter((f) => f.cat !== 'meal' && !(f.tags || []).includes('alcohol'));
  eq(shop.filter((f) => !packFor(f.id, { region: 'us' }) || !packFor(f.id, { region: 'uk', bulk: true })).map((f) => f.id), [], 'no pack size:');
});

console.log('running & weather');
await test('pace formatting rounds into the next minute', () => { eq(fmtPace(479.7), '8:00/km'); eq(fmtPace(428.2), '7:08/km'); });
await test('VDOT round-trips a race time', () => { const v = vdot(5000, 25 * 60); ok(Math.abs(predictTime(v, 5000) - 1500) < 3); });
await test('climb ignores DEM spikes on flat ground', () => { eq(climb([5, 5, 30, 5, 5, 6, 5, 5, 5]), 0); ok(climb([0, 5, 10, 15, 20, 20, 20]) >= 15); });
const hour = (o) => ({ date: '2026-12-08', hour: 7, time: '2026-12-08T07:00', temp: 2, feels: -3, dew: -5, wind: 20, gust: 35, dir: 300, pop: 0, precip: 0, code: 0, day: true, aqi: 30, uv: 0, ...o });
await test('clothing and pace adjust for weather', () => {
  ok(clothing(hour()).some((c) => /glove/i.test(c)), 'no gloves at -3°C');
  ok(paceAdjust(hour({ temp: 30, dew: 22, feels: 34 })).pct > 3, 'no heat slowdown');
});
await test('best window sticks to your hour unless clearly better', () => {
  const hours = [hour({ hour: 7, time: '2099-12-08T07:00', feels: 6 }), hour({ hour: 13, time: '2099-12-08T13:00', feels: 8 })];
  eq(bestWindow(hours, '2026-12-08', { preferHour: 7 })?.hour, 7);
});
await test('routes: no icy piers, lit after dark', () => {
  const r = rankRoutes([{ id: 'pier', tags: ['pier', 'lit'] }, { id: 'park', tags: ['lit', 'cleared'] }], hour({ code: 71, temp: -1, precip: 0.5, day: false }));
  eq(r[0].route.id, 'park');
});

console.log('coach');
await test('readiness flags a resting-HR spike against your baseline', () => {
  const recent = [1, 2, 3, 4, 5].map((i) => ({ date: `2026-12-0${i}`, restingHr: 55 }));
  eq(readiness({ date: '2026-12-06', restingHr: 63 }, [], recent).level, 'amber');
  eq(readiness({ date: '2026-12-06', restingHr: 56 }, [], recent).level, 'green');
});
await test('weekly review ignores days before you started', () => {
  const r = weeklyReview({ end: '2026-12-06', meals: [], workouts: [], metrics: [], plan: [], targetsFor: () => dailyTargets(profile(), {}), since: '2026-12-05' });
  ok(r.messages.some((m) => /logged on 0\/2/.test(m.text)), r.messages.map((m) => m.text).join(' | '));
});

console.log('devices');
await test('FIT decoder: summary, compressed timestamps, local time', () => {
  const a = fitActivity(makeFit().buffer);
  eq([a.sport, a.distKm, a.timeSec, a.avgHr, a.device, a.coords.length, a.localOffsetSec], ['running', 3, 1020, 146, 'Garmin', 60, -18000]);
});
await test('gzip and zip exports', async () => {
  const fit = makeFit();
  eq((await gunzip(zlib.gzipSync(fit))).length, fit.length);
  // a stored (uncompressed) and a deflated entry
  const entries = [['a.fit', fit, 0], ['b/c.fit', zlib.deflateRawSync(fit), 8]];
  const parts = [], central = [];
  let off = 0;
  for (const [name, data, method] of entries) {
    const n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(method, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(fit.length, 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(method, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(fit.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, n, Buffer.from(data)); central.push(ch, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  const zip = Buffer.concat([...parts, cd, end]);
  const got = [];
  for await (const e of unzip(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.length))) got.push([e.name, e.bytes.length]);
  eq(got, [['a.fit', fit.length], ['b/c.fit', fit.length]]);
});

await test('Garmin Personal API: FIT download, summary fallback, wellness', async () => {
  const { syncGarmin } = await import('../js/flows/garmin.js');
  const zip = makeZip([['111_ACTIVITY.fit', makeFit()]]);
  const json = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  const realFetch = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url, opt) => {
    seen.push(opt.headers.Authorization);
    const u = String(url);
    if (u.includes('/activities/search/')) return json(u.includes('start=0') ? [
      { activityId: 111, activityName: 'Morning Run', startTimeLocal: '2026-12-03 13:05:00', startTimeGMT: '2026-12-03 18:05:00', activityType: { typeKey: 'running' }, distance: 3000, duration: 1050, movingDuration: 1020 },
      { activityId: 222, activityName: 'Gym', startTimeLocal: '2026-12-04 18:00:00', startTimeGMT: '2026-12-04 23:00:00', beginTimestamp: Date.UTC(2026, 11, 4, 23), activityType: { typeKey: 'strength_training' }, distance: 0, duration: 2400, averageHR: 110 },
    ] : []);
    if (u.endsWith('/files/activity/111')) return new Response(zip, { status: 200 });
    if (u.includes('/files/activity/')) return new Response('', { status: 404 });
    if (u.includes('dailysummaries')) return json({ data: [{ calendarDate: '2026-12-03', heartRate: { restingValue: 52 }, movement: { steps: { value: 9000 } } }] });
    if (u.includes('dailySleepSummariesByDate')) return json([{ calendarDate: '2026-12-03', sleepTimeSeconds: 27000, sleepScores: { overall: { value: 81 } } }]);
    if (u.includes('/hrv/daily/')) return json({ hrvSummaries: [{ calendarDate: '2026-12-03', lastNightAvg: 61 }] });
    if (u.includes('/weight/range/')) return json({ dailyWeightSummaries: [{ summaryDate: '2026-12-03', latestWeight: { weight: 72.4 } }] });
    return new Response('', { status: 404 });
  };
  try {
    const r = await syncGarmin({ token: 't0k', days: 10 });
    eq([r.activities, r.fromFit, r.added, r.wellness], [2, 1, 2, 1]);
    ok(seen.every((h) => h === 'Bearer t0k'), 'bearer header');
    const ws = store.all('workout').filter((w) => w.source === 'garmin').sort((a, b) => a.date.localeCompare(b.date));
    eq(ws.map((w) => [w.date, w.time, w.type, w.run?.distKm ?? null, w.durationMin, w.externalId, (w.track || []).length >= 2]), [['2026-12-03', '13:05', 'run', 3, 17, 'garmin-111', true], ['2026-12-04', '18:00', 'strength', null, 40, 'garmin-222', false]]);
    const m = store.all('metric').find((x) => x.date === '2026-12-03');
    eq([m.restingHr, m.steps, m.sleepH, m.sleepScore, m.hrv, m.weightKg], [52, 9000, 7.5, 81, 61, 72.4]);
  } finally { globalThis.fetch = realFetch; }
});

console.log('personas (tools/personas.mjs)');
{
  const { PERSONAS, runPersona } = await import('./personas.mjs');
  const runs = Object.fromEntries(PERSONAS.map((p) => [p.id, runPersona(p)]));
  for (const r of Object.values(runs)) {
    await test(`persona ${r.x.id}: guardrails, diet, equipment, calories`, () => {
      eq(r.blocked, [], 'exercises against a guardrail:');
      eq(r.dietBreaks, [], 'foods against the diet:');
      eq([...new Set(r.equipmentMisses)], [], 'exercises needing missing equipment:');
      ok(r.day, 'a meal plan exists');
      const [lo, hi] = r.targets.training.kcal;
      ok(r.day.totals.kcal >= lo * 0.9 && r.day.totals.kcal <= hi * 1.1, `meal plan ${r.day.totals.kcal} kcal vs ${lo}–${hi}`);
      ok(r.day.totals.protein >= r.targets.training.protein[0] * 0.95, `protein ${r.day.totals.protein} vs ${r.targets.training.protein[0]}`);
      ok(r.guide.length >= 2, 'device guide');
    });
  }
  await test('personas: plans fit each goal, not one person’s', () => {
    eq(runs.muscle.byType.run || 0, 0, 'no runs for a lifter:');
    eq(runs['weight-loss'].byType.run || 0, 0, 'no runs when no run days:');
    ok(runs.marathoner.meta.warnings.length === 0, `experienced marathoner gets no build warning: ${runs.marathoner.meta.warnings}`);
    ok(runs.marathoner.firstWeek.filter((s) => s.subtype === 'easy').every((s) => s.targets.durationMin >= 40), 'experienced easy runs ≥ 40 min');
    ok(runs['first-5k'].longs[0] <= 4 && runs['first-5k'].firstWeek.filter((s) => s.type === 'run').every((s) => !s.targets?.durationMin || s.targets.durationMin <= 30), 'beginner runs start small');
    ok(runs['first-5k'].meta.warnings.length === 0, `beginner 5K over 12 weeks needs no warning: ${runs['first-5k'].meta.warnings}`);
    const wl = runs['weight-loss'].targets.training.protein;
    ok(wl[1] <= 180, `protein follows lean mass at BMI 31, got ${wl}`);
    ok(runs.older.targets.training.protein[1] <= 1.8 * 70 + 1, 'maintenance protein 1.4–1.8 g/kg');
    ok(runs.muscle.targets.training.kcal[0] > runs.older.targets.training.kcal[1], 'gain eats more');
    const lifts = runs.muscle.firstWeek.filter((s) => s.type === 'strength').map((s) => s.title);
    ok(new Set(lifts).size >= 2 && lifts.filter((t) => /upper/.test(t)).length <= 2, `strength days rotate: ${lifts}`);
    ok(runs.footballer.sessions.filter((s) => s.type === 'sport' && s.date < '2027-01-25').every((s) => !/game/.test(s.title) || /no slide/.test(s.subtitle)), 'no full games in the first weeks after a sprain');
    const cuisines = new Set(Object.values(runs).flatMap((r) => r.day.meals.map((m) => MEAL_BY_ID[m.templateId]?.cuisine)).filter((c) => c && c !== 'any'));
    ok(cuisines.size >= 3, `meal plans mix cuisines across people: ${[...cuisines]}`);
  });
}

console.log('backups');
await test('backup: encrypted round trip, wrong passphrase, restore merges newest', async () => {
  const bk = await import('../js/flows/backup.js');
  await store.put({ id: 'note-bk', kind: 'note', date: '2026-12-05', text: 'backup me' });
  const plain = await bk.makeBackup();
  ok(/^open-fitness-coach-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(plain.name), plain.name);
  ok(!plain.text.includes('sk-ant') && !plain.text.includes('github_pat'), 'no secrets');
  await bk.setPassphrase('correct horse battery');
  const enc = await bk.makeBackup();
  ok(enc.encrypted && enc.name.endsWith('.encrypted.json') && !enc.text.includes('backup me'), 'encrypted, unreadable');
  let msg = '';
  try { await bk.readBackup(enc.text, async () => 'wrong one'); } catch (e) { msg = e.message; }
  ok(/Wrong passphrase/.test(msg), `wrong passphrase: ${msg}`);
  const j = await bk.readBackup(enc.text, async () => 'correct horse battery');
  ok(j.records.some((r) => r.id === 'note-bk'), 'decrypted');
  eq(await bk.readBackup(enc.text, async () => null), null, 'cancel');
  // Restore never overwrites a newer local edit.
  await store.put({ ...store.get('note-bk'), text: 'edited later' });
  await bk.restore(j);
  eq(store.get('note-bk').text, 'edited later');
  await bk.setPassphrase(null);
  ok(!(await bk.makeBackup()).encrypted, 'passphrase off');
});

await test('backup: folder keeps the newest 30 of its own files only', async () => {
  const bk = await import('../js/flows/backup.js');
  const files = new Map([['notes.txt', ''], ...Array.from({ length: 31 }, (_, i) => [`open-fitness-coach-2026-01-${String(i + 1).padStart(2, '0')}-0800.json`, ''])]);
  const dir = { name: 'iCloud Drive/Backups', queryPermission: async () => 'granted',
    getFileHandle: async (n) => ({ createWritable: async () => ({ write: async (b) => files.set(n, await b.text()), close: async () => {} }) }),
    async *entries() { for (const n of [...files.keys()]) yield [n, { kind: 'file' }]; },
    removeEntry: async (n) => files.delete(n) };
  const b = await bk.backupToFolder(dir);
  ok(files.has(b.name) && files.has('notes.txt'), 'new backup and unrelated file kept');
  eq([...files.keys()].filter((n) => n.startsWith('open-fitness-coach-')).length, 30);
  ok(!files.has('open-fitness-coach-2026-01-01-0800.json') && !files.has('open-fitness-coach-2026-01-02-0800.json'), 'oldest removed');
  eq(bk.lastBackup().where, 'iCloud Drive/Backups');
});

await test('backup: Google Drive upload, folder reuse, trash beyond 30', async () => {
  const bk = await import('../js/flows/backup.js');
  const realFetch = globalThis.fetch;
  const calls = [];
  const list = Array.from({ length: 31 }, (_, i) => ({ id: `f${i}`, name: `open-fitness-coach-2026-02-${String(28 - (i % 28)).padStart(2, '0')}-${String(1000 + i)}.json` }));
  globalThis.fetch = async (url, opt = {}) => {
    const u = String(url); calls.push([opt.method || 'GET', u.replace('https://www.googleapis.com', '').split('?')[0], opt.headers?.Authorization]);
    const j = (o) => new Response(JSON.stringify(o), { status: 200 });
    if (u.includes('/upload/')) { ok(/multipart\/related; boundary=/.test(opt.headers['Content-Type']) && opt.body.includes('"parents":["fold1"]'), 'multipart with parent'); return j({ id: 'new' }); }
    if (u.includes('mimeType')) return j({ files: [{ id: 'fold1' }] });
    if (u.includes('in+parents') || u.includes('in%20parents')) return j({ files: [{ id: 'new', name: 'open-fitness-coach-2026-03-01-0900.json' }, ...list] });
    if (opt.method === 'PATCH') { ok(opt.body === '{"trashed":true}', 'trash, not delete'); return j({}); }
    return j({ id: 'fold1', trashed: false });
  };
  try {
    bk._setDriveTokenForTests('ya29.test');
    await bk.backupToDrive();
    ok(calls.every((c) => c[2] === 'Bearer ya29.test'), 'bearer');
    eq(calls.filter((c) => c[0] === 'PATCH').length, 2, 'trashed beyond 30:');
    ok(!calls.some((c) => c[0] === 'DELETE'), 'never deletes');
    eq(bk.lastBackup().where, 'Google Drive');
  } finally { globalThis.fetch = realFetch; bk._setDriveTokenForTests(null); }
});

await test('device guide: Garmin direct needs GitHub, facts on every connection', async () => {
  const { buildGuide } = await import('../js/data/devices.js');
  const withGh = buildGuide({ trackers: ['garmin'], phone: 'android', accounts: ['github'] });
  const g = withGh.find((s) => s.id === 'garmin-direct');
  ok(g && g.steps.some((x) => x.act === 'gh-workflow') && g.facts.length >= 3, 'garmin direct section');
  const noGh = buildGuide({ trackers: ['garmin'], phone: 'android', accounts: [] });
  ok(!noGh.some((s) => s.id === 'garmin-direct') && /GitHub/.test(noGh[0].note), 'hint to tick GitHub');
  for (const s of withGh.filter((x) => ['auto', 'coach', 'sync', 'garmin'].includes(x.kind))) ok(s.facts?.length, `facts for ${s.id}`);
  const { garminWorkflow } = await import('../js/flows/garmin.js');
  const y = garminWorkflow({ appRepo: 'someone/fork', dataDir: 'data/' });
  ok(y.includes('repository: someone/fork') && y.includes('--data "data"') && y.includes('git add "data"') && y.includes('secrets.GARMIN_TOKEN'), 'workflow uses repo and folder');
});


console.log('daily feedback');
{
  const { dailyFeedback } = await import('../js/engine/coach.js');
  await test('food feedback works without a probiotic target', () => {
    const t = dailyTargets(profile({}), { date: '2026-12-07' });
    const meal = { kind: 'meal', date: '2026-12-07', slot: 'breakfast', items: [], totals: { kcal: 450, protein: 28, carbs: 50, fat: 14, fiber: 8 } };
    for (const partial of [true, false]) {
      const out = dailyFeedback({ date: '2026-12-07', meals: [meal], targets: { ...t, probiotic: 0 }, plan: [], workouts: [], metric: null, history: [], partial });
      ok(Array.isArray(out.messages), 'returns feedback');
    }
  });
}

console.log('recovery, sleep and training load');
{
  const { recoveryScore, hoursBetween, sleepStats } = await import('../js/engine/recovery.js');
  const { fitnessSeries, acwr, sessionLoad } = await import('../js/engine/load.js');
  const { parseWellnessCsv } = await import('../js/lib/wellness-csv.js');
  const D = '2026-12-08';
  const metrics = {}, workouts = [];
  for (let i = 30; i >= 1; i--) { const d = addDays(D, -i); metrics[d] = { date: d, sleepH: 7.6, hrv: 60 + (i % 5), restingHr: 52 + (i % 3) }; if (i % 2) workouts.push({ date: d, type: 'run', durationMin: 40, rpe: 4 }); }
  const score = (m, extra = []) => recoveryScore({ date: D, metrics: { ...metrics, [D]: { date: D, ...m } }, workouts: [...workouts, ...extra], need: 7.5 });
  await test('recovery score: a good night beats a short one, illness caps it, nothing logged is no score', () => {
    const good = score({ sleepH: 8, hrv: 64, restingHr: 52, energy: 4, soreness: 2 }), bad = score({ sleepH: 5.5, hrv: 48, restingHr: 59, energy: 2, soreness: 4 });
    ok(good.score >= 75 && good.band.key === 'good', `good night ${good.score}`);
    ok(bad.score < 45 && bad.band.key === 'low' && bad.limiter, `short night ${bad.score}`);
    ok(score({ sleepH: 8, energy: 4, ill: true, illType: 'body' }).score <= 15, 'illness caps the score');
    eq(score({}), null, 'no data');
    eq(score({ bedtime: '23:30', wakeTime: '07:00' }).parts.find((x) => x.key === 'sleep').value, '7 h 30 min', 'bed and wake times count as sleep');
    eq([hoursBetween('23:30', '07:00'), hoursBetween('', '07:00')], [7.5, null]);
  });
  await test('recovery: HRV and resting HR count only against your own baseline', () => {
    const fresh = recoveryScore({ date: D, metrics: { [D]: { date: D, sleepH: 8, hrv: 30 } }, workouts: [], need: 7.5 });
    ok(!fresh.parts.some((x) => x.key === 'hrv') && fresh.learning.includes('HRV'), 'no baseline yet: HRV is learning, not scored');
  });
  await test('a low recovery score eases the day even when no single sign does', () => {
    const m = { date: D, sleepH: 6.5, energy: 3, soreness: 3 };
    const r = readiness(m, [], [], { recovery: { score: 35, confidence: 'fair', limiter: { label: 'Sleep' } } });
    eq(r.mode, 'easy');
    eq(readiness(m, [], [], { recovery: { score: 35, confidence: 'low' } }).mode, 'normal', 'one weak signal alone is not enough');
  });
  await test('training load: steady training settles to form near zero; a big jump shows as fatigue', () => {
    const steady = Array.from({ length: 200 }, (_, i) => ({ date: addDays(D, -i), type: 'run', durationMin: 50, rpe: 5 }));
    const f = fitnessSeries(steady, { to: D, days: 3 }).at(-1);
    ok(Math.abs(f.ctl - 250) < 5 && Math.abs(f.tsb) < 5, `steady: ${JSON.stringify(f)}`);
    const jump = [...steady.filter((w) => w.date < addDays(D, -6)), ...Array.from({ length: 7 }, (_, i) => ({ date: addDays(D, -i), type: 'run', durationMin: 100, rpe: 6 }))];
    ok(acwr(jump, D) > 1.5, `acwr ${acwr(jump, D)}`);
    ok(fitnessSeries(jump, { to: D, days: 1 }).at(-1).tsb < -100, 'heavy week shows as negative form');
    eq(sessionLoad({ type: 'strength', durationMin: 45 }), 270, 'typical effort when none was logged');
  });
  await test('sleep CSVs from different apps: columns, units and dates found by themselves', () => {
    const oura = parseWellnessCsv('date,Sleep Score,Total Sleep Duration,Average Resting Heart Rate,Average HRV\n2026-12-01,82,26100,51,64\n');
    eq(oura.rows, [{ date: '2026-12-01', sleepH: 7.3, sleepScore: 82, restingHr: 51, hrv: 64 }]);
    const whoop = parseWellnessCsv('Cycle start time,Sleep onset,Wake onset,Sleep performance %,Asleep duration (min),In bed duration (min),Resting heart rate (bpm),Heart rate variability (ms)\n2026-12-01 23:10:00,2026-12-01 23:20:00,2026-12-02 07:05:00,88,431,465,50,70\n');
    eq(whoop.rows[0], { date: '2026-12-02', sleepH: 7.2, sleepScore: 88, restingHr: 50, hrv: 70, bedtime: '23:20', wakeTime: '07:05' });
    const garmin = parseWellnessCsv('Sleep Score 7 Days,Score,Resting Heart Rate,Duration,Bedtime,Wake Time\nDec 7 2026,74,49,7h 12min,10:45 PM,6:03 AM\n');
    eq(garmin.rows[0], { date: '2026-12-07', sleepH: 7.2, sleepScore: 74, restingHr: 49, bedtime: '22:45', wakeTime: '06:03' });
    const eu = parseWellnessCsv('Datum;Sleep (h)\n13/11/2026;7,5\n03/12/2026;6\n');
    eq(eu.rows.map((r) => r.date), ['2026-11-13', '2026-12-03'], 'day-first dates');
    eq(parseWellnessCsv('name,city\nA,B\n').rows, [], 'not a sleep file');
    const st = sleepStats({ date: D, metrics: { [D]: { date: D, sleepH: 6, bedtime: '23:00' }, [addDays(D, -1)]: { date: addDays(D, -1), sleepH: 8 } }, need: 7.5 });
    eq([st.nights, st.avgH, st.short, st.debtH], [2, 7, 1, 1.5]);
  });
}

console.log('learning from your weeks (patterns, adaptive calories)');
{
  const { findPatterns, moveDayPatch } = await import('../js/engine/patterns.js');
  const { estimateExpenditure } = await import('../js/engine/expenditure.js');
  const { dow } = await import('../js/lib/dates.js');
  const T = '2026-12-08';
  const plan = [], workouts = [], metrics = [];
  for (let i = 56; i >= 1; i--) {
    const d = addDays(T, -i), w = dow(d);
    if (w === 1) plan.push({ date: d, type: 'strength', title: 'Full body', status: 'planned' });
    if (w === 3) { plan.push({ date: d, type: 'strength', title: 'Upper', status: 'done' }); workouts.push({ date: d, type: 'strength', durationMin: 40 }); }
    if (w === 2 || w === 4) { plan.push({ date: d, type: 'run', subtype: 'easy', title: 'Easy run', status: 'done' }); workouts.push({ date: d, type: 'run', durationMin: 35, rpe: 3 }); }
    if (w === 6) plan.push({ date: d, type: 'run', subtype: 'long', title: 'Long run', status: 'planned' });
    if (w === 0) workouts.push({ date: d, type: 'run', durationMin: 75, run: { distKm: 11 } });
    metrics.push({ date: d, weightKg: 80 - (56 - i) * 0.035 + (i % 3) * 0.3 });
  }
  const prof = { schedule: { mode: 'auto', availableDays: [0, 1, 2, 3, 4, 6] }, sessionMin: 45 };
  await test('patterns: a weekday that never happens gets a move; the real long-run day is learned', () => {
    const f = findPatterns({ plan, workouts, metrics, profile: prof, today: T });
    const mon = f.find((x) => x.family === 'day-1'), long = f.find((x) => x.family === 'long-0');
    ok(mon?.patch && !mon.patch.schedule.availableDays.includes(1), `monday: ${JSON.stringify(mon)}`);
    ok(long?.patch?.schedule.longRunPref === 0, 'long run on Sunday');
    ok(!f.some((x) => x.family === 'day-6'), 'Saturday is covered by the long-run finding');
    eq(findPatterns({ plan, workouts, metrics, profile: { ...prof, insightsSnooze: { 'day-1': T } }, today: T }).some((x) => x.family === 'day-1'), false, 'acted on: quiet for 4 weeks');
    eq(findPatterns({ plan: plan.slice(-3), workouts, metrics, profile: prof, today: T }), [], 'too little history: quiet');
    eq(moveDayPatch({ schedule: { mode: 'custom', runDays: [1, 3], strengthDays: [2], longRunDay: 1 } }, 1, 5).schedule, { mode: 'custom', runDays: [3, 5], strengthDays: [2], longRunDay: 5 });
  });
  await test('the long-run preference is honoured when the app picks the days', () => {
    const { sessions } = generatePlan({ profile: profile({ schedule: { mode: 'auto', availableDays: [0, 2, 4, 6], longRunPref: 0 } }), races: [], history: { longestRecentKm: 5 }, from: T, horizonWeeks: 3 });
    const longs = sessions.filter((s) => s.subtype === 'long');
    ok(longs.length && longs.every((s) => dow(s.date) === 0), `long runs on ${[...new Set(longs.map((s) => dow(s.date)))]}`);
  });
  await test('adaptive calories: learned from intake and the weight slope, formula until there is data', () => {
    const intake = {}; for (let i = 1; i <= 28; i++) intake[addDays(T, -i)] = 2300;
    const ws = Array.from({ length: 12 }, (_, i) => ({ date: addDays(T, -1 - i * 2), weightKg: 80 + i * 2 * 0.05 })); // losing 0.35 kg a week
    const e = estimateExpenditure({ intakeByDate: intake, metrics: ws, formula: 2500, end: addDays(T, -1) });
    ok(Math.abs(e.observed - 2690) < 30 && e.confidence === 'good', `observed ${e.observed} (${e.confidence})`);
    const none = estimateExpenditure({ intakeByDate: {}, metrics: [], formula: 2500, end: T });
    eq([none.expenditure, none.confidence], [2500, 'none']);
    const t = dailyTargets({ ...profile(), adaptiveKcal: true, targets: {} }, { dayType: 'rest', expenditure: e });
    ok(t.kcal[0] > 2100 && t.kcal[1] < 2400, `adaptive target ${t.kcal}`);
    const floor = dailyTargets({ sex: 'female', weightKg: 50, heightCm: 155, birthYear: 1990, bodyGoal: 'lose', adaptiveKcal: true }, { dayType: 'rest', date: T, expenditure: { expenditure: 1300, confidence: 'good' } });
    ok(floor.kcal[0] >= 1100, `safe floor ${floor.kcal}`);
  });
}

console.log('week shape (engine/week.js)');
{
  const { shapeWeek } = await import('../js/engine/week.js');
  const all = [0, 1, 2, 3, 4, 5, 6];
  const runs = (o, hist = {}) => shapeWeek({ ...profile(o), sports: o.sports || [] }, hist, {});
  await test('every day ticked never means training every day', () => {
    const w = runs({ schedule: { runDays: all, longRunDay: 6, strengthDays: all, sportDays: [], mobilityDays: all } });
    ok(w.schedule.runDays.length <= 3, `new runner gets ≤3 runs, got ${w.schedule.runDays}`);
    ok(w.rest.length >= 2, 'two rest days for a new runner');
    ok(w.notes.some((n) => /run days/.test(n)), 'says what it changed');
  });
  await test('auto week: picks days from free days, by level', () => {
    const exp = runs({ schedule: { mode: 'auto', availableDays: all } }, { longestRecentKm: 24, vdot: 48 });
    ok(exp.schedule.runDays.length === 5 && exp.rest.length >= 1, `experienced: 5 runs + rest, got ${exp.schedule.runDays}`);
    const lifter = runs({ schedule: { mode: 'auto', availableDays: all }, focus: ['strength'], bodyGoal: 'gain' });
    eq(lifter.schedule.runDays, [], 'strength-only: no runs');
    ok(lifter.schedule.strengthDays.length === 4, 'four strength days');
    const few = runs({ schedule: { mode: 'auto', availableDays: [1, 3, 6] } }, { longestRecentKm: 8 });
    ok([...few.schedule.runDays, ...few.schedule.strengthDays].every((d) => [1, 3, 6].includes(d)), 'only free days used');
  });
  await test('games count as hard days; long run not after a game', () => {
    const w = runs({ schedule: { mode: 'auto', availableDays: all }, sports: [{ name: 'Football', days: [3, 6], active: true }] }, { longestRecentKm: 6 });
    ok(w.schedule.runDays.length <= 2, 'fewer runs with two games');
    ok(![4, 0].includes(w.schedule.longRunDay), `long run not the day after a game (got ${w.schedule.longRunDay})`);
    const sun = runs({ schedule: { mode: 'auto', availableDays: all, longRunDay: 6 }, sports: [{ name: 'Football', days: [0], active: true }] }, { longestRecentKm: 3 });
    ok(![6, 1].includes(sun.schedule.longRunDay), `long run not next to a Sunday game (got ${sun.schedule.longRunDay})`);
    const sd = sun.schedule.strengthDays;
    ok(!sd.some((d) => sd.includes((d + 1) % 7)), `no strength two days running (got ${sd})`);
    ok(!sun.rest.some((d) => [...sun.schedule.runDays, ...sd, 0].includes(d)), `rest days are free of sessions (rest ${sun.rest})`);
    ok(!w.schedule.strengthDays.some((d) => [2, 5].includes(d)), 'no strength the day before a game');
  });
  await test('a sensible custom week is kept exactly', () => {
    const w = runs({});
    eq([w.schedule.runDays, w.schedule.strengthDays, w.schedule.longRunDay, w.notes], [[2, 4, 6], [1, 4], 6, []]);
  });
  await test('an AI-drafted week gets the same limits (no doubles for a new runner)', () => {
    const w = runs({ schedule: { mode: 'custom', by: 'ai', runDays: [1, 3, 5, 6], longRunDay: 6, strengthDays: [1, 3, 5], mobilityDays: [] } });
    ok(w.schedule.runDays.length <= 3, `≤3 runs, got ${w.schedule.runDays}`);
    ok(!w.schedule.strengthDays.some((d) => w.schedule.runDays.includes(d)), `no run + strength days, got runs ${w.schedule.runDays} strength ${w.schedule.strengthDays}`);
    ok(w.notes.some((n) => /^Your coach picked/.test(n)), 'notes say the coach picked them');
  });
}

console.log('accounts: password encryption (lib/crypto.js)');
{
  const c = await import('../js/lib/crypto.js');
  await test('data key wraps with a password; wrong password fails; sealed links round-trip', async () => {
    const salt = c.random(16);
    const kek = await c.passwordKey('correct horse battery', salt, 1000);
    const dk = await c.newDataKey();
    const w = await c.wrap(dk, kek);
    const key = await c.unwrap(w, await c.passwordKey('correct horse battery', salt, 1000));
    const box = await c.encryptJson(key, { hello: 'world' });
    eq(await c.decryptJson(key, box), { hello: 'world' });
    let wrong = false;
    try { await c.unwrap(w, await c.passwordKey('wrong password!', salt, 1000)); } catch { wrong = true; }
    ok(wrong, 'wrong password must not unwrap');
    const sealed = await c.sealWithPassword({ token: 't' }, 'pw-12345678');
    eq(await c.openWithPassword(sealed, 'pw-12345678'), { token: 't' });
    let bad = false;
    try { await c.openWithPassword(sealed, 'nope-1234567'); } catch { bad = true; }
    ok(bad, 'sealed payload needs the password');
    ok(!JSON.stringify(sealed).includes('"t"'), 'nothing readable in the sealed box');
  });
}

console.log('AI providers and coach team (mocked APIs)');
{
  const ai = await import('../js/ai.js');
  const app = await import('../js/app.js');
  const realFetch = globalThis.fetch;
  const reply = (o) => new Response(JSON.stringify(o), { status: 200, headers: { 'content-type': 'application/json' } });
  const reset = async () => { await store.wipe(); store.setLocal('aiKeys', null); store.setLocal('aiProvider', null); store.setLocal('aiModels', null); await store.put(profile({ onboarded: true })); };
  const isLead = (sys) => /lead coach/.test(sys);

  await test('OpenAI: key check, lead coach hands a meal to the logger, tool results round-trip', async () => {
    await reset();
    const bodies = [];
    let leadCalls = 0;
    globalThis.fetch = async (url, opt = {}) => {
      const u = String(url);
      ok(opt.headers.authorization === 'Bearer sk-test-0123456789abcdefghij', 'bearer key');
      if (u.endsWith('/v1/models')) return reply({ data: [{ id: 'gpt-9-astra', created: 2 }, { id: 'gpt-9-sol', created: 2 }, { id: 'gpt-9-mini', created: 2 }, { id: 'gpt-8', created: 1 }, { id: 'text-embedding-9', created: 3 }, { id: 'gpt-9-sol-2026-11-01', created: 2 }] });
      const b = JSON.parse(opt.body); bodies.push(b);
      ok(b.store === false, 'nothing stored at OpenAI');
      const outputs = b.input.filter((x) => x.type === 'function_call_output');
      const usage = { input_tokens: 1000, output_tokens: 100, input_tokens_details: { cached_tokens: 200 } };
      if (/Say hello/.test(JSON.stringify(b.input))) return reply({ model: b.model, status: 'completed', output: [{ type: 'message', id: 'm0', content: [{ type: 'output_text', text: 'Welcome aboard.' }] }], usage });
      if (isLead(b.instructions)) {
        leadCalls++;
        ok(b.model === 'gpt-9-mini', 'the lead coach runs on the quick model');
        ok(b.tools.some((t) => t.name === 'ask_team' && t.strict && t.parameters.required.includes('member')), 'lead has ask_team');
        ok(!b.tools.some((t) => t.name === 'log_meal'), 'lead cannot log meals itself');
        if (!outputs.length) return reply({ model: b.model, output: [{ type: 'reasoning', id: 'rs1', encrypted_content: 'xyz', summary: [] }, { type: 'function_call', call_id: 'call_1', name: 'ask_team', arguments: JSON.stringify({ member: 'logger', task: 'Log lunch: bean burrito bowl' }) }], usage });
        ok(b.input.some((x) => x.type === 'reasoning' && x.encrypted_content === 'xyz'), 'reasoning item passed back');
        ok(outputs[0].call_id === 'call_1' && /Logged/.test(outputs[0].output), 'report returned to lead');
        return reply({ model: b.model, output: [{ type: 'message', id: 'm9', content: [{ type: 'output_text', text: 'Logged your lunch. Aim for 40 g protein at dinner.' }] }], usage });
      }
      ok(/logger/.test(b.instructions), 'specialist gets its own instructions');
      eq(b.tools.map((t) => t.name).sort(), ['get_data', 'log_checkin', 'log_meal', 'log_workout'], 'logger tools');
      ok(b.model === 'gpt-9-mini', 'logger uses the quick model');
      if (!outputs.length) return reply({ model: b.model, output: [{ type: 'function_call', call_id: 'call_2', name: 'log_meal', arguments: JSON.stringify({ date: '2026-12-07', slot: 'lunch', description: 'bean burrito bowl', items: [{ name: 'burrito bowl', kcal: 650, protein: 28, carbs: 80, fat: 20, fiber: 15, probiotic: false }] }) }], usage });
      return reply({ model: b.model, output: [{ type: 'message', id: 'm2', content: [{ type: 'output_text', text: 'Logged lunch: burrito bowl, 650 kcal.' }] }], usage });
    };
    try {
      const r = await ai.connectKey('sk-test-0123456789abcdefghij');
      eq([r.provider, r.models.main, r.models.quick], ['openai', 'gpt-9-sol', 'gpt-9-mini'], 'defaults from the model list');
      ai.setPrice('gpt-9-sol', { in: 2, out: 10 });
      const steps = [];
      const out = await ai.coachChat({ history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Hello' }], userText: 'Had a bean burrito bowl for lunch, and I am away Saturday', ctx: app.aiContext(), handlers: app.aiHandlers(), onStep: (s) => steps.push(s) });
      ok(/Logged your lunch/.test(out.text), 'final reply');
      ok(out.route === 'lead' && leadCalls === 2, 'a mixed message goes through the lead coach');
      eq(store.all('meal').map((m) => m.text), ['bean burrito bowl'], 'meal logged by the logger');
      ok(steps.some((s) => s.type === 'member' && s.who === 'Logger') && steps.some((s) => s.type === 'tool' && s.who === 'Logger' && s.name === 'log_meal'), 'steps show who did what');
      ok(bodies[0].input[0].role === 'user' && bodies[0].input[1].role === 'assistant', 'earlier chat passed as text');
      const s = ai.spend();
      ok(s.unpriced >= 1 && s.unpricedModels.includes('gpt-9-mini'), 'unpriced model counted, not guessed');
      // One clear job skips the lead coach: straight to the logger, on the quick model.
      const before = leadCalls;
      const direct = await ai.coachChat({ userText: 'Had a bean burrito bowl for lunch', ctx: app.aiContext(), handlers: app.aiHandlers() });
      ok(leadCalls === before && direct.route === 'logger' && /Logged lunch/.test(direct.text), 'a plain meal goes straight to the logger');
      eq(direct.models, ['gpt-9-mini'], 'answered by the quick model only:');
    } finally { globalThis.fetch = realFetch; }
  });

  await test('Gemini: schema cleaned, function calls and thought signatures round-trip', async () => {
    await reset();
    let sawSignature = false;
    globalThis.fetch = async (url, opt = {}) => {
      const u = String(url);
      ok(opt.headers['x-goog-api-key'] === 'AIzaTest0123456789abcdefghijklmnop', 'key header, not URL');
      ok(!u.includes('key='), 'key never in the URL');
      if (u.includes('/models?')) return reply({ models: [{ name: 'models/gemini-9-pro', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-9-flash-lite', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding-9', supportedGenerationMethods: ['embedContent'] }] });
      const b = JSON.parse(opt.body);
      ok(!JSON.stringify(b.tools || []).includes('additionalProperties'), 'no additionalProperties for Gemini');
      const usageMetadata = { promptTokenCount: 900, candidatesTokenCount: 80, thoughtsTokenCount: 40 };
      const sys = b.systemInstruction.parts[0].text;
      const responses = b.contents.flatMap((c) => c.parts).filter((p) => p.functionResponse);
      if (isLead(sys)) {
        ok(/models\/gemini-9-flash:/.test(u), `the lead coach runs on the quick model (${u})`);
        if (!responses.length) return reply({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'ask_team', args: { member: 'planner', task: 'Move Saturday long run to Sunday', depth: 'normal' } }, thoughtSignature: 'sig-1' }] }, finishReason: 'STOP' }], usageMetadata });
        sawSignature = b.contents.some((c) => c.role === 'model' && c.parts.some((p) => p.thoughtSignature === 'sig-1'));
        ok(responses[0].functionResponse.name === 'ask_team', 'function response named');
        return reply({ candidates: [{ content: { role: 'model', parts: [{ text: 'Done: long run is on Sunday.' }] }, finishReason: 'STOP' }], usageMetadata });
      }
      ok(/training planner/.test(sys), 'planner instructions');
      const names = b.tools[0].functionDeclarations.map((f) => f.name).sort();
      eq(names, ['add_life_event', 'edit_session', 'get_data', 'set_week', 'upsert_race'], 'planner tools');
      if (!responses.length) return reply({ candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'set_week', args: { runDays: [0, 1, 2, 3, 4, 5, 6], longRunDay: 0, strengthDays: [0, 1, 2, 3, 4, 5, 6], mobilityDays: [], reason: 'user asked' } } }] }, finishReason: 'STOP' }], usageMetadata });
      const kept = responses[0].functionResponse.response.result;
      ok(/"notes"/.test(kept), 'planner told what the app kept');
      return reply({ candidates: [{ content: { role: 'model', parts: [{ text: 'Moved it; kept your rest days.' }] }, finishReason: 'STOP' }], usageMetadata });
    };
    try {
      const r = await ai.connectKey('AIzaTest0123456789abcdefghijklmnop');
      eq([r.provider, r.models.main, r.models.quick], ['gemini', 'gemini-9-pro', 'gemini-9-flash']);
      const out = await ai.coachChat({ userText: 'Sunday works better for the long one', ctx: app.aiContext(), handlers: app.aiHandlers() });
      ok(/Sunday/.test(out.text), 'final reply');
      ok(sawSignature, 'thought signature sent back');
      const p = store.profile();
      ok(p.schedule.by === 'ai' && p.schedule.runDays.length === 7, 'AI request saved');
      const meta = app.planMeta();
      ok(meta.week.runDays.length <= 3 && meta.notes.length, `but the plan keeps safe limits (${meta.week.runDays})`);
    } finally { globalThis.fetch = realFetch; }
  });

  await test('key formats are recognised', () => {
    eq(['sk-ant-api03-abc', 'sk-proj-abcdefghijklmnop1234', 'AIzaSyA1234567890abcdefghijk', 'hello'].map(ai.detectProvider), ['anthropic', 'openai', 'gemini', null]);
  });
  await test('Claude: the cached prefix (tools, instructions, data) is byte-identical between messages', async () => {
    await reset();
    const bodies = [];
    globalThis.fetch = async (url, opt = {}) => {
      const u = String(url);
      if (/\/v1\/models/.test(u)) return reply({ data: [{ id: 'claude-haiku-5-5', type: 'model', display_name: 'Haiku', created_at: '2026-01-01T00:00:00Z' }, { id: 'claude-sonnet-5-5', type: 'model', display_name: 'Sonnet', created_at: '2026-01-01T00:00:00Z' }, { id: 'claude-opus-5-5', type: 'model', display_name: 'Opus', created_at: '2026-01-01T00:00:00Z' }], has_more: false, first_id: 'a', last_id: 'b' });
      const b = JSON.parse(opt.body); bodies.push(b);
      return reply({ id: `msg_${bodies.length}`, type: 'message', role: 'assistant', model: b.model, content: [{ type: 'text', text: 'Aim for 40 g at dinner.' }], stop_reason: 'end_turn', usage: { input_tokens: 100, output_tokens: 10 } });
    };
    try {
      await ai.connectKey('sk-ant-api03-test0123456789');
      for (const q of ['What should I eat for dinner?', 'How much protein do I need today?']) await ai.coachChat({ userText: q, ctx: app.aiContext(), handlers: app.aiHandlers() });
      eq(bodies.length, 2, 'two calls');
      const [a, b] = bodies;
      ok(a.model === b.model && a.model === 'claude-sonnet-5-5', `same specialist model (${a.model})`);
      eq(JSON.stringify(a.tools), JSON.stringify(b.tools), 'tools');
      eq(JSON.stringify(a.system), JSON.stringify(b.system), 'instructions and data');
      ok(a.system[0].cache_control && a.system.at(-1).cache_control, 'breakpoints on the fixed instructions and the data');
      ok(JSON.stringify(a.messages.at(-1)).includes('cache_control'), 'breakpoint on the conversation');
      ok(!/\d{2}:\d{2}:\d{2}|T\d{2}:\d{2}/.test(JSON.stringify(a.system)), 'no clock time in the instructions');
      // On the 5.5 models a prefix caches from 512 tokens: every specialist's fixed part is above that.
      const { TEAM } = await import('../js/ai-team.js');
      for (const id of Object.keys(TEAM)) {
        bodies.length = 0;
        await (await import('../js/ai-team.js')).askMember(id, 'Say hi.', { ctx: app.aiContext(), handlers: app.aiHandlers() });
        const fixed = JSON.stringify(bodies[0].tools || []).length + bodies[0].system[0].text.length;
        ok(fixed / 4 >= 512, `${id}: fixed prefix ~${Math.round(fixed / 4)} tokens is too short to cache`);
      }
    } finally { globalThis.fetch = realFetch; }
  });
  await test('weekly review at half price: queued, collected later, on Claude, OpenAI and Gemini', async () => {
    const rv = await import('../js/flows/review.js');
    const now = (s) => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const text = 'Grade: B. Protein was steady; add a third easy run next week.';
    const KEYS = { anthropic: 'sk-ant-api03-test0123456789', openai: 'sk-test-0123456789abcdefghij', gemini: 'AIzaTest0123456789abcdefghijklmnop' };
    for (const pid of ['anthropic', 'openai', 'gemini']) {
      await reset();
      let ready = false, submitted = null;
      globalThis.fetch = async (url, opt = {}) => {
        const u = String(url), m = opt.method || 'GET';
        if (/\/v1\/models$|\/v1\/models\?|v1beta\/models\?/.test(u)) return reply(pid === 'gemini' ? { models: [{ name: 'models/gemini-9-pro', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-9-flash', supportedGenerationMethods: ['generateContent'] }] }
          : pid === 'openai' ? { data: [{ id: 'gpt-9-sol', created: 1 }, { id: 'gpt-9-mini', created: 1 }] }
          : { data: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'].map((id) => ({ id, type: 'model', display_name: id, created_at: now() })), has_more: false, first_id: 'a', last_id: 'b' });
        if (pid === 'anthropic') {
          const batch = (ended) => ({ id: 'msgbatch_1', type: 'message_batch', processing_status: ended ? 'ended' : 'in_progress', request_counts: { processing: ended ? 0 : 1, succeeded: ended ? 1 : 0, errored: 0, canceled: 0, expired: 0 }, created_at: now(), expires_at: now(), ended_at: ended ? now() : null, archived_at: null, cancel_initiated_at: null, results_url: ended ? 'https://api.anthropic.com/v1/messages/batches/msgbatch_1/results' : null });
          if (m === 'POST' && /\/v1\/messages\/batches/.test(u)) { submitted = JSON.parse(opt.body); return reply(batch(false)); }
          if (/\/results/.test(u)) return new Response(`${JSON.stringify({ custom_id: submitted.requests[0].custom_id, result: { type: 'succeeded', message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 4000, output_tokens: 400 } } } })}\n`, { status: 200, headers: { 'content-type': 'application/binary' } });
          if (/\/v1\/messages\/batches\/msgbatch_1/.test(u)) return reply(batch(ready));
        }
        if (pid === 'openai') {
          if (u.endsWith('/v1/files') && m === 'POST') { ok(opt.body instanceof FormData && opt.body.get('purpose') === 'batch', 'JSONL upload for a batch'); submitted = JSON.parse(await opt.body.get('file').text()); return reply({ id: 'file-in' }); }
          if (u.endsWith('/v1/batches') && m === 'POST') { const b = JSON.parse(opt.body); ok(b.endpoint === '/v1/responses' && b.input_file_id === 'file-in', 'batch on the Responses API'); return reply({ id: 'batch_1', status: 'validating' }); }
          if (u.endsWith('/v1/batches/batch_1')) return reply(ready ? { id: 'batch_1', status: 'completed', output_file_id: 'file-out' } : { id: 'batch_1', status: 'in_progress' });
          if (u.endsWith('/v1/files/file-out/content')) return new Response(`${JSON.stringify({ custom_id: submitted.custom_id, response: { status_code: 200, body: { model: 'gpt-9-sol', status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }], usage: { input_tokens: 4000, output_tokens: 400 } } }, error: null })}\n`, { status: 200 });
        }
        if (pid === 'gemini') {
          if (/:batchGenerateContent$/.test(u)) { submitted = JSON.parse(opt.body); ok(submitted.batch.input_config.requests.requests[0].request.systemInstruction, 'request inline'); return reply({ name: 'batches/abc123', metadata: { state: 'BATCH_STATE_PENDING' } }); }
          if (/v1beta\/batches\/abc123$/.test(u)) return reply(ready ? { name: 'batches/abc123', done: true, metadata: { state: 'BATCH_STATE_SUCCEEDED' }, response: { inlinedResponses: { inlinedResponses: [{ metadata: { key: submitted.batch.display_name }, response: { candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 4000, candidatesTokenCount: 400 } } }] } } } : { name: 'batches/abc123', metadata: { state: 'BATCH_STATE_RUNNING' } });
        }
        throw new Error(`unexpected ${m} ${u}`);
      };
      try {
        await ai.connectKey(KEYS[pid]);
        if (pid !== 'anthropic') ai.setPrice(ai.models().deep, { in: 2, out: 10 });
        const end = '2026-12-06';
        const job = await rv.writeLater(end);
        ok(job.batchId && rv.pendingReview()?.id === job.id, `${pid}: queued`);
        eq(await rv.collect(), { done: 0, failed: 0 }, `${pid}: still running`);
        ready = true;
        eq(await rv.collect(), { done: 1, failed: 0 }, `${pid}: collected`);
        ok(rv.reviewFor(end)?.text === text && !rv.pendingReview(), `${pid}: review saved, queue empty`);
        const rec = store.all('ai').find((r) => r.purpose === 'review');
        const full = ai.costOf(rec.model, { input: 4000, output: 400 });
        ok(rec.batch && Math.abs(rec.costUsd - full / 2) < 1e-5, `${pid}: billed at half price (${rec.costUsd} vs ${full})`);
      } finally { globalThis.fetch = realFetch; store.setLocal('aiJobs', null); }
    }
  });
  await test('custom endpoint: OpenRouter priced from its list, Ollama free, tools and JSON round-trip', async () => {
    for (const kind of ['openrouter', 'ollama']) {
      await reset();
      const base = kind === 'ollama' ? 'http://localhost:11434/v1' : 'https://openrouter.ai/api/v1';
      const seen = [];
      globalThis.fetch = async (url, opt = {}) => {
        const u = String(url);
        ok(u.startsWith(base), `only the endpoint is called (${u})`);
        ok(kind === 'ollama' ? !opt.headers.authorization : opt.headers.authorization === 'Bearer sk-or-v1-test', 'key only where given');
        if (u.endsWith('/models')) return reply({ data: kind === 'ollama' ? [{ id: 'qwen9:32b' }, { id: 'qwen9:4b' }, { id: 'nomic-embed-text' }] : [{ id: 'vendor/big-model', name: 'Big', pricing: { prompt: '0.000002', completion: '0.000008' } }, { id: 'vendor/model-mini', pricing: { prompt: '0.0000002', completion: '0.0000008' } }] });
        const b = JSON.parse(opt.body); seen.push(b);
        ok(b.messages[0].role === 'system', 'instructions as a system message');
        const usage = { prompt_tokens: 1000, completion_tokens: 100 };
        if (b.response_format?.type === 'json_schema' && kind === 'ollama') return new Response(JSON.stringify({ error: { message: 'response_format json_schema not supported' } }), { status: 400 });
        if (b.response_format) return reply({ model: b.model, choices: [{ message: { role: 'assistant', content: 'Here it is: {"items":[{"name":"Masala dosa","servings":1,"serving":"1","kcal":420,"protein":9,"carbs":60,"fat":16,"fiber":5,"probiotic":false,"tags":["restaurant"],"confidence":"medium","libraryId":""}],"assumptions":"","question":""}' }, finish_reason: 'stop' }], usage });
        const toolMsgs = b.messages.filter((m) => m.role === 'tool');
        if (b.tools && !toolMsgs.length) return reply({ model: b.model, choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'log_meal', arguments: kind === 'ollama' ? { date: today(), slot: 'lunch', description: 'dosa', items: [{ name: 'Dosa', kcal: 400, protein: 8, carbs: 60, fat: 14, fiber: 4, probiotic: false }] } : JSON.stringify({ date: today(), slot: 'lunch', description: 'dosa', items: [{ name: 'Dosa', kcal: 400, protein: 8, carbs: 60, fat: 14, fiber: 4, probiotic: false }] }) } }] }, finish_reason: 'tool_calls' }], usage });
        if (toolMsgs.length) { ok(toolMsgs[0].tool_call_id === 'c1' && b.messages.some((m) => m.tool_calls?.[0]?.id === 'c1'), 'tool call and result paired'); return reply({ model: b.model, choices: [{ message: { role: 'assistant', content: '<think>log it</think>Logged lunch: dosa, 400 kcal.' }, finish_reason: 'stop' }], usage }); }
        return reply({ model: b.model, choices: [{ message: { role: 'assistant', content: 'Hello!' }, finish_reason: 'stop' }], usage });
      };
      try {
        const r = await ai.connectCustom({ base: `${base}/`, key: kind === 'ollama' ? '' : 'sk-or-v1-test' });
        ok(r.provider === 'custom' && ai.provider() === 'custom' && ai.PROVIDERS.custom.host === new URL(base).host, `${kind}: connected`);
        eq([r.models.quick, r.models.main], kind === 'ollama' ? ['qwen9:4b', 'qwen9:32b'] : ['vendor/model-mini', 'vendor/big-model'], `${kind}: small model for quick jobs:`);
        ok(!ai.models().list.some((x) => /embed/.test(x.id)), 'embedding models left out');
        const out = await ai.coachChat({ userText: 'Had a dosa for lunch', ctx: app.aiContext(), handlers: app.aiHandlers() });
        eq(out.text, 'Logged lunch: dosa, 400 kcal.', `${kind}: reply without the thinking:`);
        eq(store.all('meal').map((m) => m.text), ['dosa'], `${kind}: logged by the tool call:`);
        const meal = await ai.parseMeal({ text: 'masala dosa from a restaurant', library: [] });
        eq(meal.items[0].kcal, 420, `${kind}: JSON read even with words around it:`);
        if (kind === 'ollama') ok(seen.some((b) => b.response_format?.type === 'json_object'), 'falls back to plain JSON mode');
        const spent = store.all('ai').reduce((a, x) => a + (x.costUsd || 0), 0);
        ok(kind === 'ollama' ? spent === 0 : spent > 0 && store.all('ai').every((x) => x.costUsd != null), `${kind}: ${kind === 'ollama' ? 'free on your computer' : 'priced from the model list'} ($${spent})`);
        ok(!ai.canBatch(), 'no half-price batch on custom endpoints');
        await ai.findRaces({ location: 'x', distances: 'half', window: 'spring' }).then(() => ok(false, 'web search should be refused'), (e) => ok(e.code === 'unsupported', e.message));
      } finally { globalThis.fetch = realFetch; ai.removeKey('custom'); }
    }
    let bad = null; try { await ai.connectCustom({ base: 'http://example.com/v1' }); } catch (e) { bad = e; }
    ok(bad?.code === 'format', 'plain http only for this computer or the home network');
  });
  await test('AI eval: every case finds its session and routes where it should (no key needed)', async () => {
    const ev = await import('./ai-eval.mjs');
    const { routeMessage } = await import('../js/ai-team.js');
    await ev.seedStore();
    const x = ev.helpers();
    const off = [];
    for (const c of ev.CASES) {
      const s = c.setup ? c.setup(x) : {};
      ok(s, `${c.id}: no matching session in the seeded plan`);
      const r = routeMessage(typeof c.say === 'function' ? c.say(x, s) : c.say);
      if ((r.member || 'lead') !== c.route) off.push(`${c.id} → ${r.member || 'lead'}`);
    }
    eq(off, [], 'routing:');
  });
  await reset();
}

console.log('sync: plain-words connection problems');
{
  const sync = await import('../js/sync.js');
  const realFetch = globalThis.fetch;
  const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json' } });
  const run = async (routes, cfg) => {
    globalThis.fetch = async (u) => { const path = String(u).replace('https://api.github.com', ''); for (const [re, r] of routes) if (re.test(path)) return r(); return J({}, 404); };
    try { await sync.testConnection({ owner: 'sam', repo: 'coach-data', token: 't', ...cfg }); return null; } catch (e) { return e; } finally { globalThis.fetch = realFetch; }
  };
  await test('repo not visible: says to set the token’s repository access', async () => {
    const e = await run([[/^\/user$/, () => J({ login: 'sam' })], [/^\/user\/repos/, () => J([])]]);
    ok(e && e.fix === 'access' && /can’t see any private repository/.test(e.message) && /Only select repositories → coach-data/.test(e.message), e?.message);
  });
  await test('misspelled repo: suggests the one the token can see', async () => {
    const e = await run([[/^\/user$/, () => J({ login: 'sam' })], [/^\/user\/repos/, () => J([{ full_name: 'sam/coach-data', private: true }])]], { repo: 'coachdata' });
    ok(e && /Did you mean sam\/coach-data/.test(e.message), e?.message);
  });
  await test('bad token: says to copy it again', async () => {
    const e = await run([[/^\/repos\//, () => J({ message: 'Bad credentials' }, 401)]]);
    ok(e && e.fix === 'token' && /didn’t accept this token/.test(e.message), e?.message);
  });
  await test('pasted repo URL or owner/repo is understood', () => {
    eq(sync.parseRepo('', 'https://github.com/sam/coach-data.git'), { owner: 'sam', repo: 'coach-data' });
    eq(sync.parseRepo(' sam ', 'sam/coach-data'), { owner: 'sam', repo: 'coach-data' });
  });
}

console.log('race day, injury risk, report card, pantry, reminders, languages');
{
  const rd = await import('../js/engine/raceday.js');
  const risk = await import('../js/engine/risk.js');
  const wc = await import('../js/engine/weekcard.js');
  const { pantryMatches } = await import('../js/engine/mealplan.js');
  const rem = await import('../js/engine/reminders.js');
  const T = '2026-12-08';

  await test('race plan runs at what training supports, with the goal as a stretch', () => {
    const t = rd.target({ distKm: 21.1, goalTimeSec: 8100, proj: { timeSec: 8800 } });
    eq([t.timeSec, t.stretchSec, t.tone], [8800, 8100, 'warning']);
    eq(rd.target({ distKm: 21.1, goalTimeSec: 8700, proj: { timeSec: 8800 } }).tone, 'praise');
  });
  await test('race fueling follows duration and health conditions', () => {
    const f = rd.fuelPlan({ timeSec: 150 * 60, distKm: 21.1, weightKg: 70, noCaffeine: true });
    eq(f.carbsPerHour, [30, 60]);
    ok(f.schedule.length >= 2 && f.schedule.at(-1).min <= 135, 'gels stop 15 min before the end');
    ok(f.before.some((b) => /Skip extra caffeine/.test(b.text)), 'caffeine left out with a reason');
    eq(rd.fuelPlan({ timeSec: 40 * 60, distKm: 8 }).schedule, []);
  });
  await test('single-run spike and worn shoes are flagged', () => {
    const run = (date, km) => ({ date, type: 'run', run: { distKm: km } });
    const r = risk.injuryRisk({ workouts: [run(addDays(T, -12), 3), run(addDays(T, -5), 3), run(T, 5)], today: T });
    ok(r.some((x) => x.id === `spike-${T}` && x.level === 'warning'), 'expected a spike warning');
    const st = risk.shoeStatus([{ id: 's1', name: 'Pair', startKm: 600, since: addDays(T, -60) }], [run(addDays(T, -1), 60)], { today: T });
    eq([st[0].km, st[0].level], [660, 'over']);
    eq(risk.defaultShoe([{ id: 'a', since: '2026-01-01', retiredOn: '2026-06-01' }, { id: 'b', since: '2026-06-02' }], '2026-03-01').id, 'a');
  });
  await test('weekly report card grades what was planned and done', () => {
    const start = '2026-11-30', end = '2026-12-06';
    const plan = [0, 2, 5].map((i) => ({ id: `p${i}`, date: addDays(start, i), type: 'run' }));
    const workouts = plan.map((p) => ({ date: p.date, type: 'run', run: { distKm: 4 } }));
    const card = wc.reportCard({ start, end, today: T, plan, workouts, targetsFor: () => ({}) });
    eq(card.areas.find((a) => a.key === 'training').grade, 'A');
    const meals = range(addDays(T, -9), T).filter((d) => d !== addDays(T, -4)).map((date) => ({ date }));
    eq(wc.streaks({ meals, today: T }).food.count, 10, 'one missed day keeps the streak');
  });
  await test('pantry recipes put meals you can make now first, with steps', () => {
    const m = MEALS.find((x) => x.items.length >= 2);
    const pantry = Object.fromEntries(m.items.map(([id]) => [id, 'have']));
    const out = pantryMatches({ diet: { pattern: 'omnivore', allergies: [], dislikes: [] }, pantry, limit: 50 });
    ok(out.length && out[0].missing.length === 0, 'first match needs nothing more');
    ok(out.some((x) => x.meal.id === m.id), 'the fully stocked meal is suggested');
    eq(MEALS.filter((x) => !x.steps?.length || x.steps.some((st) => !String(st).trim())).map((x) => x.id), []);
  });
  await test('calendar file: valid lines, alerts, repeating reminders, real races only', () => {
    const plan = [{ id: 'plan-2026-12-09-run', date: '2026-12-09', type: 'run', title: 'Easy run 25 min', subtitle: 'A, long; subtitle with, commas and a very long description that needs folding past seventy-five octets' },
      { id: 'plan-2026-12-12-str', date: '2026-12-12', type: 'strength', title: 'Strength A' }, { id: 'plan-2026-12-10-mob', date: '2026-12-10', type: 'mobility', title: 'Posture' }];
    const races = [{ id: 'r1', name: 'Goal', date: '2027-02-28', distanceKm: 21.1, priority: 'A', startTime: '08:30' }, { id: 'r2', name: 'Maybe', date: '2027-03-01', distanceKm: 10, status: 'tba', priority: 'A' }, { id: 'r3', name: 'Considering', date: '2027-04-01', distanceKm: 10, status: 'considering' }];
    const ev = rem.reminderEvents({ plan, races, settings: { weighIn: { on: true, day: 1 } }, today: T, appUrl: 'https://example.org/' });
    eq(ev.map((e) => e.kind), ['session', 'session', 'race', 'checkin', 'weighin']);
    eq([ev[0].time, ev[1].time, ev[2].time], ['07:00', '08:30', '08:30']);
    const ics = rem.buildIcs({ events: ev, now: new Date('2026-12-08T12:00:00Z') });
    const lines = ics.split('\r\n');
    ok(lines.every((l) => new TextEncoder().encode(l).length <= 75), 'lines fold at 75 octets');
    ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=MO') && ics.includes('RRULE:FREQ=DAILY') && ics.includes('TRIGGER:-PT30M'), 'alerts and repeats');
    ok(ics.includes('DTSTART:20270228T083000') && ics.includes('\\,'), 'race start time, escaped commas');
    eq(rem.suggestBedtime('06:45', 8), '22:15');
    eq(rem.badgeCount({ plan: [{ type: 'run' }, { type: 'mobility' }], workouts: [], checkedIn: false }), 2);
  });
  await test('Spanish dictionary: exact strings, patterns, English fallback', async () => {
    const i18n = await import('../js/i18n.js');
    const es = await import('../js/i18n/es.js');
    eq(Object.entries(es.strings).filter(([, v]) => typeof v !== 'string' || !v.trim()).map(([k]) => k), []);
    await i18n.use('es', { save: false });
    eq([i18n.t('Today'), i18n.t('3 weeks'), i18n.t('1 week'), i18n.t('Weight (lb)'), i18n.t('Saved.'.replace('Saved', 'Done')), i18n.t('Not a known string')],
      ['Hoy', '3 semanas', '1 semana', 'Peso (lb)', 'Hecho.', 'Not a known string']);
    await i18n.use('en', { save: false });
    eq(i18n.t('Today'), 'Today');
  });
}

console.log('logging, undo, swaps and coach edits');
{
  const app = await import('../js/app.js');
  const { today: td } = await import('../js/lib/dates.js');
  const { routeMessage } = await import('../js/ai-team.js');
  const { substitutes, activeKcal, WORKOUT_BY_ID, WORKOUTS } = await import('../js/data/activities.js');
  const { buildSession, stepsMinutes } = await import('../js/engine/sessions.js');
  const { adaptDay } = await import('../js/engine/adapt.js');
  const t = td(), later = addDays(t, 2);
  const seed = async (o = {}) => {
    await store.wipe();
    await store.put(profile({ onboarded: true, equipment: ['db', 'mat', 'gym'], ...o }));
    await store.putMany([
      { kind: 'plan', id: `plan-${t}-run`, date: t, type: 'run', subtype: 'easy', title: 'Easy run 30 min', status: 'planned', source: 'engine', phase: 'Base', targets: { durationMin: 30 } },
      { kind: 'plan', id: `plan-${later}-str`, date: later, type: 'strength', title: 'Strength B', status: 'planned', source: 'engine', phase: 'Base', exercises: [] },
    ]);
  };
  const live = (d) => app.planFor(d).filter((s) => s.status !== 'moved');
  await test('logging a later session today moves it here and swaps; undo puts everything back', async () => {
    await seed();
    const { result: w, undo } = await store.undoable(() => app.logWorkout({ date: t, type: 'strength', title: 'Strength B', planId: `plan-${later}-str`, durationMin: 40 }));
    ok(w.swap && w.swap.to === later, 'today’s run swapped to the strength day');
    ok(live(t).some((s) => s.type === 'strength' && s.status === 'done' && s.workoutId === w.id), 'strength done today');
    ok(live(later).some((s) => s.type === 'run' && s.status === 'planned'), 'run now on the later day');
    await undo();
    eq(store.all('workout').length, 0, 'workout removed by undo:');
    eq(live(t).map((s) => [s.type, s.status]), [['run', 'planned']], 'today back to the run:');
    eq(live(later).map((s) => [s.type, s.status]), [['strength', 'planned']], 'strength back on its day:');
  });
  await test('a workout logged on the wrong session moves to the right one', async () => {
    await seed();
    const w = await app.logWorkout({ date: t, type: 'strength', title: 'Strength B', planId: `plan-${later}-str` });
    const r = await app.updateWorkout(w, { type: 'run', title: 'Easy run', planId: `plan-${t}-run`, run: { distKm: 5, timeSec: 1800 } });
    eq(live(t).map((s) => [s.type, s.status, s.workoutId === r.id]), [['run', 'done', true]], 'today’s run done:');
    eq(live(later).map((s) => [s.type, s.status]), [['strength', 'planned']], 'strength planned again on its day:');
    await app.deleteWorkout(r);
    eq(live(t).map((s) => s.status), ['planned'], 'deleting the workout un-does the run:');
  });
  await test('moving and putting back a session', async () => {
    await seed();
    const copy = await app.editSession({ id: `plan-${t}-run`, action: 'move', toDate: later });
    ok(copy.movedFrom === `plan-${t}-run` && live(t).length === 0, 'moved');
    await app.restoreSession(store.get(`plan-${t}-run`));
    eq(live(t).map((s) => s.id), [`plan-${t}-run`], 'put back:');
    ok(!store.get(copy.id), 'copy gone');
  });
  await test('coach edits build full sessions, and guardrails can say no', async () => {
    await seed();
    const r = await app.editSession({ id: `plan-${t}-run`, action: 'replace', spec: { kind: 'intervals' } });
    ok(r.steps?.length === 3 && r.steps[1].reps >= 4 && r.targets.durationMin > 30 && r.runKind === 'intervals', 'intervals with steps and time');
    ok(r.original?.title === 'Easy run 30 min' && r.source === 'coach', 'original kept for put back');
    const x = await app.editSession({ id: `plan-${t}-run`, action: 'replace', spec: { kind: 'cross', activity: 'swim', durationMin: 40 } });
    ok(x.type === 'cross' && x.activity === 'swim' && x.steps.length === 3 && x.notes.some((n) => /pool/.test(n)), 'a swim, with a note that it needs a pool');
    const back = await app.restoreSession(store.get(`plan-${t}-run`));
    eq([back.title, back.type], ['Easy run 30 min', 'run'], 'put back:');
    const s = await app.editSession({ id: `plan-${later}-str`, action: 'replace', spec: { kind: 'strength-lower' } });
    ok(s.exercises.length >= 4 && s.kind === 'plan', 'strength replacement has exercises and stays a plan record');
    await store.put({ ...store.profile(), guardrails: [{ templateId: 'tailbone-wound', start: addDays(t, -10) }] });
    let msg = '';
    try { await app.editSession({ id: `plan-${t}-run`, action: 'replace', spec: { kind: 'cross', activity: 'bike' } }); } catch (e) { msg = e.message; }
    ok(/blocked/.test(msg) && /elliptical/.test(msg), `bike refused with options: ${msg}`);
    const add = await app.editSession({ date: later, action: 'add', spec: { kind: 'cross', activity: 'elliptical', durationMin: 30 } });
    ok(add.date === later && add.activity === 'elliptical', 'added a session');
  });
  await test('substitutes respect guardrails, impact and equipment', () => {
    const subs = substitutes({ avoid: new Set(['seated', 'cleft-friction']), equipment: ['gym'], maxImpact: 1 }).filter((x) => x.ok).map((x) => x.kind.id);
    ok(subs[0] === 'elliptical' && !subs.includes('bike') && !subs.includes('row') && !subs.includes('pool-run'), `subs: ${subs}`);
    const day = [{ id: 'a', kind: 'plan', date: t, type: 'run', subtype: 'quality', title: 'Tempo', status: 'planned', targets: { durationMin: 40 } }];
    const c = adaptDay(day, { mode: 'no-impact', avoid: ['running', 'impact'] }, { equipment: ['pool', 'gym'] });
    ok(c[0].after.type === 'cross' && c[0].after.activity === 'pool-run' && c[0].after.steps?.length, `knee pain → pool running: ${c[0].change}`);
    eq(Math.round(stepsMinutes([{ z: 'easy', min: 10 }, { z: 'threshold', min: 6, reps: 3, rest: { min: 2, z: 'jog' } }])), 32);
  });
  await test('workout catalog: every entry is complete; calories scale with time and effort', () => {
    ok(WORKOUTS.length >= 35 && WORKOUTS.every((w) => w.met > 1 && w.label && w.icon && w.group), 'complete entries');
    const a = activeKcal(WORKOUT_BY_ID.swim, { min: 45, kg: 70, rpe: 5 }), b = activeKcal(WORKOUT_BY_ID.swim, { min: 45, kg: 70, rpe: 8 });
    ok(a > 300 && a < 500 && b > a, `swim 45 min: ${a} / ${b} kcal`);
  });
  await test('chat messages with one job skip the lead coach', () => {
    eq(['had dal and rice for lunch', 'swap thursday’s run for a swim', 'what should I eat for dinner?', 'yes, do it', 'my knee hurts, should I switch my race?'].map((x) => routeMessage(x).member),
      ['logger', 'planner', 'nutrition', null, null]);
    ok(routeMessage('my knee hurts, should I switch my race?').deep, 'injury + race change → deep model');
  });
  await test('models picked before routing: the top model becomes deep, coaching gets the balanced one', async () => {
    const ai = await import('../js/ai.js');
    store.setLocal('aiKeys', { anthropic: 'sk-ant-test' }); store.setLocal('aiProvider', 'anthropic');
    store.setLocal('aiModels', { anthropic: { main: 'claude-opus-5-5', quick: 'claude-haiku-5-5' } });
    const m = ai.models('anthropic');
    eq([m.quick, m.main, m.deep], ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5']);
    store.setLocal('aiModels', { anthropic: { main: 'claude-sonnet-5-5', quick: 'claude-sonnet-5-5' } });
    const k = ai.models('anthropic');
    eq([k.quick, k.main, k.deep], ['claude-sonnet-5-5', 'claude-sonnet-5-5', 'claude-sonnet-5-5'], 'an explicit choice stays:');
    store.setLocal('aiKeys', null); store.setLocal('aiProvider', null); store.setLocal('aiModels', null);
  });
  await test('food: carbs follow the day, fat never under 20%, protein spread over meals', async () => {
    const { nutrientsToWatch } = await import('../js/engine/targets.js');
    const p = profile({ weightKg: 70, heightCm: 175, birthYear: 1995 });
    const d = Object.fromEntries(['rest', 'training', 'long'].map((k) => [k, dailyTargets(p, { dayType: k })]));
    ok(d.rest.carbs[0] < d.training.carbs[0] && d.training.carbs[0] < d.long.carbs[0], `carbs rise with training: ${d.rest.carbs} / ${d.training.carbs} / ${d.long.carbs}`);
    for (const t of Object.values(d)) ok(t.fat[0] * 9 >= t.kcal[0] * 0.195, `fat floor ${t.fat[0]} g at ${t.kcal[0]} kcal`);
    ok(d.training.proteinPerMeal >= 25 && d.training.proteinPerMeal <= 32, `about 0.4 g/kg a meal: ${d.training.proteinPerMeal}`);
    const plan = planDay({ targets: d.long, diet: { pattern: 'lacto-ovo' } });
    ok(plan.totals.carbs >= d.long.carbs[0] * 0.95, `long-run day plan has the carbs: ${plan.totals.carbs} vs ${d.long.carbs}`);
    ok(plan.totals.fiber <= d.long.fiber[1] + 10, `and not a fiber bomb before a long run: ${plan.totals.fiber}`);
    ok(nutrientsToWatch({ pattern: 'vegan' }).find((x) => x.id === 'b12').how.includes('supplement'), 'vegans told B12 needs a supplement');
    eq(nutrientsToWatch({ pattern: 'omnivore' }), []);
  });
  await test('5K and 10K plans get a build phase; long runs never drop below what you already do', () => {
    const p = profile({ schedule: { runDays: [2, 4, 6], longRunDay: 6, strengthDays: [1, 3], mobilityDays: [] } });
    for (const km of [5, 10]) {
      const r = generatePlan({ profile: p, races: [{ id: 'r', name: 'R', date: '2027-05-02', distanceKm: km, priority: 'A' }], events: [], history: { longestRecentKm: 10, vdot: 45 }, from: '2027-01-04', horizonWeeks: 17 });
      ok(r.meta.phases.filter((w) => w.phase === 'Build').length >= 3, `${km} km: build weeks ${r.meta.phases.map((w) => w.phase[0])}`);
      ok(r.sessions.filter((s) => s.subtype === 'quality').length >= 5, `${km} km: hard sessions`);
      ok(r.meta.peakLong >= 10, `${km} km: long run keeps 10 km, got ${r.meta.peakLong}`);
    }
    const back = generatePlan({ profile: p, races: [{ id: 'r', name: 'R', date: '2027-05-02', distanceKm: 21.1, priority: 'A' }], events: [], history: { longestRecentKm: 4, vdot: 40 }, from: '2027-01-04', horizonWeeks: 17 });
    ok(back.meta.phases.filter((w) => w.phase === 'Build').length <= 4, 'runners coming back keep a longer easy base');
  });
  await test('icy-day options stay indoors, and easy days skip all-out formats', () => {
    const ids = substitutes({ equipment: ['gym'], outdoors: false, easy: true }).filter((x) => x.ok).map((x) => x.kind.id);
    ok(!ids.some((i) => ['walk', 'bike', 'ski', 'hike', 'skate'].includes(i)), `indoor only: ${ids}`);
    ok(!ids.includes('hiit') && !ids.includes('jump-rope'), 'no HIIT for an easy run');
  });
  await test('plans rotate quality sessions by phase and distance', () => {
    const p = profile({ schedule: { runDays: [2, 4, 6], longRunDay: 6, strengthDays: [1, 4], mobilityDays: [] } });
    const r = generatePlan({ profile: p, races: [{ id: 'r', name: 'Half', date: '2027-05-02', distanceKm: 21.1, priority: 'A' }], events: [], history: { longestRecentKm: 12, vdot: 45 }, from: '2027-01-04', horizonWeeks: 20 });
    const kinds = new Set(r.sessions.filter((s) => s.subtype === 'quality').map((s) => s.runKind));
    ok(['tempo', 'hills', 'intervals', 'race-pace'].every((k) => kinds.has(k)), `kinds: ${[...kinds]}`);
    ok(r.sessions.some((s) => /fast finish/.test(s.title)), 'a fast-finish long run in the peak');
    ok(r.sessions.filter((s) => s.subtype === 'quality').every((s) => s.steps?.length === 3 && (s.targets.pace || s.runKind === 'hills')), 'quality runs have steps and paces (hills go by effort)');
    ok(r.sessions.some((s) => s.type === 'strength' && /Lighter week/.test((s.notes || []).join(' '))), 'strength deloads in cutback weeks');
    ok(r.sessions.every((s) => s.kind === 'plan'), 'every session stays a plan record');
  });
}

console.log('app shell');
await test('service worker precaches every module', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const missing = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => /\.m?js$/.test(f) && !sw.includes(`'${f}'`));
  eq(missing, [], 'not precached:');
});
await test('docs/DEVICES.md matches the in-app guide', async () => {
  const { devicesDoc } = await import('./gen-devices-doc.mjs');
  ok(fs.readFileSync(path.join(ROOT, 'docs', 'DEVICES.md'), 'utf8') === devicesDoc(), 'out of date: run node tools/gen-devices-doc.mjs');
});
await test('no personal data in the public app', () => {
  const skip = new Set(['vendor', 'node_modules', '.git', 'icons', 'app-data']);
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (skip.has(e.name) ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
  const files = walk(ROOT).filter((f) => /\.(m?js|md|html|css|json|webmanifest|py)$/.test(f) && !f.endsWith('selftest.mjs'));
  // Personal email addresses, plus any words you list in OFC_PRIVATE_WORDS (comma-separated, e.g. your
  // name and street) so they can never slip into the public code.
  const words = (process.env.OFC_PRIVATE_WORDS || '').split(',').map((w) => w.trim()).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp([String.raw`[\w.+-]+@(gmail|yahoo|outlook|hotmail|icloud|proton)\.(com|me)`, ...words].join('|'), 'i');
  const bad = files.filter((f) => re.test(fs.readFileSync(f, 'utf8')));
  eq(bad.map((f) => path.relative(ROOT, f)), []);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
