// Minimal decoder for Garmin FIT activity files (the format watches and bike computers save:
// Garmin, COROS, Polar, Suunto, Wahoo and most phone apps' "export original").
// Reads only what the app needs: file_id, session, record (GPS/HR/altitude) and activity.
// Protocol reference: https://developer.garmin.com/fit/protocol/

const FIT_EPOCH = 631065600; // 1989-12-31T00:00:00Z in Unix seconds
const BASE = { // base type number -> [size, reader, invalid]
  0: [1, 'u8', 0xff], 1: [1, 's8', 0x7f], 2: [1, 'u8', 0xff], 3: [2, 's16', 0x7fff], 4: [2, 'u16', 0xffff],
  5: [4, 's32', 0x7fffffff], 6: [4, 'u32', 0xffffffff], 7: [1, 'str', null], 8: [4, 'f32', null], 9: [8, 'f64', null],
  10: [1, 'u8', 0], 11: [2, 'u16', 0], 12: [4, 'u32', 0], 13: [1, 'u8', 0xff], 14: [8, 'skip', null], 15: [8, 'skip', null], 16: [8, 'skip', null],
};
const WANT = { 0: 'file_id', 18: 'session', 19: 'lap', 20: 'record', 34: 'activity' };

export const SPORTS = { 0: 'generic', 1: 'running', 2: 'cycling', 4: 'fitness_equipment', 5: 'swimming', 6: 'basketball', 7: 'soccer', 8: 'tennis', 10: 'training', 11: 'walking', 12: 'cross_country_skiing', 13: 'alpine_skiing', 14: 'snowboarding', 15: 'rowing', 17: 'hiking', 19: 'paddling', 37: 'stand_up_paddleboarding' };
export const SUB_SPORTS = { 1: 'treadmill', 2: 'street', 3: 'trail', 4: 'track', 6: 'indoor_cycling', 14: 'indoor_rowing', 15: 'elliptical', 16: 'stair_climbing', 19: 'flexibility_training', 20: 'strength_training', 26: 'cardio_training', 27: 'indoor_walking', 43: 'yoga', 44: 'pilates' };
const MAKERS = { 1: 'Garmin', 15: 'Garmin', 13: 'Garmin', 23: 'Suunto', 32: 'Wahoo', 123: 'Polar', 294: 'COROS', 265: 'Strava', 260: 'Zwift', 89: 'Tacx', 289: 'Hammerhead', 282: 'Amazfit', 307: 'Huawei' };

function read(dv, off, kind, little) {
  switch (kind) {
    case 'u8': return dv.getUint8(off);
    case 's8': return dv.getInt8(off);
    case 'u16': return dv.getUint16(off, little);
    case 's16': return dv.getInt16(off, little);
    case 'u32': return dv.getUint32(off, little);
    case 's32': return dv.getInt32(off, little);
    case 'f32': return dv.getFloat32(off, little);
    case 'f64': return dv.getFloat64(off, little);
    default: return null;
  }
}

// Returns { messages: { session: [...], record: [...], ... } } with raw field-number keys.
export function decodeFit(buffer) {
  const dv = new DataView(buffer);
  const out = { file_id: [], session: [], lap: [], record: [], activity: [] };
  if (dv.byteLength < 12) throw new Error('Not a FIT file');
  let pos = 0;
  while (pos + 12 <= dv.byteLength) { // chained FIT files are allowed
    const hSize = dv.getUint8(pos);
    const dataSize = dv.getUint32(pos + 4, true);
    const sig = String.fromCharCode(dv.getUint8(pos + 8), dv.getUint8(pos + 9), dv.getUint8(pos + 10), dv.getUint8(pos + 11));
    if (sig !== '.FIT') throw new Error('Not a FIT file');
    let p = pos + hSize;
    const end = Math.min(dv.byteLength, p + dataSize);
    const defs = {};
    let lastTs = 0;
    while (p < end) {
      const h = dv.getUint8(p++);
      let local, tsOffset = null;
      if (h & 0x80) { local = (h >> 5) & 0x3; tsOffset = h & 0x1f; } // compressed timestamp header
      else if (h & 0x40) { // definition message
        local = h & 0x0f;
        const dev = (h & 0x20) !== 0;
        const little = dv.getUint8(p + 1) === 0;
        const global = dv.getUint16(p + 2, little);
        const n = dv.getUint8(p + 4);
        p += 5;
        const fields = [];
        for (let i = 0; i < n; i++, p += 3) fields.push([dv.getUint8(p), dv.getUint8(p + 1), dv.getUint8(p + 2) & 0x1f]);
        let devBytes = 0;
        if (dev) { const nd = dv.getUint8(p++); for (let i = 0; i < nd; i++, p += 3) devBytes += dv.getUint8(p + 1); }
        defs[local] = { global, little, fields, devBytes };
        continue;
      } else local = h & 0x0f;
      const def = defs[local];
      if (!def) throw new Error('Corrupt FIT file (data before definition)');
      const name = WANT[def.global];
      const msg = name ? {} : null;
      for (const [num, size, bt] of def.fields) {
        if (msg) {
          const [bs, kind, invalid] = BASE[bt] || [1, 'skip', null];
          if (kind === 'str') {
            let s = ''; for (let i = 0; i < size; i++) { const c = dv.getUint8(p + i); if (!c) break; s += String.fromCharCode(c); }
            msg[num] = s;
          } else if (kind !== 'skip' && size >= bs) {
            const v = read(dv, p, kind, def.little);
            if (v !== invalid && !(typeof v === 'number' && Number.isNaN(v))) msg[num] = v;
          }
        }
        if (num === 253 && size === 4) lastTs = dv.getUint32(p, def.little);
        p += size;
      }
      p += def.devBytes;
      if (tsOffset != null) { // rebuild the timestamp from the 5-bit offset
        lastTs = (lastTs & ~0x1f) + tsOffset + (tsOffset >= (lastTs & 0x1f) ? 0 : 0x20);
        if (msg) msg[253] = lastTs;
      }
      if (msg) out[name].push(msg);
    }
    pos = end + 2; // skip file CRC
  }
  return out;
}

const fitDate = (t) => (t == null ? null : new Date((t + FIT_EPOCH) * 1000));
const SEMI = 180 / 2 ** 31;

// Activity summary in plain units.
export function fitActivity(buffer) {
  const m = decodeFit(buffer);
  if (!m.session.length && !m.record.length) throw new Error('No activity in this FIT file (it may be a course, workout or settings file)');
  const fid = m.file_id[0] || {};
  const recs = m.record;
  const s = m.session[0] || {};
  const act = m.activity[0];
  const coords = [];
  let ascent = 0, lastAlt = null;
  for (const r of recs) {
    if (r[0] != null && r[1] != null) coords.push([round6(r[1] * SEMI), round6(r[0] * SEMI)]);
    const alt = r[78] != null ? r[78] / 5 - 500 : r[2] != null ? r[2] / 5 - 500 : null;
    if (alt != null) { if (lastAlt != null && alt - lastAlt > 0) ascent += alt - lastAlt; lastAlt = alt; }
  }
  const hrs = recs.map((r) => r[3]).filter((x) => x > 0);
  const lastDist = [...recs].reverse().find((r) => r[5] != null)?.[5];
  const start = fitDate(s[2] ?? recs[0]?.[253] ?? fid[4]);
  const localOffsetSec = act && act[5] != null && act[253] != null ? act[5] - act[253] : null;
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  return {
    start,
    localOffsetSec,
    sport: SPORTS[s[5]] || 'generic',
    subSport: SUB_SPORTS[s[6]] || null,
    distKm: s[9] != null ? s[9] / 100000 : lastDist != null ? lastDist / 100000 : null,
    timeSec: s[8] != null ? s[8] / 1000 : s[7] != null ? s[7] / 1000 : null,
    elapsedSec: s[7] != null ? s[7] / 1000 : null,
    ascentM: s[22] ?? (ascent ? Math.round(ascent) : null),
    avgHr: s[16] ?? (hrs.length ? Math.round(sum(hrs) / hrs.length) : null),
    maxHr: s[17] ?? (hrs.length ? Math.max(...hrs) : null),
    kcal: s[11] ?? null,
    coords,
    device: MAKERS[fid[1]] || null,
  };
}
const round6 = (x) => Math.round(x * 1e6) / 1e6;
