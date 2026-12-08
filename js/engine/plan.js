// Training plan generator.
// Principles: ~80/20 easy/hard intensity (Seiler), long run grows ≤ ~25% per step with a cut-back
// week every 4th week, 2–3 week taper, run-walk for returning runners (Galloway; Hottenrott 2016),
// 2 strength sessions/week with double progression, FIFA 11+ style prevention for field sports.
// Every session is filtered through the user's guardrails (blocked load types) and equipment.
import { addDays, diffDays, dow, mondayOf, range } from '../lib/dates.js';
import { clamp, round } from '../lib/html.js';
import { EX_BY_ID, SESSION_TEMPLATES } from '../data/exercises.js';
import { activeRestrictions, TAG_LABELS } from '../data/guardrails.js';
import { trainingPaces } from './paces.js';
import { applyEvents } from './events.js';
import { medicationGuardrails } from '../data/medications.js';
import { shapeWeek } from './week.js';
import { activityFor } from '../data/activities.js';

const DIST = { '5k': 5, '10k': 10, half: 21.1, marathon: 42.2 };
export const BUILD_WEEKS = (km) => (km >= 40 ? 18 : km >= 20 ? 12 : km >= 10 ? 8 : 6);
// Weeks a build needs from where the runner is now: about 1.2 km of long run a week, and never
// fewer than a minimum race-specific block, so experienced runners aren't told their build is short.
const MIN_BUILD = (km) => (km >= 40 ? 10 : km >= 20 ? 6 : km >= 10 ? 4 : 3);
export const buildWeeksNeeded = (km, startKm) => Math.max(MIN_BUILD(km), Math.ceil((PEAK_LONG(km) - startKm) / 1.2));
const PEAK_LONG = (km) => (km >= 40 ? 32 : km >= 20 ? 18 : km >= 10 ? 12 : 8);
const TAPER = (km) => (km >= 40 ? 3 : km >= 20 ? 2 : 1);

export const defaultSchedule = () => ({
  // 0 = Sunday ... 6 = Saturday
  runDays: [2, 4, 6], longRunDay: 6, strengthDays: [1, 4], sportDays: [0], mobilityDays: [3, 5],
});

// ---------- exercise selection ----------
export function pickExercise(options, { avoid, equipment, emphasis }) {
  const has = (e) => e.equip.every((q) => q === 'none' || q === 'wall' || q === 'mat' || equipment.includes(q) || (q === 'anchor'));
  const allowed = options.map((id) => EX_BY_ID[id]).filter((e) => e && !e.tags.some((t) => avoid.has(t)) && has(e));
  if (!allowed.length) return null;
  const emph = allowed.find((e) => emphasis.has(e.id));
  return emph || allowed[0];
}

export function buildStrength(templateId, ctx, phase) {
  const tpl = SESSION_TEMPLATES[templateId];
  const { avoid, caution } = ctx.restrictions;
  const exercises = [];
  const used = new Set();
  const maxEx = ctx.sessionMin ? (ctx.sessionMin <= 30 ? 5 : ctx.sessionMin <= 45 ? 7 : 9) : 9;
  for (const slot of tpl.slots) {
    if (exercises.length >= maxEx) break;
    const ex = pickExercise(slot.filter((id) => !used.has(id)), { avoid, equipment: ctx.equipment, emphasis: ctx.restrictions.emphasis });
    if (!ex) continue;
    used.add(ex.id);
    const d = { ...ex.dose };
    if (phase === 'Taper' || phase === 'Race') { d.sets = Math.max(1, (d.sets || 2) - 1); }
    if (phase === 'Peak' && d.reps && /^\d+-\d+$/.test(d.reps)) d.reps = d.reps.split('-').map((n) => Math.max(5, Number(n) - 2)).join('-');
    const flags = ex.tags.filter((t) => caution.has(t)).map((t) => `Careful: ${TAG_LABELS[t] || t}`);
    exercises.push({ exId: ex.id, name: ex.name, sets: d.sets, reps: d.reps, sec: d.sec, min: d.min, notes: flags });
  }
  const warmup = (tpl.warmup || []).map((id) => EX_BY_ID[id]).filter((e) => e && !e.tags.some((t) => avoid.has(t))).map((e) => e.name);
  return { title: tpl.title, exercises, warmup };
}

// ---------- long-run progression ----------
export function longRunSeries(startKm, peakKm, buildWeeks) {
  const out = [];
  let cur = Math.max(2, startKm);
  let lastUp = cur;
  const nonDown = Array.from({ length: buildWeeks }, (_, i) => i % 4 !== 3).filter(Boolean).length;
  let upLeft = nonDown;
  for (let i = 0; i < buildWeeks; i++) {
    if (i % 4 === 3 && i < buildWeeks - 1) { out.push(round(lastUp * 0.75, 1)); continue; }
    const step = (peakKm - cur) / Math.max(1, upLeft);
    const cap = Math.min(2.5, cur * 0.25 + 0.6);
    cur = Math.min(peakKm, cur + clamp(step, 0.3, cap));
    lastUp = cur; upLeft--;
    out.push(round(cur, 1));
  }
  return out;
}

const runWalk = (longKm, weekIdx, returning) => {
  if (!returning) return null;
  if (longKm <= 5 && weekIdx === 0) return 'Run 4 min / walk 1 min';
  const run = clamp(Math.round(4 + weekIdx * 0.7), 4, 10);
  return run >= 10 ? 'Continuous, or run 10 / walk 1 if legs feel heavy' : `Run ${run} min / walk 1 min`;
};

// ---------- main ----------
// ctx: { profile, races (all), events, history: { longestRecentKm, vdot }, from, horizonWeeks }
export function generatePlan(ctx) {
  const p0 = ctx.profile || {};
  const from = ctx.from;
  const hasRace = (ctx.races || []).some((r) => r.priority === 'A' && r.date >= from && r.status !== 'skipped');
  // Which days get what: never every day, whatever was ticked (see week.js).
  const shaped = shapeWeek({ ...p0, schedule: p0.schedule?.mode === 'auto' ? p0.schedule : { ...defaultSchedule(), ...(p0.schedule || {}) } }, ctx.history || {}, { hasRace });
  const p = { ...p0, schedule: shaped.schedule };
  const schedule = shaped.schedule;
  const equipment = p.equipment || ['db', 'bench', 'mat', 'band'];
  const sports = (p.sports || []).filter((s) => s.active !== false);
  const returning = (p.guardrails || []).some((g) => g.templateId === 'new-to-running' && g.active !== false) || (ctx.history?.longestRecentKm ?? 0) < 8;
  const paces = trainingPaces(ctx.history?.vdot);

  const aRaces = (ctx.races || []).filter((r) => r.priority === 'A' && r.date >= from && r.status !== 'skipped').sort((a, b) => a.date.localeCompare(b.date));
  const otherRaces = (ctx.races || []).filter((r) => r.priority !== 'A' && r.date >= from && r.status !== 'skipped');
  const horizonEnd = addDays(from, (ctx.horizonWeeks || 16) * 7);
  const end = aRaces.length ? (aRaces[0].date > horizonEnd ? horizonEnd : addDays(aRaces[0].date, 7)) : addDays(from, 8 * 7);

  // Week skeleton
  const startMon = mondayOf(from);
  const weeks = [];
  for (let m = startMon; m <= end; m = addDays(m, 7)) weeks.push(m);

  const race = aRaces[0] || null;
  const raceKm = race ? race.distanceKm : null;
  const raceWeekIdx = race ? weeks.indexOf(mondayOf(race.date)) : -1;
  const taper = raceKm ? TAPER(raceKm) : 0;
  const startKm = Math.max(3, ctx.history?.longestRecentKm || p.fitness?.longestRunKm || 3);
  let series = [];
  const meta = { warnings: [], notes: shaped.notes, limits: shaped.limits, schedule, race, weeks: weeks.length };

  if (race && raceWeekIdx >= 0) {
    const buildWeeks = Math.max(1, raceWeekIdx + 1 - taper);
    const needed = buildWeeksNeeded(raceKm, startKm);
    const peak = PEAK_LONG(raceKm);
    const baseWeeks = Math.max(0, buildWeeks - needed);
    const baseLevel = Math.max(Math.min(startKm, peak * 0.8), Math.min(peak * 0.55, startKm + 2)); // never below where they already are
    const base = Array.from({ length: baseWeeks }, (_, i) => round(Math.min(baseLevel, startKm + i * 0.8), 1));
    const build = longRunSeries(baseWeeks ? base[base.length - 1] : startKm, peak, buildWeeks - baseWeeks);
    const taperList = raceKm >= 40 ? [peak * 0.7, peak * 0.5] : raceKm >= 20 ? [peak * 0.65] : [];
    series = [...base, ...build, ...taperList.map((x) => round(x, 1)), raceKm];
    const reached = Math.max(...build);
    if (reached < peak - 0.5) meta.warnings.push(`Only ${round(reached, 1)} km long run is reachable safely before ${race.name}. Expect a run-walk race, or move to a later race.`);
    const ramp = (reached - startKm) / Math.max(1, buildWeeks - baseWeeks);
    // Biggest week-to-week rise, ignoring the planned return from a cutback week.
    const ups = build.filter((_, i) => !(i % 4 === 3 && i < build.length - 1));
    const jump = Math.max(0, ...ups.map((x, i) => x - (i ? ups[i - 1] : base.length ? base[base.length - 1] : startKm)));
    if (buildWeeks < needed) meta.warnings.push(`Short build: ${buildWeeks} weeks from a ${round(startKm, 1)} km long run, where ${needed} are usual for this distance. Any pain above 3/10 or a missed week → move to a later race.`);
    else if (ramp > 1.6 || jump > 2.2) meta.warnings.push(`Aggressive ramp: the long run grows up to ${round(Math.max(ramp, jump), 1)} km in a week. Any pain above 3/10 or a missed week → move to a later race or plan a run-walk race.`);
    meta.peakLong = reached; meta.taperWeeks = taper; meta.baseWeeks = baseWeeks;
  } else {
    series = weeks.map((_, i) => round(Math.min(startKm + 6, startKm + i * 0.7), 1));
  }

  const phaseOf = (i) => {
    if (!race || raceWeekIdx < 0) return 'Base';
    if (i > raceWeekIdx) return 'Recovery';
    if (i === raceWeekIdx) return 'Race';
    if (i > raceWeekIdx - taper) return 'Taper';
    const toRace = raceWeekIdx - i;
    const buildLen = BUILD_WEEKS(raceKm);
    if (toRace > buildLen) return 'Base';
    if (toRace <= taper + 2) return 'Peak';
    return toRace > buildLen * 0.6 ? 'Base' : 'Build';
  };

  const longOf = (wi) => (wi > raceWeekIdx && raceWeekIdx >= 0 ? round(Math.min(8, series[raceWeekIdx - 1] * 0.4 || 6), 1) : series[Math.min(wi, series.length - 1)]);
  const sessions = [];
  const push = (s) => { if (s.date >= from && s.date <= end) sessions.push(s); };
  const allGuards = [...(p.guardrails || []), ...medicationGuardrails(p.medications || [])];
  const sportStart = p.startDate && p.startDate < from ? p.startDate : from;

  weeks.forEach((mon, wi) => {
    const phase = phaseOf(wi);
    const longKm = longOf(wi);
    // Easy runs start from the runner's current level (about 22 min for a beginner, ~50 for someone already running 24 km long runs).
    const easyMin = phase === 'Recovery' ? 20 : clamp(Math.round(Math.max(22, 10 + startKm * 1.8) + wi * 2.2), 20, raceKm >= 40 ? 60 : 45) * (phase === 'Taper' ? 0.75 : phase === 'Race' ? 0.55 : 1);
    const days = range(mon, addDays(mon, 6));
    days.forEach((date) => {
      const d = dow(date);
      const restrictions = activeRestrictions(allGuards, date);
      const sctx = { restrictions, equipment, sessionMin: p.sessionMin };
      const canRun = !restrictions.avoid.has('running');
      const isRaceDay = race && date === race.date;
      const otherRace = otherRaces.find((r) => r.date === date);
      const base = { kind: 'plan', date, phase, week: wi + 1, source: 'engine', status: 'planned' };

      if (isRaceDay) {
        push({ ...base, id: `plan-${date}-run`, type: 'race', raceId: race.id, title: race.name, subtitle: `${race.distanceKm} km · A race`, targets: { distKm: race.distanceKm },
          notes: ['Your race plan has your pacing, splits and fueling', returning ? 'Run-walk from the start is a strategy, not a failure' : 'Start controlled; speed up after halfway if you feel good'] });
        return;
      }
      if (otherRace) {
        push({ ...base, id: `plan-${date}-run`, type: 'race', raceId: otherRace.id, title: otherRace.name, subtitle: `${otherRace.distanceKm} km · ${otherRace.priority || 'B'} race (training effort)`, targets: { distKm: otherRace.distanceKm },
          notes: ['Treat as a hard training run, not an all-out effort, unless it is your A race'] });
        return;
      }
      if (race && date > race.date && diffDays(race.date, date) <= 2) {
        push({ ...base, id: `plan-${date}-mob`, type: 'rest', title: 'Recovery: walk + mobility', subtitle: '20–30 min easy walk', targets: { durationMin: 25 } });
        return;
      }
      // Long run
      const nearOtherRace = otherRaces.some((r) => Math.abs(diffDays(r.date, date)) === 1);
      if (canRun && d === schedule.longRunDay && (phase === 'Race' || nearOtherRace)) {
        if (!race || date < race.date || nearOtherRace) {
          push({ ...base, id: `plan-${date}-run`, type: 'run', subtype: 'easy', title: 'Shakeout 20 min', subtitle: 'Very easy + 4 × 15 s strides', targets: { durationMin: 20, pace: paces?.easy, rpe: '2–3/10' }, notes: ['Race is close: keep it short and relaxed'] });
        }
      } else if (canRun && d === schedule.longRunDay) {
        const rw = runWalk(longKm, wi, returning);
        push({ ...base, id: `plan-${date}-run`, type: 'run', subtype: 'long', title: `Long run ${longKm} km`, subtitle: rw || 'Easy, conversational', targets: { distKm: longKm, pace: paces?.long, rpe: '3–4/10' },
          notes: [rw ? 'Walk breaks are planned: take them from the start' : null, longKm >= 14 ? 'Bring water and 30–60 g carbs per hour' : null, 'Finish feeling like you could do 2 km more'].filter(Boolean) });
      } else if (canRun && schedule.runDays.includes(d)) {
        const runIdx = schedule.runDays.filter((x) => x !== schedule.longRunDay).indexOf(d);
        const quality = runIdx === 1 && ['Build', 'Peak'].includes(phase) && !restrictions.avoid.has('sprint');
        const strides = ((runIdx === 0 && wi >= 2) || (runIdx === 1 && phase === 'Base' && wi >= 2)) && !restrictions.avoid.has('sprint') && phase !== 'Race';
        if (quality) {
          const reps = phase === 'Peak' ? 3 : 2 + Math.min(2, Math.floor(wi / 4));
          const mins = phase === 'Peak' ? 8 : 6;
          push({ ...base, id: `plan-${date}-run`, type: 'run', subtype: 'quality', title: `Tempo: ${reps} × ${mins} min`, subtitle: `10 min easy · ${reps} × ${mins} min comfortably hard (RPE 6–7), 2 min jog · 10 min easy`,
            targets: { durationMin: 20 + reps * (mins + 2), pace: paces?.threshold, rpe: '6–7/10' }, notes: ['The only hard run of the week: keep the others easy'] });
        } else {
          push({ ...base, id: `plan-${date}-run`, type: 'run', subtype: 'easy', title: `Easy run ${Math.round(easyMin)} min`, subtitle: strides ? '+ 4 × 20 s strides at the end' : 'Conversational pace',
            targets: { durationMin: Math.round(easyMin), pace: paces?.easy, rpe: '3/10' }, notes: returning && wi < 4 ? ['Run-walk is fine: run 5 / walk 1'] : [] });
        }
      }
      // Strength
      if (schedule.strengthDays.includes(d) && phase !== 'Recovery') {
        const idx = schedule.strengthDays.indexOf(d);
        if (phase === 'Race' && idx > 0) return; // one light session in race week
        if (phase === 'Race' && race && diffDays(date, race.date) < 4) return;
        // 1 day: full body. 2: lower + upper. 3: lower, upper, full. 4+: lower and upper alternate.
        const n = schedule.strengthDays.length;
        const tplId = n === 1 ? 'strength-full' : n === 3 && idx === 2 ? 'strength-full' : idx % 2 === 0 ? 'strength-lower' : 'strength-upper';
        const s = buildStrength(tplId, sctx, phase);
        push({ ...base, id: `plan-${date}-str`, type: 'strength', title: s.title, subtitle: `${s.exercises.length} exercises · ~${phase === 'Taper' || phase === 'Race' ? 25 : 40} min`, warmup: s.warmup, exercises: s.exercises,
          notes: [phase === 'Base' ? 'Leave 2–3 reps in the tank (RIR 2–3)' : 'Leave 1–2 reps in the tank (RIR 1–2)', 'When you hit the top of the rep range on every set, go up one dumbbell size'] });
      }
      // Sports: each day of a sport becomes one of its sessions (practice, match, long ride…), the
      // last of the week being the big one. While ramping up, or while a health guardrail blocks
      // something the sport needs, game days become skills & injury-prevention sessions.
      sports.forEach((sp, si) => {
        const spDays = sp.days || schedule.sportDays;
        if (!spDays.includes(d) || phase === 'Race' || (race && diffDays(date, race.date) >= 0 && diffDays(date, race.date) <= 3)) return;
        const act = activityFor(sp.name, sp.activityId);
        const id = `plan-${date}-sport${si ? si + 1 : ''}`;
        const blocked = act.tags.filter((t) => restrictions.avoid.has(t));
        const stopper = blocked.filter((t) => !(act.soft || ['contact']).includes(t));
        const weeksIn = Math.floor(diffDays(sportStart, date) / 7);
        const ready = weeksIn >= (sp.rampWeeks ?? act.ramp) && phase !== 'Taper' && !stopper.length && (canRun || !act.tags.includes('running'));
        const order = [...spDays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
        const list = act.sessions.length ? act.sessions : [{ name: 'Session', min: 60 }];
        const k = order.indexOf(d);
        let pick = list.length > 1 && k === order.length - 1 ? list[list.length - 1] : list[Math.min(k, Math.max(0, list.length - 2))];
        // Endurance-type activities ramp up with their easy session rather than drills.
        if (!ready && pick.hard && !stopper.length && /^(mobility|strength-)/.test(act.prevent) && list.some((x) => !x.hard)) pick = list.find((x) => !x.hard);
        if (ready || (!pick.hard && !stopper.length)) {
          const football = act.id === 'football';
          push({ ...base, id, type: 'sport', sport: act.id, hard: !!pick.hard, title: `${sp.name}: ${pick.name.charAt(0).toLowerCase()}${pick.name.slice(1)}`,
            subtitle: blocked.includes('contact') && act.tags.includes('contact') ? `${pick.name}, no ${football ? 'slide tackles or ' : ''}contact yet` : pick.sub || `About ${pick.min} min`,
            targets: { durationMin: pick.min },
            exercises: football ? [{ exId: 'fifa-warmup', name: 'FIFA 11+ warm-up', min: 8 }, { exId: 'pickup-game', name: pick.name, min: pick.min - 10 }] : [{ name: `Warm-up: ${act.warmup.join(' · ')}`, min: 10 }, { name: pick.name, min: Math.max(10, pick.min - 10) }],
            notes: [blocked.includes('contact') ? 'Guardrail active: no contact' : null, pick.hard ? 'Counts as a hard session' : null].filter(Boolean) });
        } else {
          const s = buildStrength(SESSION_TEMPLATES[act.prevent] ? act.prevent : 'sport-general', sctx, phase);
          push({ ...base, id, type: 'sport', sport: act.id, title: `${sp.name}: skills & prevention`, targets: { durationMin: 40 }, exercises: s.exercises,
            subtitle: stopper.length ? `No ${stopper.map((t) => TAG_LABELS[t] || t).join(', ')} yet (health guardrail)` : 'Warm-up, technique and injury prevention while you build up',
            notes: [stopper.length ? 'Games come back when your guardrail allows it' : `Building back toward ${list.at(-1).name.toLowerCase()}: no all-out efforts yet`] });
        }
      });
      // Mobility (only on days with nothing else)
      if (schedule.mobilityDays.includes(d) && !sessions.some((s) => s.date === date)) {
        const s = buildStrength('mobility', sctx, phase);
        push({ ...base, id: `plan-${date}-mob`, type: 'mobility', title: s.title, subtitle: 'Hip flexors, pelvic control, ankles', exercises: s.exercises, targets: { durationMin: 10 } });
      }
    });
  });

  const withEvents = applyEvents(sessions, ctx.events || [], { from, end, schedule });
  return { sessions: withEvents.sessions, meta: { ...meta, warnings: [...meta.warnings, ...withEvents.warnings], end, phases: weeks.map((m, i) => ({ monday: m, phase: phaseOf(i), longKm: longOf(i) })) } };
}

// Day type for nutrition (long / training / rest / event / race).
export function dayTypeFor(planForDay = []) {
  if (planForDay.some((s) => s.type === 'race')) return 'race';
  if (planForDay.some((s) => s.type === 'event')) return 'event';
  if (planForDay.some((s) => s.subtype === 'long' && (s.targets?.distKm || 0) >= 10)) return 'long';
  if (planForDay.some((s) => ['run', 'strength', 'sport'].includes(s.type))) return 'training';
  return 'rest';
}

export { DIST };
