#!/usr/bin/env node
// Self-tests for the engine and data layer. No dependencies: `node tools/selftest.mjs` (or npm test).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { mergeLists, shardFile, parseShard, shardOf } from '../js/lib/records.js';
import { generatePlan } from '../js/engine/plan.js';
import { planDay, gapFillers } from '../js/engine/mealplan.js';
import { buildList } from '../js/engine/shopping.js';
import { medicationGuardrails, matchMedication } from '../js/data/medications.js';
import { dailyTargets } from '../js/engine/targets.js';
import { fmtPace, vdot, predictTime } from '../js/engine/paces.js';
import { climb } from '../js/engine/routing.js';
import { clothing, paceAdjust, bestWindow, rankRoutes } from '../js/engine/weather.js';
import { readiness, weeklyReview } from '../js/engine/coach.js';
import { addDays } from '../js/lib/dates.js';
import { fitActivity } from '../js/lib/fit.js';
import { unzip, gunzip } from '../js/lib/unzip.js';
import { makeFit } from './fixtures/make-fit.mjs';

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

console.log('app shell');
await test('service worker precaches every module', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  const missing = walk(path.join(ROOT, 'js')).map((f) => path.relative(ROOT, f)).filter((f) => /\.m?js$/.test(f) && !sw.includes(`'${f}'`));
  eq(missing, [], 'not precached:');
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
