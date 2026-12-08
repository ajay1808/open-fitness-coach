// Recovery score, 0–100: how ready the body looks for training today, from whatever is known.
// Parts: last night's sleep against your need (and a few nights' debt), sleep quality (a watch or
// ring's sleep score, or your own 1–5), HRV and resting heart rate against your own 4-week normal,
// recent training load, and how you feel (energy, soreness). Each part scores 0–100 and the score
// is their weighted average over the parts present, so a check-in alone works and a wearable makes
// it sharper. Illness caps it. It's a training guide, not a medical measure. Pure.
import { addDays } from '../lib/dates.js';
import { dailyLoads, acwr } from './load.js';

const WEIGHT = { sleep: 0.3, quality: 0.1, hrv: 0.2, rhr: 0.15, load: 0.1, feel: 0.15 };
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
export const fmtH = (h) => { const m = Math.round(h * 60); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };

// Hours between "23:30" and "07:00" (crossing midnight), to the nearest quarter hour.
export function hoursBetween(bed, wake) {
  const t = (s) => { const x = String(s || '').match(/^(\d{1,2}):(\d{2})/); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
  const a = t(bed), b = t(wake);
  if (a == null || b == null) return null;
  let min = b - a;
  if (min <= 0) min += 1440;
  return Math.round((min / 60) * 4) / 4;
}

// Your normal for a number: the mean of the last `days` days before `date` (at least `min` values).
function baseline(byDate, date, key, days = 28, min = 7) {
  const vals = [];
  for (let i = 1; i <= days; i++) { const v = Number(byDate[addDays(date, -i)]?.[key]); if (v > 0) vals.push(v); }
  return vals.length >= min ? { mean: avg(vals), n: vals.length } : null;
}

const QUALITY = ['', 'poor', 'restless', 'okay', 'good', 'great'];

// metrics: { 'YYYY-MM-DD': metric }. workouts: workout records. need: hours of sleep you aim for.
// Returns null when there's nothing about today yet (no sleep, feel or watch data).
export function recoveryScore({ date, metrics = {}, workouts = [], need = 7.5 }) {
  const m = metrics[date] || {};
  const parts = [], learning = [];
  const add = (key, label, score, value, note) => parts.push({ key, label, score: clamp(score), weight: WEIGHT[key], value, note });

  const h = Number(m.sleepH) || hoursBetween(m.bedtime, m.wakeTime);
  if (h > 0) {
    const nights = [0, 1, 2].map((i) => Number(metrics[addDays(date, -i)]?.sleepH) || 0).filter((v) => v > 0);
    const debt = nights.length >= 2 ? Math.max(0, need - avg(nights)) : 0;
    let s = 100 - Math.max(0, need - h) * 35 - Math.max(0, h - need - 2.5) * 8;
    if (debt >= 1) s -= 10;
    const short = need - h;
    add('sleep', 'Sleep', s, fmtH(h), [short >= 0.25 ? `${fmtH(short)} under your ${need} h` : 'enough', debt >= 1 ? `about ${fmtH(debt)} short a night lately` : ''].filter(Boolean).join('; '));
  }
  if (m.sleepScore != null) add('quality', 'Sleep quality', m.sleepScore, `${Math.round(m.sleepScore)}/100`, m.sleepScore >= 80 ? 'good' : m.sleepScore >= 60 ? 'fair' : 'poor');
  else if (m.sleepQ) add('quality', 'Sleep quality', (m.sleepQ - 1) * 25, QUALITY[m.sleepQ], `you rated it ${m.sleepQ}/5`);

  const hb = baseline(metrics, date, 'hrv');
  if (m.hrv > 0 && hb) {
    const r = m.hrv / hb.mean;
    add('hrv', 'HRV', 70 + (r - 1) * 150, `${Math.round(m.hrv)} ms`, r >= 0.95 ? `at or above your normal (${Math.round(hb.mean)})` : `${Math.round((1 - r) * 100)}% below your normal (${Math.round(hb.mean)})`);
  } else if (m.hrv > 0) learning.push('HRV');
  const rb = baseline(metrics, date, 'restingHr');
  if (m.restingHr > 0 && rb) {
    const d = m.restingHr - rb.mean;
    add('rhr', 'Resting HR', 75 - d * 7, `${Math.round(m.restingHr)} bpm`, Math.abs(d) < 2 ? 'normal for you' : d > 0 ? `${Math.round(d)} above your normal` : `${Math.round(-d)} below your normal`);
  } else if (m.restingHr > 0) learning.push('resting heart rate');

  // 3 out of 5 is an ordinary day, not a bad one
  const feel = [];
  if (m.energy) feel.push([10, 35, 65, 85, 100][m.energy - 1]);
  if (m.soreness) feel.push([100, 85, 65, 35, 10][m.soreness - 1]);
  if (feel.length) add('feel', 'How you feel', avg(feel), [m.energy ? `energy ${m.energy}/5` : '', m.soreness ? `soreness ${m.soreness}/5` : ''].filter(Boolean).join(', '), [m.energy && m.energy <= 2 ? 'low energy' : '', m.soreness >= 4 ? 'sore' : ''].filter(Boolean).join(' and ') || 'about usual');

  if (!parts.length) return null; // nothing about today: the load alone isn't a recovery score

  const yest = addDays(date, -1);
  const loads = dailyLoads(workouts, addDays(date, -27), yest);
  if (Object.values(loads).filter((v) => v > 0).length >= 3) {
    const y = loads[yest] || 0, y2 = loads[addDays(date, -2)] || 0;
    const ratio = acwr(workouts, yest);
    let s = 85; const why = [];
    if (y >= 400) { s -= 20; why.push('hard session yesterday'); } else if (!y && !y2) { s += 10; why.push('two rest days'); } else if (!y) { s += 5; why.push('rest day yesterday'); }
    if (y >= 400 && y2 >= 400) { s -= 10; why.push('back-to-back hard days'); }
    if (ratio != null && ratio > 1.3) { s -= (ratio - 1.3) * 100; why.push(`last 7 days ${Math.round((ratio - 1) * 100)}% above your usual`); }
    add('load', 'Training load', s, ratio != null ? `${ratio}× usual` : y ? 'trained yesterday' : 'rested', why.join(', ') || 'steady');
  }

  let score = parts.reduce((a, p) => a + p.score * p.weight, 0) / parts.reduce((a, p) => a + p.weight, 0);
  if (m.ill) {
    const cap = m.illType === 'head' ? 35 : 15;
    score = Math.min(score, cap);
    parts.push({ key: 'ill', label: 'Illness', score: cap, weight: 0, value: m.illType === 'head' ? 'head cold' : 'ill', note: 'caps the score until you’re better' });
  }
  score = Math.round(score);
  const band = score >= 70 ? { key: 'good', label: 'Good', tone: 'good' } : score >= 45 ? { key: 'moderate', label: 'Moderate', tone: 'warning' } : { key: 'low', label: 'Low', tone: 'bad' };
  const limiter = [...parts].filter((p) => p.score < 60).sort((a, b) => a.score - b.score)[0] || null;
  const measured = parts.filter((p) => ['sleep', 'quality', 'hrv', 'rhr', 'feel'].includes(p.key)).length;
  const advice = band.key === 'good' ? `Train as planned.${limiter ? ` Watch your ${limiter.label.toLowerCase()} (${limiter.note}).` : ''}`
    : band.key === 'moderate' ? `Train as planned, but keep the hard parts controlled${limiter ? `. Biggest drag: ${limiter.label.toLowerCase()} (${limiter.note})` : ''}.`
      : `Make today easy or rest${limiter ? `. Biggest drag: ${limiter.label.toLowerCase()} (${limiter.note})` : ''}.`;
  return { date, score, band, parts, limiter, advice, confidence: measured >= 3 ? 'good' : measured === 2 ? 'fair' : 'low', learning };
}

// Score for each of the last `days` days (null where nothing was logged), and the average.
export function recoveryTrend({ date, metrics, workouts, need, days = 7 }) {
  const series = Array.from({ length: days }, (_, i) => addDays(date, i - days + 1)).map((d) => ({ date: d, score: recoveryScore({ date: d, metrics, workouts, need })?.score ?? null }));
  const vals = series.map((x) => x.score).filter((v) => v != null);
  return { series, avg: vals.length ? Math.round(avg(vals)) : null, n: vals.length };
}

// Sleep over the last `days` nights: average, nights short of your need, total debt, and how
// steady bed and wake times are (spread in minutes; under 30 is steady).
export function sleepStats({ date, metrics, need = 7.5, days = 14 }) {
  const nights = Array.from({ length: days }, (_, i) => metrics[addDays(date, -i)]).filter(Boolean)
    .map((m) => ({ date: m.date, h: Number(m.sleepH) || hoursBetween(m.bedtime, m.wakeTime) || null, bed: m.bedtime, wake: m.wakeTime })).filter((n) => n.h);
  if (!nights.length) return null;
  const mins = (s, from) => { const [h, mm] = String(s).split(':').map(Number); return (h * 60 + (mm || 0) - from + 1440) % 1440; };
  const spread = (xs, from) => { if (xs.length < 4) return null; const v = xs.map((x) => mins(x, from)); const a = avg(v); return Math.round(Math.sqrt(avg(v.map((x) => (x - a) ** 2)))); };
  const clock = (xs, from) => { if (!xs.length) return null; const a = Math.round(avg(xs.map((x) => mins(x, from))) + from) % 1440; return `${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`; };
  const beds = nights.map((n) => n.bed).filter(Boolean), wakes = nights.map((n) => n.wake).filter(Boolean);
  return {
    nights: nights.length,
    avgH: Math.round(avg(nights.map((n) => n.h)) * 10) / 10,
    short: nights.filter((n) => n.h < need - 0.25).length,
    debtH: Math.round(nights.reduce((a, n) => a + Math.max(0, need - n.h), 0) * 10) / 10,
    bedSpread: spread(beds, 720), wakeSpread: spread(wakes, 0),
    avgBed: clock(beds, 720), avgWake: clock(wakes, 0),
  };
}
