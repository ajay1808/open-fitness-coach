#!/usr/bin/env node
// fitctl: read and change your Open Fitness Coach data from the command line, with the same engine
// the app uses. Made for the free "coach in Claude Code" setup: Claude runs these commands inside
// your private data repo, then you commit and push, and the app picks the changes up on next sync.
//
//   node open-fitness-coach/tools/fitctl.mjs summary [--days 14]
//   node open-fitness-coach/tools/fitctl.mjs get <kind> [--from YYYY-MM-DD] [--to YYYY-MM-DD]
//   node open-fitness-coach/tools/fitctl.mjs put '<json object or array>'      (or: put - < file.json)
//   node open-fitness-coach/tools/fitctl.mjs rm <id>
//   node open-fitness-coach/tools/fitctl.mjs meal --slot lunch --text "dal, 2 rotis" --items '[{"name":"Dal","kcal":230,"protein":14,"carbs":30,"fat":6,"fiber":8}]' [--date D] [--time HH:MM]
//   node open-fitness-coach/tools/fitctl.mjs workout '<json>'     (marks the planned session done)
//   node open-fitness-coach/tools/fitctl.mjs event '<json>'       (life event: trip, illness...; replans)
//   node open-fitness-coach/tools/fitctl.mjs replan [--from D] [--reason "..."]
//   node open-fitness-coach/tools/fitctl.mjs import <file.fit|.gpx|.csv|export.zip ...> [--since D]   (sleep CSVs too)
//   GARMIN_TOKEN=... node open-fitness-coach/tools/fitctl.mjs garmin [--days 3]   (Garmin Personal API)
//   node open-fitness-coach/tools/fitctl.mjs garmin-workflow [--repo owner/open-fitness-coach]   (prints the GitHub Action)
//   node open-fitness-coach/tools/fitctl.mjs validate
//
// Options: --data <dir> (default ./app-data). Every write sets updatedAt, so the newest edit wins on sync.
import fs from 'node:fs';
import path from 'node:path';
import * as store from '../js/store.js';
import * as app from '../js/app.js';
import { parseShard, shardFile, validateRecord, shardOf } from '../js/lib/records.js';
import { today, addDays } from '../js/lib/dates.js';
import { weeklyReview } from '../js/engine/coach.js';
import { dayTotals } from '../js/engine/nutrition.js';

// --name value pairs anywhere on the line; everything else is positional.
const flags = {}, positional = [];
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith('--')) flags[a.slice(2)] = process.argv[++i]; else positional.push(a);
}
const flag = (name, dflt = null) => flags[name] ?? dflt;
const DATA = path.resolve(flag('data', 'app-data'));
const [cmd, ...rest] = positional;

function load() {
  if (!fs.existsSync(DATA)) throw new Error(`No data folder at ${DATA}. Run from your data repo, or pass --data <dir>.`);
  const files = ['core.json', ...(fs.existsSync(path.join(DATA, 'log')) ? fs.readdirSync(path.join(DATA, 'log')).filter((f) => f.endsWith('.json')).map((f) => `log/${f}`) : [])];
  const recs = files.filter((f) => fs.existsSync(path.join(DATA, f))).flatMap((f) => parseShard(fs.readFileSync(path.join(DATA, f), 'utf8')));
  return store.applyIncoming(recs);
}

function save() {
  const dirty = store.getMeta('dirty', []);
  for (const shard of dirty) {
    const recs = store.inShard(shard);
    const file = path.join(DATA, shard);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (recs.length) fs.writeFileSync(file, shardFile(shard, recs));
  }
  if (dirty.length) console.error(`wrote ${dirty.join(', ')}`);
}

const json = (s) => { const t = s === '-' ? fs.readFileSync(0, 'utf8') : s; if (!t) throw new Error('Expected JSON'); return JSON.parse(t); };
const out = (x) => console.log(typeof x === 'string' ? x : JSON.stringify(x, null, 2));
const slim = ({ updatedAt, track, ...r }) => r;

async function main() {
  if (cmd === 'garmin-workflow') { // needs no data
    const [{ garminWorkflow }, { APP_REPO }] = await Promise.all([import('../js/flows/garmin.js'), import('../js/config.js')]);
    return out(garminWorkflow({ appRepo: flag('repo', APP_REPO), dataDir: flag('data', 'app-data') }));
  }
  await load();
  switch (cmd) {
    case 'summary': {
      const days = Number(flag('days', 14));
      const t = today();
      const p = app.profile();
      const race = app.goalRace();
      const meta = app.planMeta();
      const day = (d) => ({ date: d, plan: app.planFor(d).map((s) => `${s.type}${s.subtype ? `/${s.subtype}` : ''}: ${s.title} [${s.status}]`), meals: app.mealsFor(d).map((m) => `${m.time || ''} ${m.slot}: ${m.text || m.items?.map((i) => i.name).join(', ')} (${Math.round(m.totals?.kcal || 0)} kcal, ${Math.round(m.totals?.protein || 0)} P, ${Math.round(m.totals?.fiber || 0)} fib)`), totals: dayTotals(app.mealsFor(d)), targets: app.targetsFor(d), workouts: app.workoutsFor(d).map(slim), metric: app.metricFor(d) ? slim(app.metricFor(d)) : null });
      out({
        today: t,
        profile: p ? { bodyGoal: p.bodyGoal, units: p.units, schedule: p.schedule, guardrails: p.guardrails, medications: p.medications, diet: p.diet, equipment: p.equipment } : null,
        goalRace: race, paces: app.paces(), planWarnings: meta?.warnings || [], phases: meta?.phases,
        next7: Array.from({ length: 7 }, (_, i) => addDays(t, i)).map((d) => ({ date: d, plan: app.planFor(d).map((s) => `${s.type}: ${s.title} · ${s.subtitle || ''} [${s.status}]`) })),
        lastDays: Array.from({ length: days }, (_, i) => addDays(t, -i)).map(day),
        review: weeklyReview({ end: addDays(t, -1), meals: store.between('meal', addDays(t, -14), t), workouts: app.workouts(), metrics: app.metrics(), plan: store.between('plan', addDays(t, -14), t), targetsFor: app.targetsFor, race, vdotNow: app.history().vdot, since: p?.startDate }),
        events: app.events().filter((e) => e.end >= addDays(t, -7)),
        readinessToday: (() => { const r = app.readinessFor(t); return r && { level: r.level, mode: r.mode, text: r.text }; })(),
        recoveryToday: (() => { const r = app.recoveryFor(t); return r && { score: r.score, band: r.band.label, advice: r.advice, parts: r.parts.map((x) => `${x.label}: ${x.value} (${x.score}, ${x.note})`), sevenDayAvg: app.recoveryTrendFor(t).avg }; })(),
        sleepLast14: app.sleepStatsFor(t, 14),
        learnedPatterns: app.insights(t).map((x) => ({ title: x.title, evidence: x.why, change: x.action || null, tip: x.tip || null })),
        expenditure: app.expenditureFor(t),
        trainingLoad: (() => { const f = app.fitnessFor(t, 1).at(-1); return f && { fitnessCTL: f.ctl, fatigueATL: f.atl, formTSB: f.tsb, acuteChronicRatio: app.loadRatioFor(t) }; })(),
      });
      return;
    }
    case 'get': {
      const [kind] = rest;
      const from = flag('from'), to = flag('to');
      const list = from || to ? store.between(kind, from || '0000-00-00', to || '9999-12-31') : store.all(kind);
      list.forEach((r) => console.log(JSON.stringify(slim(r))));
      return;
    }
    case 'put': {
      const v = json(rest[0]);
      const list = Array.isArray(v) ? v : [v];
      for (const r of list) { const errs = validateRecord({ ...r, updatedAt: 'x' }); if (errs.length) throw new Error(`${r.id || '?'}: ${errs.join(', ')}`); }
      const saved = await store.putMany(list);
      out(saved.map((r) => `${r.id} → ${shardOf(r)}`).join('\n'));
      break;
    }
    case 'rm': { await store.remove(rest[0]); out(`removed ${rest[0]}`); break; }
    case 'meal': {
      const items = json(flag('items', '[]')).map((i) => ({ servings: 1, source: 'claude-code', ...i }));
      const m = await app.logMeal({ date: flag('date', today()), time: flag('time', undefined) || undefined, slot: flag('slot', undefined) || undefined, text: flag('text', ''), items, source: 'claude-code' });
      out(slim(m));
      break;
    }
    case 'workout': { out(slim(await app.logWorkout({ source: 'claude-code', ...json(rest[0]) }))); break; }
    case 'event': { await app.addEvent(json(rest[0])); out(app.planMeta()?.warnings || []); break; }
    case 'replan': { const meta = await app.regeneratePlan({ from: flag('from', today()), reason: flag('reason', 'claude-code') }); out({ warnings: meta?.warnings, end: meta?.end }); break; }
    case 'import': {
      const { readFiles, saveImported, saveWellness } = await import('../js/flows/devices.js');
      const since = flag('since', addDays(today(), -84));
      const files = rest.map((f) => new File([fs.readFileSync(f)], path.basename(f)));
      const r = await readFiles(files, { since });
      const nights = r.wellness?.length ? await saveWellness(r.wellness) : 0;
      out({ found: r.workouts.length, errors: r.errors, ...(await saveImported(r.workouts)), ...(r.wellness?.length ? { sleepNights: r.wellness.length, sleepSaved: nights, sleepFiles: r.csv } : {}) });
      break;
    }
    case 'garmin': {
      const { syncGarmin } = await import('../js/flows/garmin.js');
      if (flag('token')) console.error('note: prefer the GARMIN_TOKEN environment variable; command-line flags end up in shell history');
      const r = await syncGarmin({ token: process.env.GARMIN_TOKEN || flag('token'), days: Number(flag('days', 3)), log: (m) => console.error(m) });
      out(r);
      break;
    }
    case 'validate': {
      const bad = store.allRaw().map((r) => [r.id, validateRecord(r)]).filter(([, e]) => e.length);
      bad.forEach(([id, e]) => console.log(`${id}: ${e.join(', ')}`));
      out(bad.length ? `${bad.length} invalid records` : `ok: ${store.allRaw().length} records`);
      if (bad.length) process.exitCode = 1;
      return;
    }
    default:
      console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
      return;
  }
  save();
}

main().catch((e) => { console.error(`error: ${e.message}`); process.exit(1); });
