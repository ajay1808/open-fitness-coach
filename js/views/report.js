// A summary to share with a doctor, physio or dietitian: conditions and what's being avoided,
// medicines, check-in answers (pain and symptoms) with daily charts, plan changes they caused,
// training week by week, sleep and recovery, weight and food. Print it, or save it as a PDF from
// the print dialog, or download it as a file. Nothing leaves the device unless you share it.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, range, mondayOf, fmtDate } from '../lib/dates.js';
import { TAG_LABELS } from '../data/guardrails.js';
import { CHECKIN_BY_KEY, customItem, evaluate } from '../data/checkins.js';
import { dayTotals } from '../engine/nutrition.js';
import { weightTrend } from '../engine/coach.js';
import { html, raw, icon, seg, bindSegs, round, U, printHtml, download, esc } from '../ui.js';
import * as i18n from '../i18n.js';

export const title = 'Report for your clinician';
const RANGES = [['28', '4 weeks'], ['56', '8 weeks'], ['84', '12 weeks']];
const SECTIONS = [['health', 'Conditions & medicines'], ['checkins', 'Check-ins & pain'], ['training', 'Training'], ['sleep', 'Sleep & recovery'], ['body', 'Weight & food'], ['notes', 'Notes']];
let opts = { days: 28, name: '', off: new Set() };

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r1 = (v) => (v == null ? '–' : round(v, 1));

// A small line chart (one value per day, gaps where nothing was logged), drawn as SVG so it prints.
function spark(values, { max = 10, w = 520, h = 70, band = null } = {}) {
  const n = values.length, x = (i) => (n > 1 ? (i / (n - 1)) * (w - 8) + 4 : w / 2), y = (v) => h - 6 - (v / max) * (h - 14);
  const segs = []; let cur = [];
  values.forEach((v, i) => { if (v == null) { if (cur.length) segs.push(cur); cur = []; } else cur.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`); });
  if (cur.length) segs.push(cur);
  const dots = values.map((v, i) => (v == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.2" fill="#c2410c"/>`)).join('');
  return raw(`<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Daily values">
    ${band != null ? `<line x1="0" x2="${w}" y1="${y(band)}" y2="${y(band)}" stroke="#999" stroke-dasharray="4 3"/>` : ''}
    <line x1="0" x2="${w}" y1="${h - 6}" y2="${h - 6}" stroke="#ccc"/>
    ${segs.map((s) => `<polyline points="${s.join(' ')}" fill="none" stroke="#c2410c" stroke-width="1.6"/>`).join('')}${dots}</svg>`);
}

function build({ days, name, off }) {
  const t = today(), from = addDays(t, -(days - 1)), dates = range(from, t);
  const p = app.profile() || {};
  const on = (k) => !off.has(k);
  const metrics = store.between('metric', from, t), mBy = Object.fromEntries(metrics.map((m) => [m.date, m]));
  const workouts = store.between('workout', from, t).filter((w) => !w.deleted);
  const plan = store.between('plan', from, t);
  const guards = app.guardrails().filter((g) => g.active !== false);
  const rest = app.restrictions(t);
  const meds = p.medications || [];
  const out = [];

  out.push(html`<h1>Training & health summary</h1>
    <p>${name ? html`<b>${name}</b> · ` : ''}${fmtDate(from, 'full')} – ${fmtDate(t, 'full')} (${days / 7} weeks)${p.birthYear ? ` · born ${p.birthYear}` : ''}${p.sex === 'male' || p.sex === 'female' ? ` · ${p.sex}` : ''}</p>
    <p class="small muted">Self-reported data from the person's training app (Open Fitness Coach), printed ${fmtDate(t, 'full')}. Values are what they logged or what their devices recorded; it is not a medical record.</p>`);

  if (on('health')) {
    out.push(html`<section><h2>Conditions and current limits</h2>
      ${guards.length ? html`<table><tr><th>Condition</th><th>Since</th><th>Notes</th></tr>${guards.map((g) => html`<tr><td>${g.label || g.templateId}</td><td>${g.start ? fmtDate(g.start, 'md') : '–'}</td><td class="small">${(g.care || []).slice(0, 2).join('; ')}</td></tr>`)}</table>` : html`<p>None entered.</p>`}
      ${rest.avoid.size ? html`<p><b>Movements the plan currently leaves out:</b> ${[...rest.avoid].map((x) => TAG_LABELS[x] || x).join(', ')}.</p>` : ''}
      ${rest.caution.size ? html`<p><b>Done with caution:</b> ${[...rest.caution].map((x) => TAG_LABELS[x] || x).join(', ')}.</p>` : ''}
      <h3>Medicines and supplements</h3>
      ${meds.length ? html`<table><tr><th>Name</th><th>Started</th><th>Notes</th></tr>${meds.map((m) => html`<tr><td>${m.name}</td><td>${m.start ? fmtDate(m.start, 'md') : '–'}${m.end ? ` – ${fmtDate(m.end, 'md')}` : ''}</td><td class="small">${m.notes || ''}</td></tr>`)}</table>` : html`<p>None entered.</p>`}</section>`);
  }

  if (on('checkins')) {
    const keys = [...new Set(metrics.flatMap((m) => Object.keys(m)).filter((k) => CHECKIN_BY_KEY[k] || (p.checkIns || []).some((x) => x?.key === k)))];
    const item = (k) => CHECKIN_BY_KEY[k] || customItem((p.checkIns || []).find((x) => x?.key === k));
    const label = (k) => item(k)?.label || k;
    const scale = keys.filter((k) => item(k)?.type === 'scale');
    const other = keys.filter((k) => !scale.includes(k));
    const adapted = plan.filter((s) => s.adapted);
    out.push(html`<section><h2>Daily check-ins</h2>
      <p class="small">Check-ins on ${metrics.filter((m) => ['energy', 'soreness', 'sleepH', 'ill', ...keys].some((k) => m[k] != null)).length} of ${days} days.</p>
      ${scale.length ? html`<table><tr><th>Item (0–10)</th><th class="num">Days</th><th class="num">Average</th><th class="num">Highest</th><th class="num">Days ≥ 4</th><th class="num">First half → second half</th></tr>
        ${scale.map((k) => { const v = metrics.map((m) => Number(m[k])).filter((x) => !Number.isNaN(x) && x >= 0); const half = Math.floor(days / 2); const a = avg(metrics.filter((m) => m.date < dates[half] && m[k] != null).map((m) => Number(m[k]))), b = avg(metrics.filter((m) => m.date >= dates[half] && m[k] != null).map((m) => Number(m[k])));
          return html`<tr><td>${label(k)}</td><td class="num">${v.length}</td><td class="num">${r1(avg(v))}</td><td class="num">${v.length ? Math.max(...v) : '–'}</td><td class="num">${v.filter((x) => x >= 4).length}</td><td class="num">${r1(a)} → ${r1(b)}</td></tr>`; })}</table>
        ${scale.map((k) => html`<h3>${label(k)}, daily</h3>${spark(dates.map((d) => (mBy[d]?.[k] != null && mBy[d][k] !== '' ? Number(mBy[d][k]) : null)), { band: 3 })}<p class="small muted">Dashed line: 3/10. Gaps: no answer that day.</p>`)}` : html`<p>No pain scores logged in this period.</p>`}
      ${other.length ? html`<h3>Other check-in answers</h3><table><tr><th>Item</th><th class="num">Days answered</th><th>Readings, or answers that weren't "fine"</th></tr>${other.map((k) => {
        const it = item(k), answered = metrics.filter((m) => m[k] != null && m[k] !== '');
        const show = ['bp', 'glucose', 'number'].includes(it?.type) ? answered : answered.filter((m) => evaluate(it, m[k]));
        return html`<tr><td>${label(k)}${it?.type === 'glucose' ? ' (mg/dL)' : ''}</td><td class="num">${answered.length}</td><td class="small">${show.slice(-10).map((m) => `${fmtDate(m.date, 'md')}: ${m[k] === true ? 'yes' : m[k]}`).join('; ') || 'all fine'}</td></tr>`; })}</table>` : ''}
      ${adapted.length ? html`<h3>Training changed because of check-ins</h3><table><tr><th>Date</th><th>Change</th><th>Why</th></tr>${adapted.map((s) => html`<tr><td>${fmtDate(s.date, 'md')}</td><td class="small">${s.adapted.change || s.adapted.mode}</td><td class="small">${s.adapted.why || ''}</td></tr>`)}</table>` : ''}
      ${metrics.some((m) => m.ill) ? html`<p><b>Days unwell:</b> ${metrics.filter((m) => m.ill).map((m) => `${fmtDate(m.date, 'md')}${m.illType === 'head' ? ' (above the neck)' : ''}`).join(', ')}.</p>` : ''}</section>`);
  }

  if (on('training')) {
    const weeks = [];
    for (let m = mondayOf(from); m <= t; m = addDays(m, 7)) {
      const end = addDays(m, 6), inW = (x) => x.date >= m && x.date <= end && x.date >= from;
      const ws = workouts.filter(inW), ps = plan.filter((s) => inW(s) && ['run', 'race', 'strength', 'sport', 'cross'].includes(s.type) && s.status !== 'moved');
      const runs = ws.filter((w) => w.run?.distKm);
      weeks.push({ m, done: ps.filter((s) => s.status === 'done').length, planned: ps.length, n: ws.length, min: ws.reduce((a, w) => a + (Number(w.durationMin) || 0), 0), km: runs.reduce((a, w) => a + w.run.distKm, 0), long: Math.max(0, ...runs.map((w) => w.run.distKm)), rpe: avg(ws.map((w) => Number(w.rpe)).filter((x) => x > 0)) });
    }
    out.push(html`<section><h2>Training</h2>
      <table><tr><th>Week of</th><th class="num">Sessions done / planned</th><th class="num">Minutes</th><th class="num">Running</th><th class="num">Longest run</th><th class="num">Average effort (RPE 1–10)</th></tr>
      ${weeks.map((w) => html`<tr><td>${fmtDate(w.m, 'md')}</td><td class="num">${w.n} / ${w.planned || '–'}</td><td class="num">${Math.round(w.min)}</td><td class="num">${w.km ? U.d(w.km) : '–'}</td><td class="num">${w.long ? U.d(w.long) : '–'}</td><td class="num">${r1(w.rpe)}</td></tr>`)}</table>
      ${(() => { const g = app.goalRace(); return g ? html`<p>Goal: ${g.name}, ${fmtDate(g.date, 'full')} (${U.d(g.distanceKm)}).</p>` : ''; })()}</section>`);
  }

  if (on('sleep')) {
    const sl = metrics.map((m) => Number(m.sleepH)).filter((x) => x > 0), rhr = metrics.map((m) => Number(m.restingHr)).filter((x) => x > 0), hrv = metrics.map((m) => Number(m.hrv)).filter((x) => x > 0);
    const rec = dates.map((d) => app.recoveryFor(d)?.score ?? null);
    if (sl.length || rhr.length || rec.some((x) => x != null)) out.push(html`<section><h2>Sleep and recovery</h2>
      <table><tr><th>Measure</th><th class="num">Nights / days</th><th class="num">Average</th><th class="num">Range</th></tr>
        ${sl.length ? html`<tr><td>Sleep (hours)</td><td class="num">${sl.length}</td><td class="num">${r1(avg(sl))}</td><td class="num">${r1(Math.min(...sl))}–${r1(Math.max(...sl))}</td></tr>` : ''}
        ${rhr.length ? html`<tr><td>Resting heart rate (bpm)</td><td class="num">${rhr.length}</td><td class="num">${Math.round(avg(rhr))}</td><td class="num">${Math.min(...rhr)}–${Math.max(...rhr)}</td></tr>` : ''}
        ${hrv.length ? html`<tr><td>HRV (ms)</td><td class="num">${hrv.length}</td><td class="num">${Math.round(avg(hrv))}</td><td class="num">${Math.min(...hrv)}–${Math.max(...hrv)}</td></tr>` : ''}
        ${rec.some((x) => x != null) ? html`<tr><td>App recovery score (0–100)</td><td class="num">${rec.filter((x) => x != null).length}</td><td class="num">${Math.round(avg(rec.filter((x) => x != null)))}</td><td class="num">${Math.min(...rec.filter((x) => x != null))}–${Math.max(...rec.filter((x) => x != null))}</td></tr>` : ''}</table>
      ${sl.length >= 5 ? html`<h3>Sleep, nightly (hours)</h3>${spark(dates.map((d) => Number(mBy[d]?.sleepH) || null), { max: 12, band: 7 })}<p class="small muted">Dashed line: 7 hours.</p>` : ''}</section>`);
  }

  if (on('body')) {
    const trend = weightTrend(app.metrics()).filter((x) => x.date >= from);
    const logged = dates.filter((d) => app.mealsFor(d).length);
    const tot = logged.map((d) => dayTotals(app.mealsFor(d)));
    out.push(html`<section><h2>Weight and food</h2>
      ${trend.length >= 2 ? html`<p>Weight trend: ${U.w(trend[0].trend)} → ${U.w(trend.at(-1).trend)} (${trend.length} weigh-ins, smoothed).</p>` : html`<p>Fewer than two weigh-ins in this period.</p>`}
      ${tot.length ? html`<p>Food logged on ${logged.length} of ${days} days. On those days, on average: ${Math.round(avg(tot.map((x) => x.kcal)))} kcal, ${Math.round(avg(tot.map((x) => x.protein)))} g protein, ${Math.round(avg(tot.map((x) => x.carbs)))} g carbohydrate, ${Math.round(avg(tot.map((x) => x.fiber)))} g fiber. Diet: ${p.diet?.pattern || 'not set'}${(p.diet?.allergies || []).length ? `; avoids ${(p.diet.allergies).join(', ')}` : ''}.</p>` : html`<p>No food logged in this period.</p>`}</section>`);
  }

  if (on('notes')) {
    const notes = [...metrics.filter((m) => m.note).map((m) => [m.date, 'Check-in', m.note]), ...workouts.filter((w) => w.notes && String(w.notes).trim()).map((w) => [w.date, w.title || w.type, w.notes])].sort((a, b) => a[0].localeCompare(b[0])).slice(-20);
    if (notes.length) out.push(html`<section><h2>Their notes</h2><table><tr><th>Date</th><th>From</th><th>Note</th></tr>${notes.map(([d, k, n]) => html`<tr><td>${fmtDate(d, 'md')}</td><td>${k}</td><td class="small" translate="no">${n}</td></tr>`)}</table></section>`);
  }
  out.push(html`<p class="small muted" style="margin-top:14pt">The app gives general training and nutrition guidance and changes the plan from these check-ins using conservative rules. It does not diagnose. Please tell the person if anything here should change their training.</p>`);
  return html`${out}`;
}

export function render() {
  return html`<a class="btn ghost sm" href="#/settings" style="margin:8px 0 2px;padding-left:4px">${icon('left', 16)} Settings</a>
    <h1 style="margin:2px 0 6px">Report for your clinician</h1>
    <p class="small muted" style="margin:0 0 12px">A summary for your doctor, physio or dietitian: conditions, medicines, check-ins and pain, training, sleep, weight and food. Print it or save it as a PDF; nothing is sent anywhere.</p>
    <div class="card stack">
      <div class="field"><span>Period</span>${seg('days', RANGES, String(opts.days))}</div>
      <label class="field">Your name on the report (optional)<input id="rep-name" value="${opts.name}" autocomplete="name"></label>
      <div class="field"><span>Include</span><div class="chips">${SECTIONS.map(([k, l]) => html`<button class="chip ${opts.off.has(k) ? '' : 'on'}" data-sec="${k}" type="button" aria-pressed="${!opts.off.has(k)}">${l}</button>`)}</div></div>
      <div class="row wrap"><button class="btn primary" data-act="print" type="button">${icon('printer', 18)} Print or save as PDF</button><button class="btn" data-act="file" type="button">${icon('download', 18)} Download file</button></div>
      <p class="small muted" style="margin:0">On a phone: Print → pinch out on the preview (or Share) → Save to Files, or send it straight from the share sheet.</p>
    </div>
    <div class="card report-preview" style="margin-top:12px"><div id="rep">${build(opts)}</div></div>`;
}

export function bind(root) {
  bindSegs(root, (name, v) => { if (name === 'days') { opts = { ...opts, days: Number(v) }; $rep(root); } });
  root.oninput = (e) => { if (e.target.id === 'rep-name') { opts = { ...opts, name: e.target.value.trim().slice(0, 80) }; } };
  root.onchange = (e) => { if (e.target.id === 'rep-name') $rep(root); };
  root.onclick = (e) => {
    const s = e.target.closest('[data-sec]');
    if (s) { const off = new Set(opts.off); off.has(s.dataset.sec) ? off.delete(s.dataset.sec) : off.add(s.dataset.sec); opts = { ...opts, off }; s.classList.toggle('on'); s.setAttribute('aria-pressed', String(!off.has(s.dataset.sec))); $rep(root); return; }
    const b = e.target.closest('[data-act]');
    if (b?.dataset.act === 'print') printHtml(build(opts), { title: `${i18n.t('Training and health summary')} ${today()}` });
    if (b?.dataset.act === 'file') download(`training-health-summary-${today()}.html`, reportFile(i18n.translateHtml(build(opts))), 'text/html');
  };
}
const $rep = (root) => { const el = root.querySelector('#rep'); if (el) el.innerHTML = String(build(opts)); };

// A standalone file with its own print styles, for sharing by email or messages.
function reportFile(body) {
  return `<!doctype html><html lang="${i18n.current()}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(i18n.t('Training and health summary'))}</title>
<style>body{font:11pt/1.45 -apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111;max-width:800px;margin:24px auto;padding:0 16px}h1{font-size:18pt;margin:0 0 4px}h2{font-size:13pt;margin:18px 0 6px;border-bottom:1px solid #999;padding-bottom:3px}h3{font-size:11pt;margin:10px 0 4px}table{border-collapse:collapse;width:100%;margin:4px 0}th,td{border:1px solid #bbb;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eee}.num{text-align:right}.small{font-size:9.5pt}.muted{color:#555}section{break-inside:avoid}</style></head><body>${body}</body></html>`;
}
export { esc };
