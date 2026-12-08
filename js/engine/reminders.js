// Reminders through the person's own calendar. Pure.
//
// A web app with no server can't wake itself at a set time to send a notification (the browser
// API for timed local notifications was abandoned). Calendars can: so the app writes an
// iCalendar file (RFC 5545) with the planned sessions, races and the repeating habits the person
// picks (daily check-in, weigh-in, wind-down for bed), each with an alert. Times are "floating"
// (no time zone), so a 7:00 session stays at 7:00 wherever the phone is.
import { addDays, dow, pad } from '../lib/dates.js';

export const REMINDER_DEFAULTS = {
  sessions: { on: true, weekday: '07:00', weekend: '08:30', before: 30, weeks: 4, mobility: false },
  races: { on: true },
  checkin: { on: true, time: '08:00' },
  weighIn: { on: false, day: 1, time: '07:30' },
  bedtime: { on: false, time: '22:30' },
};
export const BEFORE_OPTIONS = [0, 10, 15, 30, 60, 120];
export const WEEK_OPTIONS = [2, 4, 8];

const TRAIN = ['run', 'strength', 'sport', 'cross'];
const ICAL_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// The saved settings over the defaults, one level deep, with bad values dropped.
export function reminderSettings(saved = {}) {
  const out = {};
  for (const [k, d] of Object.entries(REMINDER_DEFAULTS)) {
    const v = { ...d, ...(saved?.[k] || {}) };
    for (const t of ['time', 'weekday', 'weekend']) if (t in d && !TIME.test(v[t])) v[t] = d[t];
    out[k] = v;
  }
  if (!BEFORE_OPTIONS.includes(Number(out.sessions.before))) out.sessions.before = REMINDER_DEFAULTS.sessions.before;
  if (!WEEK_OPTIONS.includes(Number(out.sessions.weeks))) out.sessions.weeks = REMINDER_DEFAULTS.sessions.weeks;
  out.weighIn.day = Math.min(6, Math.max(0, Math.round(Number(out.weighIn.day)) || 0));
  return out;
}

const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (n) => { const x = ((n % 1440) + 1440) % 1440; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };

// When to start winding down: usual wake time, minus sleep need, minus 30 minutes to fall asleep.
export function suggestBedtime(wake = '07:00', needH = 8) {
  if (!TIME.test(wake || '')) return null;
  return fromMin(toMin(wake) - Math.round(needH * 60) - 30);
}

// ---------- iCalendar text ----------
export const icsEscape = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Lines longer than 75 octets continue on the next line after one space (RFC 5545 §3.1).
export function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const out = [];
  let cur = '', len = 0, limit = 75;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (len + n > limit) { out.push(cur); cur = ''; len = 0; limit = 74; }
    cur += ch; len += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const dt = (date, time) => `${date.replace(/-/g, '')}T${time.replace(':', '')}00`;
const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
function plus(date, time, min) {
  const n = toMin(time) + min;
  return [addDays(date, Math.floor(n / 1440)), fromMin(n)];
}
const trigger = (min) => (min > 0 ? `-PT${min}M` : 'PT0M');

function vevent(e, now) {
  const L = ['BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${stamp(now)}`];
  const [d2, t2] = plus(e.date, e.time, e.durationMin);
  L.push(`DTSTART:${dt(e.date, e.time)}`, `DTEND:${dt(d2, t2)}`);
  if (e.rrule) L.push(`RRULE:${e.rrule}`);
  L.push(`SUMMARY:${icsEscape(e.title)}`);
  if (e.description) L.push(`DESCRIPTION:${icsEscape(e.description)}`);
  if (e.location) L.push(`LOCATION:${icsEscape(e.location)}`);
  if (e.url) L.push(`URL:${e.url}`);
  L.push('TRANSP:' + (e.busy ? 'OPAQUE' : 'TRANSPARENT'));
  for (const a of e.alarms || []) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEscape(a.text || e.title)}`, `TRIGGER:${trigger(a.before)}`, 'END:VALARM');
  L.push('END:VEVENT');
  return L;
}

// ---------- which events ----------
const sessionMin = (s) => {
  const t = s.targets || {};
  const m = Number(t.durationMin) || (Number(t.distKm) ? Number(t.distKm) * 7.5 : 45);
  return Math.min(240, Math.max(10, Math.round(m)));
};

function sessionText(s, fmt) {
  const t = s.targets || {};
  const pace = t.pace && fmt.pace ? fmt.pace(t.pace) : '';
  const bits = [s.subtitle, t.distKm ? fmt.dist(t.distKm) : '', pace ? `Pace ${pace}` : '', t.rpe ? `Effort ${t.rpe}` : ''].filter(Boolean);
  return [bits.join(' · '), ...(s.notes || []).slice(0, 2)].filter(Boolean).join('\n');
}

// Everything the calendar file will hold, as plain objects (the settings screen counts them).
// plan: plan sessions; races: race records; today: YYYY-MM-DD; appUrl: the app's address.
export function reminderEvents({ plan = [], races = [], settings, today, appUrl = '', fmt = {} }) {
  const s = reminderSettings(settings);
  const f = { dist: (km) => `${km} km`, time: (t) => t, ...fmt };
  const link = (hash) => (appUrl ? `${appUrl}${hash}` : '');
  const out = [];

  if (s.sessions.on) {
    const end = addDays(today, s.sessions.weeks * 7);
    const types = s.sessions.mobility ? [...TRAIN, 'mobility'] : TRAIN;
    for (const x of plan) {
      if (x.date < today || x.date >= end || !types.includes(x.type) || ['moved', 'done', 'skipped'].includes(x.status)) continue;
      const weekend = [0, 6].includes(dow(x.date));
      out.push({ kind: 'session', uid: `${x.id}@open-fitness-coach`, date: x.date, time: weekend ? s.sessions.weekend : s.sessions.weekday, durationMin: sessionMin(x), busy: true,
        title: x.title, description: [sessionText(x, f), link('#/train') && `Open in the app: ${link('#/train')}`].filter(Boolean).join('\n\n'), url: link('#/train'),
        alarms: [{ before: s.sessions.before }] });
    }
  }

  if (s.races.on) {
    for (const r of races) {
      // Only races they're running: registered, or the goal race the plan builds toward. Not estimated dates.
      if (!r.date || r.date < today || ['skipped', 'done', 'tba'].includes(r.status) || !(r.status === 'registered' || r.priority === 'A')) continue;
      const time = TIME.test(r.startTime || '') ? r.startTime : '07:00';
      const goalMin = r.goalTimeSec ? Math.ceil(r.goalTimeSec / 60) : Math.round((Number(r.distanceKm) || 10) * 7);
      const eveBefore = toMin(time) + (24 * 60 - 20 * 60); // 20:00 the night before
      out.push({ kind: 'race', uid: `${r.id}@open-fitness-coach`, date: r.date, time, durationMin: Math.min(480, goalMin + 30), busy: true,
        title: `Race: ${r.name}`, location: r.city || '',
        description: [`${f.dist(r.distanceKm)}${r.goalTimeSec ? ` · goal ${fmtGoal(r.goalTimeSec)}` : ''}${time === r.startTime ? '' : ' · start time not set: check your race info'}`,
          link(`#/races?plan=${r.id}`) && `Pacing, fueling and checklist: ${link(`#/races?plan=${r.id}`)}`].filter(Boolean).join('\n\n'),
        url: link(`#/races?plan=${r.id}`),
        alarms: [{ before: eveBefore, text: `${r.name} tomorrow: lay out kit, bib, gels and a bottle; check your race plan` }, { before: 180, text: 'Race breakfast now: 2–3 hours before the start' }] });
    }
  }

  if (s.checkin.on) {
    out.push({ kind: 'checkin', uid: 'checkin@open-fitness-coach', date: today, time: s.checkin.time, durationMin: 5, rrule: 'FREQ=DAILY',
      title: 'Daily check-in', description: ['Sleep, energy, soreness: about a minute. The plan adjusts today’s session from your answers.', link('#/') && `Open the app: ${link('#/')}`].filter(Boolean).join('\n\n'),
      url: link('#/'), alarms: [{ before: 0 }] });
  }

  if (s.weighIn.on) {
    const first = addDays(today, (s.weighIn.day - dow(today) + 7) % 7);
    out.push({ kind: 'weighin', uid: 'weigh-in@open-fitness-coach', date: first, time: s.weighIn.time, durationMin: 5, rrule: `FREQ=WEEKLY;BYDAY=${ICAL_DAY[s.weighIn.day]}`,
      title: 'Weigh-in', description: ['Same conditions each time: after the bathroom, before eating or drinking. The app follows the trend, not single readings.', link('#/') && `Log it: ${link('#/')}`].filter(Boolean).join('\n\n'),
      url: link('#/'), alarms: [{ before: 0 }] });
  }

  if (s.bedtime.on) {
    out.push({ kind: 'bedtime', uid: 'bedtime@open-fitness-coach', date: today, time: s.bedtime.time, durationMin: 30, rrule: 'FREQ=DAILY',
      title: 'Wind down for bed', description: `Screens away, lights low. Lights out at ${f.time(fromMin(toMin(s.bedtime.time) + 30))}.`, alarms: [{ before: 0 }] });
  }
  return out;
}

const fmtGoal = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = Math.round(sec % 60); return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`; };

export function buildIcs({ events, now = new Date(), name = 'Training' }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Open Fitness Coach//Reminders//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${icsEscape(name)}`,
    ...events.flatMap((e) => vevent(e, now)), 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}

// The last day the downloaded file covers with sessions (repeating reminders run on forever).
export const coversUntil = (events) => events.filter((e) => e.kind === 'session').reduce((m, e) => (e.date > m ? e.date : m), '');

// Open items for today, for the app icon badge: planned sessions not done yet, plus the check-in.
export function badgeCount({ plan = [], workouts = [], checkedIn = false, wantCheckin = true }) {
  const open = plan.filter((s) => TRAIN.includes(s.type) || s.type === 'race')
    .filter((s) => !['moved', 'done', 'skipped'].includes(s.status))
    .filter((s) => !workouts.some((w) => w.type === s.type || (s.type === 'race' && w.type === 'run') || (s.type === 'sport' && w.type === 'cross')));
  return open.length + (wantCheckin && !checkedIn ? 1 : 0);
}
