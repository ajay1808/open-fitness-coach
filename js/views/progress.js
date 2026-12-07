// Progress: weight trend, waist, running volume, long runs, nutrition vs targets, strength,
// consistency heatmap and the honest weekly review.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today, addDays, mondayOf, range, fmtDate, diffDays, fmtDuration } from '../lib/dates.js';
import { weightTrend, trendPerWeek, weeklyReview, runKm, loadRatio } from '../engine/coach.js';
import { dayTotals } from '../engine/nutrition.js';
import { predictTime } from '../engine/paces.js';
import { EX_BY_ID } from '../data/exercises.js';
import { html, icon, msgList, round, U, lineChart, barChart, legend, seg, bindSegs, busy, usd, $ } from '../ui.js';

export const title = 'Progress';
const RANGES = [['28', '4 wk'], ['84', '12 wk'], ['182', '6 mo'], ['3650', 'All']];

function data(days) {
  const t = today();
  const from = addDays(t, -(days - 1));
  const metrics = app.metrics();
  const workouts = app.workouts();
  const trend = weightTrend(metrics);
  return { t, from, metrics, workouts, trend, inRange: (x) => x.date >= from && x.date <= t };
}

function plannedKm(s, easyPace) {
  if (s.targets?.distKm) return s.targets.distKm;
  if (s.type === 'run' && s.targets?.durationMin && easyPace) return (s.targets.durationMin * 60) / easyPace;
  return 0;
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
  const narrative = store.get(`review-${rev.end}`);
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

  <div class="section"><h2>Weekly review</h2><span class="spacer"></span><span class="num" style="font-size:34px;color:${'ABC'.includes(rev.grade) ? 'var(--good)' : 'var(--bad)'}">${rev.grade}</span></div>
  <div class="card">
    <div class="small muted" style="margin-bottom:8px">${fmtDate(rev.start, 'md')} – ${fmtDate(rev.end, 'md')} · ${rev.points}/100</div>
    ${msgList(rev.messages)}
    ${narrative ? html`<div class="msg info" style="margin-top:10px;white-space:pre-wrap">${icon('sparkles', 18)}<div>${narrative.text}</div></div>` : ai.hasKey() ? html`<button class="btn sm" data-act="narrative" type="button" style="margin-top:10px">${icon('sparkles', 16)} Coach’s take on this week</button>` : ''}
  </div>

  <div class="section"><h2>Weight</h2></div>
  <div class="card">${D.metrics.some((m) => m.weightKg) ? html`<div class="fig" id="ch-weight"></div>${legend([['var(--s1)', 'Trend (smoothed)'], ['color-mix(in srgb, var(--s1) 45%, transparent)', 'Daily weigh-ins']])}
    <p class="small muted" style="margin-top:6px">Daily weight swings 1–2 kg with water and salt. Only the smoothed trend matters.</p>` : html`<div class="row"><div class="grow small muted">No weigh-ins yet. Weigh in 3+ mornings a week (after the bathroom, before food) in the morning check-in: the smoothed trend shows up here.</div><a class="btn sm" href="#/today">Check in</a></div>`}</div>
  ${waist.length ? html`<div class="card" style="margin-top:10px"><b>Waist at navel</b><div class="fig sm" id="ch-waist" style="margin-top:6px"></div></div>` : ''}

  <div class="section"><h2>Running</h2></div>
  <div class="card"><b>Weekly distance</b><div class="fig" id="ch-km" style="margin-top:6px"></div>${legend([['var(--s2)', 'Run'], ['var(--faint)', 'Planned', true]])}</div>
  <div class="card" style="margin-top:10px"><b>Longest run each week</b><div class="fig sm" id="ch-long" style="margin-top:6px"></div>${legend([['var(--s2)', 'Actual'], ['var(--faint)', 'Plan', true]])}</div>

  <div class="section"><h2>Nutrition</h2></div>
  <div class="card"><b>Protein (g)</b><div class="fig sm" id="ch-protein" style="margin-top:6px"></div><p class="small muted">Shaded band = your target range.</p></div>
  <div class="card" style="margin-top:10px"><b>Fiber (g)</b><div class="fig sm" id="ch-fiber" style="margin-top:6px"></div></div>
  <div class="card" style="margin-top:10px"><b>Calories</b><div class="fig sm" id="ch-kcal" style="margin-top:6px"></div></div>

  ${exIds.length ? html`<div class="section"><h2>Strength</h2><span class="spacer"></span><select id="ex-pick" style="width:auto;min-height:38px">${exIds.map((id) => html`<option value="${id}" ${id === params.ex ? 'selected' : ''}>${EX_BY_ID[id]?.name || id}</option>`)}</select></div>
    <div class="card"><b>Heaviest set per session</b><div class="fig sm" id="ch-ex" style="margin-top:6px"></div></div>` : ''}

  <div class="section"><h2>Consistency</h2><span class="small muted">last 12 weeks</span></div>
  <div class="card"><div class="heat" id="heat"></div>${legend([['var(--surface)', 'Nothing'], ['color-mix(in srgb, var(--ember) 25%, var(--surface))', 'Food or training'], ['color-mix(in srgb, var(--ember) 55%, var(--surface))', 'Both'], ['var(--ember)', 'Both, targets hit']])}</div>`;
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

  root.onclick = async (e) => {
    const b = e.target.closest('[data-act=narrative]'); if (!b) return;
    await busy(b, async () => {
      const rev = weeklyReview({ end: addDays(D.t, -1), meals: store.between('meal', addDays(D.t, -14), D.t), workouts: D.workouts, metrics: D.metrics, plan: store.between('plan', addDays(D.t, -14), D.t), targetsFor: app.targetsFor, race: app.goalRace(), vdotNow: app.history().vdot, since: app.profile()?.startDate });
      const { perDay, ...slim } = rev;
      const r = await ai.reviewNarrative({ ...slim, days: perDay.map((d) => ({ date: d.date, logged: d.logged, kcal: round(d.totals.kcal), protein: round(d.totals.protein), fiber: round(d.totals.fiber) })) }, app.aiContext());
      await store.put({ id: `review-${rev.end}`, kind: 'review', date: rev.end, text: r.text, costUsd: r.costUsd });
    }, 'Writing…');
  };
}
export { usd, diffDays };
