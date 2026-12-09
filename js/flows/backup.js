// Backups the user controls, to places they already use:
// - Phone: the share sheet. iPhone: Save to Files → iCloud Drive. Android: Drive or Files.
// - Computer (Chrome, Edge): a folder they pick. A folder inside iCloud Drive or Google Drive for
//   desktop syncs to the cloud by itself. The app saves there once a day while it's open.
// - Google Drive directly, only if whoever hosts this copy set GOOGLE_CLIENT_ID (js/config.js).
//   Scope drive.file: the app sees only the files it created, nothing else in the Drive.
// - A plain download, everywhere.
// Optional passphrase: AES-GCM-256, key from PBKDF2-SHA-256 with 600,000 iterations (OWASP 2023).
// API keys, tokens and the passphrase are never part of a backup.
import * as store from '../store.js';
import { GOOGLE_CLIENT_ID } from '../config.js';

const ITER = 600_000;
const SCHEMA_ENC = 'open-fitness-coach/encrypted-1';
const NAME_RE = /^open-fitness-coach-\d{4}-\d{2}-\d{2}-\d{4}(\.encrypted)?\.json$/;
const te = new TextEncoder(), td = new TextDecoder();

function b64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---------- encryption ----------
export async function deriveKey(passphrase, salt, iterations = ITER) {
  const base = await crypto.subtle.importKey('raw', te.encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encrypt(text, { key, salt, iterations = ITER }) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(text)));
  return JSON.stringify({
    schema: SCHEMA_ENC, note: 'Encrypted Open Fitness Coach backup. Restore it in the app (Settings → Backups) with your passphrase.',
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: b64(salt) }, cipher: { name: 'AES-GCM', iv: b64(iv) }, data: b64(data),
  });
}

export const isEncrypted = (j) => j?.schema === SCHEMA_ENC;

export async function decrypt(j, passphrase) {
  const key = await deriveKey(passphrase, unb64(j.kdf.salt), j.kdf.iterations);
  try { return td.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(j.cipher.iv) }, key, unb64(j.data))); }
  catch { throw new Error('Wrong passphrase, or the file is damaged.'); }
}

// The derived key is kept on this device (IndexedDB, not extractable), so backups made here,
// including automatic ones, are encrypted without asking each time. The passphrase isn't stored.
export const backupKey = () => store.getMeta('backupKey');
export async function setPassphrase(passphrase) {
  if (!passphrase) return store.setMeta('backupKey', null);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  await store.setMeta('backupKey', { key: await deriveKey(passphrase, salt), salt, iterations: ITER, setAt: new Date().toISOString() });
}

// ---------- making and reading backups ----------
const stamp = (d = new Date()) => {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};

export async function makeBackup() {
  const text = JSON.stringify(store.exportAll());
  const k = backupKey();
  const body = k ? await encrypt(text, k) : text;
  const name = `open-fitness-coach-${stamp()}${k ? '.encrypted' : ''}.json`;
  return { name, text: body, encrypted: !!k, count: store.allRaw().length, file: new File([body], name, { type: 'application/json' }) };
}

// askPassphrase(): resolves to the passphrase, or null if the user cancels.
export async function readBackup(text, askPassphrase) {
  let j;
  try { j = JSON.parse(text); } catch { throw new Error('This isn’t an Open Fitness Coach backup (it isn’t JSON).'); }
  if (isEncrypted(j)) {
    const p = await askPassphrase();
    if (p == null) return null;
    j = JSON.parse(await decrypt(j, p));
  }
  if (!Array.isArray(j?.records)) throw new Error('This isn’t an Open Fitness Coach backup.');
  return j;
}

// Merges, newest edit wins per record (the same rule as sync), so restoring never loses newer work.
export const restore = (j) => store.applyIncoming(j.records, { markShardsDirty: true });

// Where and when backups were last made, per destination, on this device.
export const history = () => store.local('backups', {}) || {};
export function lastBackup() {
  const h = history();
  // Same timestamp (two backups in one millisecond): the one written last wins.
  return Object.entries(h).map(([via, x], i) => ({ via, ...x, i })).sort((a, b) => (b.at || '').localeCompare(a.at || '') || b.i - a.i).map(({ i, ...x }) => x)[0] || null;
}
function mark(via, where) { const { [via]: _, ...rest } = history(); store.setLocal('backups', { ...rest, [via]: { at: new Date().toISOString(), where } }); }
export const markDownloaded = () => mark('file', 'Downloads');
export const markShared = (where) => mark('share', where);

// ---------- folder (File System Access API: Chrome, Edge on computers) ----------
export const folderSupported = () => typeof globalThis.showDirectoryPicker === 'function';
export const folder = () => store.getMeta('backupDir');

export async function pickFolder() {
  const h = await globalThis.showDirectoryPicker({ id: 'ofc-backups', mode: 'readwrite', startIn: 'documents' });
  await store.setMeta('backupDir', h);
  return h;
}
export const forgetFolder = () => store.setMeta('backupDir', null);

export async function folderAllowed(h, ask = false) {
  const o = { mode: 'readwrite' };
  let p = await h.queryPermission(o);
  if (p !== 'granted' && ask) p = await h.requestPermission(o);
  return p === 'granted';
}

export const KEEP = 30;
// Writes a backup, then removes this app's own backups beyond the newest KEEP (other files untouched).
export async function backupToFolder(h, { keep = KEEP } = {}) {
  const b = await makeBackup();
  const fh = await h.getFileHandle(b.name, { create: true });
  const w = await fh.createWritable();
  await w.write(b.file);
  await w.close();
  const ours = [];
  for await (const [name, e] of h.entries()) if (e.kind === 'file' && NAME_RE.test(name)) ours.push(name);
  for (const name of ours.sort().reverse().slice(keep)) await h.removeEntry(name).catch(() => {});
  mark('folder', h.name);
  return b;
}

// On app open: once a day, only when the browser still allows the folder (never prompts).
export async function autoBackup() {
  const h = folder();
  if (!h) return null;
  const last = history().folder?.at;
  if (last && Date.now() - Date.parse(last) < 20 * 3600e3) return null;
  if (!(await folderAllowed(h).catch(() => false))) return 'needs-permission';
  await backupToFolder(h);
  return 'done';
}

// ---------- Google Drive (only when this copy of the app has a client ID) ----------
export const driveEnabled = () => !!GOOGLE_CLIENT_ID;
export const DRIVE_FOLDER = 'Open Fitness Coach backups';
const DRIVE = 'https://www.googleapis.com';
let token = null; // in memory only; Google tokens last an hour
export function _setDriveTokenForTests(t) { token = t ? { access_token: t, exp: Date.now() + 3600e3 } : null; }

let gisLoading = null;
export function loadGoogle() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  gisLoading ||= new Promise((res, rej) => {
    const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true });
    s.onload = res; s.onerror = () => { gisLoading = null; rej(new Error('Couldn’t load Google sign-in. Check your connection.')); };
    document.head.appendChild(s);
  });
  return gisLoading;
}

async function driveToken() {
  if (token && token.exp > Date.now() + 60e3) return token.access_token;
  await loadGoogle();
  return new Promise((res, rej) => {
    const client = globalThis.google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (r) => { if (r.error) return rej(new Error(r.error_description || r.error)); token = { access_token: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 }; res(r.access_token); },
      error_callback: (e) => rej(new Error(e?.type === 'popup_closed' ? 'Google sign-in was closed.' : e?.type === 'popup_failed_to_open' ? 'Allow pop-ups for this site, then try again.' : 'Google sign-in failed.')),
    });
    client.requestAccessToken({ prompt: store.local('driveLinked') ? '' : 'consent' });
  });
}

async function dcall(path, { method = 'GET', headers = {}, body, raw = false } = {}) {
  const t = await driveToken();
  let r;
  try { r = await fetch(DRIVE + path, { method, body, headers: { Authorization: `Bearer ${t}`, ...headers } }); }
  catch { throw new Error('Couldn’t reach Google Drive. Check your connection.'); }
  if (r.status === 401) { token = null; throw new Error('Google sign-in expired. Try again.'); }
  if (r.status === 403) throw new Error('Google Drive refused (403). The storage may be full, or access was removed.');
  if (!r.ok) throw new Error(`Google Drive error ${r.status}.`);
  if (r.status === 204) return null;
  return raw ? r.text() : r.json();
}
const qs = (o) => new URLSearchParams(o).toString();

async function driveFolder() {
  let id = store.local('driveFolder');
  if (id) {
    const f = await dcall(`/drive/v3/files/${encodeURIComponent(id)}?fields=id,trashed`).catch(() => null);
    if (f && !f.trashed) return id;
  }
  const found = await dcall(`/drive/v3/files?${qs({ q: `name='${DRIVE_FOLDER}' and mimeType='application/vnd.google-apps.folder' and trashed=false`, fields: 'files(id)', spaces: 'drive' })}`);
  id = found?.files?.[0]?.id || (await dcall('/drive/v3/files?fields=id', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: DRIVE_FOLDER, mimeType: 'application/vnd.google-apps.folder' }) })).id;
  store.setLocal('driveFolder', id);
  return id;
}

export async function driveList() {
  const parent = await driveFolder();
  const r = await dcall(`/drive/v3/files?${qs({ q: `'${parent}' in parents and trashed=false`, orderBy: 'createdTime desc', fields: 'files(id,name,createdTime,size)', pageSize: '100' })}`);
  return (r?.files || []).filter((f) => NAME_RE.test(f.name));
}

// Uploads a backup, then moves this app's backups beyond the newest KEEP to Drive's trash.
export async function backupToDrive({ keep = KEEP } = {}) {
  const b = await makeBackup();
  const parent = await driveFolder();
  const boundary = `ofc-${crypto.randomUUID()}`;
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: b.name, parents: [parent], mimeType: 'application/json' })}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${b.text}\r\n--${boundary}--`;
  await dcall('/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body });
  store.setLocal('driveLinked', true);
  const all = await driveList();
  for (const f of all.slice(keep)) await dcall(`/drive/v3/files/${encodeURIComponent(f.id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
  mark('drive', 'Google Drive');
  return b;
}

export const driveDownload = (id) => dcall(`/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { raw: true });

export function driveDisconnect() {
  if (token && globalThis.google?.accounts?.oauth2) globalThis.google.accounts.oauth2.revoke(token.access_token, () => {});
  token = null;
  store.setLocal('driveLinked', null);
  store.setLocal('driveFolder', null);
}
