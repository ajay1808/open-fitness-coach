// Sessions, built one way for everyone who makes them: the plan generator, the check-in adapter and
// the AI coach. A session the coach swaps in therefore looks and works like one the plan made:
// targets (time, distance, pace, effort), structured steps for runs and cardio, exercises for strength.
//
// Run workouts follow common practice in coached plans (Daniels' Running Formula; Pfitzinger and
// Douglas; Seiler's 80/20): mostly easy running and one quality session a week that rotates by phase
// and race distance (threshold, VO2max intervals, hills, fartlek, race pace), plus strides.
import { EX_BY_ID, SESSION_TEMPLATES } from '../data/exercises.js';
import { TAG_LABELS } from '../data/guardrails.js';
import { WORKOUT_BY_ID, substitutes } from '../data/activities.js';
import { clamp, round } from '../lib/html.js';

// Effort zones. pace: which training pace (paces.js) applies when the runner has one.
export const ZONES = {
  easy: { label: 'easy', rpe: '3/10', pace: 'easy', level: 1 },
  long: { label: 'easy', rpe: '3–4/10', pace: 'long', level: 1 },
  steady: { label: 'steady', rpe: '5/10', pace: 'marathon', level: 2 },
  marathon: { label: 'marathon effort', rpe: '5–6/10', pace: 'marathon', level: 2 },
  threshold: { label: 'comfortably hard', rpe: '6–7/10', pace: 'threshold', level: 3 },
  race: { label: 'goal race pace', rpe: '6–8/10', pace: 'race', level: 3 },
  interval: { label: 'hard', rpe: '8/10', pace: 'interval', level: 4 },
  hill: { label: 'hard uphill', rpe: '8/10', pace: null, level: 4 },
  stride: { label: 'quick and relaxed', rpe: '7/10', pace: null, level: 3 },
  jog: { label: 'jog', rpe: '2/10', pace: null, level: 0 },
  walk: { label: 'walk', rpe: '1–2/10', pace: null, level: 0 },
};

// ---------- steps ----------
// A step: { z, min | km | sec | m, reps?, rest?: { min | sec, z }, label? }
const amount = (x) => (x.km ? `${round(x.km, 1)} km` : x.m ? `${x.m} m` : x.sec ? `${x.sec} s` : x.min ? `${Math.round(x.min)} min` : '');
export function stepText(st) {
  const what = `${st.reps > 1 ? `${st.reps} × ` : ''}${amount(st)}`;
  const rest = st.rest ? `, ${amount(st.rest)} ${ZONES[st.rest.z]?.label || 'easy'} between` : '';
  return `${st.label ? `${st.label}: ` : ''}${what} ${ZONES[st.z]?.label || st.z}${rest}`.trim();
}
export const stepsText = (steps = []) => steps.map(stepText).join(' · ');
// Minutes a step list takes (distances at ~6:30/km when there's no pace).
export function stepsMinutes(steps = [], secPerKm = 390) {
  const one = (x) => (x.min || 0) + (x.sec || 0) / 60 + (x.km ? (x.km * secPerKm) / 60 : 0) + (x.m ? (x.m / 1000) * (secPerKm / 60) * 1.2 : 0);
  return steps.reduce((a, s) => a + one(s) * (s.reps || 1) + (s.rest ? one(s.rest) * Math.max(0, (s.reps || 1) - 1) : 0), 0);
}

// ---------- running ----------
export const RUN_KINDS = ['easy', 'recovery', 'long', 'strides', 'tempo', 'intervals', 'hills', 'fartlek', 'progression', 'race-pace', 'shakeout'];
const QUALITY = new Set(['tempo', 'intervals', 'hills', 'fartlek', 'progression', 'race-pace']);

// Race-pace reps by race distance: [reps, km each, minutes jog between].
const RACE_REPS = (km) => (km >= 40 ? [3, 4, 3] : km >= 20 ? [3, 2, 3] : km >= 10 ? [4, 1.5, 2] : [5, 0.8, 2]);

// kind: one of RUN_KINDS. o: { min, km, reps, phase, paces, racePace, raceKm, returning, rw, fastFinishKm }
export function runWorkout(kind, o = {}) {
  const paces = { ...(o.paces || {}), ...(o.racePace ? { race: o.racePace } : {}) };
  const pace = (z) => paces[ZONES[z]?.pace] || null;
  const peak = o.phase === 'Peak';
  const mk = (subtype, title, steps, extra = {}) => {
    const main = steps.reduce((a, s) => ((ZONES[s.z]?.level ?? 0) > (ZONES[a.z]?.level ?? 0) ? s : a), steps[0]);
    const durationMin = extra.distKm ? null : Math.round(stepsMinutes(steps, pace('easy')?.[1] || 390));
    return { type: 'run', subtype, runKind: kind, title, subtitle: extra.subtitle ?? stepsText(steps), steps,
      targets: { ...(extra.distKm ? { distKm: extra.distKm } : { durationMin }), pace: pace(main.z), rpe: ZONES[main.z].rpe }, notes: extra.notes || [] };
  };
  switch (kind) {
    case 'recovery': { const min = o.min || 25; return mk('easy', `Recovery run ${min} min`, [{ z: 'easy', min }], { subtitle: 'Very easy; walking breaks are fine', notes: ['Slower than you think: this one is for blood flow, not fitness'] }); }
    case 'shakeout': { const min = o.min || 20; return mk('easy', `Shakeout ${min} min`, [{ z: 'easy', min }, { z: 'stride', sec: 15, reps: 4, rest: { sec: 45, z: 'walk' } }], { notes: ['Race is close: keep it short and relaxed'] }); }
    case 'strides': { const min = o.min || 30; return mk('easy', `Easy run ${min} min + strides`, [{ z: 'easy', min }, { z: 'stride', sec: 20, reps: o.reps || 4, rest: { sec: 60, z: 'walk' } }], { notes: ['Strides: smooth, quick and relaxed, not a sprint'] }); }
    case 'long': {
      const km = o.km || 8;
      const ff = o.fastFinishKm && km - o.fastFinishKm >= 4 ? o.fastFinishKm : 0;
      const steps = ff ? [{ z: 'long', km: round(km - ff, 1) }, { z: o.racePace ? 'race' : 'marathon', km: ff }] : [{ z: 'long', km }];
      return mk('long', `Long run ${round(km, 1)} km${ff ? ' with a fast finish' : ''}`, steps, { distKm: km, subtitle: o.rw || (ff ? stepsText(steps) : 'Easy, conversational'),
        notes: [o.rw ? 'Walk breaks are planned: take them from the start' : null, km >= 14 ? 'Bring water and 30–60 g carbs per hour' : null, ff ? 'Only speed up if the first part felt easy; otherwise keep it all easy' : 'Finish feeling like you could do 2 km more'].filter(Boolean) });
    }
    case 'tempo': {
      const reps = o.reps || (peak ? 3 : 2), mins = o.min || (peak ? 8 : 6);
      return mk('quality', `Tempo: ${reps} × ${mins} min`, [{ z: 'easy', min: 10, label: 'Warm up' }, { z: 'threshold', min: mins, reps, rest: { min: 2, z: 'jog' } }, { z: 'easy', min: 10, label: 'Cool down' }],
        { notes: ['The only hard run of the week: keep the others easy', 'Comfortably hard: you could say a short sentence, not chat'] });
    }
    case 'intervals': {
      const reps = o.reps || (peak ? 5 : 4), mins = o.min || 3;
      return mk('quality', `Intervals: ${reps} × ${mins} min`, [{ z: 'easy', min: 15, label: 'Warm up', }, { z: 'interval', min: mins, reps, rest: { min: Math.max(2, mins - 1), z: 'jog' } }, { z: 'easy', min: 10, label: 'Cool down' }],
        { notes: ['Hard but controlled: the last rep should match the first', 'Stop the session if form falls apart or anything hurts'] });
    }
    case 'hills': {
      const reps = o.reps || (peak ? 8 : 6);
      return mk('quality', `Hill repeats: ${reps} × 45 s`, [{ z: 'easy', min: 15, label: 'Warm up' }, { z: 'hill', sec: 45, reps, rest: { min: 1.5, z: 'walk' } }, { z: 'easy', min: 10, label: 'Cool down' }],
        { notes: ['A steady 4–8% hill or treadmill incline; walk or jog back down', 'Builds leg strength with less pounding than flat speed work'] });
    }
    case 'fartlek': {
      const reps = o.reps || 6;
      return mk('quality', `Fartlek: ${reps} × 1 min`, [{ z: 'easy', min: 10, label: 'Warm up' }, { z: 'steady', min: 1, reps, rest: { min: 1, z: 'easy' } }, { z: 'easy', min: 8, label: 'Cool down' }],
        { notes: ['Playful speed: pick up the pace for a minute, then ease off. No watch-staring needed'] });
    }
    case 'progression': {
      const min = o.min || 40;
      return mk('quality', `Progression run ${min} min`, [{ z: 'easy', min: min - 12 }, { z: 'steady', min: 8 }, { z: 'threshold', min: 4 }], { notes: ['Start easy and finish strong; the last minutes are the only hard part'] });
    }
    case 'race-pace': {
      const [reps, km, jog] = RACE_REPS(o.raceKm || 21.1);
      return mk('quality', `Race pace: ${reps} × ${km} km`, [{ z: 'easy', min: 15, label: 'Warm up' }, { z: o.racePace ? 'race' : 'threshold', km, reps: o.reps || reps, rest: { min: jog, z: 'jog' } }, { z: 'easy', min: 10, label: 'Cool down' }],
        { notes: ['Practise the pace, your race shoes and your race-morning breakfast'] });
    }
    default: { // easy
      const min = o.min || 30;
      return mk('easy', `Easy run ${Math.round(min)} min`, [{ z: 'easy', min }], { subtitle: 'Conversational pace', notes: o.returning ? ['Run-walk is fine: run 5 / walk 1'] : [] });
    }
  }
}

// The week's quality session: rotates by phase and race distance. Returning runners (run-walk)
// get only tempo and fartlek; cutback weeks get a light fartlek.
export function qualityKind({ wi = 0, phase = 'Build', raceKm = null, returning = false, cutback = false }) {
  if (cutback) return 'fartlek';
  if (returning) return phase === 'Peak' || wi % 2 === 0 ? 'tempo' : 'fartlek';
  const rot = !raceKm ? ['fartlek', 'tempo', 'hills']
    : raceKm <= 10 ? (phase === 'Peak' ? ['intervals', 'race-pace'] : ['intervals', 'tempo', 'hills'])
    : raceKm <= 21.1 ? (phase === 'Peak' ? ['race-pace', 'tempo'] : ['hills', 'tempo', 'intervals', 'tempo'])
    : (phase === 'Peak' ? ['race-pace', 'tempo'] : ['tempo', 'progression']);
  return rot[wi % rot.length];
}

// ---------- strength ----------
export function pickExercise(options, { avoid, equipment, emphasis }) {
  const has = (e) => e.equip.every((q) => q === 'none' || q === 'wall' || q === 'mat' || equipment.includes(q) || (q === 'anchor'));
  const allowed = options.map((id) => EX_BY_ID[id]).filter((e) => e && !e.tags.some((t) => avoid.has(t)) && has(e));
  if (!allowed.length) return null;
  const emph = allowed.find((e) => emphasis.has(e.id));
  return emph || allowed[0];
}

// deload: a cutback week, one set fewer (Bell 2023: deloads every 4–8 weeks are common practice).
export function buildStrength(templateId, ctx, phase, { deload = false } = {}) {
  const tpl = SESSION_TEMPLATES[templateId];
  const { avoid, caution } = ctx.restrictions;
  const exercises = [];
  const used = new Set();
  const maxEx = ctx.sessionMin ? (ctx.sessionMin <= 30 ? 5 : ctx.sessionMin <= 45 ? 7 : 9) : 9;
  for (const slot of tpl.slots) {
    if (exercises.length >= maxEx) break;
    const ex = pickExercise(slot.filter((id) => !used.has(id)), { avoid, equipment: ctx.equipment, emphasis: ctx.restrictions.emphasis || new Set() });
    if (!ex) continue;
    used.add(ex.id);
    const d = { ...ex.dose };
    if (phase === 'Taper' || phase === 'Race' || deload) { d.sets = Math.max(1, (d.sets || 2) - 1); }
    if (phase === 'Peak' && d.reps && /^\d+-\d+$/.test(d.reps)) d.reps = d.reps.split('-').map((n) => Math.max(5, Number(n) - 2)).join('-');
    const flags = ex.tags.filter((t) => caution.has(t)).map((t) => `Careful: ${TAG_LABELS[t] || t}`);
    exercises.push({ exId: ex.id, name: ex.name, sets: d.sets, reps: d.reps, sec: d.sec, min: d.min, notes: flags });
  }
  const warmup = (tpl.warmup || []).map((id) => EX_BY_ID[id]).filter((e) => e && !e.tags.some((t) => avoid.has(t))).map((e) => e.name);
  return { title: tpl.title, exercises, warmup };
}
export const STRENGTH_FOCUS = { lower: 'strength-lower', upper: 'strength-upper', full: 'strength-full', mobility: 'mobility', core: 'swim-dryland', prevention: 'sport-general' };

export function strengthSession(focus, ctx, phase, opts = {}) {
  const tplId = STRENGTH_FOCUS[focus] || (SESSION_TEMPLATES[focus] ? focus : 'strength-full');
  const s = buildStrength(tplId, ctx, phase, opts);
  const mobility = tplId === 'mobility';
  // About 5 minutes per exercise with rests, plus the warm-up; shorter in lighter weeks.
  const min = mobility ? 10 : Math.round(clamp((5 + s.exercises.length * 5) * (phase === 'Taper' || phase === 'Race' || opts.deload ? 0.75 : 1), 15, ctx.sessionMin || 60) / 5) * 5;
  return { type: mobility ? 'mobility' : 'strength', title: s.title, subtitle: mobility ? 'Hip flexors, pelvic control, ankles' : `${s.exercises.length} exercises · ~${min} min`, warmup: s.warmup, exercises: s.exercises,
    targets: { durationMin: min }, notes: mobility ? [] : [phase === 'Base' || opts.deload ? 'Leave 2–3 reps in the tank (RIR 2–3)' : 'Leave 1–2 reps in the tank (RIR 1–2)', opts.deload ? 'Lighter week: one set fewer on purpose' : 'When you hit the top of the rep range on every set, go up one dumbbell size'] };
}

// ---------- cardio and cross-training ----------
// kindId: a WORKOUTS id (pool-run, bike, swim, elliptical…). z: the main effort zone.
export function crossSession(kindId, { min = 30, z = 'easy', reps = null, why = '' } = {}) {
  const k = WORKOUT_BY_ID[kindId];
  if (!k) throw new Error(`Unknown activity ${kindId}`);
  const m = Math.round(min);
  let steps;
  if (['threshold', 'interval', 'hill'].includes(z) && m >= 25) {
    const hard = z === 'threshold' ? { min: 6, rest: 2 } : { min: 3, rest: 2 };
    const n = reps || clamp(Math.floor((m - 15) / (hard.min + hard.rest)), 2, 6);
    steps = [{ z: 'easy', min: 8, label: 'Warm up' }, { z: z === 'hill' ? 'interval' : z, min: hard.min, reps: n, rest: { min: hard.rest, z: 'easy' } }, { z: 'easy', min: Math.max(5, m - 8 - n * hard.min - (n - 1) * hard.rest), label: 'Cool down' }];
  } else steps = m >= 25 ? [{ z: 'easy', min: 5, label: 'Warm up' }, { z, min: m - 10 }, { z: 'easy', min: 5, label: 'Cool down' }] : [{ z, min: m }];
  const main = steps.reduce((a, s) => ((ZONES[s.z]?.level ?? 0) > (ZONES[a.z]?.level ?? 0) ? s : a), steps[0]);
  const lab = ZONES[main.z]?.label || 'easy', effort = lab[0].toUpperCase() + lab.slice(1);
  return { type: 'cross', activity: k.id, title: `${k.label} ${m} min${steps.length > 2 && main.reps ? `: ${main.reps} × ${main.min} min` : ''}`, subtitle: `${effort}${['easy', 'long'].includes(main.z) ? ', conversational' : ''}${k.how ? `. ${k.how}` : steps.length > 1 ? `. ${stepsText(steps)}` : ''}`, steps,
    targets: { durationMin: Math.round(stepsMinutes(steps)), rpe: ZONES[main.z].rpe }, notes: [why].filter(Boolean) };
}

// A planned run turned into the best substitute at hand: same effort, time scaled by how much
// running fitness the activity keeps. o: { avoid, equipment, maxImpact, why }. Returns null if
// nothing fits.
export function runToCross(s, { avoid = new Set(), equipment = [], maxImpact = 1, why = '', prefer = null, outdoors = true } = {}) {
  const opts = substitutes({ avoid, equipment, maxImpact, outdoors, easy: s.subtype !== 'quality' }).filter((x) => x.ok);
  const pick = (prefer && opts.find((x) => x.kind.id === prefer)) || opts[0];
  if (!pick) return null;
  const runMin = s.targets?.durationMin || (s.targets?.distKm ? s.targets.distKm * 6.5 : 30);
  const z = s.subtype === 'quality' ? 'threshold' : s.subtype === 'long' ? 'long' : 'easy';
  const min = clamp(Math.round((runMin * pick.kind.eq) / 5) * 5, 20, s.subtype === 'long' ? 90 : 60);
  const out = crossSession(pick.kind.id, { min, z, why });
  const others = opts.filter((x) => x !== pick).slice(0, 3).map((x) => x.kind.label.toLowerCase());
  if (others.length) out.notes.push(`Or: ${others.join(', ')}`);
  return { ...out, alternatives: opts.map((x) => x.kind.id) };
}

// ---------- one spec, any session (the AI coach's "replace" and "add") ----------
// spec: { kind, activity, distKm, durationMin, reps }. kind: a RUN_KINDS value, 'strength-lower' |
// 'strength-upper' | 'strength-full' | 'mobility' | 'cross' | 'rest'. ctx: { paces, racePace, raceKm,
// restrictions, equipment, sessionMin, phase, returning }. Throws when a guardrail rules it out,
// with what would work instead.
export function buildSession(spec, ctx) {
  const avoid = ctx.restrictions?.avoid || new Set();
  const kind = spec.kind || 'easy';
  if (RUN_KINDS.includes(kind)) {
    if (avoid.has('running')) throw new Error(`Running is blocked by a health guardrail on this date. Try a substitute: ${substitutes({ avoid, equipment: ctx.equipment, maxImpact: 1 }).filter((x) => x.ok).map((x) => x.kind.id).join(', ') || 'walking'}.`);
    if (QUALITY.has(kind) && avoid.has('sprint') && kind !== 'fartlek') throw new Error('Hard running efforts are blocked by a guardrail on this date: use an easy run or fartlek.');
    return runWorkout(kind, { min: spec.durationMin || null, km: spec.distKm || null, reps: spec.reps || null, phase: ctx.phase, paces: ctx.paces, racePace: ctx.racePace, raceKm: ctx.raceKm, returning: ctx.returning });
  }
  if (kind === 'cross') {
    const k = WORKOUT_BY_ID[spec.activity];
    if (!k) throw new Error(`Unknown activity "${spec.activity}". Use one of: ${Object.keys(WORKOUT_BY_ID).filter((x) => !x.startsWith('sport-')).join(', ')}`);
    const blocked = k.tags.filter((t) => avoid.has(t));
    if (blocked.length) throw new Error(`${k.label} is blocked by a health guardrail (${blocked.map((t) => TAG_LABELS[t] || t).join(', ')}). Options that fit: ${substitutes({ avoid, equipment: ctx.equipment, maxImpact: 2 }).filter((x) => x.ok).slice(0, 4).map((x) => x.kind.id).join(', ')}.`);
    const out = crossSession(k.id, { min: spec.durationMin || 40, z: spec.effort || 'easy', reps: spec.reps || null });
    if (k.needs.length && !k.needs.some((n) => (ctx.equipment || []).includes(n))) out.notes.push(`Needs ${k.needs.join(' or ')} access`);
    if (spec.distKm && k.dist) out.targets.distKm = spec.distKm;
    return out;
  }
  if (kind === 'rest') return { type: 'rest', title: 'Rest day', subtitle: 'Walking and gentle mobility only', targets: { durationMin: 20 }, exercises: [], steps: undefined };
  const focus = kind.replace(/^strength-/, '');
  return strengthSession(focus, ctx, ctx.phase);
}
