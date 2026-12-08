// Settings → Reminders. A calendar file with planned sessions, races and the repeating habits the
// person picks, plus a count of today's open items on the installed app's icon. There is no
// server, so nothing here can fire on its own: the calendar does the alerting.
import * as store from '../store.js';
import * as app from '../app.js';
import { today, fmtDate, diffDays, LOCALE } from '../lib/dates.js';
import { reminderSettings, reminderEvents, buildIcs, coversUntil, suggestBedtime, badgeCount, BEFORE_OPTIONS, WEEK_OPTIONS } from '../engine/reminders.js';
import { checkedIn } from '../engine/weekcard.js';
import { fmtPace } from '../engine/paces.js';
import { guessPhone } from '../data/devices.js';
import { html, icon, toast, U, download } from '../ui.js';
import * as i18n from '../i18n.js';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const clock = (t) => { const [h, m] = String(t).split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' }); };
const appUrl = () => `${location.origin}${location.pathname}`;
const fmt = () => ({
  dist: (km) => U.d(km),
  pace: (p) => (Array.isArray(p) ? `${fmtPace(p[0], U.units())}–${fmtPace(p[1], U.units()).replace(/\/(km|mi)$/, '')}` : ''),
  time: clock,
});
const settings = () => reminderSettings(app.profile()?.reminders);

function events(s = settings()) {
  const t = today();
  return reminderEvents({ plan: store.all('plan').filter((x) => x.date >= t), races: app.races(), settings: s, today: t, appUrl: appUrl(), fmt: fmt() })
    .map((e) => ({ ...e, title: i18n.t(e.title), alarms: e.alarms.map((a) => (a.text ? { ...a, text: i18n.t(a.text) } : a)) }));
}

// The plan or the settings changed after the last download, or the file is running out.
export function calendarState() {
  const last = store.local('calendar');
  if (!last?.at) return null;
  const meta = app.planMeta();
  const changed = meta?.generatedAt && meta.generatedAt > last.at && !/rolling update/.test(meta.reason || '');
  const left = last.until ? diffDays(today(), last.until) : null;
  return { ...last, changed, left, stale: changed || (left != null && left < 7) };
}

const timeIn = (path, v) => html`<input type="time" data-rem="${path}" value="${v}">`;
const sel = (path, opts, v) => html`<select data-rem="${path}">${opts.map(([k, l]) => html`<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${l}</option>`)}</select>`;
const head = (path, on, title, note = '') => html`<label class="rem-h"><input type="checkbox" class="switch" data-rem="${path}" ${on ? 'checked' : ''}><span class="grow"><b>${title}</b>${note ? html`<br><span class="small muted">${note}</span>` : ''}</span></label>`;

function howTo() {
  const phone = guessPhone();
  const ios = html`<p><b>iPhone or iPad:</b> download, then open the file from the Downloads list (or Files → Downloads) and tap <b>Add All</b>. You can pick which calendar gets the events.</p>`;
  const android = html`<p><b>Android:</b> the Google Calendar app can’t open calendar files. On a computer, open calendar.google.com → Settings → <b>Import & export</b> and import the file into a calendar you made for training; it reaches your phone on its own. Google skips the alerts in imported files, so set that calendar’s default notifications (Settings → the calendar → Event notifications). Some phone calendars, such as Samsung Calendar, open the file directly.</p>`;
  const mac = html`<p><b>Mac:</b> open the file; Calendar asks which calendar to add it to. <b>Outlook:</b> open the file, or File → Open & Export → Import/Export.</p>`;
  return html`<details class="gmore"><summary>How to add it to your calendar</summary><div class="small" style="margin-top:6px">
    ${phone === 'android' ? html`${android}${ios}` : html`${ios}${android}`}${mac}</div></details>`;
}

export function remindersPanel() {
  const s = settings();
  const ev = events(s);
  const n = (k) => ev.filter((e) => e.kind === k).length;
  const until = coversUntil(ev);
  const st = calendarState();
  const sleep = app.sleepStatsFor?.() || {};
  const need = app.targetsFor(today())?.sleepH?.[0] || 7.5;
  const wake = sleep.avgWake || '07:00';
  const sug = suggestBedtime(wake, need);
  const parts = [
    n('session') ? `${n('session')} session${n('session') === 1 ? '' : 's'}${until ? ` through ${fmtDate(until)}` : ''}` : '',
    n('race') ? `${n('race')} race${n('race') === 1 ? '' : 's'}` : '',
    ...[['checkin', 'daily check-in'], ['weighin', 'weekly weigh-in'], ['bedtime', 'nightly wind-down']].filter(([k]) => n(k)).map(([, l]) => l),
  ].filter(Boolean);

  return html`<div class="stack" id="rem">
    <p class="small muted" style="margin:0">A web app can’t set alarms on your phone by itself, and this one has no server to send notifications. Your calendar can: download a calendar file with your sessions and the reminders you pick, add it to your phone’s calendar, and the calendar alerts you.</p>

    <div class="rem-sec">${head('sessions.on', s.sessions.on, 'Training sessions', 'From your plan, with what each one is')}
      <fieldset ${s.sessions.on ? '' : 'disabled'}>
        <div class="grid2"><label class="field">Weekdays at${timeIn('sessions.weekday', s.sessions.weekday)}</label><label class="field">Weekends at${timeIn('sessions.weekend', s.sessions.weekend)}</label></div>
        <div class="grid2"><label class="field">Alert${sel('sessions.before', BEFORE_OPTIONS.map((m) => [m, m === 0 ? 'At the start' : m < 60 ? `${m} min before` : `${m / 60} h before`]), s.sessions.before)}</label>
          <label class="field">How far ahead${sel('sessions.weeks', WEEK_OPTIONS.map((w) => [w, `${w} weeks`]), s.sessions.weeks)}</label></div>
        <label class="rem-h small"><input type="checkbox" data-rem="sessions.mobility" ${s.sessions.mobility ? 'checked' : ''}> Include the short posture and mobility sessions</label>
      </fieldset></div>

    <div class="rem-sec">${head('races.on', s.races.on, 'Races', 'Races you’re registered for and your goal race. Alerts the evening before (lay out your kit) and 3 hours before the start (breakfast). Add the start time in the race plan (Train → Races) for exact alerts.')}</div>

    <div class="rem-sec">${head('checkin.on', s.checkin.on, 'Daily check-in', 'Sleep, energy, soreness: about a minute, and it adjusts the day’s session')}
      <fieldset ${s.checkin.on ? '' : 'disabled'}><label class="field">Every day at${timeIn('checkin.time', s.checkin.time)}</label></fieldset></div>

    <div class="rem-sec">${head('weighIn.on', s.weighIn.on, 'Weekly weigh-in', 'Once a week, same time and conditions')}
      <fieldset ${s.weighIn.on ? '' : 'disabled'}><div class="grid2"><label class="field">Day${sel('weighIn.day', DAY_NAMES.map((d, i) => [i, d]), s.weighIn.day)}</label><label class="field">At${timeIn('weighIn.time', s.weighIn.time)}</label></div></fieldset></div>

    <div class="rem-sec">${head('bedtime.on', s.bedtime.on, 'Wind down for bed', 'Lights out 30 minutes after this')}
      <fieldset ${s.bedtime.on ? '' : 'disabled'}><label class="field">Every night at${timeIn('bedtime.time', s.bedtime.time)}</label>
        ${sug ? html`<p class="small muted" style="margin:4px 0 0">Suggested: <b>${clock(sug)}</b>, from your ${sleep.avgWake ? 'usual' : 'assumed'} wake time (${clock(wake)}) and sleep need (${need} h), plus 30 minutes to fall asleep.
          ${sug !== s.bedtime.time ? html`<button class="btn ghost sm" data-act="rem-sug" data-v="${sug}" type="button">Use ${clock(sug)}</button>` : ''}</p>` : ''}</fieldset></div>

    <div class="card flat stack">
      ${st?.stale ? html`<div class="row bk-status warn">${icon('alert', 18)}<span class="small">${st.changed ? `Your plan changed after your last download (${fmtDate(st.at.slice(0, 10))}).` : `The sessions in your calendar run out ${st.left < 0 ? 'already' : st.left === 0 ? 'today' : `in ${st.left} day${st.left === 1 ? '' : 's'}`}.`} Download the file again so the calendar matches.</span></div>`
        : st ? html`<p class="small muted" style="margin:0">${icon('check', 14)} Last downloaded ${fmtDate(st.at.slice(0, 10))}.</p>` : ''}
      <p class="small" style="margin:0">${parts.length ? html`The file will hold: ${parts.join(', ')}.` : 'Nothing picked yet.'}</p>
      <button class="btn teal" data-act="rem-ics" type="button" style="justify-self:start" ${ev.length ? '' : 'disabled'}>${icon('download', 18)} Download calendar file</button>
      ${howTo()}
      <p class="small muted" style="margin:0">When the plan changes (a missed week, a trip, a new race), download the file again. Most calendars update events they already have; if yours adds copies, keep these events in their own calendar (say, “Training”) and replace that calendar each time.</p>
    </div>

    <div class="rem-sec">${badgePanel()}</div>
  </div>`;
}

// ---------- app icon badge ----------
const badgeSupported = () => 'setAppBadge' in navigator;
const installed = () => matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
const safari = () => /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);

function badgePanel() {
  const on = !!store.local('badge');
  const note = !badgeSupported() ? 'This browser doesn’t support app icon badges.'
    : !installed() ? 'Works in the installed app (home screen or dock): install it from Settings → Appearance, language & about.'
    : safari() && typeof Notification !== 'undefined' && Notification.permission !== 'granted' ? 'Safari shows badges only after you allow notifications for the app. The app doesn’t send any.'
    : 'Updates whenever the app is open or comes back to the front.';
  return html`${head('badge', on, 'Badge on the app icon', 'How many of today’s sessions and the check-in are still open')}<p class="small muted" style="margin:4px 0 0 54px">${note}</p>`;
}

export async function updateBadge() {
  if (!badgeSupported()) return;
  try {
    if (!store.local('badge')) { await navigator.clearAppBadge?.(); return; }
    const t = today();
    const s = settings();
    const n = badgeCount({ plan: app.planFor(t), workouts: app.workoutsFor(t), checkedIn: checkedIn(app.metricFor(t)), wantCheckin: s.checkin.on });
    if (n) await navigator.setAppBadge(n); else await navigator.clearAppBadge();
  } catch { /* not installed, or no permission: nothing to do */ }
}

// ---------- events ----------
async function save(path, value) {
  const p = structuredClone(app.profile() || {});
  const [k, f] = path.split('.');
  p.reminders = { ...(p.reminders || {}), [k]: { ...(p.reminders?.[k] || {}), [f]: value } };
  await store.put(p);
}

export async function remindersChange(e) {
  const t = e.target.closest?.('[data-rem]');
  if (!t) return false;
  const path = t.dataset.rem;
  if (path === 'badge') {
    store.setLocal('badge', t.checked || null);
    if (t.checked && safari() && typeof Notification !== 'undefined' && Notification.permission === 'default') await Notification.requestPermission().catch(() => {});
    await updateBadge();
    redraw();
    return true;
  }
  const v = t.type === 'checkbox' ? t.checked : t.tagName === 'SELECT' ? Number(t.value) : t.value;
  if (t.type === 'time' && !v) return true;
  await save(path, v);
  return true;
}

export async function remindersClick(e) {
  const b = e.target.closest?.('[data-act^="rem-"]');
  if (!b) return false;
  if (b.dataset.act === 'rem-sug') { await save('bedtime.time', b.dataset.v); return true; }
  if (b.dataset.act === 'rem-ics') {
    const ev = events();
    if (!ev.length) return true;
    download('training-calendar.ics', buildIcs({ events: ev }), 'text/calendar');
    store.setLocal('calendar', { at: new Date().toISOString(), until: coversUntil(ev) || null });
    toast('Calendar file downloaded. Open it to add the events.');
    redraw();
    return true;
  }
  return false;
}

function redraw() {
  const box = document.getElementById('rem');
  if (box) box.outerHTML = String(remindersPanel());
}
