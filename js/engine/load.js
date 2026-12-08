// Training load, fitness, fatigue and form. Pure.
// Load is session RPE (Foster): minutes × effort (1–10). When effort wasn't logged, a typical value
// for that kind of session stands in, so watch imports still count.
// Fitness (CTL) and fatigue (ATL) are 42- and 7-day exponentially weighted averages of daily load;
// form (TSB) is fitness minus fatigue on the morning of the day. Acute:chronic (ACWR) compares the
// last 7 days with the 4-week weekly average: well above 1.3 means the load jumped.
import { addDays, range, today } from '../lib/dates.js';

const TYPICAL_RPE = { run: 5, race: 8, strength: 6, sport: 6, cross: 4, mobility: 2, walk: 2, hike: 4 };

export function sessionLoad(w) {
  const min = Number(w.durationMin) || (w.run?.timeSec ? w.run.timeSec / 60 : 0);
  if (!min || w.deleted) return 0;
  const hardRun = w.type === 'run' && /long|quality|tempo|interval|race|threshold/i.test(`${w.subtype || ''} ${w.title || ''}`);
  const rpe = Number(w.rpe) || (hardRun ? 6 : TYPICAL_RPE[w.type] ?? 4);
  return Math.round(Math.min(min, 600) * Math.min(10, rpe));
}

// { date: load } for every day from..to (0 on rest days).
export function dailyLoads(workouts, from, to) {
  const out = Object.fromEntries(range(from, to).map((d) => [d, 0]));
  for (const w of workouts) if (w.date in out) out[w.date] += sessionLoad(w);
  return out;
}

// [{ date, load, ctl, atl, tsb }] for the last `days` days up to `to`. Starts 120 days earlier so the
// averages have settled by the first day shown.
export function fitnessSeries(workouts, { to = today(), days = 90 } = {}) {
  const warm = 120;
  const from = addDays(to, -(days + warm - 1));
  const loads = dailyLoads(workouts, from, to);
  const kc = 1 - Math.exp(-1 / 42), ka = 1 - Math.exp(-1 / 7);
  // start from the average of the first six weeks rather than zero, so a long steady history isn't read as a ramp-up
  const first = range(from, addDays(from, 41)).map((d) => loads[d]);
  let ctl = first.reduce((a, b) => a + b, 0) / first.length, atl = ctl;
  const out = [];
  for (const d of range(from, to)) {
    const tsb = ctl - atl; // form this morning, before today's session
    ctl += (loads[d] - ctl) * kc;
    atl += (loads[d] - atl) * ka;
    out.push({ date: d, load: loads[d], ctl: Math.round(ctl * 10) / 10, atl: Math.round(atl * 10) / 10, tsb: Math.round(tsb * 10) / 10 });
  }
  return out.slice(-days);
}

// Last 7 days vs the 28-day weekly average, up to and including `date`. null with too little history.
export function acwr(workouts, date = today()) {
  const loads = dailyLoads(workouts, addDays(date, -27), date);
  const vals = Object.entries(loads);
  const acute = vals.filter(([d]) => d > addDays(date, -7)).reduce((a, [, v]) => a + v, 0);
  const chronic = vals.reduce((a, [, v]) => a + v, 0) / 4;
  const active = vals.filter(([, v]) => v > 0).length;
  if (active < 6 || chronic < 200) return null;
  return Math.round((acute / chronic) * 100) / 100;
}

// Plain words for form (TSB), relative to fitness so it works at any training volume.
export function formWord(tsb, ctl) {
  if (!ctl || ctl < 10) return { key: 'building', label: 'Building a base', tone: 'info' };
  const r = tsb / ctl;
  if (r > 0.25) return { key: 'fresh', label: 'Fresh: ready for a race or a hard week', tone: 'good' };
  if (r > -0.1) return { key: 'balanced', label: 'Balanced', tone: 'good' };
  if (r > -0.3) return { key: 'training', label: 'Productive training load', tone: 'info' };
  return { key: 'overreaching', label: 'Heavy fatigue: an easier few days would help', tone: 'warning' };
}
