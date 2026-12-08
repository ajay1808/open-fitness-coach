// "What the app has learned": findings from your own weeks (engine/patterns.js), each with the
// evidence, a change you can apply in one tap (the plan rebuilds), or a tip. Also adaptive calories.
import * as store from '../store.js';
import * as app from '../app.js';
import { html, icon, toast, busy, confirmSheet } from '../ui.js';

const ICON = { schedule: 'calendar', type: 'activity', sleep: 'moon', info: 'clock', effort: 'heart' };

export function insightCard(x, { compact = false } = {}) {
  return html`<div class="card insight" data-insight="${x.id}">
    <div class="row" style="align-items:flex-start;gap:10px">${icon(ICON[x.kind] || 'sparkles', 20)}
      <div class="grow"><div class="small muted">${compact ? 'Noticed in your last few weeks' : ''}</div><b>${x.title}</b>
        <p class="small" style="margin:4px 0 0">${x.why}</p>${x.tip ? html`<p class="small muted" style="margin:4px 0 0">${x.tip}</p>` : ''}</div></div>
    <div class="row wrap" style="margin-top:10px;gap:8px">
      ${x.patch ? html`<button class="btn sm teal" data-act="insight-apply" data-id="${x.id}" type="button">${icon('check', 14)} ${x.action}</button>` : ''}
      <button class="btn sm ghost" data-act="insight-off" data-id="${x.id}" type="button">${x.patch ? 'Not now' : 'Got it'}</button>
    </div></div>`;
}

// Handles the two buttons; true when it did.
export async function insightClick(e) {
  const b = e.target.closest('[data-act^=insight-]');
  if (!b) return false;
  const x = app.insights().find((i) => i.id === b.dataset.id);
  if (!x) return true;
  if (b.dataset.act === 'insight-apply') {
    if (!(await confirmSheet(`${x.action}? Your plan from today rebuilds around it. You can change it back any time in Settings → Your week.`, { ok: x.action }))) return true;
    await busy(b, () => app.applyInsight(x), 'Updating…');
    toast('Done: your plan has been rebuilt');
  } else {
    await app.dismissInsight(x);
    toast(x.patch ? 'OK, it won’t ask about that again' : 'Noted');
  }
  return true;
}

// Adaptive calories: what you burn, learned from food logs and weigh-ins.
export function expenditureCard() {
  const p = app.profile() || {};
  const e = app.expenditureFor();
  const on = !!p.adaptiveKcal, own = !!p.targets?.kcal;
  const conf = { good: 'good', fair: 'fair', low: 'early', check: 'needs a check', none: 'not enough data yet' }[e.confidence];
  return html`<div class="card">
    <div class="row"><b class="grow">What you burn</b><span class="small muted">updates on Mondays</span></div>
    ${e.observed != null ? html`<div class="row" style="align-items:baseline;gap:8px;margin-top:4px"><span class="num" style="font-size:28px">${e.expenditure.toLocaleString()}</span><span class="small muted">kcal a day · confidence ${conf}</span></div>
      <p class="small" style="margin:6px 0 0">Over the last 4 weeks you ate about ${e.intakeAvg.toLocaleString()} kcal a day (${e.loggedDays} days logged) and your weight moved ${e.trendKgPerWeek > 0 ? '+' : ''}${e.trendKgPerWeek} kg a week (${e.weighIns} weigh-ins). ${e.formula ? `The formula guessed ${e.formula.toLocaleString()}.` : ''}</p>
      ${e.note ? html`<p class="small" style="margin:6px 0 0;color:var(--warn)">${e.note}</p>` : ''}`
    : html`<p class="small" style="margin:6px 0 0">Learns your real daily burn from what you eat and how your weight moves, like the adaptive apps do. Needs: ${e.need.join(' and ')} in the last 4 weeks.${e.formula ? ` Until then the formula estimate (${e.formula.toLocaleString()} kcal) is used.` : ''}</p>`}
    <label class="row" style="margin-top:10px;gap:8px"><input type="checkbox" data-act="adaptive-kcal" ${on ? 'checked' : ''}><span class="small"><b>Adaptive calorie target</b>: set my target from what I actually burn${own ? ' (your own range stays until there’s enough data)' : ''}. Changes at most once a week, never below a safe floor.</span></label>
  </div>`;
}

export async function expenditureChange(e) {
  const t = e.target.closest('[data-act=adaptive-kcal]');
  if (!t) return false;
  const p = structuredClone(app.profile());
  p.adaptiveKcal = t.checked;
  if (t.checked && p.targets?.kcal) { p.targetsKcalBefore = p.targets.kcal; delete p.targets.kcal; }
  if (!t.checked && p.targetsKcalBefore) { p.targets = { ...(p.targets || {}), kcal: p.targetsKcalBefore }; delete p.targetsKcalBefore; }
  await store.put(p);
  toast(t.checked ? 'Adaptive target on: it follows what you burn' : 'Back to your own calorie range');
  return true;
}
