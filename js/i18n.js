// Languages. The app's code writes English; after every render a pass over the page's text
// nodes (and placeholder, title and aria-label attributes) swaps in the chosen language from a
// dictionary of exact strings, plus a few patterns for text with numbers in it. Anything not in
// the dictionary stays in English, so a partial translation is still usable. Sheets and toasts
// are covered too: a MutationObserver translates whatever is added to the page.
//
// What people type (food names, notes, chat) is never translated: containers marked
// translate="no" are skipped. Dictionaries live in js/i18n/<code>.js; CONTRIBUTING.md explains
// how to add a language and how to list the strings a screen still shows in English.
import { setLocale } from './lib/dates.js';

export const LANGS = [['en', 'English'], ['es', 'Español']];
const KEY = 'ofc.lang';
const SKIP = '[translate="no"],.notranslate,script,style,textarea,code,pre,[contenteditable="true"]';
const ATTRS = ['placeholder', 'title', 'aria-label'];

let lang = 'en';
let dict = null, patterns = [], observer = null;
const textDone = new WeakMap(); // text node → { en, out }
const attrDone = new WeakMap(); // element → { [attr]: { en, out } }
const missing = new Map();
const collecting = () => { try { return localStorage.getItem('ofc.i18nMissing') === '1'; } catch { return false; } };

export const current = () => lang;
export const label = (code = lang) => LANGS.find(([c]) => c === code)?.[1] || code;

export function detect() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* storage blocked */ }
  if (saved && LANGS.some(([c]) => c === saved)) return saved;
  const nav = (globalThis.navigator?.language || 'en').slice(0, 2).toLowerCase();
  return LANGS.some(([c]) => c === nav) ? nav : 'en';
}

// One string, for text that never reaches the page (titles, files, calendar events).
export function t(s) {
  if (!dict || s == null) return s;
  const r = lookup(String(s));
  return r == null ? s : r;
}

// An HTML string translated the same way the page is (used for files the app writes).
export function translateHtml(s) {
  if (!dict) return String(s);
  const tpl = document.createElement('template');
  tpl.innerHTML = String(s);
  walk(tpl.content);
  return tpl.innerHTML;
}

function lookup(raw) {
  const k = raw.replace(/\s+/g, ' ').trim();
  if (!k) return null;
  if (dict.has(k)) return dict.get(k);
  for (const [re, rep] of patterns) {
    const m = k.match(re);
    if (m) { const out = typeof rep === 'function' ? rep(m, tr) : k.replace(re, rep); if (out != null) return out; }
  }
  const p = k.match(/^(.*?)(\s*[.:!?…·,]+)$/); // "Saved." when "Saved" is known
  if (p && dict.has(p[1])) return dict.get(p[1]) + p[2];
  return null;
}
const tr = (s) => { const r = lookup(s); return r == null ? s : r; };

function textNode(n) {
  const v = n.nodeValue;
  if (!v || !/[A-Za-z]/.test(v)) return;
  const done = textDone.get(n);
  if (done && done.out === v) return;
  const out = lookup(v);
  if (out == null) {
    if (collecting()) { const k = v.replace(/\s+/g, ' ').trim(); if (k.length > 1 && /[a-z]/i.test(k)) missing.set(k, (missing.get(k) || 0) + 1); }
    return;
  }
  const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
  const next = lead + out + trail;
  textDone.set(n, { en: v, out: next });
  n.nodeValue = next;
}

function attrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v || !/[A-Za-z]/.test(v)) continue;
    const rec = attrDone.get(el) || {};
    if (rec[a]?.out === v) continue;
    const out = lookup(v);
    if (out == null) continue;
    rec[a] = { en: v, out };
    attrDone.set(el, rec);
    el.setAttribute(a, out);
  }
}

function walk(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  if (root.nodeType === 1) attrs(root);
  for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.nodeType === 3) textNode(n); else attrs(n); }
}

const skipped = (n) => { const el = n.nodeType === 1 ? n : n.parentElement; return !el || !!el.closest(SKIP); };

function start() {
  if (observer) return;
  observer = new MutationObserver((list) => {
    if (!dict) return;
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach((n) => { if ((n.nodeType === 1 || n.nodeType === 3) && !skipped(n)) n.nodeType === 3 ? textNode(n) : walk(n); });
      else if (m.type === 'characterData') { if (!skipped(m.target)) textNode(m.target); }
      else if (m.type === 'attributes' && !skipped(m.target)) attrs(m.target);
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

function restore(root = document.body) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = w.currentNode; n; n = w.nextNode()) {
    if (n.nodeType === 3) { const d = textDone.get(n); if (d && d.out === n.nodeValue) n.nodeValue = d.en; textDone.delete(n); }
    else { const rec = attrDone.get(n); if (rec) { for (const [a, d] of Object.entries(rec)) if (n.getAttribute(a) === d.out) n.setAttribute(a, d.en); attrDone.delete(n); } }
  }
}

// Switch language. save=false on start-up (keeps following the browser until someone picks).
export async function use(code, { save = true } = {}) {
  if (!LANGS.some(([c]) => c === code)) code = 'en';
  if (save) { try { localStorage.setItem(KEY, code); } catch { /* storage blocked */ } }
  lang = code;
  const dom = typeof document !== 'undefined';
  if (dom) document.documentElement.lang = code;
  setLocale(code === 'en' ? ((globalThis.navigator?.language || '').startsWith('en') ? undefined : 'en') : code);
  if (code === 'en') { dict = null; patterns = []; if (dom) restore(); return; }
  const mod = await import(`./i18n/${code}.js`);
  dict = new Map(Object.entries(mod.strings));
  patterns = mod.patterns || [];
  if (dom) { walk(document.body); start(); }
}

export const init = () => use(detect(), { save: false }).catch((e) => console.warn('language', e));

// For translators: localStorage.setItem('ofc.i18nMissing', '1'), reload, use the app, then
// copy(ofcI18n.missing()) in the console to get the English strings still shown untranslated.
globalThis.ofcI18n = {
  missing: () => JSON.stringify(Object.fromEntries([...missing.keys()].sort().map((k) => [k, ''])), null, 2),
  count: () => missing.size,
  clear: () => missing.clear(),
};
