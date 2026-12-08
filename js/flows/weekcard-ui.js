// The weekly report card (Progress, and a Monday card on Today) and the streak strip.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, mondayOf, fmtDate, dow } from '../lib/dates.js';
import { html, icon } from '../ui.js';

const tone = (g) => (/^A/.test(g) ? 'var(--good)' : /^B/.test(g) ? 'var(--s1)' : /^C/.test(g) ? 'var(--warn)' : g === '–' ? 'var(--muted)' : 'var(--bad)');

export function reportCardHtml(card, prev = null, { compact = false } = {}) {
  if (!card || card.pts == null) return html`<div class="card flat small muted">Not enough logged yet for a report card. Log food on 3+ days, your check-ins and your training, and next week gets a grade.</div>`;
  const delta = prev?.pts != null ? card.pts - prev.pts : null;
  return html`<div class="card">
    <div class="row" style="align-items:center;gap:12px">
      <span class="num" style="font-size:44px;line-height:1;color:${tone(card.grade)}">${card.grade}</span>
      <div class="grow"><b>${card.partial ? 'This week so far' : `Week of ${fmtDate(card.start, 'md')}`}</b>
        <div class="small muted">${fmtDate(card.start, 'md')} – ${fmtDate(card.end, 'md')} · ${card.pts}/100${delta != null ? html` · <span style="color:${delta >= 0 ? 'var(--good)' : 'var(--warn)'}">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)} vs the week before</span>` : ''}</div></div></div>
    ${compact ? '' : html`<div class="stack" style="margin-top:12px;gap:8px">${card.areas.map((a) => html`<div class="row" style="gap:10px;align-items:flex-start">
      <span class="num" style="width:34px;font-size:20px;color:${tone(a.grade)}">${a.grade}</span>
      <div class="grow"><b>${a.label}</b><div class="small muted">${a.line}</div></div></div>`)}</div>`}
    ${card.best ? html`<p class="small" style="margin:12px 0 0">${icon('check', 14)} <b>Best:</b> ${card.best.label.toLowerCase()} (${card.best.line.charAt(0).toLowerCase()}${card.best.line.slice(1)}).</p>` : ''}
    ${card.focus ? html`<p class="small" style="margin:6px 0 0">${icon('zap', 14)} <b>Next week, focus on ${card.focus.label.toLowerCase()}:</b> ${card.focus.focus}${['sleep', 'logging'].includes(card.focus.key) ? html` <a href="#/settings?s=reminders">Set a reminder</a>` : ''}</p>` : ''}
    ${compact ? html`<div class="row" style="margin-top:10px"><a class="btn sm teal" href="#/progress">See the full card ${icon('right', 14)}</a><button class="btn sm ghost" data-act="card-seen" data-week="${card.start}" type="button">Got it</button></div>` : ''}
  </div>`;
}

const word = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export function streakStrip(st = app.streaksFor()) {
  const items = [
    st.food.count >= 3 ? [icon('food', 16), `${word(st.food.count, 'day', 'days')} of food logs`, st.food.next] : null,
    st.checkin.count >= 3 ? [icon('heart', 16), `${word(st.checkin.count, 'day', 'days')} of check-ins`, st.checkin.next] : null,
    st.weeks.count >= 1 ? [icon('flame', 16), `${word(st.weeks.count, 'week', 'weeks')} on plan`, st.weeks.next] : null,
  ].filter(Boolean);
  if (!items.length) return '';
  return html`<div class="chips streaks" style="margin-top:12px" aria-label="Streaks">${items.map(([ic, t, next]) => html`<span class="chip" style="cursor:default" title="${next ? `Next milestone: ${next}` : ''}">${ic} ${t}</span>`)}</div>
    <p class="small muted" style="margin:4px 2px 0">One day off in any 7 doesn't break a streak; the training streak counts weeks with 80% of planned sessions done.</p>`;
}

// Monday and Tuesday: last week's card on Today, until you've seen it.
export function mondayCard() {
  const d = dow(today());
  if (d !== 1 && d !== 2) return '';
  const start = addDays(mondayOf(today()), -7);
  if (store.local('cardSeen') === start) return '';
  const card = app.reportCardFor(start);
  if (!card || card.pts == null) return '';
  return html`<div style="margin-top:12px">${reportCardHtml(card, app.reportCardFor(addDays(start, -7)), { compact: true })}</div>`;
}
export function cardClick(e) {
  const b = e.target.closest('[data-act=card-seen]');
  if (!b) return false;
  store.setLocal('cardSeen', b.dataset.week);
  b.closest('.card')?.remove();
  return true;
}
