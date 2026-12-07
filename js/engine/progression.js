// Double progression for strength: work inside a rep range; when every set reaches the top of
// the range, go up one increment next time. Suggests the next load from the user's own log.
import { EX_BY_ID } from '../data/exercises.js';

export function lastPerformance(exId, workouts) {
  const sorted = [...workouts].filter((w) => w.type === 'strength' && w.sets).sort((a, b) => b.date.localeCompare(a.date));
  for (const w of sorted) {
    const e = w.sets.find((s) => s.exId === exId);
    if (e && e.sets?.length) return { date: w.date, sets: e.sets };
  }
  return null;
}

export function suggestLoad(exId, workouts, prefs = {}) {
  const ex = EX_BY_ID[exId];
  const last = lastPerformance(exId, workouts);
  if (!ex || !last) return null;
  const range = String(ex.dose?.reps || '').match(/^(\d+)-(\d+)/);
  const top = range ? Number(range[2]) : null;
  const kg = Math.max(...last.sets.map((s) => s.kg || 0));
  if (!kg) return { text: `Last: ${last.sets.map((s) => s.reps ?? (s.sec ? s.sec + 's' : '')).join(', ')}`, last };
  const inc = prefs.dbIncrementKg || ex.step || 2;
  const maxKg = prefs.dbMaxKg || Infinity;
  const allTop = top && last.sets.every((s) => (s.reps || 0) >= top);
  const next = allTop ? Math.min(maxKg, kg + inc) : kg;
  const text = allTop
    ? (next > kg ? `Go up: ${fmtKg(next, prefs.units)} (hit ${top} on every set last time)` : `At your heaviest dumbbell: add reps, a pause or slower lowering`)
    : `Stay at ${fmtKg(kg, prefs.units)} until every set reaches ${top || 'the top of the range'}`;
  return { text, nextKg: next, last };
}

export const fmtKg = (kg, units) => (units === 'imperial' ? `${Math.round(kg * 2.20462)} lb` : `${Math.round(kg * 10) / 10} kg`);
