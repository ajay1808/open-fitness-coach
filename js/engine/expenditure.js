// What you actually burn, learned from your own logs: the energy-balance method used by adaptive
// nutrition apps. Over the last few weeks, expenditure ≈ average intake − change in stored energy,
// where stored energy changes by about 7,700 kcal per kg of body weight (a mix of fat and lean
// tissue). Weight is the least-squares slope of your weigh-ins, so day-to-day water swings wash
// out. Until there's enough data (most days logged, several weigh-ins) the formula estimate
// stands; after that the learned number takes over gradually. Pure.
import { addDays, diffDays, range } from '../lib/dates.js';

const KCAL_PER_KG = 7700;

// slope of y over day index (kg per day), least squares
function slope(points) {
  const n = points.length;
  const mx = points.reduce((a, p) => a + p.x, 0) / n, my = points.reduce((a, p) => a + p.y, 0) / n;
  const sxx = points.reduce((a, p) => a + (p.x - mx) ** 2, 0);
  return sxx ? points.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx : 0;
}

// intakeByDate: { date: kcal eaten (whole-day logs) }. metrics: weigh-ins ({ date, weightKg }).
// formula: the starting estimate of daily expenditure (BMR × activity). end: last full day.
export function estimateExpenditure({ intakeByDate = {}, metrics = [], formula, end, days = 28 }) {
  const start = addDays(end, -(days - 1));
  // a day counts as logged when it's plausibly complete (not just breakfast)
  const floor = Math.max(1000, (formula || 2000) * 0.45);
  const logged = range(start, end).filter((d) => intakeByDate[d] >= floor);
  const weighs = metrics.filter((m) => m.weightKg > 0 && m.date >= start && m.date <= end).map((m) => ({ x: diffDays(start, m.date), y: Number(m.weightKg) }));
  const span = weighs.length ? Math.max(...weighs.map((p) => p.x)) - Math.min(...weighs.map((p) => p.x)) : 0;
  const base = { formula: formula ? Math.round(formula) : null, loggedDays: logged.length, weighIns: weighs.length, days, end };
  const need = [];
  if (logged.length < 10) need.push(`${10 - logged.length} more day${10 - logged.length === 1 ? '' : 's'} with all meals logged`);
  if (weighs.length < 6 || span < 10) need.push(weighs.length < 6 ? `${6 - weighs.length} more weigh-in${6 - weighs.length === 1 ? '' : 's'}` : 'weigh-ins spread over at least 10 days');
  if (need.length) return { ...base, expenditure: base.formula, observed: null, confidence: 'none', need };

  const intake = logged.reduce((a, d) => a + intakeByDate[d], 0) / logged.length;
  const kgPerDay = slope(weighs);
  const observed = intake - kgPerDay * KCAL_PER_KG;
  // trust grows with the share of days logged and the number of weigh-ins
  const w = Math.min(0.85, (logged.length / days) * Math.min(1, weighs.length / 12) * 1.1);
  const plausible = !formula || (observed > formula * 0.6 && observed < formula * 1.6);
  const learned = formula && plausible ? formula + (observed - formula) * w : plausible ? observed : formula;
  const confidence = !plausible ? 'check' : w >= 0.6 ? 'good' : w >= 0.35 ? 'fair' : 'low';
  return {
    ...base,
    expenditure: Math.round(learned / 10) * 10,
    observed: Math.round(observed / 10) * 10,
    intakeAvg: Math.round(intake / 10) * 10,
    trendKgPerWeek: Math.round(kgPerDay * 7 * 100) / 100,
    confidence,
    weight: Math.round(w * 100) / 100,
    need: [],
    note: !plausible ? `Your logs say you eat about ${Math.round(intake / 10) * 10} kcal a day, but your weight moved ${kgPerDay < 0 ? 'down' : 'up'} faster than that explains. Usually some meals or drinks aren’t logged; the formula estimate stays until the numbers line up.` : null,
  };
}
