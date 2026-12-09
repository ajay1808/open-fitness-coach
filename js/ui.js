// Shared UI: icons, sheets, toasts, unit formatting, and small SVG charts with hover tooltips.
import { html, raw, esc, round, clamp } from './lib/html.js';
import { parseYmd, fmtDate, LOCALE } from './lib/dates.js';
import * as store from './store.js';

// ---------- DOM helpers ----------
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- icons (paths adapted from Lucide, ISC license) ----------
const P = {
  phone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  today: '<path d="M3 17h4l3-9 4 12 3-7h4"/>',
  food: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
  train: '<path d="m6.5 6.5 11 11"/><path d="m21 21-1-1"/><path d="m3 3 1 1"/><path d="m18 22 4-4"/><path d="m2 6 4-4"/><path d="m3 10 7-7"/><path d="m14 21 7-7"/>',
  run: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
  progress: '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  coach: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  settings: '<line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  barcode: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M8 7v10"/><path d="M12 7v10"/><path d="M17 7v10"/>',
  mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  wind: '<path d="M17.7 7.7a2.5 2.5 0 1 1 1.8 4.3H2"/><path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  sparkles: '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  edit: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  refresh: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  drop: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" x2="12" y1="2" y2="15"/>',
  heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
  ball: '<circle cx="12" cy="12" r="10"/><path d="m12 7 4.5 3.3-1.7 5.2H9.2l-1.7-5.2Z"/>',
  leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  route: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15"/><path d="M15 6v15"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  dollar: '<line x1="12" x2="12" y1="2" y2="22"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  shoe: '<path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z"/><path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z"/><path d="M16 17h4"/><path d="M4 13h4"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
  bike: '<circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>',
  waves: '<path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/><path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
  undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
  swap: '<path d="m16 3 4 4-4 4"/><path d="M20 7H4"/><path d="m8 21-4-4 4-4"/><path d="M4 17h16"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11"/>',
};
export const icon = (name, size = 22, cls = '') => raw(`<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.info}</svg>`);

const TONE_ICON = { praise: 'check', warning: 'alert', alert: 'alert', nudge: 'zap', info: 'info' };
export const msgList = (msgs = []) => msgs.map((m) => html`<div class="msg ${m.tone}">${icon(TONE_ICON[m.tone] || 'info', 18, 'ic')}<div>${m.text}</div></div>`);

// ---------- units ----------
const imperial = () => (store.profile()?.units || 'metric') === 'imperial';
export const U = {
  imperial,
  w: (kg, d = 1) => (kg == null ? '–' : imperial() ? `${round(kg * 2.20462, d)} lb` : `${round(kg, d)} kg`),
  wOut: (kg) => (kg == null ? '' : imperial() ? round(kg * 2.20462, 1) : round(kg, 1)),
  wIn: (v) => (v === '' || v == null ? null : imperial() ? Number(v) / 2.20462 : Number(v)),
  wUnit: () => (imperial() ? 'lb' : 'kg'),
  d: (km, d = 1) => (km == null ? '–' : imperial() ? `${round(km / 1.609344, d)} mi` : `${round(km, d)} km`),
  dOut: (km) => (km == null ? '' : imperial() ? round(km / 1.609344, 2) : round(km, 2)),
  dIn: (v) => (v === '' || v == null ? null : imperial() ? Number(v) * 1.609344 : Number(v)),
  dUnit: () => (imperial() ? 'mi' : 'km'),
  len: (cm, d = 1) => (cm == null ? '–' : imperial() ? `${round(cm / 2.54, d)} in` : `${round(cm, d)} cm`),
  lenOut: (cm) => (cm == null ? '' : imperial() ? round(cm / 2.54, 1) : round(cm, 1)),
  lenIn: (v) => (v === '' || v == null ? null : imperial() ? Number(v) * 2.54 : Number(v)),
  lenUnit: () => (imperial() ? 'in' : 'cm'),
  units: () => (imperial() ? 'imperial' : 'metric'),
};
export const usd = (v) => (v == null ? '–' : v < 0.01 && v > 0 ? `<$0.01` : `$${v.toFixed(2)}`);

// ---------- toast ----------
let toastEl = null, toastTimer = null;
export function toast(text, { action = null, onAction = null, ms = 3800 } = {}) {
  if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.appendChild(toastEl); }
  toastEl.innerHTML = String(html`<span>${text}</span>${action ? html`<button type="button">${action}</button>` : ''}`);
  if (action) toastEl.querySelector('button').onclick = () => { hide(); onAction?.(); };
  requestAnimationFrame(() => toastEl.classList.add('show'));
  clearTimeout(toastTimer);
  const hide = () => toastEl.classList.remove('show');
  toastTimer = setTimeout(hide, ms);
}

// ---------- bottom sheet / modal ----------
const openSheets = [];
export const sheetOpen = () => openSheets.length > 0;
export function sheet({ title, body, footer = null, onMount = null, onClose = null, label = null }) {
  const host = document.getElementById('sheets');
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const el = document.createElement('section');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', label || (typeof title === 'string' ? title : 'Dialog'));
  const prevFocus = document.activeElement;
  const draw = (b = body, f = footer) => {
    el.innerHTML = String(html`<div class="grab"></div><header><h2>${title}</h2><button class="icon-btn" data-close type="button" aria-label="Close">${icon('x')}</button></header>
      <div class="body">${b}</div>${f ? html`<footer>${f}</footer>` : ''}`);
  };
  draw();
  host.append(scrim, el);
  document.body.style.overflow = 'hidden';
  let closed = false;
  const api = {
    el,
    close(result) {
      if (closed) return; closed = true;
      el.classList.remove('open'); scrim.classList.remove('open');
      const i = openSheets.indexOf(api); if (i >= 0) openSheets.splice(i, 1);
      setTimeout(() => { el.remove(); scrim.remove(); if (!openSheets.length) document.body.style.overflow = ''; }, 320);
      document.removeEventListener('keydown', onKey); removeEventListener('hashchange', onRoute);
      prevFocus?.focus?.({ preventScroll: true });
      onClose?.(result);
    },
    redraw(b, f) { draw(b, f); onMount?.(el, api); },
    body: () => el.querySelector('.body'),
  };
  const onKey = (e) => { if (e.key === 'Escape' && openSheets.at(-1) === api) api.close(); };
  document.addEventListener('keydown', onKey);
  // Going to another screen (back button, a link) closes the sheet; a change of ?options doesn't.
  const route = () => location.hash.split('?')[0], at = route();
  const onRoute = () => { if (route() !== at) api.close(); };
  addEventListener('hashchange', onRoute);
  scrim.addEventListener('click', () => api.close());
  el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) api.close(); });
  openSheets.push(api);
  onMount?.(el, api);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.classList.add('open'); scrim.classList.add('open');
    const f = el.querySelector('[autofocus]');
    if (f) f.focus({ preventScroll: true }); else el.querySelector('[data-close]').focus({ preventScroll: true });
  }));
  return api;
}

export function confirmSheet(text, { ok = 'Confirm', danger = false, title = 'Are you sure?' } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const s = sheet({ title, body: html`<p>${text}</p>`, footer: html`<button class="btn ghost" data-close type="button">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok type="button">${ok}</button>`,
      onMount: (el) => { el.querySelector('[data-ok]').onclick = () => { answered = true; s.close(); resolve(true); }; },
      onClose: () => { if (!answered) resolve(false); } });
  });
}

// Run an async action with a busy button; shows errors as a toast.
export async function busy(btn, fn, label = 'Working…') {
  const prev = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = String(html`<span class="typing"><i></i><i></i><i></i></span> ${label}`); }
  try { return await fn(); } catch (e) { console.error(e); toast(e.message || 'Something went wrong'); return undefined; } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = prev; } }
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') { if (el.dataset.multi != null) { (out[el.name] ||= []); if (el.checked) out[el.name].push(el.dataset.t === 'num' ? Number(el.value) : el.value); } else out[el.name] = el.checked; continue; }
    if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; continue; }
    out[el.name] = el.dataset.t === 'num' ? (el.value === '' ? null : Number(el.value)) : el.value.trim();
  }
  return out;
}

// Segmented control: <div class="seg" data-seg="name">…buttons with data-v
export const seg = (name, options, value) => html`<div class="seg ${options.every(([, l]) => String(l).length <= 7) ? 'short' : ''}" role="radiogroup" data-seg="${name}">${options.map(([v, l]) => html`<button type="button" role="radio" aria-checked="${String(v) === String(value)}" class="${String(v) === String(value) ? 'on' : ''}" data-v="${v}">${l}</button>`)}</div>`;
export function bindSegs(root, onChange) {
  root._segChange = onChange;
  if (root._segBound) return;
  root._segBound = true;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('.seg button'); if (!b || !root.contains(b)) return;
    const g = b.closest('.seg');
    g.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
    root._segChange?.(g.dataset.seg, b.dataset.v, b);
  });
}
export const segVal = (root, name) => root.querySelector(`.seg[data-seg="${name}"] button.on`)?.dataset.v ?? null;

// ---------- progress ring (used on the gradient hero) ----------
export function ring({ pct, value, label, over = false }) {
  const r = 26, C = 2 * Math.PI * r;
  const p = clamp(pct || 0, 0, 1);
  return html`<div class="ring" role="img" aria-label="${label}: ${value}">
    <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" fill="none" stroke="rgb(255 255 255 / .28)" stroke-width="7"/>
    <circle cx="32" cy="32" r="${r}" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" transform="rotate(-90 32 32)" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}" data-off="${(C * (1 - p)).toFixed(1)}"/>
    ${over ? raw('<circle cx="52" cy="12" r="6" fill="#fff"/><text x="52" y="15.5" text-anchor="middle" font-size="10" font-weight="700" fill="#f2461f">!</text>') : ''}</svg>
    <span class="rv">${value}</span><span class="rl">${label}</span></div>`;
}
export function animateRings(root, animate = true) {
  const circles = $$('circle[data-off]', root);
  const set = () => circles.forEach((c) => { c.style.strokeDashoffset = c.dataset.off; });
  if (!animate) { circles.forEach((c) => { c.style.transition = 'none'; }); set(); requestAnimationFrame(() => circles.forEach((c) => { c.style.transition = ''; })); return; }
  requestAnimationFrame(() => requestAnimationFrame(set));
}

// ---------- meters ----------
export function meter({ label, value, lo, hi = null, max = null, unit = '', status = null }) {
  const top = max || Math.max(hi || lo, value) * 1.15 || 1;
  const w = clamp((value / top) * 100, 0, 100);
  const st = status || (value >= lo && (hi == null || value <= hi) ? 'good' : value < lo ? 'warning' : 'serious');
  const color = st === 'good' ? 'var(--good)' : st === 'warning' ? 'var(--lagoon)' : 'var(--bad)';
  return html`<div class="meter"><div class="lab"><span>${label}</span><span class="num">${round(value)}${unit} <span class="muted small">/ ${lo}${hi ? `–${hi}` : '+'}${unit}</span></span></div>
    <div class="bar" role="meter" aria-valuenow="${round(value)}" aria-valuemin="0" aria-valuemax="${round(top)}" aria-label="${label}"><i style="width:${w}%;background:${color}"></i><b style="left:${clamp((lo / top) * 100, 0, 100)}%"></b>${hi ? raw(`<b style="left:${clamp((hi / top) * 100, 0, 100)}%"></b>`) : ''}</div></div>`;
}

// ---------- charts ----------
const NS = 'http://www.w3.org/2000/svg';
function niceStep(span, n = 4) {
  const raw = span / n, mag = 10 ** Math.floor(Math.log10(raw || 1)), f = raw / mag;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag;
}
const observers = new WeakMap();
function observe(el, draw) {
  observers.get(el)?.disconnect();
  let w = 0;
  const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; draw(); } });
  ro.observe(el);
  observers.set(el, ro);
}
function tipFor(el) {
  let tip = el.querySelector('.tip');
  if (!tip) { tip = document.createElement('div'); tip.className = 'tip'; el.appendChild(tip); }
  return tip;
}
function placeTip(el, tip, x, y, content) {
  tip.innerHTML = content;
  const W = el.clientWidth, tw = tip.offsetWidth || 120;
  tip.style.left = `${clamp(x, tw / 2 + 2, W - tw / 2 - 2)}px`;
  tip.style.top = `${Math.max(y, 8)}px`;
  tip.classList.add('show');
}

// series: [{ name, color, points: [{x:'YYYY-MM-DD', y}], dots?:bool, line?:bool, dashed?:bool }]
// band: { lo, hi } constant target band, or bandPoints: [{x, lo, hi}]
export function lineChart(el, { series, yFmt = (v) => round(v, 1), band = null, bandPoints = null, yPad = 0.1, label = 'Chart', minSpanDays = 6 }) {
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', label);
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    const pts = series.flatMap((s) => s.points.filter((p) => p.y != null && !isNaN(p.y)));
    el.querySelector('svg')?.remove();
    if (!pts.length) { el.innerHTML = '<div class="empty small">No data yet</div>'; return; }
    el.querySelector('.empty')?.remove();
    const t = (d) => +parseYmd(d);
    let x0 = Math.min(...pts.map((p) => t(p.x))), x1 = Math.max(...pts.map((p) => t(p.x)));
    if (x1 - x0 < minSpanDays * 864e5) { const mid = (x0 + x1) / 2; x0 = mid - minSpanDays * 432e5; x1 = mid + minSpanDays * 432e5; }
    const ys = pts.map((p) => p.y);
    if (band) ys.push(band.lo, band.hi);
    (bandPoints || []).forEach((b) => ys.push(b.lo, b.hi));
    let y0 = Math.min(...ys), y1 = Math.max(...ys);
    const pad = (y1 - y0 || Math.abs(y1) || 1) * yPad; y0 -= pad; y1 += pad;
    const step = niceStep(y1 - y0); y0 = Math.floor(y0 / step) * step; y1 = Math.ceil(y1 / step) * step;
    const labels = series.length > 1 && series.length <= 4;
    const m = { l: 8 + Math.max(...[y0, y1].map((v) => String(yFmt(v)).length)) * 6.5, r: labels ? 64 : 14, t: 10, b: 22 };
    const X = (d) => m.l + ((t(d) - x0) / (x1 - x0)) * (W - m.l - m.r);
    const Y = (v) => m.t + (1 - (v - y0) / (y1 - y0)) * (H - m.t - m.b);
    let s = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}"><g class="grid">`;
    for (let v = y0; v <= y1 + 1e-9; v += step) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/>`;
    s += '</g><g class="axis">';
    for (let v = y0; v <= y1 + 1e-9; v += step) s += `<text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(yFmt(round(v, 6)))}</text>`;
    const xt = [x0, (x0 + x1) / 2, x1];
    xt.forEach((ms, i) => { const d = new Date(ms); const lab = d.toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' }); s += `<text x="${m.l + ((ms - x0) / (x1 - x0)) * (W - m.l - m.r)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}">${lab}</text>`; });
    s += '</g>';
    if (band) s += `<rect x="${m.l}" width="${W - m.l - m.r}" y="${Y(band.hi)}" height="${Math.max(1, Y(band.lo) - Y(band.hi))}" fill="var(--good)" opacity=".1" rx="4"/>`;
    if (bandPoints?.length) {
      const bp = [...bandPoints].sort((a, b) => a.x.localeCompare(b.x));
      const top = bp.map((b) => `${X(b.x)},${Y(b.hi)}`), bot = bp.slice().reverse().map((b) => `${X(b.x)},${Y(b.lo)}`);
      s += `<polygon points="${[...top, ...bot].join(' ')}" fill="var(--good)" opacity=".1"/>`;
    }
    const sorted = series.map((sr) => ({ ...sr, points: sr.points.filter((p) => p.y != null && !isNaN(p.y)).sort((a, b) => a.x.localeCompare(b.x)) }));
    for (const sr of sorted) {
      if (sr.line !== false && sr.points.length > 1) s += `<path d="${sr.points.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join('')}" fill="none" stroke="${sr.color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${sr.dashed ? 'stroke-dasharray="5 5"' : ''}/>`;
      if (sr.dots || sr.points.length === 1) sr.points.forEach((p) => { s += `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${sr.dots === 'small' ? 3 : 4}" fill="${sr.color}" stroke="var(--card)" stroke-width="2" ${sr.dotOpacity ? `opacity="${sr.dotOpacity}"` : ''}/>`; });
    }
    if (labels) {
      const placed = [];
      sorted.forEach((sr) => {
        const last = sr.points.at(-1); if (!last) return;
        let y = Y(last.y) + 4;
        while (placed.some((py) => Math.abs(py - y) < 13)) y += 13;
        placed.push(y);
        s += `<text x="${W - m.r + 6}" y="${y}" font-size="11" fill="var(--muted)" font-weight="600">${esc(sr.name)}</text>`;
      });
    }
    s += `<line class="xh" y1="${m.t}" y2="${H - m.b}" stroke="var(--muted)" stroke-dasharray="3 3" opacity="0"/><g class="hd"></g>`;
    s += `<rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent" style="cursor:crosshair;touch-action:pan-y"/></svg>`;
    el.insertAdjacentHTML('afterbegin', s);
    const svg = el.querySelector('svg'), xh = svg.querySelector('.xh'), hd = svg.querySelector('.hd'), tip = tipFor(el);
    const dates = [...new Set(sorted.flatMap((sr) => sr.points.map((p) => p.x)))].sort();
    const move = (ev) => {
      const r = svg.getBoundingClientRect();
      const px = ev.clientX - r.left;
      const ms = x0 + ((px - m.l) / (W - m.l - m.r)) * (x1 - x0);
      const d = dates.reduce((b, x) => (Math.abs(t(x) - ms) < Math.abs(t(b) - ms) ? x : b), dates[0]);
      const cx = X(d);
      xh.setAttribute('x1', cx); xh.setAttribute('x2', cx); xh.setAttribute('opacity', '.6');
      let dots = '', rows = '', minY = H;
      sorted.forEach((sr) => { const p = sr.points.find((q) => q.x === d); if (!p) return; const cy = Y(p.y); minY = Math.min(minY, cy); dots += `<circle cx="${cx}" cy="${cy}" r="5" fill="${sr.color}" stroke="var(--card)" stroke-width="2"/>`; rows += `<div><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${sr.color};margin-right:6px"></i>${esc(sr.name)}: <b>${esc(yFmt(p.y))}</b></div>`; });
      hd.innerHTML = dots;
      placeTip(el, tip, cx, minY - 8, `<div class="muted small">${esc(fmtDate(d))}</div>${rows}`);
    };
    const leave = () => { xh.setAttribute('opacity', '0'); hd.innerHTML = ''; tip.classList.remove('show'); };
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerdown', move);
    svg.addEventListener('pointerleave', leave);
  };
  observe(el, draw);
  draw();
}

// bars: [{ label, value, ghost? (planned), tip?, highlight? }]
export function barChart(el, { bars, yFmt = (v) => round(v, 1), color = 'var(--s1)', ghostLabel = 'Planned', label = 'Bar chart' }) {
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', label);
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    el.querySelector('svg')?.remove();
    if (!bars.length) { el.innerHTML = '<div class="empty small">No data yet</div>'; return; }
    const top = Math.max(1, ...bars.map((b) => Math.max(b.value || 0, b.ghost || 0)));
    const step = niceStep(top); const y1 = Math.ceil(top / step) * step;
    const m = { l: 34, r: 8, t: 10, b: 22 };
    const n = bars.length, slot = (W - m.l - m.r) / n, bw = Math.max(4, Math.min(36, slot - 4));
    const Y = (v) => m.t + (1 - v / y1) * (H - m.t - m.b);
    const base = Y(0);
    let s = `<svg xmlns="${NS}" viewBox="0 0 ${W} ${H}"><g class="grid">`;
    for (let v = 0; v <= y1 + 1e-9; v += step) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}"/>`;
    s += '</g><g class="axis">';
    for (let v = 0; v <= y1 + 1e-9; v += step) s += `<text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(yFmt(v))}</text>`;
    const every = Math.ceil(n / 6);
    bars.forEach((b, i) => { if (i % every === 0 || i === n - 1) s += `<text x="${m.l + slot * i + slot / 2}" y="${H - 5}" text-anchor="middle">${esc(b.label)}</text>`; });
    s += '</g>';
    const rTop = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`; };
    bars.forEach((b, i) => {
      const x = m.l + slot * i + (slot - bw) / 2;
      if (b.ghost) { const gy = Y(b.ghost); s += `<rect x="${x + 0.75}" y="${gy}" width="${bw - 1.5}" height="${Math.max(0, base - gy)}" rx="4" fill="none" stroke="var(--faint)" stroke-dasharray="3 3"/>`; }
      if (b.value > 0) { const y = Y(b.value); s += `<path d="${rTop(x, y, bw, base - y)}" fill="${b.color || color}" ${b.dim ? 'opacity=".45"' : ''}/>`; }
    });
    s += `<line x1="${m.l}" x2="${W - m.r}" y1="${base}" y2="${base}" stroke="var(--line)"/>`;
    bars.forEach((b, i) => { s += `<rect data-i="${i}" x="${m.l + slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/>`; });
    s += '</svg>';
    el.insertAdjacentHTML('afterbegin', s);
    const svg = el.querySelector('svg'), tip = tipFor(el);
    svg.addEventListener('pointermove', (ev) => {
      const i = ev.target.dataset?.i; if (i == null) return;
      const b = bars[i];
      placeTip(el, tip, m.l + slot * i + slot / 2, Y(Math.max(b.value || 0, b.ghost || 0)) - 6, b.tip || `<div class="muted small">${esc(b.label)}</div><b>${esc(yFmt(b.value || 0))}</b>${b.ghost ? `<div class="muted small">${ghostLabel}: ${esc(yFmt(b.ghost))}</div>` : ''}`);
    });
    svg.addEventListener('pointerleave', () => tip.classList.remove('show'));
  };
  observe(el, draw);
  draw();
}

export const legend = (items) => html`<div class="legend">${items.map(([c, l, dashed]) => html`<span><i style="background:${dashed ? 'transparent' : c};${dashed ? `border:2px dashed ${c};` : ''}"></i>${l}</span>`)}</div>`;

// ---------- misc ----------
// integrity: an SRI hash ("sha384-…") for files from a CDN, so changed bytes are refused.
export function loadScript(src, integrity = null) {
  return new Promise((res, rej) => {
    if (document.querySelector(`script[src="${src}"]`)) { res(); return; }
    const s = document.createElement('script'); s.src = src; s.async = true; s.crossOrigin = 'anonymous';
    if (integrity) s.integrity = integrity;
    s.onload = res; s.onerror = () => rej(new Error(`Could not load ${src}`));
    document.head.appendChild(s);
  });
}
export function loadCss(href, integrity = null) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href;
  if (integrity) { l.integrity = integrity; l.crossOrigin = 'anonymous'; }
  document.head.appendChild(l);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copy failed: select and copy manually'); }
}

export function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Print a piece of HTML on its own; the print dialog's "Save as PDF" makes the file. The app hides
// while printing (css: body.printing) and comes back afterwards.
export function printHtml(content, { title = document.title } = {}) {
  let root = document.getElementById('print-root');
  if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.append(root); }
  root.innerHTML = String(content);
  const before = document.title;
  document.title = title; // becomes the PDF's file name in most browsers
  document.body.classList.add('printing');
  const done = () => {
    document.body.classList.remove('printing'); root.innerHTML = ''; document.title = before;
    window.removeEventListener('afterprint', done); window.removeEventListener('hashchange', done);
  };
  window.addEventListener('afterprint', done);
  window.addEventListener('hashchange', done); // some mobile browsers never fire afterprint
  setTimeout(() => { try { window.print(); } catch { done(); } }, 60);
}

export const empty = (title, text, action = '') => html`<div class="empty"><h3>${title}</h3><p>${text}</p>${action}</div>`;
export { html, raw, esc, round };
