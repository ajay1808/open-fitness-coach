// Race plan sheet: target time (your goal checked against your training), pacing and splits,
// run-walk, race-day weather, fueling before and during, race-week checklist, and a printable
// pace band. Saves the goal time and run-walk choice on the race record.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, diffDays, fmtDate, fmtDuration, parseDuration } from '../lib/dates.js';
import { fmtPace } from '../engine/paces.js';
import { projection, target, strategy, splits, runWalk, RUN_WALK, suggestRunWalk, fuelPlan, raceWeek, KM_PER_MI } from '../engine/raceday.js';
import { fetchWeather, paceAdjust, fmtTemp, fmtWind } from '../engine/weather.js';
import { allowed } from '../privacy.js';
import { html, icon, sheet, toast, U, $, printHtml, round } from '../ui.js';

const NO_CAFFEINE = ['pregnancy', 'hypertension', 'afib', 'heart-disease', 'pots'];
const distName = (km) => (Math.abs(km - 42.2) < 0.3 ? 'Marathon' : Math.abs(km - 21.1) < 0.3 ? 'Half marathon' : U.d(km));
const exactKm = (km) => (Math.abs(km - 42.2) < 0.3 ? 42.195 : Math.abs(km - 21.1) < 0.3 ? 21.0975 : km);

// Everything the sheet and the pace band need, from the race record and your data.
export function planFor(race, { heatPct = 0 } = {}) {
  const p = app.profile() || {};
  const distKm = exactKm(race.distanceKm);
  const h = app.history();
  const proj = projection({ distKm, vdot: h.vdot, longestKm: h.longestRecentKm });
  const tgt = target({ distKm, goalTimeSec: race.goalTimeSec || null, proj });
  if (!tgt) return { race, distKm, proj, tgt: null };
  const timeSec = tgt.timeSec * (1 + heatPct / 100);
  const strat = strategy({ distKm, timeSec });
  const rw = race.runWalk ? runWalk({ paceSec: timeSec / distKm, runMin: race.runWalk[0], walkSec: race.runWalk[1] }) : null;
  const active = new Set((p.guardrails || []).filter((g) => g.active !== false).map((g) => g.templateId));
  const fuel = fuelPlan({ timeSec, distKm, weightKg: app.weightNow(), hot: heatPct >= 2, diet: p.diet || {}, noCaffeine: NO_CAFFEINE.some((c) => active.has(c)) });
  return { race, distKm, proj, tgt, timeSec, strat, rw, fuel, heatPct };
}

const units = () => U.units();
const stepFor = (km, u) => (u === 'imperial' ? (km <= 16 ? 1 : km <= 25 ? 2 : 5) : (km <= 10.5 ? 1 : 5));

function splitsTable(x) {
  const u = units();
  const rows = splits({ distKm: x.distKm, strat: x.strat, units: u, step: stepFor(x.distKm, u) });
  const fuelAt = (km, prevKm) => x.fuel.schedule.filter((f) => f.km > prevKm && f.km <= km).length;
  return html`<table class="splits"><thead><tr><th>${u === 'imperial' ? 'Marker' : 'Distance'}</th><th class="r">Time</th><th class="r">Fuel</th></tr></thead><tbody>
    ${rows.map((r, i) => { const n = fuelAt(r.km, i ? rows[i - 1].km : 0); return html`<tr><td>${r.label}</td><td class="r num">${fmtDuration(r.elapsedSec)}</td><td class="r small muted">${n ? `${n} × ~25 g` : ''}</td></tr>`; })}
  </tbody></table>`;
}

function body(x, { weatherLine = null } = {}) {
  const r = x.race, u = units();
  const days = diffDays(today(), r.date);
  const goal = r.goalTimeSec ? fmtDuration(r.goalTimeSec) : '';
  const head = html`<p class="small muted" style="margin:0 0 10px">${fmtDate(r.date, 'full')} · ${distName(r.distanceKm)}${days >= 0 ? ` · ${days} day${days === 1 ? '' : 's'} to go` : ''}</p>
    <div class="grid2"><label class="field">Goal time (h:mm:ss, optional)<input id="rp-goal" inputmode="numeric" placeholder="${x.proj ? fmtDuration(x.proj.timeSec) : '2:10:00'}" value="${goal}"></label>
      <label class="field">Start time<input id="rp-start" type="time" value="${r.startTime || ''}"></label></div>
    ${x.proj ? html`<p class="small" style="margin:6px 0 0">Your training projects <b>${fmtDuration(x.proj.timeSec)}</b>${x.proj.extraPct ? html` (fitness alone says ${fmtDuration(x.proj.fitnessOnly)}; ${x.proj.why})` : ''}.</p>`
      : html`<p class="small muted" style="margin:6px 0 0">Log a run of 3 km or more with its time, or add a recent race result in Settings → You & your goals, and the app will project a finish time.</p>`}`;
  if (!x.tgt) return html`${head}<p class="small" style="margin-top:12px">Add a goal time above to see pacing and fueling.</p>`;
  const pace = x.timeSec / x.distKm;
  const [s0, s1] = x.strat.phases;
  const [rwRun, rwWalk] = r.runWalk || suggestRunWalk(pace);
  return html`${head}
    <div class="card flat" style="margin-top:12px"><div class="small muted">Aim for${x.heatPct ? ` (with +${x.heatPct}% for the forecast)` : ''}</div>
      <div class="rp-target"><span class="num">${fmtDuration(x.timeSec)}</span><span class="muted">${fmtPace(pace, u)} average${x.tgt.stretchSec ? ` · stretch goal ${fmtDuration(x.tgt.stretchSec)}` : ''}</span></div>
      ${x.tgt.note ? html`<div class="msg ${x.tgt.tone === 'warning' ? 'warning' : 'praise'}" style="margin-top:8px">${icon(x.tgt.tone === 'warning' ? 'alert' : 'check', 16)}<div>${x.tgt.note}</div></div>` : ''}
      ${weatherLine || ''}</div>

    <h3 style="margin:16px 0 6px">Pacing</h3>
    <ul class="small" style="margin:0;padding-left:18px">
      <li>Start: first ${U.d(s0.to)} at ${fmtPace(s0.paceSec, u)}. It should feel too easy; most people go out too fast on race day.</li>
      <li>Then: ${fmtPace(s1.paceSec, u)} to the finish, steady effort uphill rather than steady pace.</li>
      <li>${x.strat.finish}</li></ul>
    <div class="field" style="margin-top:10px"><span>Style</span>
      <div class="seg" role="radiogroup"><button type="button" class="${r.runWalk ? '' : 'on'}" data-rw="off" aria-pressed="${!r.runWalk}">Run all the way</button><button type="button" class="${r.runWalk ? 'on' : ''}" data-rw="on" aria-pressed="${!!r.runWalk}">Run-walk</button></div></div>
    ${r.runWalk ? html`<label class="field" style="margin-top:8px">Intervals<select id="rp-rw">${RUN_WALK.map(([m, w]) => html`<option value="${m}|${w}" ${m === rwRun && w === rwWalk ? 'selected' : ''}>${runWalk({ paceSec: pace, runMin: m, walkSec: w })?.label}</option>`)}</select></label>
      ${x.rw ? html`<p class="small" style="margin:6px 0 0">Run at about <b>${fmtPace(x.rw.runPaceSec, u)}</b> and walk briskly; take the first walk break early, before you need it. Run-walk is a race strategy, not a failure.</p>` : ''}` : ''}
    <div style="margin-top:10px">${splitsTable(x)}</div>

    <h3 style="margin:18px 0 6px">Fueling</h3>
    <ul class="timeline">${x.fuel.before.map((b) => html`<li><b>${b.when}</b><span class="small">${b.text}</span></li>`)}</ul>
    ${x.fuel.meals.length ? html`<p class="small" style="margin:10px 0 4px"><b>Breakfast ideas that fit your diet:</b></p><ul class="small" style="margin:0;padding-left:18px">${x.fuel.meals.slice(0, 4).map((m) => html`<li>${m.name} (~${m.carbs} g carbs)</li>`)}</ul>` : ''}
    <p class="small" style="margin:10px 0 4px"><b>During the race</b></p>
    <ul class="small" style="margin:0;padding-left:18px">${x.fuel.during.map((d) => html`<li>${d}</li>`)}</ul>
    ${x.fuel.schedule.length ? html`<p class="small" style="margin:8px 0 4px">Take about 25 g of carbs at: ${x.fuel.schedule.map((f) => `${f.min} min (${U.d(f.km)})`).join(', ')}.</p>
      <div class="chips" style="margin-top:6px">${x.fuel.fuels.map((f) => html`<span class="chip" style="cursor:default" title="${f.note}">${f.name}: ${f.carbs} g</span>`)}</div>` : ''}
    <p class="small muted" style="margin:8px 0 0">${x.fuel.practice}</p>

    ${days >= 0 && days <= 14 ? html`<h3 style="margin:18px 0 6px">Race week</h3><ul class="small" style="margin:0;padding-left:18px">${raceWeek({ distKm: x.distKm, days }).map((t) => html`<li>${t}</li>`)}</ul>` : ''}
    <p class="small muted" style="margin-top:14px">General guidance for healthy adults, not medical advice. If you have diabetes, a heart condition or take medicines that affect fluids or blood sugar, check the fueling plan with your clinician.</p>`;
}

// Printable pace band: every km or mile, with fuel stops. Cut it out and tape it to your wrist.
function band(x) {
  const u = units();
  const rows = splits({ distKm: x.distKm, strat: x.strat, units: u, step: 1 });
  const fuelKm = x.fuel.schedule.map((f) => f.km);
  const copy = html`<div class="band"><b>${x.race.name}</b><div class="small">${fmtDuration(x.timeSec)} · ${fmtPace(x.timeSec / x.distKm, u)}${x.rw ? ` · ${x.rw.label}` : ''}</div>
    <table>${rows.map((r, i) => { const prev = i ? rows[i - 1].km : 0; const fuel = fuelKm.some((k) => k > prev && k <= r.km); return html`<tr><td>${r.label.replace('Mile ', '')}</td><td class="num">${fmtDuration(r.elapsedSec)}</td><td>${fuel ? 'fuel' : ''}</td></tr>`; })}</table></div>`;
  return html`<h1>Pace band: ${x.race.name}</h1><p class="small muted">${fmtDate(x.race.date, 'full')} · ${distName(x.race.distanceKm)} · cut out one strip</p>${copy}${copy}`;
}

async function weatherFor(x) {
  const loc = app.profile()?.location;
  const days = diffDays(today(), x.race.date);
  if (!loc?.lat || days < 0 || days > 6 || !allowed('weather')) return null;
  try {
    const data = await fetchWeather(loc.lat, loc.lon);
    const hour = Number(String(x.race.startTime || '08').slice(0, 2)) || 8;
    const h = data.hours.find((y) => y.date === x.race.date && y.hour === hour);
    if (!h) return null;
    return { h, adj: paceAdjust(h), hour };
  } catch { return null; }
}

export function racePlanSheet(raceId) {
  let w = null;
  const draw = () => {
    const race = store.get(raceId);
    if (!race) return null;
    const x = planFor(race, { heatPct: w?.adj.pct || 0 });
    const u = units();
    const weatherLine = w ? html`<p class="small" style="margin:8px 0 0">${icon('cloud', 14)} Forecast near your home location for ${w.hour}:00: ${fmtTemp(w.h.temp, u)}, dew point ${fmtTemp(w.h.dew, u)}, wind ${fmtWind(w.h.wind, u)}. ${w.adj.pct ? `Slow down about ${w.adj.pct}%: ${w.adj.reasons.join('; ')}.` : 'No adjustment needed.'}</p>` : null;
    return { x, body: body(x, { weatherLine }) };
  };
  const first = draw();
  if (!first) return;
  const s = sheet({
    title: `Race plan: ${first.x.race.name}`, body: first.body,
    footer: html`<button class="btn" data-act="band" type="button">${icon('printer', 16)} Print pace band</button><button class="btn primary" data-close type="button">Done</button>`,
    onMount: (el, api) => {
      el.onchange = async (e) => {
        const race = store.get(raceId);
        if (e.target.id === 'rp-goal') {
          const v = e.target.value.trim();
          const sec = v ? parseDuration(v.split(':').length === 2 && Number(v.split(':')[0]) < 10 ? `${v}:00` : v) : null;
          if (v && !(sec > 600)) { toast('Use h:mm:ss, for example 2:05:00'); return; }
          await store.put({ ...race, goalTimeSec: sec || null });
        } else if (e.target.id === 'rp-start') {
          await store.put({ ...race, startTime: /^\d\d:\d\d$/.test(e.target.value) ? e.target.value : null });
        } else if (e.target.id === 'rp-rw') {
          const [m, wk] = e.target.value.split('|').map(Number);
          await store.put({ ...race, runWalk: [m, wk] });
        } else return;
        redraw(api);
      };
      el.onclick = async (e) => {
        const b = e.target.closest('[data-rw],[data-act=band]');
        if (!b) return;
        const race = store.get(raceId);
        if (b.dataset.rw) {
          const pace = (race.goalTimeSec || planFor(race).timeSec) / exactKm(race.distanceKm);
          await store.put({ ...race, runWalk: b.dataset.rw === 'on' ? (race.runWalk || suggestRunWalk(pace)) : null });
          redraw(api);
        } else {
          const d = draw();
          if (d?.x.tgt) printHtml(band(d.x), { title: `Pace band - ${d.x.race.name}` }); else toast('Add a goal time first');
        }
      };
    },
  });
  const redraw = (api) => { const d = draw(); if (d) { const y = api.body().scrollTop; api.redraw(d.body); api.body().scrollTop = y; } };
  weatherFor(first.x).then((res) => { if (res) { w = res; redraw(s); } });
}

export { exactKm, KM_PER_MI, round };
