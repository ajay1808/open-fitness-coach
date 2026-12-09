// Training flows: session cards, session detail, workout logging, skip/move, life events, check-ins.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, fmtDate, relDay, parseDuration, fmtDuration, range } from '../lib/dates.js';
import { EX_BY_ID } from '../data/exercises.js';
import { TAG_LABELS } from '../data/guardrails.js';
import { medicationNotes } from '../data/medications.js';
import { EVENT_TYPES } from '../engine/events.js';
import { fmtPace } from '../engine/paces.js';
import { suggestLoad } from '../engine/progression.js';
import { html, raw, icon, sheet, toast, seg, bindSegs, segVal, round, U, $, $$, formData, confirmSheet } from '../ui.js';
import { briefSlot } from './weather.js';
import { regionOf } from '../data/stores.js';
import { mgdl, fromMgdl } from '../data/checkins.js';
import { mainActivity, ACTIVITY_BY_ID, activityFor, WORKOUTS, WORKOUT_BY_ID, WORKOUT_GROUPS, activeKcal, substitutes } from '../data/activities.js';
import { ZONES, stepText, runToCross } from '../engine/sessions.js';
import { hoursBetween } from '../engine/recovery.js';
import { shoeField } from './gear.js';

const TYPE_LABEL = { run: 'Run', race: 'Race day', strength: 'Strength', sport: 'Sport', mobility: 'Mobility', event: 'Life event', rest: 'Recovery', cross: 'Cross-training' };
const TYPE_ICON = { run: 'activity', race: 'trophy', strength: 'train', sport: 'ball', mobility: 'heart', event: 'calendar', rest: 'heart', cross: 'activity' };
const RUN_KIND_LABEL = { tempo: 'Tempo', intervals: 'Intervals', hills: 'Hills', fartlek: 'Fartlek', progression: 'Progression', 'race-pace': 'Race pace', long: 'Long run', strides: 'Strides', recovery: 'Recovery', shakeout: 'Shakeout' };

export const dose = (e) => (e.reps ? `${e.sets || 1} × ${e.reps}` : e.sec ? `${e.sets || 1} × ${e.sec} s` : e.min ? `${e.min} min` : '');
const paceText = (p) => (p ? `${fmtPace(p[0], U.units())}–${fmtPace(p[1], U.units()).replace(/\/(km|mi)$/, '')}` : null);

export const restrictionsFor = (date) => app.restrictions(date);

// ---- structured steps: a bar showing the workout's shape, and the steps in words ----
const stepMin = (x) => (x.min || 0) + (x.sec || 0) / 60 + (x.km || 0) * 6.5 + (x.m ? x.m / 40 : 0);
function workoutBar(steps) {
  const segs = [];
  for (const st of steps) for (let i = 0; i < (st.reps || 1); i++) { segs.push([st.z, stepMin(st)]); if (st.rest && i < (st.reps || 1) - 1) segs.push([st.rest.z, stepMin(st.rest)]); }
  return html`<div class="wbar" aria-hidden="true">${segs.map(([z, m]) => html`<i class="z-${ZONES[z]?.level ?? 1}" style="flex:${Math.max(0.4, m)}"></i>`)}</div>`;
}
function stepRows(steps, paces) {
  return html`<ol class="wsteps">${steps.map((st) => { const pz = paces?.[ZONES[st.z]?.pace]; return html`<li><i class="zdot z-${ZONES[st.z]?.level ?? 1}"></i><span class="grow">${stepText({ ...st, ...(st.km ? { km: st.km } : {}) }).replace(/(\d+(?:\.\d+)?) km/g, (m, n) => U.d(Number(n), 1))}</span>${pz ? html`<span class="small muted num">${paceText(pz)}</span>` : ''}</li>`; })}</ol>`;
}

const kindOf = (s) => (s.activity ? WORKOUT_BY_ID[s.activity] : null);
function doneLine(s) {
  const w = s.workoutId ? store.get(s.workoutId) : null;
  if (!w) return '';
  const bits = [w.run?.distKm ? U.d(w.run.distKm, 2) : w.distKm ? U.d(w.distKm, 2) : null, w.run?.timeSec ? fmtDuration(w.run.timeSec) : w.durationMin ? `${w.durationMin} min` : null, w.rpe ? `RPE ${w.rpe}` : null].filter(Boolean);
  return html`<div class="done-line">${icon('check', 16)}<span class="grow">Logged${w.date !== s.date ? ` ${relDay(w.date)}` : ''}${bits.length ? `: ${bits.join(' · ')}` : ''}${w.title && w.title !== s.title ? html` <span class="muted">(${w.title})</span>` : ''}</span></div>`;
}

export function sessionCard(s, { compact = false, showDate = false, weather = true } = {}) {
  if (s.status === 'moved') {
    return html`<div class="moved-line" data-session="${s.id}">${icon('swap', 16)}<span class="grow"><b>${s.title}</b> moved to ${s.movedTo ? relDay(s.movedTo) : 'another day'}</span><button class="btn ghost sm" data-act="restore-session" data-id="${s.id}" type="button">Put back</button></div>`;
  }
  const t = s.targets || {};
  const chips = [
    t.distKm ? U.d(t.distKm) : null,
    t.durationMin ? `${Math.round(t.durationMin)} min` : null,
    t.pace ? paceText(t.pace) : null,
    t.rpe ? `RPE ${t.rpe}` : null,
  ].filter(Boolean);
  const k = kindOf(s);
  const label = s.type === 'cross' && k ? k.label : s.type === 'run' && RUN_KIND_LABEL[s.runKind] ? `Run · ${RUN_KIND_LABEL[s.runKind]}` : TYPE_LABEL[s.type] || s.type;
  const status = s.status === 'done' ? html`<span class="pill good">${icon('check', 14)} Done</span>` : s.status === 'skipped' ? html`<span class="pill">Skipped</span>` : '';
  const outdoor = (['run', 'race'].includes(s.type) || (s.type === 'cross' && ['bike', 'walk', 'hike'].includes(s.activity)) || (s.type === 'sport' && (s.sport ? ACTIVITY_BY_ID[s.sport]?.outdoor !== false : true))) && s.status !== 'done';
  const edited = s.source === 'coach' || s.source === 'user';
  const steps = s.steps?.length > 1 || s.steps?.[0]?.reps > 1 ? s.steps : null;
  return html`<article class="bib ${s.type} ${s.status || ''}" data-session="${s.id}">
    <div class="band"></div><div class="holes" aria-hidden="true"><i></i><i></i></div>
    <div class="inner">
      <div class="row wrap small muted" style="gap:6px;margin-bottom:4px;padding-right:40px">${icon(k?.icon || TYPE_ICON[s.type] || 'activity', 16)}<b>${label}</b>${s.adapted ? html`<span class="pill warning" title="Changed after your check-in">Adjusted</span>` : ''}${showDate ? html` · ${relDay(s.date)}` : ''}${s.phase ? html` · ${s.phase}` : ''}${edited ? html` · <span class="pill teal">${s.source === 'coach' ? 'coach edit' : 'moved'}</span>` : ''} ${status}</div>
      <div class="title">${s.title}</div>
      ${s.subtitle && !(steps && !compact) ? html`<div class="muted" style="margin-top:2px">${s.subtitle}</div>` : ''}
      ${chips.length ? html`<div class="chips" style="margin-top:10px">${chips.map((c) => html`<span class="pill ember num" style="font-size:14px">${c}</span>`)}</div>` : ''}
      ${steps ? html`${workoutBar(steps)}${compact ? '' : stepRows(steps, app.paces())}` : ''}
      ${!compact && s.exercises?.length ? html`<div class="ex-list">${s.exercises.map((e) => html`<div class="ex"><div><div style="font-weight:600">${e.name}</div>${(e.notes || []).length ? html`<div class="small" style="color:var(--warn)">${e.notes.join(' · ')}</div>` : ''}</div><span class="dose">${dose(e)}</span></div>`)}</div>` : ''}
      ${!compact && (s.notes || []).length ? html`<ul class="small muted" style="margin:10px 0 0;padding-left:18px">${s.notes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
      ${!compact && weather && outdoor ? briefSlot(s) : ''}
      ${s.status === 'done' ? html`${doneLine(s)}<div class="row wrap" style="margin-top:10px">
        <button class="btn sm" data-act="edit-done-session" data-id="${s.id}" type="button">${icon('edit', 15)} Edit</button>
        <button class="btn ghost sm" data-act="undo-done-session" data-id="${s.id}" type="button">${icon('undo', 15)} Not done</button></div>`
      : s.type === 'event' ? '' : html`<div class="row wrap" style="margin-top:12px">
        <button class="btn primary sm" data-act="log-session" data-id="${s.id}" type="button">${icon('check', 16)} Log it</button>
        ${s.type === 'race' && s.raceId ? html`<a class="btn sm teal" href="#/races?plan=${s.raceId}">${icon('flag', 16)} Race plan</a>` : html`<button class="btn sm" data-act="open-session" data-id="${s.id}" type="button">Details</button>`}
        ${s.status === 'skipped' ? html`<button class="btn ghost sm" data-act="restore-session" data-id="${s.id}" type="button">${icon('undo', 15)} Put back</button>` : html`<button class="btn ghost sm" data-act="skip-session" data-id="${s.id}" type="button">Change</button>`}</div>`}
    </div></article>`;
}

// Run an action so it can be undone from the toast.
export async function withUndo(fn, message) {
  const { result, undo } = await store.undoable(fn);
  const text = typeof message === 'function' ? message(result) : message;
  toast(text, undo ? { action: 'Undo', ms: 7000, onAction: async () => { await undo(); toast('Undone'); } } : {});
  return result;
}

// Delegated handler for session buttons; returns true if it handled the click.
export function handleSessionClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !b.dataset.act.endsWith('-session')) return false;
  const s = store.get(b.dataset.id);
  if (!s) return true;
  const act = b.dataset.act;
  if (act === 'log-session') logWorkoutSheet({ date: s.date, session: s });
  if (act === 'open-session') sessionSheet(s);
  if (act === 'skip-session') skipSheet(s);
  if (act === 'restore-session') withUndo(() => app.restoreSession(s), 'Put back as planned');
  if (act === 'edit-done-session') { const w = s.workoutId && store.get(s.workoutId); if (w) logWorkoutSheet({ workout: w }); else withUndo(() => store.put({ ...s, status: 'planned', workoutId: null }), 'Marked not done'); }
  if (act === 'undo-done-session') {
    const w = s.workoutId && store.get(s.workoutId);
    withUndo(async () => { if (w) await app.deleteWorkout(w); else await app.unlinkWorkout({ id: null, planId: s.id }); }, w ? `Removed the log for ${s.title}` : 'Marked not done');
  }
  return true;
}

export function sessionSheet(s) {
  const r = restrictionsFor(s.date);
  const meds = medicationNotes(app.profile()?.medications || [], s.date).filter((m) => m.training.length);
  const prefs = { ...app.prefs(), ...(app.profile()?.equipmentPrefs || {}), units: U.units() };
  const ex = (s.exercises || []).map((e) => ({ e, X: EX_BY_ID[e.exId], load: suggestLoad(e.exId, app.workouts(), prefs) }));
  const k = kindOf(s);
  sheet({ title: s.title, body: html`
    <p class="muted">${fmtDate(s.date, 'long')}${s.phase ? ` · ${s.phase} phase, week ${s.week}` : ''}</p>
    ${s.subtitle ? html`<p>${s.subtitle}</p>` : ''}
    ${s.steps?.length ? html`<div class="card flat">${workoutBar(s.steps)}${stepRows(s.steps, app.paces())}</div>` : ''}
    ${k?.how && s.subtitle !== k.how ? html`<p class="small muted">${k.how}</p>` : ''}
    ${s.warmup?.length ? html`<div class="card flat"><b>Warm-up</b><div class="small">${s.warmup.join(' · ')}</div></div>` : ''}
    ${ex.length ? html`<div class="stack" style="margin-top:10px">${ex.map(({ e, X, load }) => html`
      <details class="card"><summary class="row" style="cursor:pointer;list-style:none"><div class="grow"><b>${e.name}</b>${load ? html`<div class="small muted">${load.text}</div>` : ''}</div><span class="dose num">${dose(e)}</span></summary>
        ${X?.cues?.length ? html`<ul class="small" style="padding-left:18px;margin:8px 0">${X.cues.map((c) => html`<li>${c}</li>`)}</ul>` : ''}
        ${X?.why ? html`<p class="small muted">Why: ${X.why}</p>` : ''}
        ${(e.notes || []).length ? html`<p class="small" style="color:var(--warn)">${e.notes.join(' · ')}</p>` : ''}
        ${X?.next && EX_BY_ID[X.next] ? html`<p class="small muted">Next progression: ${EX_BY_ID[X.next].name}</p>` : ''}
      </details>`)}</div>` : ''}
    ${(s.notes || []).length ? html`<h3 style="margin-top:14px">Coach notes</h3><ul class="small" style="padding-left:18px">${s.notes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
    ${r.avoid.size ? html`<div class="msg warning" style="margin-top:10px">${icon('lock', 18)}<div><b>Blocked today by your guardrails:</b> ${[...r.avoid].map((t) => TAG_LABELS[t] || t).join(', ')}</div></div>` : ''}
    ${r.notes.length ? html`<div class="msg info" style="margin-top:8px">${icon('heart', 18)}<div>${r.notes.join(' · ')}</div></div>` : ''}
    ${meds.map((m) => html`<div class="msg ${m.severity === 'high' ? 'warning' : 'nudge'}" style="margin-top:8px">${icon('alert', 18)}<div><b>${m.med.name}:</b> ${m.training.join(' · ')}</div></div>`)}`,
  footer: s.status === 'done' ? null : html`<button class="btn ghost" data-act="skip" type="button">Change</button><button class="btn primary" data-act="log" type="button">${icon('check', 18)} Log it</button>`,
  onMount: (el, api) => { el.onclick = (e) => { const b = e.target.closest('[data-act]'); if (!b) return; api.close(); if (b.dataset.act === 'log') logWorkoutSheet({ date: s.date, session: s }); if (b.dataset.act === 'skip') skipSheet(s); }; } });
}

// ---------- workout logging (and editing a logged one) ----------
const QUICK = ['run', 'strength', 'walk', 'bike', 'swim', 'mobility'];
const RPE_TEXT = ['', 'Very easy', 'Easy', 'Easy', 'Steady', 'Steady', 'Comfortably hard', 'Hard', 'Very hard', 'Near max', 'Max'];
const kindIdFor = (x = {}) => (x.activity && WORKOUT_BY_ID[x.activity] ? x.activity : x.type === 'sport' && x.sport && WORKOUT_BY_ID[`sport-${x.sport}`] ? `sport-${x.sport}` : x.type === 'race' ? 'run' : x.type === 'rest' ? 'mobility' : x.type === 'cross' ? 'elliptical' : WORKOUT_BY_ID[x.type] ? x.type : null);
const swimUnit = () => (U.imperial() ? 'yd' : 'm');

export function logWorkoutSheet({ date = today(), session = null, type = null, title = null, sport = null, workout = null } = {}) {
  const w0 = workout;
  const mySport = (app.profile()?.sports || []).find((x) => x.active !== false);
  const sportKind = mySport ? `sport-${activityFor(mySport.name, mySport.activityId).id}` : null;
  let kindId = kindIdFor(w0 || session || {}) || (sport && WORKOUT_BY_ID[`sport-${sport}`] ? `sport-${sport}` : null) || (type && kindIdFor({ type })) || (mainActivity(app.profile() || {}).view === 'run' ? 'run' : sportKind || 'strength');
  // A session from a later day is logged as done today (it moves here); past sessions keep their day.
  let day = w0?.date || (date > today() ? today() : date);
  const prefs = { ...app.prefs(), ...(app.profile()?.equipmentPrefs || {}), units: U.units() };
  const exercises = session?.exercises || [];
  const kg = app.weightNow();
  const K = () => WORKOUT_BY_ID[kindId] || WORKOUT_BY_ID.run;
  const strengthRows = () => exercises.map((e, i) => {
    const X = EX_BY_ID[e.exId];
    const loaded = X && X.equip.some((q) => ['db', 'kb', 'barbell', 'cable'].includes(q));
    const timed = !!e.sec && !e.reps;
    const sug = suggestLoad(e.exId, app.workouts(), prefs);
    const top = String(e.reps || '').match(/(\d+)(?!.*\d)/)?.[1] || '';
    return html`<div class="card flat" data-ex="${i}"><div class="row"><b class="grow">${e.name}</b><span class="small muted">${dose(e)}</span></div>
      ${sug ? html`<div class="small muted">${sug.text}</div>` : ''}
      <div class="stack" style="margin-top:6px;gap:6px">${Array.from({ length: e.sets || (e.min ? 1 : 3) }, (_, k) => html`<div class="row" style="gap:6px"><span class="small muted" style="width:44px">Set ${k + 1}</span>
        ${timed ? html`<input data-f="sec" type="number" inputmode="numeric" placeholder="sec" value="${e.sec || ''}">` : e.min && !e.reps ? html`<input data-f="min" type="number" inputmode="numeric" placeholder="min" value="${e.min}">` : html`<input data-f="reps" type="number" inputmode="numeric" placeholder="reps" value="${top}">`}
        ${loaded ? html`<input data-f="kg" type="number" step="0.5" inputmode="decimal" placeholder="${U.wUnit()}" value="${sug?.nextKg ? U.wOut(sug.nextKg) : ''}">` : ''}</div>`)}</div></div>`;
  });
  const v = (x) => (x == null ? '' : x);
  const body = () => {
    const k = K();
    const dist = k.dist;
    const distVal = w0 ? (w0.run?.distKm ?? w0.distKm) : session?.targets?.distKm;
    const time = w0?.run?.timeSec ? fmtDuration(w0.run.timeSec) : w0?.durationMin && dist ? fmtDuration(w0.durationMin * 60) : '';
    const rpe = w0?.rpe || (session?.subtype === 'quality' ? 7 : 4);
    const quick = [...QUICK, ...(sportKind && !QUICK.includes(sportKind) ? [sportKind] : [])];
    return html`<form id="wf" class="stack">
    ${session ? html`<div class="small muted">Planned: <b>${session.title}</b>${session.date !== day ? html` · ${relDay(session.date)}. Logging it ${relDay(day).toLowerCase()} moves it here${session.date > today() ? ' and swaps it with what was planned' : ''}.` : ''}</div>` : ''}
    <div class="kind-chips" role="radiogroup" aria-label="What you did">${quick.map((id) => { const x = WORKOUT_BY_ID[id]; return html`<button type="button" role="radio" aria-checked="${id === kindId}" class="kchip ${id === kindId ? 'on' : ''}" data-kind="${id}">${icon(x.icon, 18)}<span>${x.label.replace(/ \(.*\)$/, '')}</span></button>`; })}</div>
    <label class="field">Or pick another<select name="kind">${['', ...WORKOUT_GROUPS].map((g) => (g ? html`<optgroup label="${g}">${WORKOUTS.filter((x) => x.group === g).map((x) => html`<option value="${x.id}" ${x.id === kindId ? 'selected' : ''}>${x.label}</option>`)}</optgroup>` : html`<option value="">${quick.includes(kindId) ? 'More activities…' : ''}</option>`))}</select></label>
    <label class="field">Date<input type="date" name="date" value="${day}" max="${today()}"></label>
    ${dist ? html`
      <div class="grid2 bottom"><label class="field">Distance (${dist === 'm' ? swimUnit() : U.dUnit()})<input name="dist" type="number" step="${dist === 'm' ? 25 : 0.01}" inputmode="decimal" value="${distVal ? (dist === 'm' ? Math.round((distVal * 1000) / (U.imperial() ? 0.9144 : 1)) : U.dOut(distVal)) : ''}"></label>
      <label class="field">Time<input name="time" inputmode="numeric" placeholder="h:mm:ss or 32:30" value="${time}"></label></div>
      ${k.id === 'run' ? shoeField() : ''}
      ${['run', 'walk', 'hike', 'bike'].includes(k.id) ? html`<label class="btn sm" style="justify-self:start">${icon('upload', 16)} Fill from a file (FIT, GPX, TCX)<input type="file" accept=".fit,.gpx,.tcx,.gz,application/gpx+xml,application/octet-stream" id="gpx" hidden></label>` : ''}` : ''}
    ${k.type === 'strength' && exercises.length ? html`<div class="stack">${strengthRows()}</div>` : ''}
    ${!dist ? html`<label class="field">Duration (min)<input name="durationMin" data-t="num" type="number" inputmode="numeric" value="${v(w0?.durationMin ?? session?.targets?.durationMin)}"></label>` : ''}
    <label class="field"><span>Effort: <span id="rpe-l">${RPE_TEXT[rpe]}</span> <span class="muted">(RPE <span id="rpe-n">${rpe}</span>/10)</span></span><input name="rpe" data-t="num" type="range" min="1" max="10" value="${rpe}"></label>
    <div class="small muted" id="kcal-est" aria-live="polite"></div>
    <label class="field">How did it feel? Any pain?<textarea name="notes" rows="2" data-grow placeholder="e.g. knees fine, calves tight last 2 km">${v(w0?.notes)}</textarea></label>
  </form>`;
  };
  const footer = () => html`${w0 ? html`<button class="btn ghost danger" data-act="del" type="button">${icon('trash', 16)} Delete</button>` : ''}<button class="btn primary ${w0 ? '' : 'block'}" data-act="save" type="button">${icon('check', 18)} ${w0 ? 'Save changes' : 'Save workout'}</button>`;
  const s = sheet({ title: w0 ? 'Edit workout' : 'Log workout', body: body(), footer: footer(),
    onMount: (el, api) => {
      const minutes = () => { const f = $('#wf', el); const t = f.time ? parseDuration(f.time.value) : null; return t ? t / 60 : Number(f.durationMin?.value) || null; };
      const est = () => { const n = activeKcal(K(), { min: minutes(), kg, rpe: Number($('[name=rpe]', el)?.value) }); const o = $('#kcal-est', el); if (o) o.textContent = n ? `About ${n} kcal burned on top of resting (estimate from the activity, time and effort${kg ? '' : '; add your weight for a better one'}).` : ''; };
      const redraw = () => { day = $('[name=date]', el).value || day; api.redraw(body(), footer()); wire(); };
      const wire = () => {
        est();
        autoGrow(el);
        const gpx = $('#gpx', el);
        if (gpx) gpx.onchange = async () => {
          const f = gpx.files[0]; if (!f) return;
          const { readFiles } = await import('./devices.js');
          const r = await readFiles([f], { since: '1970-01-01' });
          const g = r.workouts[0];
          if (!g?.run) { toast(r.errors[0] || 'No distance or time found in that file'); return; }
          if (g.run.distKm) $('[name=dist]', el).value = U.dOut(round(g.run.distKm, 2));
          if (g.run.timeSec) $('[name=time]', el).value = fmtDuration(g.run.timeSec);
          $('[name=date]', el).value = g.date;
          el._imported = g;
          est();
          toast(`${U.d(g.run.distKm || 0, 2)}${g.run.timeSec ? ` in ${fmtDuration(g.run.timeSec)}` : ''}${g.hr?.avg ? ` · avg HR ${g.hr.avg}` : ''}`);
        };
      };
      wire();
      el.onchange = (e) => { if (e.target.name === 'kind' && e.target.value) { kindId = e.target.value; redraw(); } };
      el.oninput = (e) => {
        if (e.target.name === 'rpe') { $('#rpe-l', el).textContent = RPE_TEXT[e.target.value]; const n = $('#rpe-n', el); if (n) n.textContent = e.target.value; }
        if (['rpe', 'time', 'durationMin', 'dist'].includes(e.target.name)) est();
      };
      el.onclick = async (e) => {
        const kc = e.target.closest('[data-kind]');
        if (kc) { kindId = kc.dataset.kind; redraw(); return; }
        if (e.target.closest('[data-act=del]')) { api.close(); await withUndo(() => app.deleteWorkout(w0), `Deleted ${w0.title}`); return; }
        if (!e.target.closest('[data-act=save]')) return;
        const d = formData($('#wf', el));
        const k = K();
        if (d.date > today()) { toast('That date is in the future: log it on the day you did it'); return; }
        const rec = { date: d.date || day, type: k.type, title: (session && kindIdFor(session) === kindId ? session.title : null) || (w0 && kindIdFor(w0) === kindId ? w0.title : null) || title || k.label, rpe: d.rpe, notes: d.notes,
          activity: ['cross', 'walk', 'mobility'].includes(k.type) || k.id === 'hike' ? k.id : undefined, sport: k.sport && k.type === 'sport' ? k.sport : session?.sport || undefined };
        if (k.dist) {
          const distKm = d.dist === '' || d.dist == null ? null : k.dist === 'm' ? (Number(d.dist) * (U.imperial() ? 0.9144 : 1)) / 1000 : U.dIn(d.dist);
          const timeSec = parseDuration(d.time);
          if (!distKm && !timeSec) { toast('Add a distance or a time'); return; }
          rec.durationMin = timeSec ? round(timeSec / 60) : null;
          if (k.type === 'run' || k.type === 'walk') rec.run = { distKm: distKm ? round(distKm, 2) : null, timeSec: timeSec || null };
          else { rec.distKm = distKm ? round(distKm, 3) : null; rec.run = undefined; }
          if (d.shoeId) rec.shoeId = d.shoeId;
          if (session?.type === 'race' && k.id === 'run') rec.type = 'race';
          const imp = el._imported; // keep the file's heart rate, climb, device and track
          if (imp) Object.assign(rec, { id: imp.id, time: imp.time, hr: imp.hr, ascentM: imp.ascentM, kcal: imp.kcal, device: imp.device, source: imp.source, track: imp.track });
        } else { rec.durationMin = d.durationMin; rec.run = undefined; rec.distKm = undefined; }
        if (!rec.kcal || w0?.kcalEst) { const n = activeKcal(k, { min: rec.durationMin, kg, rpe: rec.rpe }); if (n) Object.assign(rec, { kcal: n, kcalEst: true }); }
        if (k.type === 'strength' && exercises.length) {
          rec.sets = $$('[data-ex]', el).map((card) => {
            const ex = exercises[Number(card.dataset.ex)];
            const sets = $$('.row', card).filter((r) => r.querySelector('input')).map((row) => {
              const o = {};
              row.querySelectorAll('input').forEach((inp) => { if (inp.value !== '') o[inp.dataset.f] = inp.dataset.f === 'kg' ? round(U.wIn(inp.value), 2) : Number(inp.value); });
              return o;
            }).filter((o) => Object.keys(o).length);
            return { exId: ex.exId, name: ex.name, sets };
          }).filter((x) => x.sets.length);
        }
        api.close();
        const pace = rec.run?.distKm && rec.run?.timeSec ? ` · ${fmtPace(rec.run.timeSec / rec.run.distKm, U.units())}` : '';
        await withUndo(() => (w0 ? app.updateWorkout(w0, rec) : app.logWorkout({ ...rec, planId: session?.id || null })),
          (r) => (r.swap ? `Done. ${r.swap.session} moved to ${relDay(r.swap.to)}.` : w0 ? `Saved${r.session ? `: counts for ${r.session.title}` : ''}` : `Saved${rec.run?.distKm ? `: ${U.d(rec.run.distKm, 2)}${pace}` : ''}. Nice work.`));
      };
    } });
  return s;
}

// Textareas marked data-grow get taller as you type (up to a limit), so long entries stay readable.
export function autoGrow(root, max = 200) {
  for (const ta of root.querySelectorAll('textarea[data-grow]')) {
    const fit = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(max, ta.scrollHeight + 2)}px`; ta.style.overflowY = ta.scrollHeight + 2 > max ? 'auto' : 'hidden'; };
    if (!ta._grow) { ta.addEventListener('input', fit); ta._grow = fit; }
    fit();
  }
}

// ---------- change: move, skip, swap in something else, or put it back ----------
const REASONS = ['Tired', 'Sick', 'Busy', 'Sore', 'Weather', 'Pain / injury', 'Travel'];
export function skipSheet(s) {
  const from = today() > s.date ? today() : s.date;
  const days = [...range(addDays(from, -3), addDays(from, 6))].filter((d) => d !== s.date && d >= today());
  const p = app.profile() || {};
  const subs = s.type === 'run' || s.type === 'cross' ? substitutes({ avoid: app.restrictions(s.date).avoid, equipment: p.equipment || [], maxImpact: 2 }).filter((x) => x.why !== 'blocked' && x.why !== 'impact' && x.kind.id !== s.activity).slice(0, 6) : [];
  const changed = s.original || s.movedFrom || s.status === 'skipped';
  sheet({ title: `Change: ${s.title}`, body: html`
    ${changed ? html`<button class="btn block" data-restore type="button">${icon('undo', 16)} Put back the plan’s version</button>` : ''}
    <h3 style="margin-top:${changed ? 14 : 0}px">Move to</h3>
    <div class="chips" style="margin:8px 0 16px">${days.map((d) => html`<button class="chip" data-move="${d}" type="button">${relDay(d)}</button>`)}</div>
    ${subs.length ? html`<h3>Do something else instead</h3><p class="small muted" style="margin:4px 0 8px">Same effort, time adjusted, filtered by your health guardrails and equipment.</p>
      <div class="chips" style="margin-bottom:16px">${subs.map((x) => html`<button class="chip" data-sub="${x.kind.id}" type="button">${icon(x.kind.icon, 15)} ${x.kind.label}</button>`)}</div>` : ''}
    <h3>Or skip it</h3>
    <div class="chips" style="margin:8px 0">${REASONS.map((r) => html`<button class="chip" data-skip="${r}" type="button">${r}</button>`)}</div>
    <p class="small muted">Skipping with a reason helps the plan adapt. Pain, illness or injury? Add a life event from the Train tab and the next days will ease back in automatically.</p>`,
  onMount: (el, api) => {
    el.onclick = async (e) => {
      const m = e.target.closest('[data-move]'), k = e.target.closest('[data-skip]'), x = e.target.closest('[data-sub]'), rs = e.target.closest('[data-restore]');
      if (!m && !k && !x && !rs) return;
      api.close();
      if (rs) await withUndo(() => app.restoreSession(s), 'Put back as planned');
      if (m) await withUndo(() => app.editSession({ id: s.id, date: s.date, action: 'move', toDate: m.dataset.move, reason: 'moved by you' }), `Moved to ${relDay(m.dataset.move)}`);
      if (x) {
        const swap = runToCross(s, { avoid: app.restrictions(s.date).avoid, equipment: [...(p.equipment || []), ...WORKOUT_BY_ID[x.dataset.sub].needs], maxImpact: 3, prefer: x.dataset.sub, why: `Instead of ${s.title.toLowerCase()}` });
        if (swap) await withUndo(() => store.put({ ...s, ...swap, alternatives: undefined, subtype: undefined, runKind: undefined, exercises: [], source: 'user', locked: true, original: s.original || s }), `Swapped for ${swap.title.toLowerCase()}`);
      }
      if (k) {
        await withUndo(() => app.editSession({ id: s.id, date: s.date, action: 'skip', reason: k.dataset.skip }), 'Skipped');
        if (['Sick', 'Pain / injury'].includes(k.dataset.skip)) setTimeout(() => eventSheet({ type: k.dataset.skip === 'Sick' ? 'illness' : 'injury', start: s.date }), 400);
      }
    };
  } });
}

// ---------- life events ----------
export function eventSheet(pre = {}) {
  const start = pre.start || today();
  sheet({ title: 'Add a life event', body: html`
    <p class="small muted">Trips, skiing, weddings, illness, a crunch week… The plan rebuilds around it: no hard legs before a ski trip, long runs moved earlier, an easy return after. Meals switch to travel or party guidance on those days.</p>
    <form id="ef" class="stack">
      <label class="field">What<select name="type">${Object.entries(EVENT_TYPES).map(([k, v]) => html`<option value="${k}" ${pre.type === k ? 'selected' : ''}>${v.label}</option>`)}</select></label>
      <label class="field">Title<input name="title" required placeholder="e.g. Ski trip to Vermont" value="${pre.title || ''}"></label>
      <div class="grid2"><label class="field">From<input type="date" name="start" required value="${start}"></label><label class="field">To<input type="date" name="end" required value="${pre.end || start}"></label></div>
      <label class="field">Notes (optional)<input name="notes" placeholder="e.g. 3 full ski days, hotel gym available"></label>
    </form>`,
  footer: html`<button class="btn primary block" data-act="save" type="button">${icon('calendar', 18)} Add & replan</button>`,
  onMount: (el, api) => {
    const f = $('#ef', el);
    f.type.onchange = () => { if (!f.title.value) f.title.value = EVENT_TYPES[f.type.value].label.split(' (')[0]; };
    el.onclick = async (e) => {
      if (!e.target.closest('[data-act=save]')) return;
      if (!f.reportValidity()) return;
      const d = formData(f);
      if (d.end < d.start) { toast('End date is before the start'); return; }
      api.close();
      await app.addEvent(d);
      const w = app.planMeta()?.warnings || [];
      toast(`Plan rebuilt around ${d.title}${w.length ? ` · ${w.length} note${w.length > 1 ? 's' : ''} in Train` : ''}`);
    };
  } });
}

export async function deleteEvent(ev) {
  if (!(await confirmSheet(`Remove “${ev.title}” and rebuild the plan?`, { ok: 'Remove' }))) return;
  await store.remove(ev.id);
  await app.regeneratePlan({ from: today() < ev.start ? today() : ev.start, reason: `removed event ${ev.title}` });
  toast('Event removed, plan rebuilt');
}

// ---------- daily check-in ----------
// Everyone: sleep, energy, soreness, illness. Then the person's own items (from their conditions,
// plus any they added), each drawn by type. Saving can change today's plan (with Undo).
export const glucoseUnit = (p = app.profile() || {}) => p.glucoseUnit || (regionOf(p) === 'us' ? 'mgdl' : 'mmol');

function itemField(c, m, gu) {
  const v = m[c.key];
  const lvl = (opts) => html`<div class="field"><span>${c.label}</span>${seg(c.key, opts, v ?? '')}</div>`;
  if (c.type === 'choice') return lvl(c.options.map((o) => [o.v, o.v]));
  if (c.type === 'yesno') return html`<label class="row"><input type="checkbox" name="${c.key}" ${v ? 'checked' : ''}> ${c.label}</label>`;
  if (c.type === 'bp') { const [sy, di] = String(v || '').split('/'); return html`<div class="field"><span>${c.label}</span><div class="row" style="gap:6px"><input name="${c.key}-s" type="number" inputmode="numeric" min="60" max="260" placeholder="top, e.g. 128" value="${sy || ''}" aria-label="Systolic (top number)"><b>/</b><input name="${c.key}-d" type="number" inputmode="numeric" min="30" max="160" placeholder="bottom, e.g. 82" value="${di || ''}" aria-label="Diastolic (bottom number)"></div></div>`; }
  if (c.type === 'glucose') return html`<label class="field">${c.label} (${gu === 'mmol' ? 'mmol/L' : 'mg/dL'})<input name="${c.key}" type="number" step="${gu === 'mmol' ? '0.1' : '1'}" inputmode="decimal" value="${fromMgdl(v, gu)}"></label>`;
  if (c.type === 'number') return html`<label class="field">${c.label}${c.unit ? ` (${c.unit})` : ''}<input name="${c.key}" type="number" step="any" inputmode="decimal" value="${v ?? ''}"></label>`;
  return html`<label class="field">${c.label} (0–${c.max || 10}): <span id="v-${c.key}">${v ?? 0}</span><input name="${c.key}" type="range" min="0" max="${c.max || 10}" value="${v ?? 0}" data-t="num"></label>`;
}

export function checkInSheet(date = today()) {
  const m = app.metricFor(date) || {};
  const items = app.checkInItems(date);
  const gu = glucoseUnit();
  const lvl = (name, label, value, opts) => html`<div class="field"><span>${label}</span>${seg(name, opts, value)}</div>`;
  const ill = m.ill ? (m.illType === 'head' ? 'head' : 'body') : m.ill === false ? 'no' : '';
  const dev = new Set(m.deviceFields || []);
  sheet({ title: 'Check-in', body: html`<form id="cf" class="stack">
    <p class="small muted" style="margin:0">20 seconds. Your answers tune today’s session: pain, a wound problem or illness changes the plan, and you can undo it. Weigh in after the bathroom, before food.</p>
    <div class="grid2"><label class="field">Weight (${U.wUnit()})<input name="w" type="number" step="0.1" inputmode="decimal" value="${U.wOut(m.weightKg)}"></label>
    <label class="field">Waist at navel (${U.lenUnit()})<input name="waist" type="number" step="0.1" inputmode="decimal" value="${U.lenOut(m.waistCm)}"></label></div>
    <div class="field"><span>Last night’s sleep${dev.has('sleepH') ? html` <span class="small muted">· from your watch or ring${m.sleepScore != null ? `, score ${Math.round(m.sleepScore)}` : ''}</span>` : ''}</span>
      <div class="grid3"><label class="field small">To bed<input name="bed" type="time" value="${m.bedtime || ''}"></label><label class="field small">Up<input name="wake" type="time" value="${m.wakeTime || ''}"></label>
      <label class="field small">Hours<input name="sleep" type="number" step="0.25" min="0" max="16" inputmode="decimal" value="${m.sleepH ?? ''}" placeholder="7.5"></label></div></div>
    ${lvl('sleepQ', 'How well did you sleep?', m.sleepQ ?? '', [[1, 'Poor'], [2, 'Restless'], [3, 'Okay'], [4, 'Good'], [5, 'Great']])}
    ${lvl('energy', 'Energy', m.energy ?? '', [[1, '1 drained'], [2, '2'], [3, '3'], [4, '4'], [5, '5 great']])}
    ${lvl('soreness', 'Soreness', m.soreness ?? '', [[1, '1 none'], [2, '2'], [3, '3'], [4, '4'], [5, '5 very']])}
    ${lvl('ill', 'Feeling ill?', ill, [['no', 'No'], ['head', 'Head cold'], ['body', 'Fever, chest or stomach']])}
    ${items.length ? html`<div class="stack" style="gap:10px;border-top:1px solid var(--line);padding-top:10px"><b class="small">Your items</b>${items.map((c) => itemField(c, m, gu))}</div>` : ''}
    <a class="small" href="#/settings?s=health" data-close>${icon('settings', 14)} Change what your check-in asks</a>
  </form>`,
  footer: html`<button class="btn primary block" data-act="save" type="button">${icon('check', 18)} Save check-in</button>`,
  onMount: (el, api) => {
    bindSegs(el);
    el.oninput = (e) => {
      const v = $(`#v-${e.target.name}`, el); if (v) v.textContent = e.target.value;
      if (e.target.name === 'bed' || e.target.name === 'wake') { const h = hoursBetween($('[name=bed]', el).value, $('[name=wake]', el).value); if (h) $('[name=sleep]', el).value = h; }
    };
    el.onclick = async (e) => {
      if (!e.target.closest('[data-act=save]')) return;
      const f = $('#cf', el);
      if (!f.reportValidity()) return;
      const d = formData(f);
      const patch = { weightKg: d.w ? round(U.wIn(d.w), 2) : m.weightKg ?? null, waistCm: d.waist ? round(U.lenIn(d.waist), 1) : m.waistCm ?? null, sleepH: d.sleep === '' ? null : Number(d.sleep), bedtime: d.bed || null, wakeTime: d.wake || null, adaptOff: false };
      if (dev.size && ['sleepH', 'bedtime', 'wakeTime'].some((k) => dev.has(k) && patch[k] !== (m[k] ?? null))) patch.deviceFields = [...dev].filter((k) => !['sleepH', 'bedtime', 'wakeTime'].includes(k) || patch[k] === (m[k] ?? null)); // your edit wins over the next watch sync
      for (const k of ['energy', 'soreness', 'sleepQ']) { const v = segVal(el, k); if (v) patch[k] = Number(v); }
      const illV = segVal(el, 'ill');
      if (illV) { patch.ill = illV !== 'no'; patch.illType = illV === 'no' ? null : illV; }
      for (const c of items) {
        if (c.type === 'choice') { const v = segVal(el, c.key); if (v) patch[c.key] = v; }
        else if (c.type === 'yesno') patch[c.key] = !!d[c.key];
        else if (c.type === 'glucose') patch[c.key] = d[c.key] === '' ? null : mgdl(d[c.key], gu);
        else if (c.type === 'bp') patch[c.key] = d[`${c.key}-s`] && d[`${c.key}-d`] ? `${d[`${c.key}-s`]}/${d[`${c.key}-d`]}` : null;
        else if (c.type === 'number') patch[c.key] = d[c.key] === '' ? null : Number(d[c.key]);
        else if (d[c.key] != null) patch[c.key] = Number(d[c.key]);
      }
      await app.saveMetric(date, patch);
      const changes = await app.adaptToCheckIn(date);
      api.close();
      const r = app.readinessFor(date);
      if (changes.length) {
        toast(`Plan changed: ${changes[0].change}${changes.length > 1 ? ` (+${changes.length - 1} more)` : ''}`, { action: 'Undo', ms: 8000, onAction: async () => { await app.undoAdapt(date); toast('Plan put back as it was'); } });
      } else toast(r && r.level !== 'green' ? `Saved. ${r.level === 'amber' ? 'Amber' : 'Red'}: see Today` : 'Check-in saved');
    };
  } });
}

export { TYPE_LABEL, raw };
