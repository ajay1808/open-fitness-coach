// Sleep and recovery from a CSV export: Fitbit, Oura, WHOOP, Samsung Health, AutoSleep, Garmin
// Connect, a health-export app or your own spreadsheet. Columns are found by their names (date,
// sleep, sleep score, resting heart rate, HRV, bed and wake times) and units by name or by value,
// so most exports work without setup. Runs on the device. Pure.

// RFC 4180-ish: quoted fields, doubled quotes, commas / semicolons / tabs.
export function parseCsv(text) {
  const src = String(text || '').replace(/^﻿/, '');
  const first = src.split(/\r?\n/, 5).join('\n');
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const out = rows.filter((r) => r.some((x) => x.trim()));
  out.delim = delim;
  return out;
}

const norm = (h) => String(h).toLowerCase().replace(/^com\.samsung\.health\.[a-z_]+\./, '').replace(/[_.]+/g, ' ').replace(/\s+/g, ' ').trim();
const has = (h, ...ws) => ws.some((w) => h.includes(w));

// Which column holds what. Returns { date, end, start, sleep, sleepUnit, inBed, score, rhr, hrv, recovery }.
export function mapColumns(header) {
  const H = header.map(norm);
  const find = (test) => { const i = H.findIndex(test); return i >= 0 ? i : null; };
  const first = (...words) => { for (const w of words) { const i = find((h) => h.includes(w)); if (i != null) return i; } return null; }; // in order of preference
  const notStage = (h) => !has(h, 'deep', 'rem', 'light', 'awake', 'latency', 'efficiency', 'need', 'debt', 'score', 'performance', 'consistency', 'disturb', 'onset', 'start', 'end', 'nap', 'avg', 'average 7', 'goal', 'baseline', 'fell', '7 day');
  const map = {
    date: find((h) => /^(date|day|calendar date|summary date|night|sleep date|cycle date)$/.test(h)) ?? find((h) => /\bdate\b/.test(h) && !has(h, 'start', 'end', 'from', 'to ', 'onset', 'update', 'create')),
    stamp: find((h) => /^(timestamp|iso8601|date time|datetime)$/.test(h)),
    end: first('wake onset', 'sleep end', 'waketime', 'wake time', 'woke', 'todate', 'end time', 'end date') ?? find((h) => /^end/.test(h)),
    start: first('sleep onset', 'sleep start', 'bedtime', 'bed time', 'went to bed', 'fromdate', 'start time', 'start date') ?? find((h) => /^start/.test(h)),
    sleep: find((h) => (has(h, 'asleep', 'total sleep', 'sleep duration', 'sleep time', 'sleep hours', 'hours of sleep', 'minutes asleep', 'sleep total', 'time asleep')) && notStage(h))
      ?? find((h) => /^(sleep|duration|sleep h|sleep hr)( \(.*\))?$/.test(h)),
    inBed: find((h) => has(h, 'in bed', 'inbed', 'time in bed', 'bed duration')),
    score: find((h) => has(h, 'sleep score', 'sleep performance', 'overall score') && !has(h, 'readiness', '7 day')) ?? find((h) => /^(score|sleep score)( \(.*\))?$/.test(h)),
    rhr: find((h) => has(h, 'resting heart rate', 'resting hr', 'restinghr', 'rhr', 'resting pulse', 'lowest heart rate', 'sleepbpm')),
    hrv: find((h) => has(h, 'hrv', 'heart rate variability', 'rmssd')),
    recovery: find((h) => has(h, 'recovery score', 'readiness score', 'body battery')),
  };
  if (map.sleep === map.inBed) map.sleep = null;
  map.sleepUnit = map.sleep != null ? unitOf(H[map.sleep]) : null;
  map.inBedUnit = map.inBed != null ? unitOf(H[map.inBed]) : null;
  return map;
}
const unitOf = (h) => (has(h, 'sec', '(s)') ? 's' : has(h, 'min', '(m)') ? 'min' : has(h, 'hour', 'hr', '(h)') ? 'h' : null);

// "7:32", "07:32:10" → hours; numbers by unit, or by size when the unit isn't named.
function hours(v, unit) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  const hm = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (hm) return Number(hm[1]) + Number(hm[2]) / 60 + Number(hm[3] || 0) / 3600;
  const hmText = s.match(/^(\d{1,2})\s*h(?:ours?)?\s*(\d{1,2})?\s*m?/i);
  if (hmText) return Number(hmText[1]) + Number(hmText[2] || 0) / 60;
  const n = Number(s.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (unit === 's') return n / 3600;
  if (unit === 'min') return n / 60;
  if (unit === 'h') return n;
  return n <= 24 ? n : n <= 1440 ? n / 60 : n / 3600;
}

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const p2 = (n) => String(n).padStart(2, '0');
// The date and (if any) clock time as written, without time-zone conversion: { date, time }.
export function readStamp(v, { dayFirst = false } = {}) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  let y, m, d;
  let x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/) || s.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (x) [y, m, d] = [x[1], x[2], x[3]].map(Number);
  else if ((x = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) {
    let a = Number(x[1]), b = Number(x[2]); y = Number(x[3]); if (y < 100) y += 2000;
    if (a > 12 || (dayFirst && b <= 12)) [a, b] = [b, a]; // 25/12/2026 is day-first
    [m, d] = [a, b];
  } else if ((x = s.match(/^(?:[a-z]+,? )?([a-z]{3})[a-z]* (\d{1,2}),? (\d{4})/i)) && MON[x[1].toLowerCase()]) { [m, d, y] = [MON[x[1].toLowerCase()], Number(x[2]), Number(x[3])]; }
  else if ((x = s.match(/^(\d{1,2}) ([a-z]{3})[a-z]* (\d{4})/i)) && MON[x[2].toLowerCase()]) { [d, m, y] = [Number(x[1]), MON[x[2].toLowerCase()], Number(x[3])]; }
  else return null;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y > 2000)) return null;
  const t = s.slice(8).match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?/i);
  let time = null;
  if (t) { let hh = Number(t[1]); const ap = t[3]?.[0]?.toLowerCase(); if (ap === 'p' && hh < 12) hh += 12; if (ap === 'a' && hh === 12) hh = 0; time = `${p2(hh)}:${t[2]}`; }
  return { date: `${y}-${p2(m)}-${p2(d)}`, time };
}
// A clock time on its own ("22:58", "10:45 PM") → "HH:MM".
export function readClock(v) {
  const t = String(v ?? '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?$/i);
  if (!t) return null;
  let hh = Number(t[1]); const ap = t[3]?.[0]?.toLowerCase();
  if (ap === 'p' && hh < 12) hh += 12; if (ap === 'a' && hh === 12) hh = 0;
  return hh < 24 ? `${p2(hh)}:${t[2]}` : null;
}
const nextDay = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); const t = new Date(y, m - 1, d + 1); return `${t.getFullYear()}-${p2(t.getMonth() + 1)}-${p2(t.getDate())}`; };
const num = (v) => { const n = Number(String(v ?? '').replace(/[^\d.,-]/g, '').replace(',', '.')); return Number.isFinite(n) && n > 0 ? n : null; };

// Returns { rows: [{ date, sleepH, sleepScore, restingHr, hrv, bedtime, wakeTime, deviceRecovery }], found: [column labels], skipped }.
// A night belongs to the morning you woke up. Several sessions on one date (naps, split nights) add up.
export function parseWellnessCsv(text) {
  const all = parseCsv(text);
  // the header: the first row that names a sleep or heart-rate column, with a date column by name or dates in the row below
  const hi = all.slice(0, 6).findIndex((r, i) => { const m = mapColumns(r); return [m.sleep, m.inBed, m.score, m.rhr, m.hrv, m.start].some((x) => x != null) && ((m.date ?? m.stamp ?? m.end ?? m.start) != null || (all[i + 1] || []).some((c) => readStamp(c))); });
  if (hi < 0) return { rows: [], found: [], skipped: all.length, header: all[0] || [] };
  const header = all[hi], map = mapColumns(header);
  const body = all.slice(hi + 1);
  // no date column by name (Garmin puts dates under a "Sleep Score 7 Days" heading): the first column whose values are dates
  const sample = body.slice(0, 5);
  if (map.date == null && map.stamp == null && !sample.some((r) => readStamp(r[map.end]) || readStamp(r[map.start]))) {
    const i = header.findIndex((_, j) => j !== map.end && j !== map.start && sample.length && sample.every((r) => readStamp(r[j])));
    if (i >= 0) map.date = i;
  }
  // 06/12/2026: day-first if any date in the file says so (13/12/…), or the file uses ; and decimal commas (Europe)
  const dc = map.date ?? map.stamp ?? map.end ?? map.start;
  const dayFirst = dc != null && body.some((r) => { const x = String(r[dc] || '').match(/^(\d{1,2})[/.-](\d{1,2})[/.-]/); return x && Number(x[1]) > 12; }) || (all.delim === ';' && !body.some((r) => { const x = String(r[dc] || '').match(/^(\d{1,2})[/.-](\d{1,2})[/.-]/); return x && Number(x[2]) > 12; }));
  const at = (i, r) => { if (i == null) return null; const v = r[i]; return readStamp(v, { dayFirst }) || (readClock(v) ? { date: null, time: readClock(v) } : null); };
  const by = new Map(); let skipped = 0;
  for (const r of body) {
    const end = at(map.end, r), start = at(map.start, r);
    const day = map.date != null ? readStamp(r[map.date], { dayFirst }) : null;
    const stamp = map.stamp != null ? readStamp(r[map.stamp], { dayFirst }) : null;
    // the morning's date: a date column, else the wake time, else a timestamp, else the bedtime (+1 day if it was evening)
    const date = day?.date || end?.date || (stamp ? (stamp.time && stamp.time >= '15:00' ? nextDay(stamp.date) : stamp.date) : null)
      || (start?.date ? (start.time && start.time >= '12:00' ? nextDay(start.date) : start.date) : null);
    if (!date) { skipped++; continue; }
    let h = map.sleep != null ? hours(r[map.sleep], map.sleepUnit) : null;
    if (h == null && map.inBed != null) h = hours(r[map.inBed], map.inBedUnit);
    if (h == null && start?.time && end?.time) {
      if (start.date && end.date) { const a = new Date(`${start.date}T${start.time}`), b = new Date(`${end.date}T${end.time}`); if (b > a) h = (b - a) / 3600000; }
      else { const [a, b] = [start.time, end.time].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3))); h = ((b - a + 1440) % 1440) / 60; }
    }
    if (h != null && (h < 0.1 || h > 16)) h = null;
    const row = { date, sleepH: h, sleepScore: map.score != null ? num(r[map.score]) : null, restingHr: map.rhr != null ? num(r[map.rhr]) : null, hrv: map.hrv != null ? num(r[map.hrv]) : null,
      bedtime: start?.time || null, wakeTime: end?.time || null, deviceRecovery: map.recovery != null ? num(r[map.recovery]) : null };
    if (row.sleepScore > 100) row.sleepScore = null;
    if (row.restingHr && (row.restingHr < 25 || row.restingHr > 130)) row.restingHr = null;
    if (row.hrv && row.hrv > 300) row.hrv = null;
    if (Object.entries(row).every(([k, v]) => k === 'date' || v == null)) { skipped++; continue; }
    const prev = by.get(date);
    if (!prev) { by.set(date, row); continue; }
    const longer = (row.sleepH || 0) > (prev.sleepH || 0);
    by.set(date, { date, sleepH: prev.sleepH != null || row.sleepH != null ? (prev.sleepH || 0) + (row.sleepH || 0) : null, sleepScore: prev.sleepScore ?? row.sleepScore, restingHr: Math.min(prev.restingHr || 999, row.restingHr || 999) % 999 || null,
      hrv: prev.hrv ?? row.hrv, bedtime: longer ? row.bedtime ?? prev.bedtime : prev.bedtime ?? row.bedtime, wakeTime: longer ? row.wakeTime ?? prev.wakeTime : prev.wakeTime ?? row.wakeTime, deviceRecovery: prev.deviceRecovery ?? row.deviceRecovery });
  }
  const label = { date: 'date', stamp: 'date', end: 'wake time', start: 'bedtime', sleep: 'sleep', inBed: 'time in bed', score: 'sleep score', rhr: 'resting heart rate', hrv: 'HRV', recovery: 'recovery score' };
  const found = Object.entries(label).filter(([k]) => map[k] != null).map(([k, l]) => `${l} (“${header[map[k]].trim()}”)`);
  const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  const rows = [...by.values()].map((r) => ({ ...r, sleepH: round1(r.sleepH), hrv: r.hrv == null ? null : Math.round(r.hrv), restingHr: r.restingHr == null ? null : Math.round(r.restingHr) }))
    .map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v != null))).sort((a, b) => a.date.localeCompare(b.date));
  return { rows, found, skipped, header };
}
