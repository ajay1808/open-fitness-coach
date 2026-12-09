// Progress: weight trend, waist, running volume, long runs, nutrition vs targets, strength,
// consistency heatmap and the honest weekly review.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today, addDays, mondayOf, range, fmtDate, diffDays, fmtDuration } from '../lib/dates.js';
import { weightTrend, trendPerWeek, weeklyReview, runKm, loadRatio } from '../engine/coach.js';
import { dayTotals } from '../engine/nutrition.js';
import { predictTime } from '../engine/paces.js';
import { hoursBetween } from '../engine/recovery.js';
import { formWord } from '../engine/load.js';
import { insightCard, insightClick, expenditureCard, expenditureChange } from '../flows/insights.js';
import { riskCard, riskClick } from '../flows/gear.js';
import { reportCardHtml, streakStrip } from '../flows/weekcard-ui.js';
import * as rv from '../flows/review.js';
import { EX_BY_ID } from '../data/exercises.js';
import { html, icon, msgList, round, U, lineChart, barChart, legend, seg, bindSegs, busy, usd, toast, $ } from '../ui.js';

export const title = 'Progress';
const RANGES = [['28', '4 wk'], ['84', '12 wk'], ['182', '6 mo'], ['3650', 'All']];

function data(days) {
  const t = today();
  const from = addDays(t, -(days - 1));
  const metrics = app.metrics();
  const workouts = app.workouts();
  const trend = weightTrend(metrics);
  return { t, from, days, metrics, workouts, trend, inRange: (x) => x.date >= from && x.date <= t };
}

function plannedKm(s, easyPace) {
  if (s.targets?.distKm) return s.targets.distKm;
  if (s.type === 'run' && s.targets?.durationMin && easyPace) return (s.targets.durationMin * 60) / easyPace;
  return 0;
}

// The coach's written take on the week: shown, being written (half price), or the two buttons.
function reviewBox(end) {
  const narrative = rv.latestReview(end);
  const waiting = narrative ? null : rv.pendingReview();
  return html`<div id="rv-box">${narrative ? html`<div class="msg info" style="margin-top:10px;white-space:pre-wrap">${icon('sparkles', 18)}<div>${narrative.date !== end ? html`<span class="small muted">Week to ${fmtDate(narrative.date, 'md')}</span>
` : ''}${narrative.text}</div></div>`
    : waiting ? html`<div class="row wrap" style="margin-top:10px;gap:8px"><span class="small muted grow">Your coach is writing the review at half price. It usually arrives within the hour and shows up here.</span><button class="btn sm ghost" data-act="narrative-check" type="button">Check now</button></div>`
    : ai.hasKey() && ai.canBatch() ? html`<div class="row wrap" style="margin-top:10px;gap:8px"><button class="btn sm" data-act="narrative-later" type="button">${icon('sparkles', 16)} Coach’s take (half price, within the hour)</button><button class="btn sm ghost" data-act="narrative" type="button">Now (full price)</button></div>`
    : ai.hasKey() ? html`<button class="btn sm" data-act="narrative" type="button" style="margin-top:10px">${icon('sparkles', 16)} Coach’s take on this week</button>` : ''}</div>`;
}

export function render(params) {
  const days = Number(params.r || 84);
  const D = data(days);
  const lastW = D.trend.at(-1);
  const perWeek = trendPerWeek(D.trend);
  const waist = D.metrics.filter((m) => m.waistCm);
  const waistDelta = waist.length >= 2 ? round(waist.at(-1).waistCm - waist[0].waistCm, 1) : null;
  const wkMon = mondayOf(D.t);
  const thisWeekKm = round(runKm(D.workouts.filter((w) => w.date >= wkMon)), 1);
  const lr = loadRatio(D.workouts, D.t);
  const race = app.goalRace();
  const h = app.history();
  const pred = race && h.vdot ? predictTime(h.vdot, race.distanceKm * 1000) : null;
  const rev = weeklyReview({ end: addDays(D.t, -1), meals: store.between('meal', addDays(D.t, -14), D.t), workouts: D.workouts, metrics: D.metrics, plan: store.between('plan', addDays(D.t, -14), D.t), targetsFor: app.targetsFor, race, vdotNow: h.vdot, since: app.profile()?.startDate });
  const lastMon = addDays(mondayOf(D.t), -7);
  const card = app.reportCardFor(lastMon), prevCard = app.reportCardFor(addDays(lastMon, -7)), thisCard = app.reportCardFor(mondayOf(D.t));
  const exIds = [...new Set(D.workouts.flatMap((w) => (w.sets || []).filter((s) => s.sets?.some((x) => x.kg)).map((s) => s.exId)))];

  return html`
  <div class="row" style="margin:8px 0 10px"><h1 class="grow">Progress</h1></div>
  ${seg('range', RANGES, String(days))}

  <div class="grid2" style="margin-top:12px">
    <div class="card stat"><span class="l">Weight (trend)</span><span class="v">${lastW ? U.w(lastW.trend) : '–'}</span><span class="small ${perWeek == null ? 'muted' : perWeek <= -0.1 && perWeek >= -1 ? '' : ''}">${perWeek == null ? 'Weigh in 3+ times/week' : `${perWeek > 0 ? '+' : ''}${U.w(perWeek, 2)}/week`}</span></div>
    <div class="card stat"><span class="l">Waist (navel)</span><span class="v">${waist.length ? U.len(waist.at(-1).waistCm) : '–'}</span><span class="small muted">${waistDelta != null ? `${waistDelta > 0 ? '+' : ''}${U.len(waistDelta)} since ${fmtDate(waist[0].date, 'md')}` : 'Measure weekly'}</span></div>
    <div class="card stat"><span class="l">Running this week</span><span class="v">${U.d(thisWeekKm)}</span><span class="small muted">${lr.ratio ? `Load ${lr.ratio}× your 4-week avg${lr.ratio > 1.5 ? ' (spike)' : ''}` : 'Building history'}</span></div>
    <div class="card stat"><span class="l">${race ? `${race.name.split(' ').slice(0, 3).join(' ')} projection` : 'Race projection'}</span><span class="v">${pred ? fmtDuration(pred) : '–'}</span><span class="small muted">${h.vdot ? `VDOT ${round(h.vdot, 1)} from recent runs` : 'Log a run with time + distance'}</span></div>
  </div>

  <div class="section"><h2>Report card</h2><span class="small muted">last full week</span></div>
  ${reportCardHtml(card, prevCard)}
  ${thisCard?.pts != null ? html`<p class="small muted" style="margin:6px 2px 0">This week so far: <b style="color:var(--text)">${thisCard.grade}</b> (${thisCard.pts}/100)</p>` : ''}
  ${streakStrip()}
  <details class="card flat" style="margin-top:10px"><summary class="row" style="cursor:pointer"><b class="grow">Last 7 days in detail</b>${icon('right', 16)}</summary>
    <div class="small muted" style="margin:8px 0">${fmtDate(rev.start, 'md')} – ${fmtDate(rev.end, 'md')}</div>
    ${msgList(rev.messages)}
    ${reviewBox(rev.end)}
  </details>

  ${learnedSection()}

  <div class="section"><h2>Weight</h2></div>
  <div class="card">${D.metrics.some((m) => m.weightKg) ? html`<div class="fig" id="ch-weight"></div>${legend([['var(--s1)', 'Trend (smoothed)'], ['color-mix(in srgb, var(--s1) 45%, transparent)', 'Daily weigh-ins']])}
    <p class="small muted" style="margin-top:6px">Daily weight swings 1–2 kg with water and salt. Only the smoothed trend matters.</p>` : html`<div class="row"><div class="grow small muted">No weigh-ins yet. Weigh in 3+ mornings a week (after the bathroom, before food) in the morning check-in: the smoothed trend shows up here.</div><a class="btn sm" href="#/today">Check in</a></div>`}</div>
  ${waist.length ? html`<div class="card" style="margin-top:10px"><b>Waist at navel</b><div class="fig sm" id="ch-waist" style="margin-top:6px"></div></div>` : ''}

  ${sleepSection(D)}

  <div class="section"><h2>Running</h2></div>
  <div class="card"><b>Weekly distance</b><div class="fig" id="ch-km" style="margin-top:6px"></div>${legend([['var(--s2)', 'Run'], ['var(--faint)', 'Planned', true]])}</div>
  <div class="card" style="margin-top:10px"><b>Longest run each week</b><div class="fig sm" id="ch-long" style="margin-top:6px"></div>${legend([['var(--s2)', 'Actual'], ['var(--faint)', 'Plan', true]])}</div>

  ${loadSection(D)}
  ${riskSection(D)}

  <div class="section"><h2>Nutrition</h2></div>
  ${expenditureCard()}<div style="height:10px"></div>
  <div class="card"><b>Protein (g)</b><div class="fig sm" id="ch-protein" style="margin-top:6px"></div><p class="small muted">Shaded band = your target range.</p></div>
  <div class="card" style="margin-top:10px"><b>Fiber (g)</b><div class="fig sm" id="ch-fiber" style="margin-top:6px"></div></div>
  <div class="card" style="margin-top:10px"><b>Calories</b><div class="fig sm" id="ch-kcal" style="margin-top:6px"></div></div>

  ${exIds.length ? html`<div class="section"><h2>Strength</h2><span class="spacer"></span><select id="ex-pick" style="width:auto;min-height:38px">${exIds.map((id) => html`<option value="${id}" ${id === params.ex ? 'selected' : ''}>${EX_BY_ID[id]?.name || id}</option>`)}</select></div>
    <div class="card"><b>Heaviest set per session</b><div class="fig sm" id="ch-ex" style="margin-top:6px"></div></div>` : ''}

  <div class="section"><h2>Consistency</h2><span class="small muted">last 12 weeks</span></div>
  <div class="card"><div class="heat" id="heat"></div>${legend([['var(--surface)', 'Nothing'], ['color-mix(in srgb, var(--ember) 25%, var(--surface))', 'Food or training'], ['color-mix(in srgb, var(--ember) 55%, var(--surface))', 'Both'], ['var(--ember)', 'Both, targets hit']])}</div>`;
}

// What the app has learned from your weeks, with one-tap changes.
function learnedSection() {
  const list = app.insights();
  return html`<div class="section"><h2>What the app has learned</h2></div>
  ${list.length ? html`<div class="stack" style="gap:10px">${list.map((x) => insightCard(x))}</div>`
    : html`<div class="card small muted">After a few weeks of training and check-ins, patterns show up here: days that rarely happen, sessions that slip, the day your long run really happens, sleep before hard days. Each comes with a change you can apply in one tap.</div>`}`;
}

// Fitness (42-day load), fatigue (7-day load) and form (fitness minus fatigue), from minutes × effort.
function loadSection(D) {
  const series = app.fitnessFor(D.t, Math.min(Number(D.days) || 84, 365));
  const last = series.at(-1);
  if (!series.some((x) => x.load > 0)) return '';
  const firstDay = series.find((x) => x.load > 0)?.date;
  const young = firstDay && diffDays(firstDay, D.t) < 42 && series[0].ctl < 5;
  const fw = young ? { label: 'Building a base: fitness numbers settle after about 6 weeks of training', tone: 'info' } : formWord(last.tsb, last.ctl);
  const ratio = app.loadRatioFor(D.t);
  return html`<div class="section"><h2>Training load</h2><span class="small muted">all training, minutes × effort</span></div>
  <div class="grid3">
    <div class="card stat"><span class="l">Fitness</span><span class="v num">${Math.round(last.ctl)}</span><span class="small muted">6-week load</span></div>
    <div class="card stat"><span class="l">Fatigue</span><span class="v num">${Math.round(last.atl)}</span><span class="small muted">last week</span></div>
    <div class="card stat"><span class="l">Form</span><span class="v num">${last.tsb > 0 ? '+' : ''}${Math.round(last.tsb)}</span><span class="small muted">${ratio != null ? `week ${ratio}× usual` : 'fitness − fatigue'}</span></div>
  </div>
  <p class="small" style="margin:8px 2px 0">${fw.label}.${ratio != null && ratio > 1.5 ? ' This week’s load is well above your usual: that jump is when injuries tend to happen, so keep the next few days easy.' : ''}</p>
  <div class="card" style="margin-top:10px"><b>Fitness and fatigue</b><div class="fig sm" id="ch-fit" style="margin-top:6px"></div>${legend([['var(--s1)', 'Fitness (42-day)'], ['var(--s2)', 'Fatigue (7-day)']])}</div>
  <div class="card" style="margin-top:10px"><b>Form</b><div class="fig sm" id="ch-form" style="margin-top:6px"></div><p class="small muted">Above zero: fresh. A little below: productive training. Far below for long: time for an easier week. Effort comes from what you log (1–10); without it, a typical value for the session.</p></div>`;
}

// Injury-risk checks (engine/risk.js) and shoe mileage.
function riskSection(D) {
  const alerts = app.riskFor(D.t);
  const shoes = app.shoeStatusFor(D.t).filter((x) => !x.shoe.retiredOn);
  const trained = app.workouts().some((w) => w.date >= addDays(D.t, -28));
  if (!alerts.length && !shoes.length && !trained) return '';
  return html`<div class="section"><h2>Injury-risk checks</h2><span class="small muted">not a prediction: moments to be careful</span></div>
  ${alerts.length ? alerts.map((x) => riskCard(x)) : html`<div class="card flat small">${icon('check', 16)} No warning signs in your last few weeks: no big single-run jumps, no recurring pain, rest days in place.</div>`}
  ${shoes.length ? html`<a class="card li" href="#/settings?s=shoes" style="margin-top:8px">${icon('shoe', 20)}<div class="grow"><div class="t">Shoes</div><div class="s">${shoes.map((x) => `${x.shoe.name}: ${U.d(x.km, 0)} of ${U.d(x.limit, 0)}`).join(' · ')}</div></div>${icon('right', 18)}</a>`
    : html`<p class="small muted" style="margin:8px 2px 0">Track your running shoes' mileage in <a href="#/settings?s=shoes">Settings → Shoes</a>.</p>`}`;
}

// Sleep and recovery: hours against your need, how steady bed and wake times are, and the daily
// recovery score (Today explains each day's).
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);
function sleepSection(D) {
  const st = app.sleepStatsFor(D.t, 14);
  const need = app.targetsFor(D.t).sleepH || [7.5, 9];
  const rec = app.recoveryTrendFor(D.t, 7);
  if (!st && rec.avg == null) return html`<div class="section"><h2>Sleep & recovery</h2></div>
    <div class="card small muted">Add last night’s sleep in your morning check-in (bed and wake times work too), or connect a watch or ring in <a href="#/settings?s=devices">Settings → Devices</a>. You’ll see your sleep against the ${need[0]} h you need and a daily recovery score.</div>`;
  const steady = st?.bedSpread != null ? (st.bedSpread <= 30 ? 'steady' : st.bedSpread <= 60 ? 'fairly steady' : 'irregular') : null;
  return html`<div class="section"><h2>Sleep & recovery</h2><span class="small muted">last 2 weeks</span></div>
  <div class="grid3">
    <div class="card stat"><span class="l">Average sleep</span><span class="v">${st ? `${st.avgH} h` : '–'}</span><span class="small muted">${st ? `need ${need[0]} h · ${st.nights} nights` : ''}</span></div>
    <div class="card stat"><span class="l">Sleep debt</span><span class="v">${st ? `${st.debtH} h` : '–'}</span><span class="small muted">${st ? `${st.short} short night${st.short === 1 ? '' : 's'}` : ''}</span></div>
    <div class="card stat"><span class="l">Recovery</span><span class="v">${rec.avg ?? '–'}</span><span class="small muted">7-day average</span></div>
  </div>
  ${steady ? html`<p class="small" style="margin:8px 2px 0">Bedtime ${st.avgBed} on average, ${steady} (varies by about ${hm(st.bedSpread)}).${st.bedSpread > 45 ? ' A steadier bedtime, even on weekends, is one of the simplest ways to sleep better.' : ''}</p>` : ''}
  <div class="card" style="margin-top:10px"><b>Sleep (hours)</b><div class="fig sm" id="ch-sleep" style="margin-top:6px"></div><p class="small muted">Shaded band = the ${need[0]}–${need[1]} h you aim for.</p></div>
  <div class="card" style="margin-top:10px"><b>Recovery score</b><div class="fig sm" id="ch-rec" style="margin-top:6px"></div><p class="small muted">70+ good, 45–69 moderate, under 45 low. From sleep, HRV and resting heart rate (with a watch), training load and how you feel.</p></div>`;
}

export function bind(root, params) {
  const days = Number(params.r || 84);
  const D = data(days);
  bindSegs(root, (n, v) => { location.hash = `#/progress?r=${v}`; });

  // Weight
  const tr = D.trend.filter(D.inRange);
  const wtEl = $('#ch-weight', root);
  if (wtEl) lineChart(wtEl, { label: 'Weight trend', yFmt: (v) => U.w(v), series: [
    { name: 'Weigh-in', color: 'color-mix(in srgb, var(--s1) 45%, transparent)', line: false, dots: 'small', points: tr.map((p) => ({ x: p.date, y: U.imperial() ? p.raw * 2.20462 : p.raw })) },
    { name: 'Trend', color: 'var(--s1)', points: tr.map((p) => ({ x: p.date, y: U.imperial() ? p.trend * 2.20462 : p.trend })) },
  ].map((s) => ({ ...s, points: s.points.map((p) => ({ ...p, y: round(p.y, 1) })) })) });
  const wEl = $('#ch-waist', root);
  if (wEl) lineChart(wEl, { label: 'Waist', yFmt: (v) => `${round(v, 1)} ${U.lenUnit()}`, series: [{ name: 'Waist', color: 'var(--s4)', dots: true, points: D.metrics.filter((m) => m.waistCm && D.inRange(m)).map((m) => ({ x: m.date, y: U.lenOut(m.waistCm) })) }] });

  // Running weekly
  // From when you started (not empty months before), plus the next 4 planned weeks as outlines.
  const firstDay = [app.profile()?.startDate, ...D.workouts.map((w) => w.date)].filter(Boolean).sort()[0] || D.from;
  const weeks = [];
  for (let m = mondayOf(firstDay > D.from ? firstDay : D.from); m <= D.t; m = addDays(m, 7)) weeks.push(m);
  const ahead = [1, 2, 3, 4].map((i) => addDays(mondayOf(D.t), 7 * i));
  const easy = app.paces()?.easy;
  const easyMid = easy ? (easy[0] + easy[1]) / 2 : null;
  const plan = store.all('plan');
  const kmBars = [...weeks.slice(-26), ...ahead].map((m) => {
    const end = addDays(m, 6);
    const wk = D.workouts.filter((w) => w.date >= m && w.date <= end);
    const pl = plan.filter((s) => s.date >= m && s.date <= end && (s.type === 'run' || s.type === 'race') && s.status !== 'moved');
    const val = round(runKm(wk) / (U.imperial() ? 1.609344 : 1), 1);
    const ghost = round(pl.reduce((a, s) => a + plannedKm(s, easyMid), 0) / (U.imperial() ? 1.609344 : 1), 1);
    return { label: fmtDate(m, 'md'), value: val, ghost, color: 'var(--s2)' };
  });
  barChart($('#ch-km', root), { label: 'Weekly running distance', bars: kmBars, yFmt: (v) => `${round(v, 1)}`, ghostLabel: 'Planned' });
  const longPts = weeks.map((m) => { const runs = D.workouts.filter((w) => w.date >= m && w.date <= addDays(m, 6) && w.run?.distKm); return runs.length ? { x: addDays(m, 5), y: U.dOut(Math.max(...runs.map((w) => w.run.distKm))) } : null; }).filter(Boolean);
  const longPlan = plan.filter((s) => s.subtype === 'long' && s.date >= D.from && s.date <= addDays(D.t, 42)).map((s) => ({ x: s.date, y: U.dOut(s.targets.distKm) }));
  lineChart($('#ch-long', root), { label: 'Long run progression', yFmt: (v) => `${round(v, 1)} ${U.dUnit()}`, series: [{ name: 'Plan', color: 'var(--faint)', dashed: true, points: longPlan }, { name: 'Actual', color: 'var(--s2)', dots: true, points: longPts }] });

  // Training load
  const fit = app.fitnessFor(D.t, Math.min(days, 365));
  const fitEl = $('#ch-fit', root);
  if (fitEl) lineChart(fitEl, { label: 'Fitness and fatigue', yFmt: (v) => `${Math.round(v)}`, series: [{ name: 'Fitness', color: 'var(--s1)', points: fit.map((x) => ({ x: x.date, y: x.ctl })) }, { name: 'Fatigue', color: 'var(--s2)', points: fit.map((x) => ({ x: x.date, y: x.atl })) }] });
  const formEl = $('#ch-form', root);
  if (formEl) lineChart(formEl, { label: 'Form (fitness minus fatigue)', yFmt: (v) => `${Math.round(v)}`, series: [{ name: 'Form', color: 'var(--s3)', points: fit.map((x) => ({ x: x.date, y: x.tsb })) }] });

  // Sleep and recovery
  const need = app.targetsFor(D.t).sleepH || [7.5, 9];
  const sleepPts = D.metrics.filter((m) => D.inRange(m) && (m.sleepH || hoursBetween(m.bedtime, m.wakeTime))).map((m) => ({ x: m.date, y: Number(m.sleepH) || hoursBetween(m.bedtime, m.wakeTime) }));
  const slEl = $('#ch-sleep', root);
  if (slEl) lineChart(slEl, { label: 'Sleep per night', yFmt: (v) => `${round(v, 1)} h`, band: { lo: need[0], hi: need[1] }, series: [{ name: 'Sleep', color: 'var(--s4)', dots: 'small', points: sleepPts }] });
  const recEl = $('#ch-rec', root);
  if (recEl) lineChart(recEl, { label: 'Recovery score per day', yFmt: (v) => `${Math.round(v)}`, yPad: 0.02, band: { lo: 70, hi: 100 }, series: [{ name: 'Recovery', color: 'var(--s1)', dots: 'small', points: app.recoveryTrendFor(D.t, Math.min(Number(params.r || 84), 182)).series.filter((x) => x.score != null).map((x) => ({ x: x.date, y: x.score })) }] });

  // Nutrition per day (logged days only)
  const ds = range(D.from < addDays(D.t, -180) ? addDays(D.t, -180) : D.from, D.t).filter((d) => app.mealsFor(d).length);
  const rows = ds.map((d) => ({ d, tot: dayTotals(app.mealsFor(d)), t: app.targetsFor(d) }));
  const one = (el, key, name, color, tkey) => lineChart(el, { label: name, yFmt: (v) => `${round(v)}`, bandPoints: rows.map((r) => ({ x: r.d, lo: r.t[tkey][0], hi: r.t[tkey][1] })), series: [{ name, color, dots: 'small', points: rows.map((r) => ({ x: r.d, y: round(r.tot[key]) })) }] });
  one($('#ch-protein', root), 'protein', 'Protein', 'var(--s1)', 'protein');
  one($('#ch-fiber', root), 'fiber', 'Fiber', 'var(--s3)', 'fiber');
  one($('#ch-kcal', root), 'kcal', 'Calories', 'var(--s2)', 'kcal');

  // Strength
  const pick = $('#ex-pick', root);
  const drawEx = () => {
    const id = pick.value;
    const pts = D.workouts.filter((w) => w.sets).map((w) => { const e = w.sets.find((s) => s.exId === id); const kg = e ? Math.max(0, ...e.sets.map((s) => s.kg || 0)) : 0; return kg ? { x: w.date, y: U.wOut(kg) } : null; }).filter(Boolean);
    lineChart($('#ch-ex', root), { label: 'Strength progression', yFmt: (v) => `${round(v, 1)} ${U.wUnit()}`, series: [{ name: EX_BY_ID[id]?.name || id, color: 'var(--s4)', dots: true, points: pts }] });
  };
  if (pick) { drawEx(); pick.onchange = drawEx; }

  // Heatmap (Mon-first, 12 weeks)
  const start = addDays(mondayOf(D.t), -77);
  $('#heat', root).innerHTML = ['M', '', 'W', '', 'F', '', 'S'].map((l) => `<b>${l}</b>`).join('') + range(start, addDays(mondayOf(D.t), 6)).map((d) => {
    if (d > D.t) return '<i style="opacity:.3"></i>';
    const ms = app.mealsFor(d), ws = app.workoutsFor(d);
    const tot = dayTotals(ms), tg = ms.length ? app.targetsFor(d) : null;
    const hit = tg && tot.protein >= tg.protein[0] && tot.fiber >= tg.fiber[0];
    const lvl = ms.length && ws.length ? (hit ? 3 : 2) : ms.length || ws.length ? 1 : 0;
    return `<i class="${lvl ? `l${lvl}` : ''}" title="${fmtDate(d)}: ${ms.length ? 'food logged' : 'no food log'}, ${ws.length ? 'trained' : 'no training'}${hit ? ', targets hit' : ''}"></i>`;
  }).join('');

  root.onchange = (e) => { expenditureChange(e); };
  root.onclick = async (e) => {
    if (await insightClick(e)) return;
    if (await riskClick(e)) return;
    const b = e.target.closest('[data-act^=narrative]'); if (!b) return;
    const end = addDays(D.t, -1);
    const redrawReview = () => { const box = $('#rv-box', root); if (box) box.outerHTML = String(reviewBox(end)); };
    if (b.dataset.act === 'narrative') await busy(b, () => rv.writeNow(end), 'Writing…');
    else if (b.dataset.act === 'narrative-later') {
      await busy(b, async () => {
        try { await rv.writeLater(end); toast('Queued at half price: it shows up here when it’s ready.'); redrawReview(); }
        catch (e) { toast(`Couldn’t queue it at half price (${e.message}). Use “Now” instead.`, { ms: 7000 }); }
      }, 'Queuing…');
    } else if (b.dataset.act === 'narrative-check') {
      await busy(b, async () => { const r = await rv.collect(); if (r.failed) toast('The half-price review didn’t come back. Write it now instead.', { ms: 6000 }); else if (!r.done) toast('Not ready yet.'); redrawReview(); }, 'Checking…');
    }
  };
}
export { usd, diffDays };
