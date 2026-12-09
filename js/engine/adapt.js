// Today's plan, changed by today's check-in. readiness() (coach.js) says how much to back off
// (mode) and which movement tags to skip (avoid); this turns that into concrete sessions.
// Pure: returns the changed sessions; app.js saves them and can put the originals back.
import { EX_BY_ID } from '../data/exercises.js';
import { addDays } from '../lib/dates.js';
import { runToCross } from './sessions.js';
import { substitutes } from '../data/activities.js';

const TRAINING = ['run', 'race', 'strength', 'sport', 'mobility', 'cross'];
export const isHard = (s) => s.hard || s.type === 'race' || (s.type === 'run' && (s.subtype === 'long' || s.subtype === 'quality')) || (s.type === 'strength' && /lower|full/i.test(s.title || '')) || (s.type === 'sport' && /game|match/i.test(s.title || ''));

const dropTagged = (exercises = [], avoid) => {
  const kept = exercises.filter((e) => !(EX_BY_ID[e.exId]?.tags || []).some((t) => avoid.has(t)));
  return { kept, dropped: exercises.length - kept.length };
};

// Pain-free options that respect the person's other limits (a healing wound rules out the bike…)
// and what they have access to. Labels, best first.
export function crossOptions(avoid, equipment = ['gym', 'pool', 'bike']) {
  const out = avoid.has('running') ? [] : ['easy jog if pain-free'];
  return [...out, ...substitutes({ avoid, equipment, maxImpact: 1 }).filter((x) => x.ok).map((x) => x.kind.label.toLowerCase())];
}

// sessions: that day's plan. r: readiness(). guard: today's guardrail tags to avoid (always respected).
// Returns [{ before, after, change }] for the sessions that change.
export function adaptDay(sessions, r, { guard = new Set(), why = '', equipment = [] } = {}) {
  if (!r || ['normal', 'note'].includes(r.mode)) return [];
  const avoid = new Set([...(r.avoid || []), ...guard]);
  const note = `Changed after your check-in${why ? ` (${why})` : ''}`;
  const out = [];
  for (const s of sessions) {
    if (!TRAINING.includes(s.type) || ['done', 'skipped', 'moved'].includes(s.status)) continue;
    const after = change(s, r.mode, avoid, note, equipment);
    if (after) out.push({ before: s, after: after.s, change: after.change });
  }
  return out;
}

function change(s, mode, avoid, note, equipment = []) {
  const base = { ...s, notes: [note, ...(s.notes || []).filter((n) => !/^Changed after your check-in/.test(n))] };
  const restDay = (title, subtitle) => ({ s: { ...base, notes: [note], type: 'rest', subtype: undefined, runKind: undefined, steps: undefined, activity: undefined, title, subtitle, targets: { durationMin: 20 }, exercises: [], warmup: undefined }, change: `${s.title} → ${title.toLowerCase()}` });

  if (mode === 'stop') return restDay('No training today', 'Get it checked first. A short, easy walk only if it feels fine.');
  if (mode === 'rest') return s.type === 'mobility' ? null : restDay('Rest day', 'Walking and gentle mobility only');

  if (s.type === 'race') return { s: { ...base, notes: [`${note}: if you still race, start easy and stop if it hurts. Skipping is the safe call.`, ...(s.notes || [])] }, change: 'race day: see the note' };

  if (mode === 'no-impact') {
    if (s.type === 'run' || s.type === 'sport' || s.type === 'cross') {
      // The best substitute at hand that doesn't load the sore area, at an easy-to-steady effort.
      const easy = { ...s, subtype: s.subtype === 'long' ? 'long' : 'easy', targets: { ...(s.targets || {}), durationMin: Math.min(45, Math.max(20, Math.round(s.targets?.durationMin || (s.targets?.distKm ? s.targets.distKm * 6.5 : 30)))) } };
      const x = runToCross(easy, { avoid, equipment, maxImpact: 1, why: 'Stop if it hurts; nothing should press on or load the sore area' });
      if (x) return { s: { ...base, notes: [note, ...x.notes], type: 'cross', subtype: undefined, runKind: undefined, sport: undefined, title: `Pain-free ${x.title.charAt(0).toLowerCase()}${x.title.slice(1)}`, subtitle: x.subtitle, activity: x.activity, steps: x.steps, targets: { ...x.targets, rpe: '3–4/10' }, exercises: [] }, change: `${s.title} → ${x.title.toLowerCase()}` };
      const min = easy.targets.durationMin;
      return { s: { ...base, notes: [note], type: 'cross', subtype: undefined, runKind: undefined, steps: undefined, title: `Pain-free walk ${min} min`, subtitle: 'Flat ground, easy pace; stop if it hurts', activity: 'walk', targets: { durationMin: min, rpe: '2–3/10' }, exercises: [] }, change: `${s.title} → pain-free walk` };
    }
  }

  // local: the sessions stay; only what loads the sore area goes
  if (mode === 'local') {
    if (s.type === 'run' || s.type === 'cross') return null;
    if (s.type === 'sport') return avoid.has('contact') || avoid.has('overhead') ? { s: { ...base, subtitle: 'Skills only: no contact, no overhead or diving moves today' }, change: `${s.title}: no contact today` } : null;
  }

  // easy (and the strength / mobility parts of no-impact and local)
  if (s.type === 'run') {
    if (s.subtype === 'quality') return { s: { ...base, subtype: 'easy', runKind: 'easy', steps: [{ z: 'easy', min: 30 }], title: 'Easy run 30 min', subtitle: 'Conversational pace, no strides or efforts today', targets: { durationMin: 30, rpe: '2–3/10' } }, change: `${s.title} → easy 30 min` };
    if (s.subtype === 'long') {
      const km = s.targets?.distKm ? Math.max(3, Math.round(s.targets.distKm * 0.6 * 2) / 2) : null;
      return { s: { ...base, steps: km ? [{ z: 'long', km }] : [{ z: 'easy', min: 40 }], subtitle: 'Shorter and easy today; walk breaks are fine', title: km ? `Easy run ${km} km` : 'Easy run 40 min', targets: km ? { ...s.targets, distKm: km, rpe: '2–3/10' } : { durationMin: 40, rpe: '2–3/10' } }, change: `${s.title} → ${km ? `${km} km easy` : 'easy 40 min'}` };
    }
    const min = s.targets?.durationMin ? Math.round(s.targets.durationMin * 0.8) : null;
    return { s: { ...base, steps: min ? [{ z: 'easy', min }] : (s.steps || []).filter((x) => x.z !== 'stride'), subtitle: 'Keep it truly easy, no strides', title: min ? `Easy run ${min} min` : s.title, targets: { ...(s.targets || {}), ...(min ? { durationMin: min } : {}), rpe: '2–3/10' } }, change: min ? `${s.title} → ${min} min, very easy` : 'easy run kept, no strides' };
  }
  if (s.type === 'sport') return { s: { ...base, title: `${(s.title || 'Sport').split(':')[0]}: light session`, subtitle: 'Skills and drills at low intensity; no full match or contact today', targets: { durationMin: Math.min(45, s.targets?.durationMin || 45) } }, change: `${s.title} → light skills only` };
  if (s.type === 'strength' || s.type === 'mobility') {
    const { kept, dropped } = dropTagged(s.exercises, avoid);
    const lighter = s.type === 'strength' && mode !== 'local' ? kept.map((e) => ({ ...e, sets: Math.max(1, (e.sets || 2) - 1) })) : kept;
    if (!dropped && (s.type === 'mobility' || mode === 'local')) return null;
    if (s.type === 'mobility' && !kept.length) return { s: { ...base, subtitle: 'Only the moves that don’t press on or load the sore area' }, change: `${s.title}: skip moves that hurt` };
    if (!kept.length) return restDay('Rest day', 'Walking and gentle mobility only');
    return { s: { ...base, title: s.type === 'strength' && mode !== 'local' ? `${s.title} (lighter)` : s.title, exercises: lighter, subtitle: `${dropped ? `${dropped} exercise${dropped > 1 ? 's that load' : ' that loads'} the sore area left out` : ''}${dropped && s.type === 'strength' && mode !== 'local' ? ' · ' : ''}${s.type === 'strength' && mode !== 'local' ? 'one set fewer, leave 3+ reps in the tank' : ''}` || s.subtitle }, change: s.type === 'strength' ? `${s.title} → ${mode === 'local' ? `${dropped} exercise${dropped > 1 ? 's' : ''} left out` : `lighter${dropped ? `, ${dropped} left out` : ''}`}` : `${dropped} mobility move${dropped > 1 ? 's' : ''} left out` };
  }
  if (s.type === 'cross') return { s: { ...base, targets: { ...(s.targets || {}), rpe: '3/10' }, subtitle: 'Easy effort only' }, change: 'cross-training kept easy' };
  return null;
}

// A red day also eases tomorrow's hard session (the next check-in decides the rest).
export function easeNext(sessions, r, opts = {}) {
  if (!r || !['no-impact', 'rest', 'stop'].includes(r.mode)) return [];
  return adaptDay(sessions.filter(isHard), { ...r, mode: 'easy' }, { ...opts, why: opts.why ? `${opts.why}, yesterday` : 'yesterday' });
}

export const nextDay = (d) => addDays(d, 1);
