// Learns from what actually happens, not from what was planned: which weekdays your sessions get
// done, which kinds of session slip, which day your long run really happens, how you sleep before
// training days, how much bed and wake times shift at weekends, and when you usually train.
// Each finding carries its evidence and, where a change would help, a profile patch the app can
// apply (the plan then rebuilds around it). Needs a few weeks of history; quiet until then. Pure.
import { addDays, dow, diffDays } from '../lib/dates.js';

const TRAIN = ['run', 'strength', 'sport', 'mobility', 'cross'];
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const KIND = { run: 'runs', strength: 'strength sessions', sport: 'sport sessions', mobility: 'mobility sessions', cross: 'cross-training sessions' };
const pct = (x) => `${Math.round(x * 100)}%`;
const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`);
const clockMin = (s) => { const x = String(s || '').match(/^(\d{1,2}):(\d{2})/); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
const clock = (m) => { const h = Math.floor(m / 60) % 24, mm = Math.round(m % 60); const ap = h < 12 ? 'am' : 'pm'; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${ap}`; };
const median = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; };

// Move a weekday's training to another day in the profile's schedule (free days, or your own days).
export function moveDayPatch(profile, from, to) {
  const s = { ...(profile.schedule || {}) };
  const swap = (list) => (Array.isArray(list) && list.includes(from) && !list.includes(to) ? [...list.filter((d) => d !== from), to].sort((a, b) => a - b) : list);
  if (s.mode === 'custom') {
    for (const k of ['runDays', 'strengthDays', 'mobilityDays']) s[k] = swap(s[k]);
    if (s.longRunDay === from) s.longRunDay = to;
  } else s.availableDays = swap(s.availableDays?.length ? s.availableDays : [0, 1, 2, 3, 4, 5, 6]);
  return { schedule: s };
}

export function findPatterns({ plan = [], workouts = [], metrics = [], profile = {}, today, weeks = 8, need = 7.5 }) {
  const from = addDays(today, -7 * weeks), to = addDays(today, -1);
  const doneOn = new Map();
  for (const w of workouts) if (w.date >= from && w.date <= to) doneOn.set(w.date, [...(doneOn.get(w.date) || []), w]);
  const same = (w, s) => w.type === s.type || (s.type === 'cross' && ['run', 'walk', 'cross', 'sport'].includes(w.type)) || (s.type === 'sport' && w.type === 'cross');
  const done = (s) => s.status === 'done' || (doneOn.get(s.date) || []).some((w) => same(w, s));
  // what was asked of you: past sessions, not ones moved by a life event or eased by a check-in
  const past = plan.filter((s) => s.date >= from && s.date <= to && TRAIN.includes(s.type) && s.status !== 'moved' && !s.adapted?.on && s.status !== 'cancelled').sort((a, b) => a.date.localeCompare(b.date));
  const out = [];
  if (past.length < 8 || diffDays(past[0]?.date || to, to) < 14) return out;
  const total = past.length, totalDone = past.filter(done).length, overall = totalDone / total;
  const sch = profile.schedule || {};
  const sportDays = new Set((profile.sports || []).flatMap((x) => x.days || []));

  // 1. Weekdays that rarely happen
  const byDow = Array.from({ length: 7 }, () => ({ n: 0, done: 0 }));
  for (const s of past) { const d = dow(s.date); byDow[d].n++; if (done(s)) byDow[d].done++; }
  const score = (d) => (byDow[d].done + 1) / (byDow[d].n + 2);
  for (let d = 0; d < 7; d++) {
    const b = byDow[d];
    if (b.n < 4 || b.done / b.n > 0.4 || overall - b.done / b.n < 0.25) continue;
    const inUse = sch.mode === 'custom' ? [...(sch.runDays || []), ...(sch.strengthDays || []), ...(sch.mobilityDays || []), sch.longRunDay].includes(d) : (sch.availableDays?.length ? sch.availableDays : [0, 1, 2, 3, 4, 5, 6]).includes(d);
    if (!inUse && !sportDays.has(d)) continue; // already moved off this day
    const perDay = (x) => past.filter((s) => dow(s.date) === x).length;
    const moves = (x) => JSON.stringify(moveDayPatch(profile, d, x).schedule) !== JSON.stringify(sch);
    const alt = [0, 1, 2, 3, 4, 5, 6].filter((x) => x !== d && !sportDays.has(x) && moves(x) && (byDow[x].n < 3 || byDow[x].done / byDow[x].n >= overall))
      .sort((a, c) => perDay(a) - perDay(c) || score(c) - score(a))[0];
    const patch = alt != null ? moveDayPatch(profile, d, alt) : null;
    const changes = !!patch;
    out.push({ id: `day-${d}${changes ? `-to-${alt}` : ''}`, kind: 'schedule', strength: (overall - b.done / b.n) * Math.min(1, b.n / 6),
      title: `${DAY[d]}s rarely happen`,
      why: `${b.done} of ${b.n} ${DAY[d]} sessions in the last ${weeks} weeks got done, against ${pct(overall)} on other days.`,
      action: changes ? `Train on ${DAY[alt]}s instead` : null, patch: changes ? patch : null });
  }

  // 2. Kinds of session that slip
  const byType = {};
  for (const s of past) { const t = byType[s.type] ||= { n: 0, done: 0 }; t.n++; if (done(s)) t.done++; }
  for (const [type, t] of Object.entries(byType)) {
    const rate = t.done / t.n, rest = (totalDone - t.done) / Math.max(1, total - t.n);
    if (t.n < 5 || rate > 0.45 || rest - rate < 0.2) continue;
    const base = { id: `type-${type}`, kind: 'type', strength: (rest - rate) * Math.min(1, t.n / 8), title: `${KIND[type][0].toUpperCase()}${KIND[type].slice(1)} slip`,
      why: `${t.done} of ${t.n} planned ${KIND[type]} got done (${pct(rate)}), against ${pct(rest)} for everything else.` };
    if (type === 'strength' && (profile.sessionMin || 60) > 30) out.push({ ...base, id: 'type-strength-30', action: 'Make them 30-minute sessions', patch: { sessionMin: 30 }, tip: 'Short sessions that happen beat long ones that don’t. The plan keeps the main lifts.' });
    else if (type === 'mobility') out.push({ ...base, tip: 'Fold 5 minutes of it into your warm-ups instead: hip flexor stretch, bird-dogs and glute bridges before each run.' });
    else out.push({ ...base, tip: `If the days don’t suit you, change them under Settings → Your week. Fewer ${KIND[type]} that happen are worth more than a plan that doesn’t.` });
  }

  // 3. The day your long run really happens
  const longPlanned = past.filter((s) => s.subtype === 'long');
  const longRuns = workouts.filter((w) => w.date >= from && w.date <= to && w.type === 'run' && ((w.run?.distKm || 0) >= 8 || (w.durationMin || (w.run?.timeSec || 0) / 60) >= 60));
  const longDay = sch.mode === 'custom' ? sch.longRunDay : sch.longRunPref ?? (longPlanned.length ? dow(longPlanned.at(-1).date) : null);
  if (longPlanned.length >= 4 && longRuns.length >= 3 && longDay != null) {
    const counts = Array(7).fill(0); longRuns.forEach((w) => counts[dow(w.date)]++);
    const top = counts.indexOf(Math.max(...counts));
    const onDay = longPlanned.filter(done).length / longPlanned.length;
    if (top !== longDay && counts[top] >= Math.max(3, longRuns.length * 0.6) && onDay < 0.6 && !sportDays.has(top)) {
      out.push({ id: `long-${top}`, kind: 'schedule', strength: 0.5, fromDay: longDay, title: `Your long run happens on ${DAY[top]}s`,
        why: `${counts[top]} of your last ${longRuns.length} long runs were on a ${DAY[top]}; the plan puts them on ${DAY[longDay]}.`,
        action: `Plan long runs on ${DAY[top]}s`, patch: { schedule: sch.mode === 'custom'
          ? { ...sch, longRunDay: top, runDays: [...new Set([...(sch.runDays || []).filter((d) => d !== sch.longRunDay), top])].sort((a, b) => a - b) }
          : { ...sch, longRunPref: top, availableDays: [...new Set([...(sch.availableDays?.length ? sch.availableDays : [0, 1, 2, 3, 4, 5, 6]), top])].sort((a, b) => a - b) } } });
    }
  }

  // 4. Short nights before training days
  const nights = metrics.filter((m) => m.date >= from && m.date <= today && m.sleepH > 0);
  if (nights.length >= 14) {
    const avgAll = nights.reduce((a, m) => a + Number(m.sleepH), 0) / nights.length;
    const byMorning = Array.from({ length: 7 }, () => []);
    nights.forEach((m) => byMorning[dow(m.date)].push(Number(m.sleepH)));
    const hardDays = new Set(past.filter((s) => s.subtype === 'long' || s.subtype === 'quality' || s.hard || (s.type === 'strength' && /lower|full/i.test(s.title || ''))).map((s) => dow(s.date)));
    for (const d of hardDays) {
      const xs = byMorning[d]; if (xs.length < 4) continue;
      const a = xs.reduce((x, y) => x + y, 0) / xs.length;
      if (a < need - 0.75 && avgAll - a >= 0.5) out.push({ id: `sleep-${d}`, kind: 'sleep', strength: Math.min(1, (avgAll - a) / 1.5),
        title: `Short nights before ${DAY[d]}s`, why: `You average ${a.toFixed(1)} h on the night before ${DAY[d]}, against ${avgAll.toFixed(1)} h overall, and ${DAY[d]} has a hard session.`,
        tip: `Go to bed 30–45 minutes earlier the night before, or move ${DAY[d]}’s hard session a day later in Settings → Your week.` });
    }
    // weekend shift ("social jet lag")
    const wake = (keep) => nights.filter((m) => keep(dow(m.date)) && clockMin(m.wakeTime) != null).map((m) => clockMin(m.wakeTime));
    const wk = wake((d) => d >= 1 && d <= 5), we = wake((d) => d === 0 || d === 6);
    if (wk.length >= 6 && we.length >= 3) {
      const shift = median(we) - median(wk);
      if (shift >= 90) out.push({ id: 'jetlag', kind: 'sleep', strength: Math.min(1, shift / 180), title: 'Weekend wake-ups shift a lot',
        why: `You wake around ${clock(median(wk))} on weekdays and ${clock(median(we))} at weekends: a ${hm(shift)} shift, like flying a time zone each week.`,
        tip: 'Keeping wake time within about an hour every day steadies energy and makes Monday mornings easier.' });
    }
  }

  // 5. When you usually train
  const times = workouts.filter((w) => w.date >= from && clockMin(w.time) != null).map((w) => clockMin(w.time));
  if (times.length >= 8) {
    const m = median(times);
    const near = times.filter((t) => Math.abs(t - m) <= 90).length / times.length;
    if (near >= 0.7) out.push({ id: `time-${Math.round(m / 60)}`, kind: 'info', strength: 0.2, title: `You usually train around ${clock(m)}`,
      why: `${pct(near)} of your last ${times.length} workouts started within 90 minutes of ${clock(m)}.`, tip: m >= 19 * 60 ? 'Late sessions can push bedtime back: finish hard efforts 2–3 hours before bed when you can.' : 'Weather briefs show the hours around then first.' , trainAt: Math.round(m) });
  }

  // 6. Easy runs that feel hard
  const easy = workouts.filter((w) => w.date >= from && w.type === 'run' && w.rpe && !/long|tempo|interval|quality|race/i.test(`${w.subtype || ''} ${w.title || ''}`)).slice(-8);
  if (easy.length >= 5 && easy.filter((w) => w.rpe >= 6).length / easy.length >= 0.5) out.push({ id: 'easy-hard', kind: 'effort', strength: 0.6, title: 'Easy runs feel hard',
    why: `${easy.filter((w) => w.rpe >= 6).length} of your last ${easy.length} easy runs were rated 6/10 or harder.`,
    tip: 'Slow down until you can talk in full sentences, and walk the hills. Run-walk counts. Easy days build the engine; hard-feeling easy days just add fatigue.' });

  // dismissed for good, or acted on in the last 4 weeks (give the change time to show)
  const off = new Set(profile.insightsOff || []);
  const snoozed = (id) => Object.entries(profile.insightsSnooze || {}).some(([fam, at]) => id.startsWith(fam) && diffDays(at, today) < 28);
  const family = (id) => id.split('-').slice(0, 2).join('-');
  const longFix = out.find((x) => x.fromDay != null);
  return out.map((x) => ({ ...x, family: family(x.id) })).filter((x) => !off.has(x.id) && !snoozed(x.family) && !(longFix && x.id.startsWith(`day-${longFix.fromDay}`))).sort((a, b) => (b.patch ? 1 : 0) - (a.patch ? 1 : 0) || b.strength - a.strength);
}
