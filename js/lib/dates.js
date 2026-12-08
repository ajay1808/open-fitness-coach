// Local-date helpers. Dates are 'YYYY-MM-DD' strings in the user's local time zone.
export const pad = (n) => String(n).padStart(2, '0');
// The app's language for dates and times (i18n.js sets it); undefined means the browser's own.
export let LOCALE;
export const setLocale = (l) => { LOCALE = l || undefined; };
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
export const parseYmd = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000); // b - a
export const dow = (s) => parseYmd(s).getDay(); // 0 = Sunday
export const mondayOf = (s) => addDays(s, -((dow(s) + 6) % 7));
export const nowIso = () => new Date().toISOString();
export const hhmm = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function fmtDate(s, style = 'short') {
  const d = parseYmd(s);
  if (style === 'long') return d.toLocaleDateString(LOCALE, { weekday: 'long', month: 'long', day: 'numeric' });
  if (style === 'day') return d.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric' });
  if (style === 'md') return d.toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' });
  if (style === 'full') return d.toLocaleDateString(LOCALE, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  return d.toLocaleDateString(LOCALE, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function relDay(s, ref = today()) {
  const n = diffDays(ref, s);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return fmtDate(s);
}

export function range(from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function fmtDuration(sec) {
  if (sec == null || isNaN(sec)) return '–';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

export function parseDuration(str) {
  if (str == null) return null;
  const parts = String(str).trim().split(':').map(Number);
  if (parts.some(isNaN)) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0) * (parts.length === 1 ? 60 : 1);
}

export const weeksBetween = (a, b) => Math.floor(diffDays(mondayOf(a), mondayOf(b)) / 7);
