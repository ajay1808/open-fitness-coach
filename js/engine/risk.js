// Shoe mileage and injury-risk checks. Pure.
//
// Shoes: a run counts toward the pair picked when it was logged, or else toward your default pair
// from the day you started using it. Cushioning wears with use; many runners replace shoes at
// 500–800 km (300–500 mi). That's a rule of thumb, not a hard limit: replace sooner if they feel flat
// or you get new aches.
//
// Risk checks look for the patterns linked with running injuries, and say what to do. None of them
// predicts an injury; they flag moments to be careful:
//  - one run longer than your longest in the last 30 days (Frandsen et al. 2025, 5,205 runners:
//    single runs more than 10% past that longest came with higher overuse-injury rates; weekly
//    changes did not). This is the strongest signal, so it's the only one that can be a warning
//    on a run alone.
//  - a jump in weekly running distance, or total load well above the 4-week normal (Gabbett 2016;
//    the evidence for these is mixed, so they're cautions)
//  - pain that keeps coming back in check-ins
//  - many days in a row without a rest day
//  - short sleep during a heavy week (Milewski et al. 2014)
//  - shoes past their mileage
import { addDays, diffDays, range } from '../lib/dates.js';
import { acwr } from './load.js';

export const SHOE_LIMIT_KM = 650;
const isRun = (w) => (w.type === 'run' || w.type === 'race') && !w.deleted && Number(w.run?.distKm) > 0;
const km = (w) => Number(w.run?.distKm) || 0;

// The pair a run counts toward.
// date: for an older run, the pairs in use that day (added by then, not yet retired).
export function defaultShoe(shoes = [], date = null) {
  const live = shoes.filter((s) => (date ? (!s.since || s.since <= date) && (!s.retiredOn || s.retiredOn >= date) : !s.retiredOn));
  return live.find((s) => s.isDefault) || [...live].sort((a, b) => (b.since || '').localeCompare(a.since || ''))[0] || null;
}
export function shoeOf(w, shoes = []) {
  if (w.shoeId) return shoes.find((s) => s.id === w.shoeId) || null;
  return defaultShoe(shoes, w.date);
}

// [{ shoe, km, runs, pct, level: 'ok'|'soon'|'over', text }] for each pair.
export function shoeStatus(shoes = [], workouts = [], { today = null, weeklyKm = 0, raceDate = null } = {}) {
  const runs = workouts.filter(isRun);
  return shoes.map((shoe) => {
    const mine = runs.filter((w) => shoeOf(w, shoes)?.id === shoe.id);
    const total = (Number(shoe.startKm) || 0) + mine.reduce((a, w) => a + km(w), 0);
    const limit = Number(shoe.limitKm) || SHOE_LIMIT_KM;
    const pct = total / limit;
    let level = 'ok', text = null;
    if (!shoe.retiredOn) {
      if (pct >= 1) { level = 'over'; text = `Past ${Math.round(limit)} km. If they feel flat or you have new aches, it's time for a new pair.`; }
      else if (pct >= 0.85) { level = 'soon'; text = 'Nearly worn: get the next pair now and alternate for 2–3 weeks to break them in.'; }
      if (raceDate && today && weeklyKm > 0 && level !== 'over') {
        const weeks = diffDays(today, raceDate) / 7;
        if (weeks > 0 && weeks <= 10 && total + weeklyKm * weeks > limit) { level = 'soon'; text = `These will pass ${Math.round(limit)} km before race day. Get the race pair now and run in them for at least 3 weeks before the race.`; }
      }
    }
    return { shoe, km: Math.round(total), runs: mine.length, pct, limit, level, text };
  });
}

// alerts: [{ id, level: 'warning'|'caution', title, why, action }], most serious first.
// metrics: metric records; pain: check-in pain scales (0–10) as [{ key, label }].
export function injuryRisk({ workouts = [], metrics = [], pain = [], today, need = 7.5, shoes = [] }) {
  const out = [];
  const runs = workouts.filter(isRun);
  const recent = (from, to) => runs.filter((w) => w.date >= from && w.date <= to);

  // 1. a single run well past your longest of the previous 30 days
  for (const w of recent(addDays(today, -6), today).sort((a, b) => km(b) - km(a)).slice(0, 1)) {
    const before = Math.max(0, ...recent(addDays(w.date, -30), addDays(w.date, -1)).map(km));
    if (before >= 3 && km(w) > before * 1.1 && km(w) - before >= 1) {
      const pct = Math.round((km(w) / before - 1) * 100);
      out.push({ id: `spike-${w.date}`, level: pct > 30 ? 'warning' : 'caution', title: `Your ${Math.round(km(w) * 10) / 10} km run was ${pct}% longer than any in the month before`,
        why: 'Single runs much longer than your recent longest are linked with more running injuries, even when the weekly total looks fine.',
        action: 'Keep the next few days easy. Grow your longest run by 10% or less at a time where you can; if your plan steps up faster, run-walk the extra distance.' });
    }
  }

  // 2. weekly running distance jumped
  const wk = (end) => recent(addDays(end, -6), end).reduce((a, w) => a + km(w), 0);
  const thisWeek = wk(today), prev = [1, 2, 3].map((i) => wk(addDays(today, -7 * i)));
  const prevAvg = prev.reduce((a, b) => a + b, 0) / 3;
  if (prev.filter((x) => x > 0).length >= 2 && prevAvg >= 5 && thisWeek > prevAvg * 1.3 && thisWeek - prevAvg >= 5) {
    out.push({ id: `week-${today}`, level: 'caution', title: `Running distance is up ${Math.round((thisWeek / prevAvg - 1) * 100)}% on your usual week`,
      why: `${Math.round(thisWeek)} km in the last 7 days against about ${Math.round(prevAvg)} km a week before. Bones and tendons adapt slower than heart and lungs.`,
      action: 'Hold next week at this level or a little lower before building again.' });
  }

  // 3. total training load well above normal (all sports, not just running)
  const ratio = acwr(workouts, today);
  if (ratio != null && ratio > 1.5 && !out.some((x) => x.id.startsWith('week-'))) {
    out.push({ id: `load-${today}`, level: 'caution', title: `Training load is ${ratio}× your 4-week normal`,
      why: 'Load jumps are when overuse niggles tend to start.', action: 'Make the next 2–3 days easy or rest, then build more gradually.' });
  }

  // 4. pain that keeps coming back
  const last = metrics.filter((m) => m.date > addDays(today, -7) && m.date <= today);
  for (const { key: k, label } of pain) {
    const vals = last.filter((m) => m[k] != null && m[k] !== '').map((m) => Number(m[k])).filter((v) => v >= 0);
    const sore = vals.filter((v) => v >= 3).length;
    if (sore >= 3) {
      const rising = vals.length >= 3 && vals.at(-1) > vals[0];
      out.push({ id: `pain-${k}-${today}`, level: rising || Math.max(...vals) >= 5 ? 'warning' : 'caution', title: `${label} 3/10 or more on ${sore} of the last ${vals.length} check-ins`,
        why: rising ? 'And it is getting worse, not settling.' : 'Pain that keeps coming back is a sign the tissue isn’t keeping up with the load.',
        action: 'Cut the running that provokes it for a few days. If it doesn’t settle within a week, or it changes how you move, see a physio or doctor.', key: k });
    }
  }

  // 5. no rest day
  const active = new Set(workouts.filter((w) => !w.deleted && (Number(w.durationMin) || km(w)) && !['walk', 'mobility'].includes(w.type)).map((w) => w.date));
  let streak = 0;
  for (let d = today; active.has(d); d = addDays(d, -1)) streak++;
  if (streak >= 8) out.push({ id: `streak-${today}`, level: 'caution', title: `${streak} training days in a row`, why: 'Adaptation happens during recovery, not during the work.', action: 'Take a full rest day, or a walk and mobility only.' });

  // 6. short sleep in a heavy week
  const nights = last.map((m) => Number(m.sleepH)).filter((h) => h > 0).slice(-3);
  if (nights.length >= 3 && ratio != null && ratio > 1.2) {
    const avg = nights.reduce((a, b) => a + b, 0) / nights.length;
    if (avg < need - 1.25) out.push({ id: `sleep-${today}`, level: 'caution', title: `About ${Math.round(avg * 10) / 10} h of sleep a night during a heavy week`,
      why: 'Short sleep slows recovery and is linked with more injuries in athletes.', action: 'Swap tomorrow’s hard session for an easy one, and protect bedtime for a few nights.' });
  }

  // 7. shoes past their mileage
  for (const s of shoeStatus(shoes, workouts).filter((x) => x.level === 'over' && x.shoe.id === defaultShoe(shoes)?.id)) {
    out.push({ id: `shoe-${s.shoe.id}`, level: 'caution', title: `${s.shoe.name} have about ${s.km} km on them`, why: 'Worn cushioning is a common culprit when new aches appear.', action: 'If they feel flat, replace them; retire them in Settings → Shoes.' });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'warning' ? -1 : 1));
}

export { range };
