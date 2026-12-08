// The shape of a training week: which days get a run, strength, sport, a little mobility, or
// nothing at all. Being free every day never means training every day: the number of runs and
// strength sessions follows the person's running level, focus and age, and every week keeps
// full rest days, because fitness is built while recovering.
//
// Two ways in:
// - auto (schedule.mode === 'auto'): the person says which days they CAN train
//   (schedule.availableDays); this picks the best days for each session.
// - custom: the person picked days per session type in Settings. Those are kept, but trimmed
//   to the same safe limits, with a note saying what changed and why.
// An AI-drafted week arrives as a custom week (schedule.by === 'ai') and is checked the same way.
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const gap = (a, b) => { const d = Math.abs(a - b) % 7; return Math.min(d, 7 - d); };
const before = (d) => (d + 6) % 7;
const after = (d) => (d + 1) % 7;
const uniq = (xs) => [...new Set((xs || []).map(Number).filter((x) => x >= 0 && x <= 6))];

export function runLevel(p = {}, history = {}) {
  const longest = Math.max(history.longestRecentKm || 0, p.fitness?.longestRunKm || 0);
  const vdot = history.vdot || 0;
  if ((p.guardrails || []).some((g) => g.templateId === 'new-to-running' && g.active !== false) || longest < 5) return 'new';
  if (vdot >= 45 || longest >= 16) return 'experienced';
  if (longest >= 10) return 'regular';
  return 'returning';
}

const age = (p) => (p.birthYear ? new Date().getFullYear() - p.birthYear : null);

// What the person wants to train. Older profiles have no focus: running + strength.
export function focusOf(p = {}, { hasRace = false } = {}) {
  const f = new Set(p.focus?.length ? p.focus : ['run', 'strength']);
  if (hasRace) f.add('run');
  return f;
}

export function weekLimits(p = {}, history = {}, { hasRace = false } = {}) {
  const level = runLevel(p, history);
  const focus = focusOf(p, { hasRace });
  const older = (age(p) || 0) >= 60;
  let maxRuns = { new: 3, returning: 3, regular: 4, experienced: 5 }[level];
  if (older) maxRuns = Math.max(2, maxRuns - 1);
  if (!focus.has('run')) maxRuns = 0;
  const strengthOnly = !focus.has('run');
  let maxStrength = focus.has('strength') ? (strengthOnly ? (p.bodyGoal === 'gain' ? 4 : 3) : maxRuns >= 4 ? 2 : 3) : 2;
  if (level === 'new' && !strengthOnly) maxStrength = Math.min(maxStrength, 2);
  const minRest = level === 'new' || older ? 2 : 1;
  // No run + strength on the same day for new runners and over-60s: one thing a day is plenty.
  const doubles = level !== 'new' && !older;
  return { level, focus, maxRuns, maxStrength, minRest, doubles, older };
}

// Adds days one at a time, each as far as possible from the ones already chosen.
function spread(candidates, count, chosen = [], avoid = () => false) {
  const out = [...chosen];
  const pool = candidates.filter((d) => !out.includes(d));
  while (out.length < chosen.length + count && pool.length) {
    let best = null, bestScore = -1;
    for (const d of pool) {
      const g = out.length ? Math.min(...out.map((x) => gap(x, d))) : 7;
      const score = g * 10 - (avoid(d) ? 25 : 0) - WEEK.indexOf(d) * 0.01; // earlier in the week wins ties
      if (score > bestScore) { best = d; bestScore = score; }
    }
    out.push(best);
    pool.splice(pool.indexOf(best), 1);
  }
  return out.slice(chosen.length);
}

const byWeek = (ds) => WEEK.filter((d) => ds.includes(d));
const listDays = (ds) => WEEK.filter((d) => ds.includes(d)).map((d) => DAY[d].slice(0, 3)).join(', ');

export function shapeWeek(p = {}, history = {}, { hasRace = false } = {}) {
  const s = p.schedule || {};
  const lim = weekLimits(p, history, { hasRace });
  const notes = [];
  const who = s.by === 'ai' ? 'Your coach picked' : 'You picked';
  const sportDays = uniq((p.sports || []).filter((x) => x.active !== false).flatMap((x) => x.days || s.sportDays || []));
  const auto = s.mode === 'auto';
  const avail = auto ? uniq(s.availableDays?.length ? s.availableDays : WEEK) : WEEK;
  const maxTrainingDays = Math.min(avail.length, 7 - lim.minRest);

  // ----- runs -----
  const wantRuns = auto ? avail.filter((d) => !sportDays.includes(d)) : uniq(s.runDays);
  // The app picks the long-run day in auto mode (a leftover default must not pin it before a game).
  // longRunPref: a day you said (or the app learned) your long run actually happens; used if it's free.
  let longRunDay = auto ? (s.longRunPref ?? null) : (s.longRunDay ?? null);
  // Games are hard sessions too: each sport day takes the place of a run (at least one run stays, two with a race).
  // (Only when the app picks the days; days chosen in Settings keep the normal limit.)
  const runsWithSport = lim.maxRuns && auto ? Math.max(hasRace ? 2 : 1, lim.maxRuns - sportDays.length) : lim.maxRuns;
  const runCap = Math.max(0, Math.min(runsWithSport, maxTrainingDays - sportDays.length));
  let runDays = [];
  if (runCap > 0 && wantRuns.length) {
    if (longRunDay == null || !wantRuns.includes(longRunDay)) {
      // A weekend day, ideally not the day after a game.
      const calm = (d) => !sportDays.includes(before(d)) && !sportDays.includes(after(d));
      longRunDay = [6, 0, 5].find((d) => wantRuns.includes(d) && calm(d)) ?? wantRuns.filter(calm).at(-1) ?? [6, 0, 5].find((d) => wantRuns.includes(d)) ?? wantRuns.at(-1);
    }
    runDays = [longRunDay, ...spread(wantRuns, Math.min(runCap, wantRuns.length) - 1, [longRunDay])];
  } else longRunDay = auto ? null : longRunDay;
  if (!auto && uniq(s.runDays).length > runDays.length) {
    notes.push(`${who} ${uniq(s.runDays).length} run days. The plan uses ${runDays.length} (${listDays(runDays)}) for now: ${lim.level === 'new' ? 'new runners build up best on 3 runs a week with a day off between them' : `that’s the most that suits your current running (${lim.level})`}. More come as your long run grows.`);
  }

  // ----- strength -----
  const training = new Set([...runDays, ...sportDays]);
  const wantStrength = auto ? avail : uniq(s.strengthDays);
  const strCap = Math.min(sportDays.length >= 2 ? Math.min(2, lim.maxStrength) : lim.maxStrength, wantStrength.length);
  // Strength the day before the long run or a game tires the legs it needs, so it goes elsewhere when it can.
  const badForStrength = (d) => d === longRunDay || (longRunDay != null && d === before(longRunDay)) || sportDays.includes(d) || sportDays.includes(after(d));
  let strengthDays = [];
  const freeFirst = wantStrength.filter((d) => !training.has(d) && !badForStrength(d));
  strengthDays = spread(freeFirst, Math.min(strCap, Math.max(0, maxTrainingDays - training.size)));
  // Still short: share a day with an easy run (not for new runners or over-60s, never the long-run day).
  // (A run + strength day the person picked themselves in Settings is kept; an AI-drafted week gets no exemption.)
  if (strengthDays.length < strCap && (lim.doubles || (!auto && s.by !== 'ai'))) {
    const doubles = wantStrength.filter((d) => runDays.includes(d) && !badForStrength(d) && !strengthDays.includes(d));
    strengthDays.push(...spread(doubles, strCap - strengthDays.length, strengthDays));
  }
  strengthDays = strengthDays.filter((d) => d != null);
  // Strength two days running leaves no 48 hours between them: when the app picks the days, swap one
  // with an easy run if that spaces both out (runs stay apart too).
  const next = (a, b) => a === after(b) || b === after(a);
  const pairs = (list) => list.filter((d) => list.some((e) => e !== d && next(d, e))).length;
  if (auto && pairs(strengthDays)) {
    swap: for (const sd of [...strengthDays]) {
      for (const rd of runDays) {
        if (rd === longRunDay || badForStrength(rd) || strengthDays.includes(rd)) continue;
        const str2 = strengthDays.map((d) => (d === sd ? rd : d));
        const run2 = runDays.map((d) => (d === rd ? sd : d));
        if (pairs(str2) < pairs(strengthDays) && !run2.some((d) => d !== sd && next(d, sd))) { strengthDays = str2; runDays = run2; training.delete(rd); training.add(sd); break swap; }
      }
    }
  }
  if (!auto && uniq(s.strengthDays).length > strengthDays.length) {
    notes.push(`${who} ${uniq(s.strengthDays).length} strength days. The plan uses ${strengthDays.length || 'none'}${strengthDays.length ? ` (${listDays(strengthDays)})` : ''}, so muscles get 48 hours between hard sessions and the week keeps ${lim.minRest} full rest day${lim.minRest > 1 ? 's' : ''}.`);
  }
  strengthDays.forEach((d) => training.add(d));

  // ----- rest and mobility -----
  const rest = WEEK.filter((d) => !training.has(d));
  const fullRest = rest.includes(after(longRunDay)) ? after(longRunDay) : rest[0];
  const wantMobility = auto ? avail : uniq(s.mobilityDays);
  const mobilityDays = rest.filter((d) => wantMobility.includes(d) && (!auto || d !== fullRest));
  if (auto) {
    notes.push(`From your ${avail.length === 7 ? 'seven free days' : `${avail.length} free days`}: ${runDays.length ? `${runDays.length} run${runDays.length > 1 ? 's' : ''} (${listDays(runDays)}), ` : ''}${strengthDays.length ? `${strengthDays.length} strength (${listDays(strengthDays)}), ` : ''}${sportDays.length ? `sport on ${listDays(sportDays)}, ` : ''}and ${rest.length} rest day${rest.length === 1 ? '' : 's'}${mobilityDays.length ? ` (10 min of stretching on ${listDays(mobilityDays)} if you like)` : ''}.`);
  } else if (rest.length < lim.minRest) {
    notes.push(`This week has only ${rest.length} rest day${rest.length === 1 ? '' : 's'}. ${lim.minRest} is safer for you: drop a session in Settings → Week if you feel run down.`);
  }
  return { schedule: { ...s, runDays: byWeek(runDays), longRunDay, strengthDays: byWeek(strengthDays), mobilityDays, sportDays: uniq(s.sportDays) }, notes, limits: { ...lim, focus: [...lim.focus] }, rest };
}

export const describeLevel = (level) => ({ new: 'new to running', returning: 'getting back into running', regular: 'running regularly', experienced: 'an experienced runner' }[level] || level);
export { WEEK, DAY };
