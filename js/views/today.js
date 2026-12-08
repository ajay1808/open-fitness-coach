// Today: score rings, the day's session(s) with run weather, quick food log, honest feedback.
import * as store from '../store.js';
import { backupNudge, snoozeBackupNudge } from '../flows/backup-ui.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today, addDays, fmtDate, range, mondayOf, DOW_SHORT, diffDays, relDay } from '../lib/dates.js';
import { dailyFeedback, readiness } from '../engine/coach.js';
import { dayTotals } from '../engine/nutrition.js';
import { gapFillers } from '../engine/mealplan.js';
import { DIET_MODES } from '../engine/events.js';
import { medicationNotes } from '../data/medications.js';
import { DISCLAIMER_SHORT } from '../data/legal.js';
import { html, icon, ring, animateRings, msgList, round, U } from '../ui.js';
import { sessionCard, handleSessionClick, checkInSheet, restrictionsFor } from '../flows/train.js';
import { quickBar, bindQuickBar, mealList, handleMealClick, logTemplate } from '../flows/food.js';
import { hydrateBriefs } from '../flows/weather.js';
import { nextStep, md } from '../flows/device-guide.js';
import { installCard, installClick, platform } from '../flows/install.js';

export const title = 'Today';

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function render() {
  const d = today();
  const p = app.profile() || {};
  const plan = app.planFor(d);
  const meals = app.mealsFor(d);
  const t = app.targetsFor(d);
  const metric = app.metricFor(d);
  const hist = range(addDays(d, -14), addDays(d, -1)).map((x) => ({ proteinOk: dayTotals(app.mealsFor(x)).protein >= app.targetsFor(x).protein[0] }));
  const fb = dailyFeedback({ date: d, meals, targets: t, plan, workouts: app.workoutsFor(d), metric, history: hist, partial: true });
  const tot = fb.totals;
  const race = app.goalRace();
  const dtr = race ? diffDays(d, race.date) : null;
  const sessions = plan.filter((s) => s.status !== 'moved');
  const training = sessions.filter((s) => s.type !== 'event');
  const event = sessions.find((s) => s.type === 'event');
  const ready = metric ? readiness(metric, [], store.between('metric', addDays(d, -21), d)) : null;
  const remaining = { protein: t.protein[0] - tot.protein, fiber: t.fiber[0] - tot.fiber, kcal: t.kcal[1] - tot.kcal, probiotic: t.probiotic - tot.probiotic };
  const fillers = remaining.protein > 10 || remaining.fiber > 5 || (t.probiotic > 0 && remaining.probiotic > 0) ? gapFillers({ remaining, diet: p.diet, pantry: app.pantryStatusMap(), foods: app.library(), limit: 3 }) : [];
  const notes = store.byDate('coachnote', d);
  const meds = medicationNotes(p.medications || [], d).filter((m) => m.training.length && training.some((s) => ['run', 'race', 'sport', 'strength'].includes(s.type)));
  const care = restrictionsFor(d).notes;
  const mon = mondayOf(d);
  const week = range(mon, addDays(mon, 6));
  const upcoming = [...app.events().filter((e) => e.end >= d && diffDays(d, e.start) <= 21), ...app.races().filter((r) => r.date > d && diffDays(d, r.date) <= 28 && r.status !== 'skipped')].sort((a, b) => (a.start || a.date).localeCompare(b.start || b.date));

  return html`
  <section class="hero" aria-label="Today summary">
    <div class="kicker">${fmtDate(d, 'long')}${training[0]?.phase ? ` · ${training[0].phase} phase, week ${training[0].week}` : ''}</div>
    <div class="row" style="align-items:flex-end;margin-top:4px">
      <div class="grow"><h1>${greeting()}${p.name ? `, ${p.name}` : ''}</h1>
        ${race ? html`<div style="margin-top:4px;font-weight:600">${dtr === 0 ? `Race day: ${race.name}. Go get it.` : html`<span class="num" style="font-size:22px">${dtr}</span> days to ${race.name}`}</div>` : ''}</div>
      <div style="text-align:right">${meals.length ? html`<div class="score num">${fb.score}</div><div class="kicker">day score</div>` : html`<div class="kicker" style="max-width:120px">Log a meal to start your day score</div>`}</div>
    </div>
    <div class="rings">
      ${ring({ pct: tot.protein / t.protein[0], value: `${round(tot.protein)}g`, label: `Protein / ${t.protein[0]}` })}
      ${ring({ pct: tot.fiber / t.fiber[0], value: `${round(tot.fiber)}g`, label: `Fiber / ${t.fiber[0]}` })}
      ${ring({ pct: tot.kcal / t.kcal[1], value: round(tot.kcal), label: `kcal / ${t.kcal[1]}`, over: tot.kcal > t.kcal[1] })}
      ${t.probiotic > 0 ? ring({ pct: tot.probiotic / t.probiotic, value: `${round(tot.probiotic, 1)}`, label: `Probiotic / ${t.probiotic}` })
        : ring({ pct: (metric?.waterL || 0) / t.waterL, value: `${round(metric?.waterL || 0, 1)}L`, label: `Water / ${t.waterL}L` })}
    </div>
  </section>

  ${oneNudge()}
  <div class="section"><h2>Training</h2><span class="spacer"></span><a class="btn ghost sm" href="#/train">Plan ${icon('right', 16)}</a></div>
  ${event ? html`<div class="bib event"><div class="band"></div><div class="inner"><div class="small muted">${icon('calendar', 16)} Life event</div><div class="title">${event.title}</div><div class="muted">${event.subtitle}</div>
    ${(DIET_MODES[event.dietMode] || []).length ? html`<ul class="small" style="padding-left:18px;margin:10px 0 0">${DIET_MODES[event.dietMode].map((x) => html`<li>${x}</li>`)}</ul>` : ''}</div></div>` : ''}
  <div class="stack">${training.length ? training.map((s) => sessionCard(s)) : !event ? html`<div class="bib rest"><div class="band"></div><div class="inner"><div class="title">Rest day</div><div class="muted">Recovery is where fitness is built. A 20–30 min walk and the 10-min posture routine count as a win.</div>
    <div class="row" style="margin-top:10px"><button class="btn sm" data-act="log-any" type="button">${icon('plus', 16)} Log an activity anyway</button></div></div></div>` : ''}</div>
  ${meds.length ? html`<details class="card flat" style="margin-top:10px"><summary class="row" style="cursor:pointer">${icon('alert', 18)}<b class="grow">Medication reminders for today</b>${icon('right', 16)}</summary>
    ${meds.map((m) => html`<p class="small" style="margin:8px 0 0"><b>${m.med.name}:</b> ${m.training.join(' · ')}</p>`)}<p class="small muted" style="margin-top:6px">General reminders, not medical advice. Your prescriber or pharmacist knows your situation.</p></details>` : ''}
  ${care.length && training.length ? html`<p class="small muted" style="margin-top:8px">${icon('heart', 14)} ${care[0]}</p>` : ''}

  <div class="card" style="margin-top:12px">
    ${ready ? html`<div class="row"><span class="pill ${ready.level === 'green' ? 'good' : ready.level === 'amber' ? 'warning' : 'bad'}">${ready.level === 'green' ? 'Green' : ready.level === 'amber' ? 'Amber' : 'Red'}</span><div class="grow small">${ready.text}</div><button class="btn ghost sm" data-act="checkin" type="button">Edit</button></div>`
      : html`<div class="row"><div class="grow"><b>Morning check-in</b><div class="small muted">Sleep, energy, soreness${restrictionsFor(d).checkIns.map((c) => `, ${c.label.replace(/ \(.*\)$/, '').toLowerCase()}`).join('')}, weight. 20 seconds.</div></div><button class="btn teal sm" data-act="checkin" type="button">Check in</button></div>`}
  </div>

  <div class="section"><h2>Food</h2><span class="spacer"></span><a class="btn ghost sm" href="#/food">Details ${icon('right', 16)}</a></div>
  ${quickBar()}
  <div class="card" style="margin-top:10px">${mealList(meals)}</div>
  ${fillers.length ? html`<div class="card" style="margin-top:10px"><b>Close today’s gaps</b><div class="small muted">Still need ${remaining.protein > 0 ? `${round(remaining.protein)} g protein` : ''}${remaining.fiber > 0 ? `${remaining.protein > 0 ? ', ' : ''}${round(remaining.fiber)} g fiber` : ''}${remaining.probiotic > 0 ? `, ${round(remaining.probiotic, 1)} probiotic` : ''} with ~${Math.max(0, round(remaining.kcal, -1))} kcal left.</div>
    <div class="list">${fillers.map((m) => html`<div class="li"><div class="grow"><div class="t">${m.title}</div><div class="s">${round(m.macros.kcal)} kcal · ${round(m.macros.protein)} g P · ${round(m.macros.fiber, 1)} g fib${m.macros.probiotic ? ' · probiotic' : ''}</div>${m.missing?.length ? html`<div class="s" style="color:var(--warn)">Out of: ${m.missing.join(', ')}</div>` : ''}</div><button class="btn sm" data-act="log-tpl" data-tpl="${m.id}" data-slot="${m.slots[0]}" type="button">Log</button></div>`)}</div></div>` : ''}

  <div class="section"><h2>Coach</h2><span class="spacer"></span><a class="btn ghost sm" href="#/coach">Ask ${icon('right', 16)}</a></div>
  <div>${msgList(fb.messages)}${notes.map((n) => html`<div class="msg info">${icon('sparkles', 18)}<div>${n.text}</div></div>`)}</div>

  <div class="section"><h2>This week</h2></div>
  <div class="week-strip">${week.map((x) => {
    const ss = app.planFor(x).filter((s) => s.status !== 'moved');
    return html`<a class="day ${x === d ? 'today sel' : ''}" href="#/train?date=${x}" aria-label="${fmtDate(x)}: ${ss.map((s) => s.title).join(', ') || 'rest'}"><span>${DOW_SHORT[new Date(`${x}T00:00`).getDay()]}</span><span class="d">${Number(x.slice(8))}</span><span class="dots">${ss.slice(0, 3).map((s) => html`<i class="${s.type === 'race' ? 'run' : s.type} ${s.status === 'done' ? 'done' : ''}"></i>`)}</span></a>`;
  })}</div>
  ${upcoming.length ? html`<div class="card" style="margin-top:12px"><b>Coming up</b><div class="list">${upcoming.slice(0, 4).map((x) => html`<div class="li">${icon(x.kind === 'race' ? 'trophy' : 'calendar', 18)}<div class="grow"><div class="t">${x.name || x.title}</div><div class="s">${relDay(x.start || x.date)}${x.kind === 'race' ? ` · ${U.d(x.distanceKm)} · ${x.priority || ''} race` : ''}</div></div></div>`)}</div></div>` : ''}
  <p class="disclaimer">${DISCLAIMER_SHORT} <a href="#/settings?s=legal">More</a></p>`;
}

// Unfinished device setup: one line with the next step, until done or dismissed.
function setupNudge() {
  const n = nextStep();
  if (!n || store.local('setupNudgeOff') === n.section.id) return '';
  return html`<div class="card nudge" style="margin-top:12px"><div class="row" style="align-items:flex-start">${icon('activity', 20)}<div class="grow"><b>Finish setting up: ${n.section.title.replace(/^Automatic: /, '')}</b>
    <div class="small muted">Step ${n.index + 1} of ${n.total}: ${md(n.step.t.split('. ')[0].replace(/\.$/, ''))}.</div></div></div>
    <div class="row" style="margin-top:8px"><a class="btn sm teal" href="#/settings?s=devices">Continue ${icon('right', 14)}</a><button class="btn sm ghost" data-act="nudge-off" data-sec="${n.section.id}" type="button">Not now</button></div></div>`;
}

// One setup card at a time, so Today stays about today: install (phones), then devices, then backups.
function oneNudge() {
  for (const f of [aiNudge, installNudge, setupNudge, backupNudge]) { const h = f(); if (String(h || '').trim()) return h; }
  return '';
}

// No AI key yet (for example after bringing data in from sync, which skips setup): offer the guided setup.
function aiNudge() {
  if (ai.hasKey() || store.local('aiNudgeOff')) return '';
  return html`<div class="card nudge" style="margin-top:12px"><div class="row" style="align-items:flex-start">${icon('coach', 20)}<div class="grow"><b>Set up your AI coach</b>
    <p class="small muted" style="margin:2px 0 8px">2–5 minutes, with a free option, step by step. It drafts your week, logs meals from plain words and moves sessions when life gets in the way.</p>
    <div class="row"><a class="btn sm teal" href="#/settings?s=ai">Set it up ${icon('right', 14)}</a><button class="btn sm ghost" data-act="ai-nudge-off" type="button">Not now</button></div></div></div></div>`;
}

// Phones only: a one-time "put it on your home screen" card, until installed or dismissed.
function installNudge() {
  const c = platform() !== 'desktop' ? installCard({ dismissible: true }) : '';
  return c ? html`<div style="margin-top:12px">${c}</div>` : '';
}

export function bind(root, params, { enter }) {
  animateRings(root, enter);
  bindQuickBar(root);
  hydrateBriefs(root);
  root.onclick = async (e) => {
    if (handleSessionClick(e) || handleMealClick(e) || (await installClick(e))) return;
    const b = e.target.closest('[data-act]'); if (!b) return;
    if (b.dataset.act === 'checkin') checkInSheet(today());
    if (b.dataset.act === 'backup-later') { snoozeBackupNudge(); b.closest('.nudge')?.remove(); }
    if (b.dataset.act === 'ai-nudge-off') { store.setLocal('aiNudgeOff', true); b.closest('.nudge')?.remove(); }
    if (b.dataset.act === 'nudge-off') { store.setLocal('setupNudgeOff', b.dataset.sec); b.closest('.nudge')?.remove(); }
    if (b.dataset.act === 'log-any') { const { logWorkoutSheet } = await import('../flows/train.js'); logWorkoutSheet({ date: today(), type: 'walk' }); }
    if (b.dataset.act === 'log-tpl') logTemplate(today(), { templateId: b.dataset.tpl, slot: b.dataset.slot });
  };
}
