// Rule-based coach: honest, specific feedback that works without any AI.
// Tone: praise what's working, name what isn't, always end with the next concrete action.
import { addDays, diffDays, range } from '../lib/dates.js';
import { round, sum, avg } from '../lib/html.js';
import { dayTotals, scoreDay } from './nutrition.js';
import { CHECKIN_BY_KEY, evaluate, stronger, MODE_LEVEL } from '../data/checkins.js';

// Exponentially-weighted moving average for scale weight (Hacker's Diet style, α = 0.1).
export function weightTrend(metrics) {
  const pts = metrics.filter((m) => m.weightKg).sort((a, b) => a.date.localeCompare(b.date));
  let t = null;
  return pts.map((p) => { t = t == null ? p.weightKg : t + 0.1 * (p.weightKg - t); return { date: p.date, raw: p.weightKg, trend: round(t, 2) }; });
}

export function trendPerWeek(trend, days = 28) {
  if (trend.length < 2) return null;
  const last = trend.at(-1);
  const first = trend.find((p) => diffDays(p.date, last.date) <= days) || trend[0];
  const span = diffDays(first.date, last.date);
  if (span < 7) return null;
  return round(((last.trend - first.trend) / span) * 7, 2);
}

export function runKm(workouts) { return sum(workouts.filter((w) => w.type === 'run' || w.type === 'race'), (w) => w.run?.distKm || 0); }

export function loadRatio(workouts, date) {
  const acute = runKm(workouts.filter((w) => w.date > addDays(date, -7) && w.date <= date));
  const chronicTotal = runKm(workouts.filter((w) => w.date > addDays(date, -28) && w.date <= date));
  const chronic = chronicTotal / 4;
  if (chronic < 3) return { acute, chronic, ratio: null };
  return { acute: round(acute, 1), chronic: round(chronic, 1), ratio: round(acute / chronic, 2) };
}

// Readiness from today's check-in. items: the person's check-in items (data/checkins.js); library
// items already in the record are checked too, so older check-ins keep working. recent: earlier
// metric records, for your own resting-HR / HRV baseline (from a watch or ring).
// Returns the level (green / amber / red), the plan change it calls for (mode: see checkins.js),
// tags to avoid today, and plain advice.
export function readiness(metric, items = [], recent = [], { recovery = null } = {}) {
  if (!metric) return { level: 'unknown', mode: 'normal', text: 'Do your 20-second check-in to tune today’s session.', issues: [], advice: [], avoid: [] };
  let mode = 'normal';
  const issues = [], advice = [], avoid = new Set();
  const hit = (m, issue, text, tags = []) => { mode = stronger(mode, m); if (issue) issues.push(issue); if (text) advice.push({ mode: m, text }); tags.forEach((t) => avoid.add(t)); };
  const median = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };
  const base = (k) => { const xs = recent.filter((m) => m.date < metric.date && m[k] > 0).slice(-14).map((m) => m[k]); return xs.length >= 4 ? median(xs) : null; };
  const rhr0 = base('restingHr'), hrv0 = base('hrv');
  if (metric.restingHr && rhr0 && metric.restingHr >= rhr0 + 6) hit('easy', `resting HR ${metric.restingHr}, ${metric.restingHr - rhr0} above your normal`);
  if (metric.hrv && hrv0 && metric.hrv < hrv0 * 0.8) hit('easy', `HRV ${Math.round(metric.hrv)}, well below your normal ${Math.round(hrv0)}`);
  if (metric.sleepH != null && metric.sleepH < 6) hit('easy', `only ${metric.sleepH} h sleep`);
  if (metric.soreness >= 4) hit('easy', 'very sore');
  if (metric.energy != null && metric.energy <= 2) hit('easy', 'low energy');
  // Several small things add up: a low recovery score eases the day even when no single sign does.
  if (recovery?.score != null && recovery.score < 40 && recovery.confidence !== 'low' && mode === 'normal') hit('easy', `recovery ${recovery.score}/100${recovery.limiter ? `, mostly ${recovery.limiter.label.toLowerCase()}` : ''}`);
  if (metric.ill) {
    if (metric.illType === 'head') hit('easy', 'head cold', 'Symptoms above the neck only: an easy session is fine if you feel up to it. Stop if you feel worse.', ['sprint', 'heavy-strain']);
    else hit('rest', 'feeling ill', 'Ill: rest. Fever, chest or stomach symptoms mean no training until 24 hours after they’re gone, then ease back in.');
  }
  const defs = new Map(items.filter(Boolean).map((i) => [i.key, i]));
  for (const k of Object.keys(metric)) if (CHECKIN_BY_KEY[k] && !defs.has(k)) defs.set(k, CHECKIN_BY_KEY[k]);
  for (const it of defs.values()) {
    const r = evaluate(it, metric[it.key]);
    if (r) hit(r.mode, r.mode === 'note' ? null : issueText(it, metric[it.key]), r.text, r.avoid || []);
  }
  const level = MODE_LEVEL[mode];
  const top = advice.filter((a) => a.mode === mode).map((a) => a.text);
  const notes = advice.filter((a) => a.mode === 'note').map((a) => a.text);
  const why = issues.length ? ` (${issues.join(', ')})` : '';
  const generic = { local: `Amber${why}: train as planned, minus the exercises that load the sore area.`, easy: `Amber${why}: keep today easy. Hard sessions become easy ones.`, 'no-impact': `Red${why}: no running, jumping or games today. Pain-free cross-training, walking and mobility.`,
    rest: `Red${why}: rest day. Walking and gentle mobility only.`, stop: `Stop${why}: no training today.` }[mode];
  const text = !generic ? ['Green light: train as planned.', ...notes].join(' ') : [...(top.length ? top : [generic]), ...notes].join(' ');
  return { level, mode, text, issues, advice, avoid: [...avoid] };
}

function issueText(it, v) {
  const name = it.label.replace(/ \(.*\)$/, '').toLowerCase();
  if (it.type === 'scale') return `${name} ${v}/${it.max || 10}`;
  if (it.type === 'yesno') return name;
  if (it.type === 'bp') return `blood pressure ${v}`;
  if (it.type === 'glucose') return `glucose ${v} mg/dL`;
  return `${name}: ${v}`;
}

// The same problem flagged on several recent check-ins (knee pain 3 days out of 5…): time for more
// than a one-day change. Returns [{ key, label, days }].
export function recurring(metrics = [], items = [], { days = 7, min = 3 } = {}) {
  const defs = new Map(items.filter(Boolean).map((i) => [i.key, i]));
  const count = new Map();
  for (const m of metrics.slice(-days)) {
    for (const k of Object.keys(m)) {
      const it = defs.get(k) || CHECKIN_BY_KEY[k];
      const r = it && evaluate(it, m[k]);
      if (r && MODE_LEVEL[r.mode] !== 'green') count.set(k, (count.get(k) || 0) + 1);
    }
  }
  return [...count].filter(([, n]) => n >= min).map(([key, n]) => ({ key, label: (defs.get(key) || CHECKIN_BY_KEY[key]).label, days: n }));
}

// ---- daily ----
export function dailyFeedback({ date, meals, targets, plan = [], workouts = [], metric = null, history = [], partial = false }) {
  const out = [];
  const totals = dayTotals(meals);
  const sc = scoreDay(totals, targets, { partial, waterL: metric?.waterL ?? null });
  if (!meals.length) out.push({ tone: 'nudge', text: partial ? 'Nothing logged yet today. Log as you go: it takes 10 seconds and it’s the only way the coaching works.' : 'No food logged this day. Missing days hide patterns.' });
  else {
    const p = sc.checks.find((c) => c.key === 'protein'), f = sc.checks.find((c) => c.key === 'fiber'), k = sc.checks.find((c) => c.key === 'kcal');
    if (p.ok && f.ok && (k.ok || partial)) out.push({ tone: 'praise', text: `Strong day: ${round(totals.protein)} g protein and ${round(totals.fiber)} g fiber. This is what recomposition looks like.` });
    else {
      if (!p.ok) out.push({ tone: partial ? 'nudge' : 'warning', text: p.msg + (partial ? ' A Greek yogurt bowl or a shake closes most of that.' : ' Low protein days slow muscle gain while you’re in a deficit.') });
      if (!f.ok) out.push({ tone: 'nudge', text: f.msg + ' Beans, berries, chia or a prebiotic soda fix it fast.' });
    }
    if (!partial && totals.kcal > targets.kcal[1] + 400) out.push({ tone: 'warning', text: `${round(totals.kcal)} kcal: about ${round(totals.kcal - targets.kcal[1])} over. One day won’t ruin anything, but two like this a week cancel the week’s deficit. Back to normal tomorrow: no skipping meals.` });
    const sweets = meals.flatMap((m) => m.items || []).filter((i) => (i.tags || []).includes('sweet')).length;
    const alcohol = meals.flatMap((m) => m.items || []).filter((i) => (i.tags || []).includes('alcohol')).length;
    if (sweets >= 3) out.push({ tone: 'warning', text: `${sweets} sweets logged today. Pick the one you really want; the rest is habit.` });
    if (alcohol >= 2) out.push({ tone: 'nudge', text: `${alcohol} drinks: alcohol blunts recovery and sleep. Water between each next time.` });
    const prob = sc.checks.find((c) => c.key === 'probiotic');
    if (prob && !prob.ok && !partial) out.push({ tone: 'nudge', text: 'No live-culture food today. Yogurt with lunch is the easiest win.' });
  }
  // Protein streak
  const streak = streakDays(history, (d) => d.proteinOk);
  if (streak >= 3) out.push({ tone: 'praise', text: `${streak}-day protein streak. Keep it going.` });
  // Training
  const planned = plan.filter((s) => ['run', 'strength', 'sport', 'race', 'mobility'].includes(s.type));
  const done = workouts.length;
  if (!partial && planned.length && !done && !plan.some((s) => s.status === 'skipped' && s.skipReason)) out.push({ tone: 'warning', text: `Planned “${planned[0].title}” wasn’t logged. If you skipped it, mark why: the plan adapts better when it knows.` });
  if (done) out.push({ tone: 'praise', text: `Logged ${done} session${done > 1 ? 's' : ''}. ${workouts.some((w) => w.type === 'run') ? 'Consistency beats any single workout.' : ''}`.trim() });
  if (metric) {
    const r = readiness(metric);
    if (r.level !== 'green') out.push({ tone: r.level === 'red' ? 'alert' : 'warning', text: r.text });
    if (metric.sleepH != null && metric.sleepH < 7 && r.level === 'green') out.push({ tone: 'nudge', text: `${metric.sleepH} h sleep. Sleep is the cheapest performance enhancer: aim for 7.5+.` });
  }
  return { score: sc.score, checks: sc.checks, totals, messages: out };
}

function streakDays(history, pred) {
  let n = 0;
  for (let i = history.length - 1; i >= 0; i--) { if (pred(history[i])) n++; else break; }
  return n;
}

// ---- weekly ----
// since: the day you started using the app. Days before it don't count against you.
export function weeklyReview({ end, days: span = 7, meals, workouts, metrics, plan, targetsFor, race = null, vdotNow = null, since = null }) {
  const start = addDays(end, -(span - 1));
  const dates = range(start, end).filter((d) => !since || d >= since);
  const days = Math.max(1, dates.length);
  const perDay = dates.map((d) => {
    const ms = meals.filter((m) => m.date === d);
    const t = targetsFor(d);
    const totals = dayTotals(ms);
    return { date: d, logged: ms.length > 0, totals, targets: t, proteinOk: totals.protein >= t.protein[0], fiberOk: totals.fiber >= t.fiber[0], kcalOk: totals.kcal >= t.kcal[0] - 150 && totals.kcal <= t.kcal[1] + 150, over: totals.kcal - t.kcal[1] };
  });
  const logged = perDay.filter((d) => d.logged);
  const planned = plan.filter((s) => s.date >= start && s.date <= end && ['run', 'strength', 'sport', 'race'].includes(s.type));
  const wk = workouts.filter((w) => w.date >= start && w.date <= end);
  const doneTypes = planned.filter((s) => wk.some((w) => w.date === s.date && (w.type === s.type || (s.type === 'race' && w.type === 'run'))));
  const adherence = planned.length ? round((doneTypes.length / planned.length) * 100) : null;
  const km = round(runKm(wk), 1);
  const lastWeekKm = round(runKm(workouts.filter((w) => w.date >= addDays(start, -7) && w.date < start)), 1);
  const longest = Math.max(0, ...wk.filter((w) => w.run?.distKm).map((w) => w.run.distKm));
  const plannedLong = planned.find((s) => s.subtype === 'long');
  const lr = loadRatio(workouts, end);
  const trend = weightTrend(metrics);
  const perWeek = trendPerWeek(trend);
  const waist = metrics.filter((m) => m.waistCm).sort((a, b) => a.date.localeCompare(b.date));

  const msgs = [];
  const pDays = logged.filter((d) => d.proteinOk).length, fDays = logged.filter((d) => d.fiberOk).length, kDays = logged.filter((d) => d.kcalOk).length;
  const avgKcal = avg(logged, (d) => d.totals.kcal), avgP = avg(logged, (d) => d.totals.protein), avgF = avg(logged, (d) => d.totals.fiber);
  if (logged.length < days - 1) msgs.push({ tone: 'warning', text: `Food logged on ${logged.length}/${days} days. Unlogged days are usually the off-plan ones, so these numbers flatter you.` });
  msgs.push({ tone: pDays >= days - 2 ? 'praise' : 'warning', text: `Protein target hit on ${pDays}/${logged.length || 0} logged days (avg ${round(avgP || 0)} g).` });
  msgs.push({ tone: fDays >= logged.length - 1 ? 'praise' : 'nudge', text: `Fiber target hit on ${fDays}/${logged.length || 0} days (avg ${round(avgF || 0)} g).` });
  const bigOver = logged.filter((d) => d.over > 500);
  if (bigOver.length) msgs.push({ tone: 'warning', text: `${bigOver.length} day${bigOver.length > 1 ? 's' : ''} ran 500+ kcal over (${bigOver.map((d) => d.date.slice(5)).join(', ')}). Weekend overshoots are the most common reason fat loss stalls.` });
  if (adherence != null) msgs.push({ tone: adherence >= 85 ? 'praise' : adherence >= 60 ? 'nudge' : 'warning', text: `Training: ${doneTypes.length}/${planned.length} planned sessions done (${adherence}%).` });
  if (km || lastWeekKm) msgs.push({ tone: 'info', text: `Running: ${km} km this week vs ${lastWeekKm} km last week. Longest run ${round(longest, 1)} km${plannedLong ? ` (plan: ${plannedLong.targets?.distKm} km)` : ''}.` });
  if (lr.ratio && lr.ratio > 1.5) msgs.push({ tone: 'warning', text: `Running load jumped: this week is ${lr.ratio}× your 4-week average. Spikes like this are when shin and knee niggles show up: hold next week flat.` });
  if (perWeek != null) {
    const t = perWeek < -1 ? 'warning' : perWeek <= -0.1 ? 'praise' : perWeek < 0.25 ? 'nudge' : 'warning';
    msgs.push({ tone: t, text: `Weight trend ${perWeek > 0 ? '+' : ''}${perWeek} kg/week. ${perWeek < -1 ? 'Too fast: you’ll lose muscle and run worse. Eat a bit more.' : perWeek <= -0.1 ? 'Right in the recomposition zone.' : perWeek < 0.25 ? 'Flat: fine if your waist is shrinking, otherwise trim ~150 kcal/day.' : 'Trending up: check weekends and liquid calories.'}` });
  } else msgs.push({ tone: 'nudge', text: 'Weigh in 3+ mornings a week (after the bathroom, before food) to see a real trend, not daily noise.' });
  if (waist.length >= 2) { const d = round(waist.at(-1).waistCm - waist[0].waistCm, 1); msgs.push({ tone: d < 0 ? 'praise' : 'nudge', text: `Waist ${d > 0 ? '+' : ''}${d} cm since ${waist[0].date}. Waist at the navel tracks belly fat better than the scale does.` }); }
  else msgs.push({ tone: 'nudge', text: 'Measure your waist at the navel once a week: it tracks belly fat better than the scale does.' });
  if (race) {
    const weeks = Math.ceil(diffDays(end, race.date) / 7);
    msgs.push({ tone: 'info', text: `${race.name}: ${weeks} week${weeks === 1 ? '' : 's'} to go.${vdotNow ? '' : ' Log a run with distance and time so I can project a finish time.'}` });
  }
  const pts = (pDays / Math.max(1, days)) * 30 + (fDays / Math.max(1, days)) * 15 + (kDays / Math.max(1, days)) * 20 + ((adherence ?? 50) / 100) * 30 + (logged.length / days) * 5;
  const grade = pts >= 85 ? 'A' : pts >= 72 ? 'B' : pts >= 58 ? 'C' : pts >= 45 ? 'D' : 'F';
  return { start, end, grade, points: round(pts), messages: msgs, perDay, adherence, km, lastWeekKm, avgKcal, avgP, avgF, loadRatio: lr, weightPerWeek: perWeek };
}
