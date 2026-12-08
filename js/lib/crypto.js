// Small Web Crypto helpers: password-derived keys (PBKDF2-SHA-256), AES-256-GCM for data, and
// key wrapping. Used by local accounts, device links and encrypted backups.
export const ITERATIONS = 600000; // OWASP 2023 guidance for PBKDF2-HMAC-SHA256
const te = new TextEncoder(), td = new TextDecoder();

export const b64 = (u8) => { let s = ''; const a = new Uint8Array(u8); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode(...a.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (u8) => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
export const random = (n) => crypto.getRandomValues(new Uint8Array(n));

// Key-encryption key from a password. Only ever used to wrap/unwrap other keys or small payloads.
export async function passwordKey(password, salt, iterations = ITERATIONS, usages = ['wrapKey', 'unwrapKey']) {
  const base = await crypto.subtle.importKey('raw', te.encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, usages);
}

export const newDataKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);

export async function wrap(dataKey, kek) {
  const iv = random(12);
  const ct = await crypto.subtle.wrapKey('raw', dataKey, kek, { name: 'AES-GCM', iv });
  return { iv: b64(iv), ct: b64(ct) };
}
// extractable: only true while changing a password (the key is re-wrapped, then dropped).
export async function unwrap(w, kek, extractable = false) {
  return crypto.subtle.unwrapKey('raw', unb64(w.ct), kek, { name: 'AES-GCM', iv: unb64(w.iv) }, { name: 'AES-GCM', length: 256 }, extractable, ['encrypt', 'decrypt']);
}

export async function encryptJson(key, value) {
  const iv = random(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(JSON.stringify(value)));
  return { iv: b64(iv), ct: b64(ct) };
}
export async function decryptJson(key, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct));
  return JSON.parse(td.decode(pt));
}

// A self-contained box sealed with a password (device links): { s: salt, n: iterations, i: iv, c: ciphertext }.
export async function sealWithPassword(value, password) {
  const salt = random(16);
  const key = await passwordKey(password, salt, ITERATIONS, ['encrypt', 'decrypt']);
  const box = await encryptJson(key, value);
  return { s: b64url(salt), n: ITERATIONS, i: box.iv, c: box.ct };
}
export async function openWithPassword(sealed, password) {
  const key = await passwordKey(password, unb64url(sealed.s), sealed.n || ITERATIONS, ['encrypt', 'decrypt']);
  return decryptJson(key, { iv: sealed.i, ct: sealed.c });
}
