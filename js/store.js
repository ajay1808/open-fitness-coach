// Local-first record store on IndexedDB (falls back to memory if IndexedDB is unavailable).
//
// With a local account (account.js) each person on the device has their own database, encrypted
// with their own key: records are stored as one AES-GCM box per month shard, and settings and
// meta values (chat, sync state, keys and tokens) as encrypted boxes too. Only values that can't
// be serialised (CryptoKeys, folder handles) are stored as they are. Without an account (tools,
// tests, very old browsers) it works as before, unencrypted.
import { nowIso } from './lib/dates.js';
import { shardOf, uid, newer } from './lib/records.js';
import { encryptJson, decryptJson } from './lib/crypto.js';

export const LEGACY_DB = 'open-fitness-coach';
const DB_VER = 1;
let db = null;
let dataKey = null; // set when a user's encrypted store is open
const mem = new Map();
const meta = new Map();
const listeners = new Set();
let persistent = true;
let userLocal = null; // per-user device settings (keys, tokens, UI state), encrypted in meta '__local'

function req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

function openDb(name) {
  return new Promise((res, rej) => {
    const r = indexedDB.open(name, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('records')) d.createObjectStore('records', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'key' });
    };
    r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); res(r.result); }; // never block a delete
    r.onerror = () => rej(r.error);
  });
}

async function readAll(d) {
  const tx = d.transaction(['records', 'meta'], 'readonly');
  return Promise.all([req(tx.objectStore('records').getAll()), req(tx.objectStore('meta').getAll())]);
}

// Unencrypted store (no account): tools, tests and the one-time move into an account.
export async function init() {
  try {
    db = await openDb(LEGACY_DB);
    const [recs, metas] = await readAll(db);
    recs.forEach((r) => mem.set(r.id, r));
    metas.forEach((m) => meta.set(m.key, m.value));
  } catch (e) {
    console.warn('IndexedDB unavailable, data will not persist', e);
    persistent = false;
  }
}

// One person's encrypted store. Throws if the key doesn't open it.
export async function openUser({ name, key }) {
  db = await openDb(name);
  dataKey = key;
  mem.clear(); meta.clear();
  const [boxes, metas] = await readAll(db);
  for (const b of boxes) {
    const recs = await decryptJson(key, b);
    for (const r of recs) { const prev = mem.get(r.id); if (!prev || newer(r, prev)) mem.set(r.id, r); }
  }
  for (const m of metas) meta.set(m.key, m.value?.__enc ? await decryptJson(key, m.value) : m.value);
  userLocal = new Map(Object.entries(meta.get('__local') || {}));
}
// Closes the open person's store (after pending writes), so it can be deleted.
export async function close() {
  await queue.catch(() => {});
  db?.close();
  db = null; dataKey = null; userLocal = null;
  mem.clear(); meta.clear();
}
export const isEncrypted = () => !!dataKey;
export const isPersistent = () => persistent;

// Writes go one after another, so an older write can never land after a newer one.
let queue = Promise.resolve();
const serial = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };

async function writeIdb(storeName, values) {
  if (!db || !values.length) return;
  const tx = db.transaction(storeName, 'readwrite');
  const os = tx.objectStore(storeName);
  values.forEach((v) => os.put(v));
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
}

// Records: one encrypted box per month shard when an account is open, else one row per record.
function persist(records, shards) {
  if (!db) return Promise.resolve();
  if (!dataKey) return serial(() => writeIdb('records', records));
  return serial(async () => {
    const vals = [];
    for (const s of shards) vals.push({ id: s, ...(await encryptJson(dataKey, inShard(s))) });
    await writeIdb('records', vals);
  });
}

// Plain JSON values get encrypted; CryptoKeys, byte arrays and file handles are kept as they are.
const plain = (v) => v == null || typeof v !== 'object' || (Array.isArray(v) ? v.every(plain) : Object.getPrototypeOf(v) === Object.prototype && Object.values(v).every(plain));

export function getMeta(key, dflt = null) { return meta.has(key) ? meta.get(key) : dflt; }
export function setMeta(key, value) {
  meta.set(key, value);
  if (!db) return Promise.resolve();
  return serial(async () => writeIdb('meta', [{ key, value: dataKey && value != null && plain(value) ? { __enc: 1, ...(await encryptJson(dataKey, value)) } : value }]));
}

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

// ---------- undo ----------
// record() starts noting what each record looked like before it changed; stop() returns an undo()
// that puts every one of them back (records that didn't exist are removed). Used for "Undo" after
// logging, moving and deleting, and after each AI coach answer.
// skip: record kinds to leave out (AI spend records stay when an AI answer is undone).
const recorders = new Set();
const remember = (rec) => { for (const r of recorders) if (!r.has(rec.id) && !r.skip.has(rec.kind)) r.set(rec.id, mem.get(rec.id) || null); };
export function record({ skip = [] } = {}) {
  const seen = new Map();
  seen.skip = new Set(skip);
  recorders.add(seen);
  return {
    stop() {
      recorders.delete(seen);
      const changes = [...seen.entries()].filter(([id, prev]) => JSON.stringify(prev) !== JSON.stringify(mem.get(id) || null));
      if (!changes.length) return null;
      return async () => {
        const back = changes.filter(([, prev]) => prev && !prev.deleted).map(([, prev]) => prev);
        if (back.length) await putMany(back);
        for (const [id, prev] of changes) if (!prev || prev.deleted) await remove(id);
      };
    },
    count: () => seen.size,
  };
}
// Run fn and return { result, undo } (undo is null when nothing changed).
export async function undoable(fn) {
  const r = record();
  try { const result = await fn(); return { result, undo: r.stop() }; } catch (e) { r.stop(); throw e; }
}

export async function putMany(recs, { silent = false } = {}) {
  const ts = nowIso();
  const out = recs.map((r) => ({ ...r, id: r.id || uid(r.kind || 'r'), updatedAt: ts }));
  if (recorders.size) for (const r of out) remember(r);
  const touched = new Set();
  for (const r of out) {
    const prev = mem.get(r.id);
    // a record moved to another month: its old shard must be rewritten without it
    if (prev && shardOf(prev) !== shardOf(r)) touched.add(shardOf(prev));
    mem.set(r.id, r);
    touched.add(shardOf(r));
  }
  await persist(out, touched);
  await markDirty(touched);
  if (!silent) emit({ type: 'put', records: out });
  return out;
}

export async function remove(id) {
  const r = mem.get(id);
  if (!r) return;
  if (recorders.size) remember(r);
  const tomb = { id: r.id, kind: r.kind, date: r.date, deleted: true, updatedAt: nowIso() };
  mem.set(id, tomb);
  await persist([tomb], new Set([shardOf(tomb)]));
  await markDirty([shardOf(tomb)]);
  emit({ type: 'remove', id });
}

// Apply records that came from elsewhere (sync, import). Newer wins; does not mark dirty.
export async function applyIncoming(records, { markShardsDirty = false } = {}) {
  const changed = [];
  const touched = new Set();
  for (const r of records) {
    if (!r || !r.id) continue;
    const l = mem.get(r.id);
    if (!l || newer(r, l)) {
      if (l && shardOf(l) !== shardOf(r)) touched.add(shardOf(l));
      mem.set(r.id, r); changed.push(r); touched.add(shardOf(r));
    }
  }
  if (changed.length) {
    await persist(changed, touched);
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
  if (userLocal) userLocal.clear();
  if (db) {
    await serial(async () => {
      const tx = db.transaction(['records', 'meta'], 'readwrite');
      tx.objectStore('records').clear(); tx.objectStore('meta').clear();
      await new Promise((res) => { tx.oncomplete = res; });
    });
  }
  emit({ type: 'wipe' });
}

// ---- device-only settings (never synced): API keys, tokens, UI prefs ----
// With an account they live in that person's encrypted store; only these stay device-wide.
const DEVICE_KEYS = new Set(['theme', 'accounts', 'lastUser', 'installDismissed']);
const LS = 'ofc.';
// Outside a browser (fitctl, tests) these live in memory for the run.
const memLS = new Map();
const ls = typeof window === 'undefined' ? { getItem: (k) => memLS.get(k) ?? null, setItem: (k, v) => memLS.set(k, v), removeItem: (k) => memLS.delete(k) } : null;
const storage = () => ls || localStorage;
export function local(key, dflt = null) {
  if (userLocal && !DEVICE_KEYS.has(key)) return userLocal.has(key) ? structuredClone(userLocal.get(key)) : dflt;
  try { const v = storage().getItem(LS + key); return v == null ? dflt : JSON.parse(v); } catch { return dflt; }
}
export function setLocal(key, value) {
  if (userLocal && !DEVICE_KEYS.has(key)) {
    if (value == null) userLocal.delete(key); else userLocal.set(key, structuredClone(value));
    setMeta('__local', Object.fromEntries(userLocal)).catch((e) => console.error(e));
    return;
  }
  try { if (value == null) storage().removeItem(LS + key); else storage().setItem(LS + key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

// ---- moving an old unencrypted store into an account ----
export async function readLegacy() {
  if (typeof indexedDB === 'undefined') return null;
  const dbs = (await indexedDB.databases?.()) || null;
  if (dbs && !dbs.some((d) => d.name === LEGACY_DB)) return null;
  const d = await openDb(LEGACY_DB);
  const [records, metas] = await readAll(d);
  d.close();
  const localVals = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(LS) && !DEVICE_KEYS.has(k.slice(LS.length))) { try { localVals[k.slice(LS.length)] = JSON.parse(localStorage.getItem(k)); } catch { /* skip */ } }
  }
  return records.length || Object.keys(localVals).length ? { records, meta: metas, local: localVals } : null;
}
export async function importLegacy(legacy) {
  for (const r of legacy.records) mem.set(r.id, r);
  await persist(legacy.records, new Set(legacy.records.map(shardOf)));
  for (const m of legacy.meta) await setMeta(m.key, m.value);
  for (const [k, v] of Object.entries(legacy.local)) setLocal(k, v);
  await queue;
}
export async function dropLegacy() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(LS) && !DEVICE_KEYS.has(k.slice(LS.length))) keys.push(k); }
  keys.forEach((k) => localStorage.removeItem(k));
  await new Promise((res) => { const r = indexedDB.deleteDatabase(LEGACY_DB); r.onsuccess = r.onerror = r.onblocked = () => res(); });
}
export const flush = () => queue;

// Convenience singletons
export const profile = () => get('profile');
export const prefs = () => get('prefs') || { id: 'prefs', kind: 'prefs' };
