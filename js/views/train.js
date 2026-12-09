// Train: the plan by week, phases toward the goal race, life events, honest plan warnings.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, fmtDate, mondayOf, range, DOW_SHORT, diffDays, relDay } from '../lib/dates.js';
import { EVENT_TYPES } from '../engine/events.js';
import { predictTime, fmtPace } from '../engine/paces.js';
import { html, icon, msgList, U, round, toast, busy, confirmSheet } from '../ui.js';
import { fmtDuration } from '../lib/dates.js';
import { sessionCard, handleSessionClick, eventSheet, deleteEvent, logWorkoutSheet, withUndo } from '../flows/train.js';
import { importSheet } from '../flows/import-ui.js';

export const title = 'Train';

export function render(params) {
  const t = today();
  const sel = params.date || t;
  const mon = mondayOf(sel);
  const days = range(mon, addDays(mon, 6));
  const meta = app.planMeta();
  const race = app.goalRace();
  const h = app.history();
  const phases = meta?.phases || [];
  const curMon = mondayOf(t);
  const events = app.events().filter((e) => e.end >= t);
  const recent = app.workouts().slice(-8).reverse();
  const pred = race && h.vdot ? predictTime(h.vdot, race.distanceKm * 1000) : null;

  return html`
  <div class="row" style="margin:8px 0 10px"><h1 class="grow">Plan</h1>
    <button class="btn sm" data-act="log" type="button">${icon('plus', 16)} Log workout</button></div>

  ${race ? html`<div class="card">
    <div class="row"><div class="grow"><div class="small muted">${icon('trophy', 14)} Goal race · ${relDay(race.date)}</div><h3>${race.name}</h3>
      <div class="small muted">${U.d(race.distanceKm)} · ${diffDays(t, race.date)} days${pred ? html` · current projection <b class="num">${fmtDuration(pred)}</b>` : ' · log a timed run for a projection'}</div></div>
      <a class="btn ghost sm" href="#/races">Races ${icon('right', 16)}</a></div>
    ${phases.length ? html`<div class="phase-bar" style="margin-top:12px" role="img" aria-label="Training phases">${phases.map((ph) => html`<i class="ph-${ph.phase} ${ph.monday === curMon ? 'now' : ''}" title="${fmtDate(ph.monday, 'md')}: ${ph.phase}${ph.longKm ? `, long run ${U.d(ph.longKm)}` : ''}"></i>`)}</div>
      <div class="legend">${['Base', 'Build', 'Peak', 'Taper', 'Race'].map((x) => html`<span><i class="ph-${x}"></i>${x}</span>`)}</div>` : ''}
  </div>` : html`<div class="card row"><div class="grow"><b>No goal race yet</b><div class="small muted">Pick one and the plan builds toward it: base, build, peak, taper.</div></div><a class="btn primary sm" href="#/races">Choose a race</a></div>`}

  ${meta?.warnings?.length || meta?.notes?.length ? html`<div style="margin-top:10px">${msgList([...(meta.notes || []).map((w) => ({ tone: 'info', text: w })), ...(meta.warnings || []).map((w) => ({ tone: 'warning', text: w }))])}</div>` : ''}

  <div class="section"><a class="icon-btn" href="#/train?date=${addDays(mon, -7)}" aria-label="Previous week">${icon('left')}</a>
    <h2 class="grow" style="text-align:center">${mon === curMon ? 'This week' : `Week of ${fmtDate(mon, 'md')}`}</h2>
    <a class="icon-btn" href="#/train?date=${addDays(mon, 7)}" aria-label="Next week">${icon('right')}</a></div>
  <div class="week-strip">${days.map((x) => {
    const ss = app.planFor(x).filter((s) => s.status !== 'moved');
    return html`<a class="day ${x === t ? 'today' : ''} ${x === sel ? 'sel' : ''}" href="#/train?date=${x}"><span>${DOW_SHORT[new Date(`${x}T00:00`).getDay()]}</span><span class="d">${Number(x.slice(8))}</span><span class="dots">${ss.slice(0, 3).map((s) => html`<i class="${s.type === 'race' ? 'run' : s.type} ${s.status === 'done' ? 'done' : ''}"></i>`)}</span></a>`;
  })}</div>
  <div class="stack" style="margin-top:12px">${days.map((x) => {
    const ss = app.planFor(x);
    const done = app.workoutsFor(x).filter((w) => !ss.some((s) => s.workoutId === w.id || (w.planId && s.id === w.planId)));
    return html`<div id="d-${x}"><div class="small muted" style="font-weight:700;margin:6px 2px">${fmtDate(x, 'day').toUpperCase()}${x === t ? ' · TODAY' : ''}</div>
      ${ss.length ? html`<div class="stack">${ss.map((s) => sessionCard(s, { compact: x !== sel, weather: x === sel }))}</div>` : html`<div class="card flat small muted">Rest: walk, mobility, sleep.</div>`}
      ${done.map((w) => html`<button class="card flat small logged-extra" data-edit-w="${w.id}" type="button">${icon('check', 14)}<span class="grow">Logged: <b>${w.title}</b>${w.run?.distKm || w.distKm ? ` · ${U.d(w.run?.distKm || w.distKm, 2)}` : ''}${w.durationMin ? ` · ${w.durationMin} min` : ''}</span>${icon('edit', 14, 'muted')}</button>`)}</div>`;
  })}</div>

  <div class="section"><h2>Life events</h2><span class="spacer"></span><button class="btn sm" data-act="event" type="button">${icon('plus', 16)} Add</button></div>
  ${events.length ? html`<div class="card"><div class="list">${events.map((e) => html`<div class="li">${icon('calendar', 18)}<div class="grow"><div class="t">${e.title}</div><div class="s">${EVENT_TYPES[e.type]?.label || e.type} · ${fmtDate(e.start, 'md')}${e.end !== e.start ? `–${fmtDate(e.end, 'md')}` : ''}</div></div><button class="icon-btn" data-del-event="${e.id}" type="button" aria-label="Remove ${e.title}">${icon('trash', 18)}</button></div>`)}</div></div>`
    : html`<div class="card flat small muted">Skiing, travel, a wedding, a sick week: add it and the plan reshapes around it. You can also just tell the Coach.</div>`}

  <div class="section"><h2>Recent workouts</h2><span class="spacer"></span><button class="btn ghost sm" data-act="import" type="button">${icon('upload', 16)} Import</button></div>
  ${recent.length ? html`<div class="card"><div class="list">${recent.map((w) => html`<div class="li"><button class="grow li-btn" data-edit-w="${w.id}" type="button" aria-label="Edit ${w.title}"><div class="t">${w.title}</div><div class="s">${relDay(w.date)}${w.run?.distKm || w.distKm ? ` · ${U.d(w.run?.distKm || w.distKm, 2)}` : ''}${w.run?.distKm && w.run?.timeSec ? ` · ${fmtPace(w.run.timeSec / w.run.distKm, U.units())}` : ''}${w.durationMin ? ` · ${w.durationMin} min` : ''}${w.hr?.avg ? ` · ${w.hr.avg} bpm` : ''}${w.rpe ? ` · RPE ${w.rpe}` : ''}</div>${w.device || w.source === 'intervals.icu' ? html`<div class="s">${w.source === 'intervals.icu' ? 'via intervals.icu' : 'imported'}${w.device ? ` · ${w.device}` : ''}</div>` : ''}${w.notes ? html`<div class="s">${w.notes}</div>` : ''}</button><button class="icon-btn" data-del-w="${w.id}" type="button" aria-label="Delete ${w.title}">${icon('trash', 18)}</button></div>`)}</div></div>` : html`<div class="card flat small muted">Nothing logged yet.</div>`}

  <div class="row wrap" style="margin-top:16px"><button class="btn ghost sm" data-act="regen" type="button">${icon('refresh', 16)} Rebuild plan from today</button>
    <span class="small muted">${meta?.generatedAt ? `Last built ${new Date(meta.generatedAt).toLocaleDateString()}${meta.reason ? ` (${meta.reason})` : ''}` : ''}</span></div>`;
}

export function bind(root, params, { enter }) {
  import('../flows/weather.js').then((w) => w.hydrateBriefs(root));
  if (enter && params.date && params.date !== today()) requestAnimationFrame(() => document.getElementById(`d-${params.date}`)?.scrollIntoView({ block: 'start' }));
  root.onclick = async (e) => {
    if (handleSessionClick(e)) return;
    const de = e.target.closest('[data-del-event]');
    if (de) { deleteEvent(store.get(de.dataset.delEvent)); return; }
    const dw = e.target.closest('[data-del-w]');
    if (dw) { const w = store.get(dw.dataset.delW); if (w) await withUndo(() => app.deleteWorkout(w), `Deleted ${w.title} (${fmtDate(w.date, 'md')})`); return; }
    const ew = e.target.closest('[data-edit-w]');
    if (ew) { const w = store.get(ew.dataset.editW); if (w) logWorkoutSheet({ workout: w }); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'event') eventSheet({ start: params.date && params.date > today() ? params.date : today() });
    if (b.dataset.act === 'import') importSheet();
    if (b.dataset.act === 'log') logWorkoutSheet({ date: params.date && params.date <= today() ? params.date : today() });
    if (b.dataset.act === 'regen') await busy(b, async () => { await app.regeneratePlan({ reason: 'manual rebuild' }); toast('Plan rebuilt. Done and edited sessions were kept.'); }, 'Rebuilding…');
  };
}
export { round };
