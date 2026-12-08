// Run-weather briefing cards (Open-Meteo): what to wear, pace adjustment, safety, wind and route.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, LOCALE } from '../lib/dates.js';
import { fetchWeather, briefing, fmtTemp, fmtWind, compass } from '../engine/weather.js';
import { fmtPace } from '../engine/paces.js';
import { html, raw, icon, U, $$ } from '../ui.js';
import { allowed, consentLine } from '../privacy.js';

const cache = new Map(); // key → html string, so re-renders don't flicker

export function runHour(date) {
  const h = app.profile()?.schedule?.runHour ?? 7;
  if (date !== today()) return h;
  const now = new Date().getHours();
  return now >= h ? Math.min(21, now + 1) : h;
}
const keyFor = (s, date, hour) => `${s?.id || 'none'}|${date}|${hour}`;

export function briefSlot(s, { date = s.date, hour = null } = {}) {
  const loc = app.profile()?.location;
  if (!loc?.lat) return html`<div class="brief small muted">${icon('pin', 16)} Set your location in Settings to get run weather: what to wear, pace and route.</div>`;
  const h = hour ?? runHour(date);
  const days = (new Date(`${date}T00:00`) - new Date(`${today()}T00:00`)) / 864e5;
  if (days < 0 || days > 6) return '';
  const k = keyFor(s, date, h);
  const cached = cache.get(k);
  return html`<div class="brief" data-brief="${k}" data-date="${date}" data-hour="${h}" data-sid="${s?.id || ''}">${cached ? raw(cached) : html`<div class="skeleton" style="min-height:96px"></div>`}</div>`;
}

export async function hydrateBriefs(root) {
  const slots = $$('[data-brief]', root).filter((el) => !cache.has(el.dataset.brief));
  if (!slots.length) return;
  const loc = app.profile()?.location;
  if (!allowed('weather')) { slots.forEach((el) => { el.innerHTML = String(consentLine('weather', 'Run weather')); }); return; }
  let data;
  try { data = await fetchWeather(loc.lat, loc.lon); }
  catch (e) { slots.forEach((el) => { el.innerHTML = String(html`<span class="small muted">${icon('cloud', 16)} Weather unavailable right now (${e.message}).</span>`); }); return; }
  for (const el of slots) {
    const s = el.dataset.sid ? store.get(el.dataset.sid) : null;
    const out = String(renderBrief(data, { date: el.dataset.date, hour: Number(el.dataset.hour), session: s }));
    cache.set(el.dataset.brief, out);
    if (el.isConnected) el.innerHTML = out;
  }
}

export function getBriefing(data, { date, hour, session }) {
  const p = app.profile() || {};
  return briefing(data, { date, hour, session, routes: store.all('route'), prefs: { treadmillBelowF: p.weatherPrefs?.treadmillBelowF, treadmillAboveF: p.weatherPrefs?.treadmillAboveF }, paces: app.paces() });
}

const hourLabel = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(LOCALE, { hour: 'numeric' });
const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' }) : '');

export function renderBrief(data, { date, hour, session }) {
  const b = getBriefing(data, { date, hour, session });
  const u = U.units(), h = b.hour;
  const sev = b.safety.find((f) => f.level === 'critical' || f.level === 'serious');
  return html`
    <div class="row wrap" style="gap:6px"><b>${icon('cloud', 16)} ${hourLabel(h.hour)}: ${b.summary}</b>
      <span class="pill">${fmtTemp(h.temp, u)} · feels ${fmtTemp(h.feels, u)}</span>
      <span class="pill">${icon('wind', 14)} ${fmtWind(h.wind, u)} ${compass(h.dir)}</span>
      ${h.pop >= 20 ? html`<span class="pill">${icon('drop', 14)} ${h.pop}%</span>` : ''}
      ${h.aqi != null ? html`<span class="pill ${h.aqi > 100 ? 'warning' : ''}">AQI ${h.aqi}</span>` : ''}</div>
    ${b.safety.map((f) => html`<div class="msg ${f.level === 'warning' ? 'nudge' : 'warning'}">${icon('alert', 16)}<div>${f.text}</div></div>`)}
    <div><b>Wear</b><div class="chips" style="margin-top:4px">${b.clothing.map((c) => html`<span class="chip" style="cursor:default">${c}</span>`)}</div></div>
    <div><b>Pace</b> ${b.pace.pct ? html`+${b.pace.pct}% slower${b.adjustedPace ? html`: aim ${fmtPace(b.adjustedPace[0], u)}–${fmtPace(b.adjustedPace[1], u).replace(/\/(km|mi)$/, '')}` : ''}${b.pace.byEffort ? '. Run by effort today, not the watch.' : ''}<div class="small muted">${b.pace.reasons.join(' · ')}</div>` : html`no adjustment needed${b.adjustedPace ? html`: ${fmtPace(b.adjustedPace[0], u)}–${fmtPace(b.adjustedPace[1], u).replace(/\/(km|mi)$/, '')}` : ''}.`}</div>
    <div><b>Wind</b> ${b.wind}</div>
    ${b.routes[0] ? html`<div><b>Route</b> ${b.routes[0].route.name}${b.routes[0].why.length ? html` <span class="small muted">(${b.routes[0].why.join(', ')})</span>` : ''}${b.routes[1] ? html`<span class="small muted"> · then ${b.routes[1].route.name}</span>` : ''}</div>` : html`<div class="small muted">Save a few routes in the Run tab and I’ll pick the best one for the conditions.</div>`}
    <div class="small muted">${b.bestWindow && b.bestWindow.hour !== h.hour ? html`Best window: ${hourLabel(b.bestWindow.hour)} (feels ${fmtTemp(b.bestWindow.feels, u)}, ${b.bestWindow.pop}% rain). ` : ''}${!h.day ? html`Dark at this hour: sunrise ${timeOf(b.sunrise)}, sunset ${timeOf(b.sunset)}.` : ''}${sev ? ' Treadmill is a perfectly good call today.' : ''}</div>`;
}
