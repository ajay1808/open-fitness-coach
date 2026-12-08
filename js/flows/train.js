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
import { mainActivity, ACTIVITY_BY_ID } from '../data/activities.js';
import { hoursBetween } from '../engine/recovery.js';
import { shoeField } from './gear.js';

const TYPE_LABEL = { run: 'Run', race: 'Race day', strength: 'Strength', sport: 'Sport', mobility: 'Mobility', event: 'Life event', rest: 'Recovery', cross: 'Cross-training' };
const TYPE_ICON = { run: 'activity', race: 'trophy', strength: 'train', sport: 'ball', mobility: 'heart', event: 'calendar', rest: 'heart', cross: 'activity' };

export const dose = (e) => (e.reps ? `${e.sets || 1} × ${e.reps}` : e.sec ? `${e.sets || 1} × ${e.sec} s` : e.min ? `${e.min} min` : '');
const paceText = (p) => (p ? `${fmtPace(p[0], U.units())}–${fmtPace(p[1], U.units()).replace(/\/(km|mi)$/, '')}` : null);

export const restrictionsFor = (date) => app.restrictions(date);

export function sessionCard(s, { compact = false, showDate = false, weather = true } = {}) {
  const t = s.targets || {};
  const chips = [
    t.distKm ? U.d(t.distKm) : null,
    t.durationMin ? `${Math.round(t.durationMin)} min` : null,
    t.pace ? paceText(t.pace) : null,
    t.rpe ? `RPE ${t.rpe}` : null,
  ].filter(Boolean);
  const status = s.status === 'done' ? html`<span class="pill good">${icon('check', 14)} Done</span>` : s.status === 'skipped' ? html`<span class="pill">Skipped</span>` : s.status === 'moved' ? html`<span class="pill">Moved</span>` : '';
  const outdoor = (['run', 'race'].includes(s.type) || (s.type === 'sport' && (s.sport ? ACTIVITY_BY_ID[s.sport]?.outdoor !== false : true))) && s.status !== 'done';
  return html`<article class="bib ${s.type} ${s.status || ''}" data-session="${s.id}">
    <div class="band"></div><div class="holes" aria-hidden="true"><i></i><i></i></div>
    <div class="inner">
      <div class="row wrap small muted" style="gap:6px;margin-bottom:4px;padding-right:40px">${icon(TYPE_ICON[s.type] || 'activity', 16)}<b>${TYPE_LABEL[s.type] || s.type}</b>${s.adapted ? html`<span class="pill warning" title="Changed after your check-in">Adjusted</span>` : ''}${showDate ? html` · ${relDay(s.date)}` : ''}${s.phase ? html` · ${s.phase}` : ''}${s.source === 'coach' || s.source === 'user' ? html` · <span class="pill teal">edited</span>` : ''} ${status}</div>
      <div class="title">${s.title}</div>
      ${s.subtitle ? html`<div class="muted" style="margin-top:2px">${s.subtitle}</div>` : ''}
      ${chips.length ? html`<div class="chips" style="margin-top:10px">${chips.map((c) => html`<span class="pill ember num" style="font-size:14px">${c}</span>`)}</div>` : ''}
      ${!compact && s.exercises?.length ? html`<div class="ex-list">${s.exercises.map((e) => html`<div class="ex"><div><div style="font-weight:600">${e.name}</div>${(e.notes || []).length ? html`<div class="small" style="color:var(--warn)">${e.notes.join(' · ')}</div>` : ''}</div><span class="dose">${dose(e)}</span></div>`)}</div>` : ''}
      ${!compact && (s.notes || []).length ? html`<ul class="small muted" style="margin:10px 0 0;padding-left:18px">${s.notes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
      ${!compact && weather && outdoor ? briefSlot(s) : ''}
      ${s.status === 'done' || s.type === 'event' ? '' : html`<div class="row wrap" style="margin-top:12px">
        <button class="btn primary sm" data-act="log-session" data-id="${s.id}" type="button">${icon('check', 16)} Log it</button>
        ${s.type === 'race' && s.raceId ? html`<a class="btn sm teal" href="#/races?plan=${s.raceId}">${icon('flag', 16)} Race plan</a>` : html`<button class="btn sm" data-act="open-session" data-id="${s.id}" type="button">Details</button>`}
        <button class="btn ghost sm" data-act="skip-session" data-id="${s.id}" type="button">Skip / move</button></div>`}
    </div></article>`;
}

// Delegated handler for session buttons; returns true if it handled the click.
export function handleSessionClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !b.dataset.act.endsWith('-session')) return false;
  const s = store.get(b.dataset.id);
  if (!s) return true;
  if (b.dataset.act === 'log-session') logWorkoutSheet({ date: s.date, session: s });
  if (b.dataset.act === 'open-session') sessionSheet(s);
  if (b.dataset.act === 'skip-session') skipSheet(s);
  return true;
}

export function sessionSheet(s) {
  const r = restrictionsFor(s.date);
  const meds = medicationNotes(app.profile()?.medications || [], s.date).filter((m) => m.training.length);
  const prefs = { ...app.prefs(), ...(app.profile()?.equipmentPrefs || {}), units: U.units() };
  const ex = (s.exercises || []).map((e) => ({ e, X: EX_BY_ID[e.exId], load: suggestLoad(e.exId, app.workouts(), prefs) }));
  sheet({ title: s.title, body: html`
    <p class="muted">${fmtDate(s.date, 'long')}${s.phase ? ` · ${s.phase} phase, week ${s.week}` : ''}</p>
    ${s.subtitle ? html`<p>${s.subtitle}</p>` : ''}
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
  footer: s.status === 'done' ? null : html`<button class="btn ghost" data-act="skip" type="button">Skip / move</button><button class="btn primary" data-act="log" type="button">${icon('check', 18)} Log it</button>`,
  onMount: (el, api) => { el.onclick = (e) => { const b = e.target.closest('[data-act]'); if (!b) return; api.close(); if (b.dataset.act === 'log') logWorkoutSheet({ date: s.date, session: s }); if (b.dataset.act === 'skip') skipSheet(s); }; } });
}

// ---------- workout logging ----------
const LOG_TYPES = [['run', 'Run'], ['strength', 'Strength'], ['sport', 'Sport'], ['mobility', 'Mobility'], ['walk', 'Walk'], ['cross', 'Other']];
const RPE_TEXT = ['', 'Very easy', 'Easy', 'Easy', 'Steady', 'Steady', 'Comfortably hard', 'Hard', 'Very hard', 'Near max', 'Max'];

export function logWorkoutSheet({ date = today(), session = null, type = null, title = null, sport = null } = {}) {
  let kind = type || (session ? (session.type === 'race' ? 'run' : session.type === 'rest' ? 'mobility' : session.type) : mainActivity(app.profile() || {}).view === 'run' ? 'run' : 'sport');
  if (!LOG_TYPES.some((x) => x[0] === kind)) kind = 'cross';
  const prefs = { ...app.prefs(), ...(app.profile()?.equipmentPrefs || {}), units: U.units() };
  const exercises = session?.exercises || [];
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
  const body = () => html`<form id="wf" class="stack">
    ${session ? html`<div class="small muted">Planned: <b>${session.title}</b></div>` : ''}
    ${seg('type', LOG_TYPES, kind)}
    <label class="field">Date<input type="date" name="date" value="${date}"></label>
    ${kind === 'run' || kind === 'walk' ? html`
      <div class="grid2"><label class="field">Distance (${U.dUnit()})<input name="dist" type="number" step="0.01" inputmode="decimal" value="${session?.targets?.distKm ? U.dOut(session.targets.distKm) : ''}"></label>
      <label class="field">Time (h:mm:ss or mm:ss)<input name="time" inputmode="numeric" placeholder="32:30"></label></div>
      ${kind === 'run' ? shoeField() : ''}
      <label class="btn sm" style="justify-self:start">${icon('upload', 16)} Fill from a file (FIT, GPX, TCX)<input type="file" accept=".fit,.gpx,.tcx,.gz,application/gpx+xml,application/octet-stream" id="gpx" hidden></label>` : ''}
    ${kind === 'strength' && exercises.length ? html`<div class="stack">${strengthRows()}</div>` : ''}
    ${kind !== 'run' && kind !== 'walk' ? html`<label class="field">Duration (min)<input name="durationMin" data-t="num" type="number" inputmode="numeric" value="${session?.targets?.durationMin || ''}"></label>` : ''}
    <label class="field">Effort (RPE): <span id="rpe-l">${RPE_TEXT[session?.subtype === 'quality' ? 7 : 4]}</span><input name="rpe" data-t="num" type="range" min="1" max="10" value="${session?.subtype === 'quality' ? 7 : 4}"></label>
    <label class="field">How did it feel? Any pain?<textarea name="notes" placeholder="e.g. knees fine, calves tight last 2 km"></textarea></label>
  </form>`;
  const s = sheet({ title: 'Log workout', body: body(), footer: html`<button class="btn primary block" data-act="save" type="button">${icon('check', 18)} Save workout</button>`,
    onMount: (el, api) => {
      bindSegs(el, (n, v) => { if (n === 'type') { kind = v; date = $('[name=date]', el).value; api.redraw(body(), html`<button class="btn primary block" data-act="save" type="button">${icon('check', 18)} Save workout</button>`); } });
      el.oninput = (e) => { if (e.target.name === 'rpe') $('#rpe-l', el).textContent = RPE_TEXT[e.target.value]; };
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
        toast(`${U.d(g.run.distKm || 0, 2)}${g.run.timeSec ? ` in ${fmtDuration(g.run.timeSec)}` : ''}${g.hr?.avg ? ` · avg HR ${g.hr.avg}` : ''}`);
      };
      el.onclick = async (e) => {
        if (!e.target.closest('[data-act=save]')) return;
        const d = formData($('#wf', el));
        const rec = { date: d.date || date, type: kind, title: session?.title || (kind === 'sport' || !type ? title : null) || LOG_TYPES.find((x) => x[0] === kind)[1], planId: session?.id || null, rpe: d.rpe, notes: d.notes, ...(session?.sport || sport ? { sport: session?.sport || sport } : {}) };
        if (kind === 'run' || kind === 'walk') {
          const distKm = U.dIn(d.dist), timeSec = parseDuration(d.time);
          if (!distKm && !timeSec) { toast('Add a distance or a time'); return; }
          rec.run = { distKm: distKm ? round(distKm, 2) : null, timeSec: timeSec || null };
          rec.durationMin = timeSec ? round(timeSec / 60) : null;
          if (d.shoeId) rec.shoeId = d.shoeId;
          if (session?.type === 'race') rec.type = 'race';
          const imp = el._imported; // keep the file's heart rate, climb, device and track
          if (imp) Object.assign(rec, { id: imp.id, time: imp.time, hr: imp.hr, ascentM: imp.ascentM, kcal: imp.kcal, device: imp.device, source: imp.source, track: imp.track });
        } else rec.durationMin = d.durationMin;
        if (kind === 'strength' && exercises.length) {
          rec.sets = $$('[data-ex]', el).map((card) => {
            const e = exercises[Number(card.dataset.ex)];
            const sets = $$('.row', card).filter((r) => r.querySelector('input')).map((row) => {
              const o = {};
              row.querySelectorAll('input').forEach((inp) => { if (inp.value !== '') o[inp.dataset.f] = inp.dataset.f === 'kg' ? round(U.wIn(inp.value), 2) : Number(inp.value); });
              return o;
            }).filter((o) => Object.keys(o).length);
            return { exId: e.exId, name: e.name, sets };
          }).filter((x) => x.sets.length);
        }
        await app.logWorkout(rec);
        api.close();
        const pace = rec.run?.distKm && rec.run?.timeSec ? ` · ${fmtPace(rec.run.timeSec / rec.run.distKm, U.units())}` : '';
        toast(`Saved${rec.run?.distKm ? `: ${U.d(rec.run.distKm, 2)}${pace}` : ''}. Nice work.`);
      };
    } });
  return s;
}

// ---------- skip / move ----------
const REASONS = ['Tired', 'Sick', 'Busy', 'Sore', 'Weather', 'Pain / injury', 'Travel'];
export function skipSheet(s) {
  const days = range(addDays(today() > s.date ? today() : s.date, 1), addDays(today() > s.date ? today() : s.date, 6));
  sheet({ title: `Change: ${s.title}`, body: html`
    <h3>Move to</h3>
    <div class="chips" style="margin:8px 0 16px">${days.map((d) => html`<button class="chip" data-move="${d}" type="button">${relDay(d)}</button>`)}</div>
    <h3>Or skip it</h3>
    <div class="chips" style="margin:8px 0">${REASONS.map((r) => html`<button class="chip" data-skip="${r}" type="button">${r}</button>`)}</div>
    <p class="small muted">Skipping with a reason helps the plan adapt. Pain, illness or injury? Add a life event from the Train tab and the next days will ease back in automatically.</p>`,
  onMount: (el, api) => {
    el.onclick = async (e) => {
      const m = e.target.closest('[data-move]'), k = e.target.closest('[data-skip]');
      if (!m && !k) return;
      api.close();
      if (m) { await app.editSession({ date: s.date, sessionType: s.type, action: 'move', toDate: m.dataset.move, reason: 'moved by you' }); toast(`Moved to ${relDay(m.dataset.move)}`); }
      if (k) {
        const prev = store.get(s.id);
        await app.editSession({ date: s.date, sessionType: s.type, action: 'skip', reason: k.dataset.skip });
        toast('Skipped', { action: 'Undo', onAction: () => store.put(prev) });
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
