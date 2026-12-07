// Route planning with open-source routers on OpenStreetMap data:
//  - OSRM foot profile hosted by FOSSGIS (routing.openstreetmap.de)
//  - BRouter (brouter.de) as fallback, which also reports climbing
//  - Open-Meteo elevation API for climb on OSRM routes
// Coordinates are [lon, lat].
const R = 6371000;
const toRad = (d) => (d * Math.PI) / 180;
const toDeg = (r) => (r * 180) / Math.PI;

export function haversine(a, b) {
  const dLat = toRad(b[1] - a[1]), dLon = toRad(b[0] - a[0]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
export function bearing(a, b) {
  const y = Math.sin(toRad(b[0] - a[0])) * Math.cos(toRad(b[1]));
  const x = Math.cos(toRad(a[1])) * Math.sin(toRad(b[1])) - Math.sin(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.cos(toRad(b[0] - a[0]));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}
export function destination(p, brgDeg, distM) {
  const d = distM / R, b = toRad(brgDeg), la = toRad(p[1]), lo = toRad(p[0]);
  const la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(b));
  const lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
  return [toDeg(lo2), toDeg(la2)];
}
export const lineLength = (coords) => coords.reduce((acc, c, i) => (i ? acc + haversine(coords[i - 1], c) : 0), 0);

async function osrm(points) {
  const path = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';');
  const res = await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/foot/${path}?overview=full&geometries=geojson&continue_straight=false`);
  if (!res.ok) throw new Error(`OSRM ${res.status}`);
  const j = await res.json();
  if (j.code !== 'Ok') throw new Error(j.message || j.code);
  return { coords: j.routes[0].geometry.coordinates, distanceM: j.routes[0].distance, engine: 'OSRM (foot)' };
}

async function brouter(points) {
  const lonlats = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join('|');
  const res = await fetch(`https://brouter.de/brouter?lonlats=${lonlats}&profile=hiking-mountain&alternativeidx=0&format=geojson`);
  if (!res.ok) throw new Error(`BRouter ${res.status}`);
  const j = await res.json();
  const f = j.features[0];
  return { coords: f.geometry.coordinates.map((c) => [c[0], c[1], c[2]]), distanceM: Number(f.properties['track-length']), ascentM: Number(f.properties['filtered ascend']), engine: 'BRouter (hiking)' };
}

export async function route(points) {
  if (points.length < 2) return { coords: points, distanceM: 0 };
  try { return await osrm(points); } catch (e) { console.warn('OSRM failed, trying BRouter', e); return brouter(points); }
}

// Climb from the Open-Meteo elevation API (Copernicus 90 m DEM). Samples evenly by distance, filters
// spikes and counts a rise only once it passes 4 m, so noise on flat ground doesn't add up to fake hills.
export async function elevationGain(coords) {
  if (!coords.length) return null;
  const pts = resample(coords, 100);
  const lat = pts.map((c) => c[1].toFixed(5)).join(','), lon = pts.map((c) => c[0].toFixed(5)).join(',');
  const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`);
  if (!res.ok) return null;
  const el = (await res.json()).elevation || [];
  return { ascentM: climb(el), profile: el };
}

export function climb(raw, threshold = 4) {
  // The DEM is a surface model (it sees buildings and trees): a 5-point median removes those spikes.
  const el = raw.map((_, i) => { const w = raw.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b); return w[w.length >> 1]; });
  let up = 0, ref = el[0];
  for (const e of el.slice(1)) {
    if (e - ref >= threshold) { up += e - ref; ref = e; } else if (ref - e >= threshold) ref = e;
  }
  return Math.round(up);
}

// n points spaced evenly along the line
export function resample(coords, n) {
  if (coords.length < 2) return coords;
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));
  const total = cum[cum.length - 1];
  const out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const d = (total * k) / (n - 1);
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const t = cum[j + 1] === cum[j] ? 0 : (d - cum[j]) / (cum[j + 1] - cum[j]);
    out.push([coords[j][0] + (coords[j + 1][0] - coords[j][0]) * t, coords[j][1] + (coords[j + 1][1] - coords[j][1]) * t]);
  }
  return out;
}

// Generate a loop (triangle) or an out-and-back of about targetKm starting at `start`,
// heading out on `headingDeg` (e.g. into the wind). Two refinement passes scale the size.
export async function generateRoute(start, targetKm, { headingDeg = 0, shape = 'loop' } = {}) {
  const target = targetKm * 1000;
  let scale = shape === 'loop' ? target / (3 * 1.3) : target / 2 / 1.25;
  let best = null;
  for (let pass = 0; pass < 3; pass++) {
    const pts = shape === 'loop'
      ? [start, destination(start, headingDeg - 30, scale), destination(start, headingDeg + 30, scale), start]
      : [start, destination(start, headingDeg, scale), start];
    const r = await route(pts);
    const err = Math.abs(r.distanceM - target);
    if (!best || err < best.err) best = { ...r, waypoints: pts, err };
    if (err / target < 0.07) break;
    scale *= target / Math.max(1, r.distanceM);
  }
  return best;
}

// Douglas–Peucker-ish simplification to keep saved routes small.
export function simplify(coords, tolM = 8) {
  if (coords.length < 3) return coords;
  const keep = new Array(coords.length).fill(false);
  keep[0] = keep[coords.length - 1] = true;
  const stack = [[0, coords.length - 1]];
  const perp = (p, a, b) => {
    const ab = haversine(a, b); if (!ab) return haversine(p, a);
    const ap = haversine(a, p), bp = haversine(b, p);
    const s = (ab + ap + bp) / 2;
    return (2 * Math.sqrt(Math.max(0, s * (s - ab) * (s - ap) * (s - bp)))) / ab;
  };
  while (stack.length) {
    const [i, j] = stack.pop();
    let max = 0, idx = -1;
    for (let k = i + 1; k < j; k++) { const d = perp(coords[k], coords[i], coords[j]); if (d > max) { max = d; idx = k; } }
    if (max > tolM && idx > 0) { keep[idx] = true; stack.push([i, idx], [idx, j]); }
  }
  return coords.filter((_, i) => keep[i]).map((c) => [Math.round(c[0] * 1e6) / 1e6, Math.round(c[1] * 1e6) / 1e6]);
}

export async function geocode(q) {
  const res = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=5`);
  if (!res.ok) return [];
  return (await res.json()).map((r) => ({ name: r.display_name, lat: Number(r.lat), lon: Number(r.lon) }));
}

export function gpxFor(name, coords) {
  const pts = coords.map((c) => `<trkpt lat="${c[1]}" lon="${c[0]}"></trkpt>`).join('');
  const safe = String(name).replace(/[<&>"]/g, '');
  return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Open Fitness Coach" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${safe}</name><trkseg>${pts}</trkseg></trk></gpx>`;
}

// Parse a GPX file of a recorded run: distance, duration, start time.
export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const pts = [...doc.querySelectorAll('trkpt')].map((p) => ({ c: [Number(p.getAttribute('lon')), Number(p.getAttribute('lat'))], t: p.querySelector('time')?.textContent }));
  if (pts.length < 2) return null;
  const coords = pts.map((p) => p.c);
  const t0 = pts[0].t ? new Date(pts[0].t) : null, t1 = pts.at(-1).t ? new Date(pts.at(-1).t) : null;
  return { coords, distanceKm: lineLength(coords) / 1000, timeSec: t0 && t1 ? (t1 - t0) / 1000 : null, start: t0 };
}
