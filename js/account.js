// Local accounts: a user ID and password, with no server. Each person on a device gets their own
// encrypted store. The password never leaves the device and is never stored: it unlocks a random
// data key (PBKDF2-SHA-256, 600,000 rounds → AES-256-GCM key wrap). "Stay signed in" keeps the
// unlocked, non-exportable key in this browser so the app opens straight away; signing out drops it.
//
// The same user ID and password work on every device because they also seal what moves between
// devices: a device link (sync connection and AI keys) or an encrypted backup file.
// Forgotten password: the data on this device can't be opened by anyone, us included. Sync or a
// backup lets you start again.
import * as store from './store.js';
import { random, b64, unb64, passwordKey, newDataKey, wrap, unwrap, ITERATIONS, sealWithPassword, openWithPassword, b64url, unb64url } from './lib/crypto.js';

export const ID_RE = /^[a-z0-9][a-z0-9._-]{2,29}$/;
export const MIN_PASSWORD = 8;
const dbName = (userId) => `ofc-user-${userId}`;
let current = null;

export const accounts = () => store.local('accounts', []) || [];
const saveAccounts = (list) => store.setLocal('accounts', list);
export const find = (userId) => accounts().find((a) => a.userId === normalize(userId));
export const normalize = (id = '') => id.trim().toLowerCase();
export const currentUser = () => current;

export function checkNew(userId, password, again) {
  const id = normalize(userId);
  if (!ID_RE.test(id)) return 'User ID: 3–30 letters or numbers (dots, dashes and underscores are fine).';
  if (find(id)) return 'That user ID is already on this device. Sign in instead.';
  if ((password || '').length < MIN_PASSWORD) return `Password: at least ${MIN_PASSWORD} characters. A few words you’ll remember work well.`;
  if (again !== undefined && password !== again) return 'The two passwords don’t match.';
  return null;
}

// ---------- remembered sessions (a separate tiny database, holding non-exportable keys) ----------
function sessionDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('ofc-device', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('sessions', { keyPath: 'userId' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function sessionOp(mode, fn) {
  const d = await sessionDb();
  const tx = d.transaction('sessions', mode);
  const out = await new Promise((res, rej) => { const r = fn(tx.objectStore('sessions')); if (!r) { tx.oncomplete = () => res(); return; } r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  await new Promise((res) => { tx.oncomplete = res; tx.onerror = res; if (tx.readyState === 'done') res(); });
  d.close();
  return out;
}
const remember = (userId, key) => sessionOp('readwrite', (s) => s.put({ userId, key, at: new Date().toISOString() }));
const forget = (userId) => sessionOp('readwrite', (s) => s.delete(userId));
const remembered = (userId) => sessionOp('readonly', (s) => s.get(userId));

async function open(userId, key) {
  await store.openUser({ name: dbName(userId), key });
  current = userId;
  store.setLocal('lastUser', userId);
}

// ---------- create / sign in / out ----------
// legacy: data from before accounts existed on this device, moved in and then removed.
export async function create({ userId, password, stay = true, legacy = null }) {
  const id = normalize(userId);
  const err = checkNew(id, password);
  if (err) throw new Error(err);
  const salt = random(16);
  const kek = await passwordKey(password, salt);
  const dataKey = await newDataKey();
  const wrapped = await wrap(dataKey, kek);
  const key = await unwrap(wrapped, kek); // the copy we keep can't be exported
  saveAccounts([...accounts(), { userId: id, createdAt: new Date().toISOString(), kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: b64(salt) }, wrapped }]);
  await open(id, key);
  if (legacy) { await store.importLegacy(legacy); await store.dropLegacy(); }
  if (stay) await remember(id, key);
  await setBackupPassword(password);
  return id;
}

export async function signIn({ userId, password, stay = true }) {
  const a = find(userId);
  if (!a) throw new Error('No profile with that user ID on this device. Check the spelling, or set up this device from your other one.');
  let key;
  try { key = await unwrap(a.wrapped, await passwordKey(password, unb64(a.kdf.salt), a.kdf.iterations)); }
  catch { throw new Error('Wrong password.'); }
  await open(a.userId, key);
  if (stay) await remember(a.userId, key); else await forget(a.userId);
  return a.userId;
}

// Opens the last person's store if they chose to stay signed in.
export async function resume() {
  const id = store.local('lastUser');
  if (!id || !find(id)) return false;
  const s = await remembered(id).catch(() => null);
  if (!s?.key) return false;
  try { await open(id, s.key); return true; } catch { return false; }
}

export async function signOut() {
  if (current) await forget(current);
  current = null;
}

export async function changePassword(oldPassword, newPassword) {
  const a = find(current);
  if ((newPassword || '').length < MIN_PASSWORD) throw new Error(`New password: at least ${MIN_PASSWORD} characters.`);
  let dataKey;
  try { dataKey = await unwrap(a.wrapped, await passwordKey(oldPassword, unb64(a.kdf.salt), a.kdf.iterations), true); }
  catch { throw new Error('Current password is wrong.'); }
  const salt = random(16);
  const wrapped = await wrap(dataKey, await passwordKey(newPassword, salt));
  saveAccounts(accounts().map((x) => (x.userId === a.userId ? { ...x, kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: b64(salt) }, wrapped } : x)));
  await setBackupPassword(newPassword);
}

// Removes this person's data from this device (not from sync or backups).
export async function removeFromDevice(userId = current) {
  await forget(userId).catch(() => {});
  saveAccounts(accounts().filter((a) => a.userId !== userId));
  if (store.local('lastUser') === userId) store.setLocal('lastUser', null);
  if (current === userId) await store.close();
  await new Promise((res) => { const r = indexedDB.deleteDatabase(dbName(userId)); r.onsuccess = r.onerror = r.onblocked = () => res(); });
  if (current === userId) current = null;
}

// Backups are sealed with the account password unless the person picks another passphrase.
async function setBackupPassword(password) {
  try { const bk = await import('./flows/backup.js'); await bk.setPassphrase(password); store.setLocal('backupPassIsAccount', true); } catch (e) { console.warn(e); }
}

// ---------- moving to another device ----------
// What a device link carries: the sync connection and AI keys, sealed with the account password.
// It goes in the URL #fragment, which browsers never send to the web server.
export async function makeLink(password) {
  const a = find(current);
  try { await unwrap(a.wrapped, await passwordKey(password, unb64(a.kdf.salt), a.kdf.iterations)); }
  catch { throw new Error('Wrong password.'); }
  const payload = { v: 1, userId: current, github: store.local('github'), aiKeys: store.local('aiKeys'), aiProvider: store.local('aiProvider'), aiModels: store.local('aiModels'), intervals: store.local('intervals'), madeAt: new Date().toISOString() };
  if (!payload.github?.token) throw new Error('Set up phone + laptop sync first (Settings → Sync): the link connects your new device to it.');
  const sealed = await sealWithPassword(payload, password);
  const d = b64url(new TextEncoder().encode(JSON.stringify({ u: current, ...sealed })));
  return `${location.origin}${location.pathname}#/link?d=${d}`;
}
export function peekLink(d) {
  try { const j = JSON.parse(new TextDecoder().decode(unb64url(d))); return j.u && j.c ? j : null; } catch { return null; }
}
export async function openLink(d, password) {
  const j = peekLink(d);
  if (!j) throw new Error('This link is damaged. Make a new one on your other device.');
  try { return await openWithPassword(j, password); } catch { throw new Error('Wrong password for this link.'); }
}
// Applies a link's settings to the signed-in person.
export function applyLink(payload) {
  for (const k of ['github', 'aiKeys', 'aiProvider', 'aiModels', 'intervals']) if (payload[k]) store.setLocal(k, payload[k]);
}
