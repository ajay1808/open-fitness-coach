// Weekly report card and streaks. Pure.
//
// Report card: a grade for each part of the week that has data (training done vs planned, food
// against targets, sleep against your need, logging habit), an overall grade, the change from the
// week before, what went best, and one thing to focus on next week.
//
// Streaks are forgiving on purpose: one day off in any 7 doesn't break a daily streak, and the
// training streak counts weeks, not days, so planned rest never costs you anything.
import { addDays, range, mondayOf, diffDays } from '../lib/dates.js';
import { dayTotals } from './nutrition.js';

const TRAIN = ['run', 'race', 'strength', 'sport', 'cross'];
const grade = (pts) => (pts == null ? '–' : pts >= 93 ? 'A' : pts >= 87 ? 'A−' : pts >= 83 ? 'B+' : pts >= 77 ? 'B' : pts >= 73 ? 'B−' : pts >= 67 ? 'C+' : pts >= 60 ? 'C' : pts >= 50 ? 'D' : 'F');
const pct = (a, b) => (b ? a / b : null);
const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
export const checkedIn = (m) => !!m && ['energy', 'soreness', 'sleepH', 'sleepQ', 'ill', 'bedtime'].some((k) => m[k] != null && m[k] !== '');

// A planned session counts as done when it's marked done or a workout of that kind was logged that day.
function sessionsDone(plan, workouts, from, to) {
  const planned = plan.filter((s) => s.date >= from && s.date <= to && TRAIN.includes(s.type) && s.status !== 'moved');
  const done = planned.filter((s) => s.status === 'done' || workouts.some((w) => w.date === s.date && (w.type === s.type || (s.type === 'race' && w.type === 'run') || (s.type === 'sport' && w.type === 'cross'))));
  return { planned, done };
}

// start: a Monday. end: Sunday, or today for the week so far (then today's undone sessions don't count yet).
export function reportCard({ start, end, today, meals = [], workouts = [], metrics = [], plan = [], targetsFor, need = 7.5, since = null }) {
  const from = since && since > start ? since : start;
  const days = range(from, end);
  const partial = end >= today;
  const areas = [];

  // training
  const upTo = partial ? addDays(today, -1) : end;
  const { planned, done } = sessionsDone(plan, workouts, from, upTo);
  const doneToday = partial ? sessionsDone(plan, workouts, today, today).done : [];
  const P = planned.length, D = done.length + doneToday.length;
  if (P || D) {
    const long = planned.find((s) => s.subtype === 'long');
    const longDone = long && done.includes(long);
    let pts = P ? Math.min(100, (D / P) * 100) : 100;
    if (long && !longDone) pts = Math.min(pts, 80);
    areas.push({ key: 'training', label: 'Training', weight: 0.4, pts: Math.round(pts),
      line: `${D} of ${P + doneToday.length} planned session${P + doneToday.length === 1 ? '' : 's'} done${long ? (longDone ? ', long run done' : ', long run missed') : ''}`,
      focus: 'Protect the two sessions that matter most (the long run and one strength session) and let the rest be flexible.' });
  }

  // food
  const perDay = days.map((d) => {
    const ms = meals.filter((m) => m.date === d);
    if (!ms.length) return null;
    const t = targetsFor(d), tot = dayTotals(ms);
    return { protein: tot.protein >= t.protein[0] * 0.95, kcal: tot.kcal >= t.kcal[0] - 150 && tot.kcal <= t.kcal[1] + 150, fiber: tot.fiber >= t.fiber[0] * 0.9 };
  }).filter(Boolean);
  if (perDay.length >= 3) {
    const n = perDay.length;
    const p = perDay.filter((x) => x.protein).length, k = perDay.filter((x) => x.kcal).length, f = perDay.filter((x) => x.fiber).length;
    const pts = (0.45 * p + 0.35 * k + 0.2 * f) / n * 100;
    const worst = [['protein', p, 'Add one protein-rich snack a day from your meal plan, or a bigger portion of the protein at dinner.'], ['calories', k, 'Plan tomorrow’s meals in the morning; most off-target days are unplanned evenings.'], ['fiber', f, 'Add a portion of beans, lentils, berries or whole grains to one meal a day.']].sort((a, b) => a[1] - b[1])[0];
    areas.push({ key: 'food', label: 'Food', weight: 0.3, pts: Math.round(pts), line: `Protein on target ${p}/${n} days, calories ${k}/${n}, fiber ${f}/${n}`, focus: worst[2] });
  }

  // sleep
  const nights = days.map((d) => Number(metrics.find((m) => m.date === d)?.sleepH) || null).filter((h) => h > 0);
  if (nights.length >= 3) {
    const a = avg(nights);
    const short = nights.filter((h) => h < need - 0.5).length;
    const pts = Math.max(0, Math.min(100, 100 - Math.max(0, need - a) * 30 - short * 4));
    areas.push({ key: 'sleep', label: 'Sleep', weight: 0.2, pts: Math.round(pts), line: `${Math.round(a * 10) / 10} h a night on average (you aim for ${need}), ${short} short night${short === 1 ? '' : 's'}`,
      focus: 'Pick a fixed wake time, count back your sleep need plus 30 minutes, and set a reminder for that bedtime.' });
  }

  // logging habit
  const food = days.filter((d) => meals.some((m) => m.date === d)).length;
  const checks = days.filter((d) => checkedIn(metrics.find((m) => m.date === d))).length;
  if (days.length >= 2) {
    areas.push({ key: 'habit', label: 'Logging', weight: 0.1, pts: Math.round(((food + checks) / (2 * days.length)) * 100), line: `Food on ${food}/${days.length} days, check-in on ${checks}/${days.length}`,
      focus: 'Log each meal right after eating and do the check-in with your morning coffee; both take under a minute.' });
  }

  const w = areas.reduce((s, a) => s + a.weight, 0);
  const pts = w ? Math.round(areas.reduce((s, a) => s + a.pts * a.weight, 0) / w) : null;
  const ranked = [...areas].sort((a, b) => b.pts - a.pts);
  return {
    start, end, partial, pts, grade: grade(pts),
    areas: areas.map((a) => ({ ...a, grade: grade(a.pts) })),
    best: ranked[0] && ranked[0].pts >= 75 ? ranked[0] : null,
    focus: ranked.length > 1 || (ranked[0] && ranked[0].pts < 75) ? ranked.at(-1) : null,
  };
}

// Daily streak with one free day in any 7. dates: Set of 'YYYY-MM-DD' that count. Today joins
// once it's logged; until then the streak runs to yesterday.
function daily(dates, today) {
  const end = dates.has(today) ? today : addDays(today, -1);
  let start = null, lastMiss = null;
  for (let d = end, i = 0; i < 3660; i++, d = addDays(d, -1)) {
    if (dates.has(d)) { start = d; continue; }
    if (lastMiss && diffDays(d, lastMiss) < 7) break;
    lastMiss = d;
  }
  return start ? diffDays(start, end) + 1 : 0;
}
const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
const nextMilestone = (n, list = MILESTONES) => list.find((m) => m > n) || null;

// { food, checkin, weeks: { count, next } } where weeks = full weeks in a row with ≥ 80% of planned
// training done (the current week joins once it's reached that).
export function streaks({ meals = [], metrics = [], workouts = [], plan = [], today }) {
  const food = daily(new Set(meals.map((m) => m.date)), today);
  const checkin = daily(new Set(metrics.filter(checkedIn).map((m) => m.date)), today);
  let weeks = 0;
  const mon = mondayOf(today);
  const okWeek = (m, to) => { const { planned, done } = sessionsDone(plan, workouts, m, to); return planned.length > 0 && done.length >= Math.ceil(planned.length * 0.8); };
  if (okWeek(mon, today)) weeks++;
  for (let m = addDays(mon, -7); weeks < 520; m = addDays(m, -7)) { if (okWeek(m, addDays(m, 6))) weeks++; else break; }
  return {
    food: { count: food, next: nextMilestone(food) },
    checkin: { count: checkin, next: nextMilestone(checkin) },
    weeks: { count: weeks, next: nextMilestone(weeks, [2, 4, 8, 12, 16, 26, 52]) },
  };
}

export { grade };
