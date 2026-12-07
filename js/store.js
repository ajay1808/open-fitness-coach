// Local-first record store on IndexedDB (falls back to memory if IndexedDB is unavailable).
import { nowIso } from './lib/dates.js';
import { shardOf, uid, newer } from './lib/records.js';

const DB_NAME = 'open-fitness-coach';
const DB_VER = 1;
let db = null;
const mem = new Map();
const meta = new Map();
const listeners = new Set();
let persistent = true;

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('records')) d.createObjectStore('records', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function init() {
  try {
    db = await openDb();
    const tx = db.transaction(['records', 'meta'], 'readonly');
    const [recs, metas] = await Promise.all([req(tx.objectStore('records').getAll()), req(tx.objectStore('meta').getAll())]);
    recs.forEach((r) => mem.set(r.id, r));
    metas.forEach((m) => meta.set(m.key, m.value));
  } catch (e) {
    console.warn('IndexedDB unavailable, data will not persist', e);
    persistent = false;
  }
}

export const isPersistent = () => persistent;

async function writeIdb(store, values) {
  if (!db) return;
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  values.forEach((v) => os.put(v));
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}

export function getMeta(key, dflt = null) { return meta.has(key) ? meta.get(key) : dflt; }
export async function setMeta(key, value) { meta.set(key, value); await writeIdb('meta', [{ key, value }]); }

function emit(change) { listeners.forEach((fn) => { try { fn(change); } catch (e) { console.error(e); } }); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

async function markDirty(shards) {
  const dirty = new Set(getMeta('dirty', []));
  shards.forEach((s) => dirty.add(s));
  await setMeta('dirty', [...dirty]);
}

// ---- reads ----
export const get = (id) => { const r = mem.get(id); return r && !r.deleted ? r : null; };
export function all(kind) {
  const out = [];
  for (const r of mem.values()) if (!r.deleted && (!kind || r.kind === kind)) out.push(r);
  return out;
}
export const allRaw = () => [...mem.values()];
export function byDate(kind, date) { return all(kind).filter((r) => r.date === date); }
export function between(kind, from, to) {
  return all(kind).filter((r) => r.date && r.date >= from && r.date <= to).sort((a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || ''));
}
export function inShard(shard) { return [...mem.values()].filter((r) => shardOf(r) === shard); }
export function shards() { return [...new Set([...mem.values()].map(shardOf))]; }

// ---- writes ----
export async function put(rec, { silent = false } = {}) { return (await putMany([rec], { silent }))[0]; }

export async function putMany(recs, { silent = false } = {}) {
  const ts = nowIso();
  const out = recs.map((r) => ({ ...r, id: r.id || uid(r.kind || 'r'), updatedAt: ts }));
  const touched = new Set();
  for (const r of out) {
    const prev = mem.get(r.id);
    // a record moved to another month: its old shard must be rewritten without it
    if (prev && shardOf(prev) !== shardOf(r)) touched.add(shardOf(prev));
    mem.set(r.id, r);
    touched.add(shardOf(r));
  }
  await writeIdb('records', out);
  await markDirty(touched);
  if (!silent) emit({ type: 'put', records: out });
  return out;
}

export async function remove(id) {
  const r = mem.get(id);
  if (!r) return;
  const tomb = { id: r.id, kind: r.kind, date: r.date, deleted: true, updatedAt: nowIso() };
  mem.set(id, tomb);
  await writeIdb('records', [tomb]);
  await markDirty([shardOf(tomb)]);
  emit({ type: 'remove', id });
}

// Apply records that came from elsewhere (sync, import). Newer wins; does not mark dirty.
export async function applyIncoming(records, { markShardsDirty = false } = {}) {
  const changed = [];
  for (const r of records) {
    if (!r || !r.id) continue;
    const l = mem.get(r.id);
    if (!l || newer(r, l)) { mem.set(r.id, r); changed.push(r); }
  }
  if (changed.length) {
    await writeIdb('records', changed);
    if (markShardsDirty) await markDirty(new Set(changed.map(shardOf)));
    emit({ type: 'incoming', records: changed });
  }
  return changed.length;
}

export function exportAll() {
  return { schema: 'open-fitness-coach/1', exportedAt: nowIso(), records: allRaw() };
}

export async function wipe() {
  mem.clear(); meta.clear();
  if (db) {
    const tx = db.transaction(['records', 'meta'], 'readwrite');
    tx.objectStore('records').clear(); tx.objectStore('meta').clear();
    await new Promise((res) => { tx.oncomplete = res; });
  }
  emit({ type: 'wipe' });
}

// ---- device-only settings (never synced): API keys, tokens, UI prefs ----
const LS = 'ofc.';
export function local(key, dflt = null) {
  try { const v = localStorage.getItem(LS + key); return v == null ? dflt : JSON.parse(v); } catch { return dflt; }
}
export function setLocal(key, value) {
  try { if (value == null) localStorage.removeItem(LS + key); else localStorage.setItem(LS + key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

// Convenience singletons
export const profile = () => get('profile');
export const prefs = () => get('prefs') || { id: 'prefs', kind: 'prefs' };
