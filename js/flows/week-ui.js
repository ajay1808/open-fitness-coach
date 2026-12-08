// The usual week at a glance (Mon → Sun: run, long run, strength, sport, stretch or rest), and
// "ask the training planner to draft my week" for setup and Settings.
import * as app from '../app.js';
import * as ai from '../ai.js';
import { weekLimits, shapeWeek } from '../engine/week.js';
import { defaultSchedule } from '../engine/plan.js';
import { html, icon } from '../ui.js';

const WEEK = [1, 2, 3, 4, 5, 6, 0];
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function weekStrip(week = app.planMeta()?.week) {
  const p = app.profile() || {};
  // A plan made before the week was saved with it: work it out from the profile.
  if (!week) week = shapeWeek({ ...p, schedule: p.schedule?.mode === 'auto' ? p.schedule : { ...defaultSchedule(), ...(p.schedule || {}) } }, app.history(), { hasRace: !!app.goalRace() }).schedule;
  const sport = new Set((p.sports || []).filter((s) => s.active !== false).flatMap((s) => s.days || []));
  const cell = (d) => {
    const items = [];
    if (d === week.longRunDay) items.push(['run', 'Long run', 'long']);
    else if ((week.runDays || []).includes(d)) items.push(['run', 'Run', 'run']);
    if ((week.strengthDays || []).includes(d)) items.push(['train', 'Strength', 'str']);
    if (sport.has(d)) items.push(['ball', 'Sport', 'sport']);
    if (!items.length) items.push((week.mobilityDays || []).includes(d) ? ['leaf', 'Stretch', 'mob'] : ['moon', 'Rest', 'rest']);
    return html`<div class="wk-day ${items[0][2]}"><b>${NAMES[d]}</b>${items.map(([ic, l]) => html`<span>${icon(ic, 16)}${l}</span>`)}</div>`;
  };
  return html`<div class="wk-strip" role="list" aria-label="Your usual week">${WEEK.map(cell)}</div>`;
}

// Draft the week with the training planner (AI), then let the app check it against safe limits.
export async function aiPlanWeek() {
  const p = app.profile();
  const availableDays = p.schedule?.availableDays?.length ? p.schedule.availableDays : WEEK;
  const limits = weekLimits(p, app.history(), { hasRace: !!app.goalRace() });
  const r = await ai.draftWeek({ ctx: app.aiContext(), limits, availableDays });
  const w = r.data;
  const meta = await app.setWeek({ runDays: w.runDays.filter((d) => availableDays.includes(d)), longRunDay: availableDays.includes(w.longRunDay) ? w.longRunDay : -1,
    strengthDays: w.strengthDays.filter((d) => availableDays.includes(d)), mobilityDays: w.mobilityDays }, 'ai');
  // Keep the person's free days, so "Days you can train" still shows what they ticked.
  await app.saveProfilePatch({ schedule: { ...app.profile().schedule, availableDays } });
  return { summary: w.summary, cautions: w.cautions || [], notes: meta?.notes || [], costUsd: r.costUsd };
}
export { icon };
