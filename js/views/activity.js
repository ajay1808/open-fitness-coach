// The fourth tab for anyone whose main activity isn't running: badminton, football, cycling,
// swimming, yoga, general fitness… It adapts to the activity: its next sessions (with weather when
// it's played outside), this week, the warm-up and injury-prevention routine, minutes per week,
// recent sessions and upcoming tournaments or events. Running keeps its own screen (views/run.js).
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, mondayOf, fmtDate, relDay } from '../lib/dates.js';
import { mainActivity, activityFor } from '../data/activities.js';
import { SESSION_TEMPLATES, EX_BY_ID } from '../data/exercises.js';
import { html, icon, round, barChart, legend, $ } from '../ui.js';
import { sessionCard, handleSessionClick, logWorkoutSheet, eventSheet, dose } from '../flows/train.js';
import { hydrateBriefs } from '../flows/weather.js';

export let title = 'Activity';

const TRAINING = ['sport', 'strength', 'cross', 'mobility', 'run', 'walk'];
// Sessions and workouts that belong to this activity. General fitness and lifting: everything.
function mine(act) {
  const all = ['fitness', 'strength', 'cardio'].includes(act.id);
  const isAct = (x) => x.type === 'sport' && (x.sport === act.id || activityFor((x.title || '').split(':')[0], x.sport).id === act.id);
  return {
    plan: (s) => s.status !== 'moved' && (all ? TRAINING.includes(s.type) : isAct(s)),
    done: (w) => (all ? TRAINING.includes(w.type) : isAct(w) || (w.type === 'sport' && act.id === 'custom')),
  };
}

export function render() {
  const p = app.profile() || {};
  const act = mainActivity(p);
  title = act.tab;
  const t = today(), mon = mondayOf(t);
  const is = mine(act);
  const upcoming = store.between('plan', t, addDays(t, 20)).filter((s) => is.plan(s) && s.status !== 'done').sort((a, b) => a.date.localeCompare(b.date));
  const next = upcoming[0];
  const weekPlan = store.between('plan', mon, addDays(mon, 6)).filter(is.plan);
  const weekDone = store.between('workout', mon, addDays(mon, 6)).filter(is.done);
  const minutes = weekDone.reduce((a, w) => a + (Number(w.durationMin) || 0), 0);
  const recent = store.between('workout', addDays(t, -60), t).filter(is.done).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  const comps = app.events().filter((e) => e.end >= t && (e.type === 'competition' || /tournament|match|meet|regatta|event/i.test(e.title || '')));
  const prevent = SESSION_TEMPLATES[act.prevent];
  const sport = (p.sports || []).find((s) => activityFor(s.name, s.activityId).id === act.id);
  const noDays = act.sessions.length && !sport?.days?.length;
  return html`
  <div class="row" style="margin:8px 0 10px">${icon(act.icon, 26)}<h1 class="grow" style="margin-left:8px">${act.id === 'custom' ? act.label : act.tab}</h1><a class="btn ghost sm" href="#/settings?s=about">${icon('edit', 14)} Change</a></div>
  ${act.note ? html`<p class="small muted" style="margin:-4px 0 10px">${act.note}</p>` : ''}
  ${noDays ? html`<div class="card nudge"><b>Which days do you play?</b><p class="small muted" style="margin:2px 0 8px">Pick your usual days and the plan builds ${act.label.toLowerCase()} sessions around your strength work and rest.</p><a class="btn sm teal" href="#/settings?s=about">Set days ${icon('right', 14)}</a></div>` : ''}

  <div class="grid3" style="margin-top:4px">
    <div class="stat card"><span class="v num">${weekDone.length}<span class="small muted">/${weekPlan.length || '–'}</span></span><span class="l">sessions this week</span></div>
    <div class="stat card"><span class="v num">${Math.round(minutes)}</span><span class="l">minutes</span></div>
    <div class="stat card"><span class="v num">${weekDone.filter((w) => (w.rpe || 0) >= 7).length}</span><span class="l">hard sessions</span></div>
  </div>

  <div class="section"><h2>${next && next.date === t ? 'Today' : 'Next up'}</h2><span class="spacer"></span><button class="btn sm" data-act="log" type="button">${icon('plus', 16)} Log a session</button></div>
  ${next ? sessionCard(next, { showDate: next.date !== t }) : html`<div class="card small muted">Nothing planned for the next 3 weeks. ${act.sessions.length ? 'Set your days in Settings → Goals.' : 'Your strength and cardio sessions show here.'}</div>`}
  ${upcoming.length > 1 ? html`<div class="list card" style="margin-top:10px">${upcoming.slice(1, 6).map((s) => html`<a class="li" href="#/train?date=${s.date}"><span class="small muted" style="width:72px">${relDay(s.date)}</span><div class="grow"><div class="t">${s.title}</div><div class="s">${s.subtitle || ''}</div></div>${icon('right', 16)}</a>`)}</div>` : ''}

  ${act.warmup?.length || prevent ? html`<div class="section"><h2>Warm-up and injury prevention</h2></div>
  <div class="card">
    ${act.warmup?.length ? html`<b class="small">Before every session (8–10 min)</b><ol class="small" style="margin:6px 0 0;padding-left:20px">${act.warmup.map((x) => html`<li>${x}</li>`)}</ol>` : ''}
    ${prevent && act.id !== 'fitness' ? html`<details style="margin-top:10px"><summary class="small"><b>${prevent.title}</b>: twice a week, or in place of a game while you build up</summary>
      <div class="ex-list">${prevent.slots.map((sl) => EX_BY_ID[sl[0]]).filter(Boolean).map((e) => html`<div class="ex"><div><div style="font-weight:600">${e.name}</div>${e.why ? html`<div class="small muted">${e.why}</div>` : ''}</div><div class="small muted">${dose(e.dose || {})}</div></div>`)}</div></details>` : ''}
  </div>` : ''}

  <div class="section"><h2>Minutes per week</h2></div>
  <div class="card"><div class="fig" id="ch-min" style="margin-top:6px"></div>${legend([['var(--s3)', 'Done'], ['var(--faint)', 'Planned', true]])}</div>

  <div class="section"><h2>${act.events}</h2><span class="spacer"></span><button class="btn ghost sm" data-act="comp" type="button">${icon('plus', 16)} Add</button></div>
  ${comps.length ? html`<div class="list card">${comps.slice(0, 5).map((e) => html`<div class="li">${icon('trophy', 18)}<div class="grow"><div class="t">${e.title}</div><div class="s">${relDay(e.start)}${e.end !== e.start ? ` to ${fmtDate(e.end, 'md')}` : ''}</div></div></div>`)}</div>`
    : html`<p class="small muted">Add a tournament, match day or event: the plan eases off the day before and after it.</p>`}

  <div class="section"><h2>Recent</h2></div>
  ${recent.length ? html`<div class="list card">${recent.map((w) => html`<div class="li"><span class="small muted" style="width:72px">${relDay(w.date)}</span><div class="grow"><div class="t">${w.title || w.type}</div><div class="s">${[w.durationMin ? `${Math.round(w.durationMin)} min` : '', w.rpe ? `effort ${w.rpe}/10` : '', w.notes || ''].filter(Boolean).join(' · ')}</div></div></div>`)}</div>`
    : html`<p class="small muted">Nothing logged yet. Log sessions here or let a watch bring them in (Settings → Devices).</p>`}`;
}

export function bind(root) {
  const p = app.profile() || {};
  const act = mainActivity(p);
  const is = mine(act);
  hydrateBriefs(root);
  const t = today();
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(mondayOf(t), -7 * (7 - i)));
  const ahead = [1, 2].map((i) => addDays(mondayOf(t), 7 * i));
  const bars = [...weeks, ...ahead].map((m) => {
    const end = addDays(m, 6);
    const done = store.between('workout', m, end).filter(is.done).reduce((a, w) => a + (Number(w.durationMin) || 0), 0);
    const planned = store.between('plan', m, end).filter(is.plan).reduce((a, s) => a + (s.targets?.durationMin || 0), 0);
    return { label: fmtDate(m, 'md'), value: m > t ? 0 : round(done), ghost: round(planned), color: 'var(--s3)' };
  });
  const el = $('#ch-min', root);
  if (el) barChart(el, { label: `Minutes of ${act.tab.toLowerCase()} per week`, bars, yFmt: (v) => `${Math.round(v)} min` });
  root.onclick = (e) => {
    if (handleSessionClick(e)) return;
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'log') logWorkoutSheet({ type: act.sessions.length && !['fitness', 'strength'].includes(act.id) ? 'sport' : null, title: act.id === 'custom' ? act.label : act.tab, sport: act.id });
    if (b.dataset.act === 'comp') eventSheet({ type: 'competition', title: '' });
  };
}
