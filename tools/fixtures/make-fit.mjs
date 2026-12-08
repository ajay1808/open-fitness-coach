// Writes a small synthetic FIT activity for tests: a 3 km run with GPS, heart rate and altitude.
// Exercises the decoder's harder paths: compressed-timestamp records, a big-endian definition and
// developer fields. Usage: node tools/fixtures/make-fit.mjs > run.fit
const FIT_EPOCH = 631065600;

export function makeFit({ start = Date.UTC(2026, 11, 3, 18, 5, 0), distM = 3000, timeSec = 1020, points = 60 } = {}) {
  const bytes = [];
  const u8 = (v) => bytes.push(v & 0xff);
  const u16 = (v, be = false) => (be ? [v >> 8, v] : [v, v >> 8]).forEach(u8);
  const u32 = (v, be = false) => (be ? [v >>> 24, v >>> 16, v >>> 8, v] : [v, v >>> 8, v >>> 16, v >>> 24]).forEach(u8);
  const s32 = (v, be) => u32(v >>> 0, be);
  const def = (local, global, fields, { be = false, dev = [] } = {}) => {
    u8(0x40 | (dev.length ? 0x20 : 0) | local); u8(0); u8(be ? 1 : 0); u16(global, be); u8(fields.length);
    for (const [n, size, bt] of fields) { u8(n); u8(size); u8(bt); }
    if (dev.length) { u8(dev.length); for (const [n, size, idx] of dev) { u8(n); u8(size); u8(idx); } }
  };
  const t0 = Math.round(start / 1000) - FIT_EPOCH;
  // file_id: type=4 activity, manufacturer=1 Garmin, product, time_created
  def(0, 0, [[0, 1, 0x00], [1, 2, 0x84], [2, 2, 0x84], [4, 4, 0x86]]);
  u8(0); u8(4); u16(1); u16(3113); u32(t0);
  // record definition (big-endian): timestamp, lat, long, distance, altitude, heart_rate + 2 bytes of developer data
  def(1, 20, [[253, 4, 0x86], [0, 4, 0x85], [1, 4, 0x85], [5, 4, 0x86], [2, 2, 0x84], [3, 1, 0x02]], { be: true, dev: [[0, 2, 0]] });
  // compressed-timestamp record definition (little-endian, no timestamp field), local type 2
  def(2, 20, [[0, 4, 0x85], [1, 4, 0x85], [5, 4, 0x86], [3, 1, 0x02]]);
  const lat0 = 40.7275, lon0 = -74.0329;
  const semi = (deg) => Math.round(deg * (2 ** 31 / 180));
  for (let i = 0; i < points; i++) {
    const f = i / (points - 1);
    const ts = t0 + Math.round(f * timeSec);
    const lat = lat0 - f * (distM / 111320), lon = lon0;
    const alt = 5 + Math.round(4 * Math.sin(f * Math.PI)); // a 4 m bump
    if (i % 2 === 0) { // normal header, big-endian
      u8(1); u32(ts, true); s32(semi(lat), true); s32(semi(lon), true); u32(Math.round(f * distM * 100), true); u16((alt + 500) * 5, true); u8(140 + (i % 10)); u8(0xaa); u8(0xbb);
    } else { // compressed timestamp header: 1 | local(2) | 5-bit offset
      u8(0x80 | (2 << 5) | (ts & 0x1f)); s32(semi(lat)); s32(semi(lon)); u32(Math.round(f * distM * 100)); u8(150);
    }
  }
  // session: timestamp, start_time, sport=1 running, sub_sport=2 street, elapsed, timer, distance, calories, avg/max HR, ascent
  def(3, 18, [[253, 4, 0x86], [2, 4, 0x86], [5, 1, 0x00], [6, 1, 0x00], [7, 4, 0x86], [8, 4, 0x86], [9, 4, 0x86], [11, 2, 0x84], [16, 1, 0x02], [17, 1, 0x02], [22, 2, 0x84]]);
  u8(3); u32(t0 + timeSec); u32(t0); u8(1); u8(2); u32((timeSec + 30) * 1000); u32(timeSec * 1000); u32(distM * 100); u16(212); u8(146); u8(171); u16(4);
  // activity: timestamp + local_timestamp (UTC-5)
  def(4, 34, [[253, 4, 0x86], [5, 4, 0x86]]);
  u8(4); u32(t0 + timeSec); u32(t0 + timeSec - 5 * 3600);
  const data = Uint8Array.from(bytes);
  const header = new Uint8Array(14);
  const hv = new DataView(header.buffer);
  header[0] = 14; header[1] = 0x20; hv.setUint16(2, 2132, true); hv.setUint32(4, data.length, true); header.set([0x2e, 0x46, 0x49, 0x54], 8);
  const out = new Uint8Array(14 + data.length + 2);
  out.set(header); out.set(data, 14);
  return out;
}

import { fileURLToPath } from 'node:url';
if (process.argv[1] === fileURLToPath(import.meta.url)) process.stdout.write(makeFit());

// A .zip of stored (uncompressed) entries: [[name, Uint8Array], ...]. Enough for tests.
export function makeZip(entries) {
  const enc = new TextEncoder();
  const parts = [], central = [];
  let off = 0;
  const u16 = (v) => [v & 0xff, (v >> 8) & 0xff], u32 = (v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
  for (const [name, data] of entries) {
    const n = enc.encode(name);
    const local = [...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(n.length), ...u16(0)];
    const cen = [...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(data.length), ...u32(data.length), ...u16(n.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)];
    parts.push(Uint8Array.from(local), n, data); central.push(Uint8Array.from(cen), n);
    off += local.length + n.length + data.length;
  }
  const cdLen = central.reduce((a, x) => a + x.length, 0);
  const end = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(entries.length), ...u16(entries.length), ...u32(cdLen), ...u32(off), ...u16(0)]);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((a, x) => a + x.length, 0));
  let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
  return out;
}
