// Run briefing from Open-Meteo (open-source weather API, no key): what to wear, how much to
// adjust pace, the best time window, which way to start, and which route to pick.
// Heat adjustment uses the temperature + dew point (°F) method popularised by Mark Hadley.
import { round } from '../lib/html.js';

const WMO = {
  0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog',
  51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
  71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers',
  85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm, hail', 99: 'Thunderstorm, hail',
};
export const wmoText = (c) => WMO[c] ?? '–';
const ICY = new Set([48, 56, 57, 66, 67]);
const STORM = new Set([95, 96, 99]);
const SNOW = new Set([71, 73, 75, 77, 85, 86]);

const cache = new Map();

export async function fetchWeather(lat, lon) {
  const key = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30 * 60 * 1000) return hit.data;
  const hourly = 'temperature_2m,apparent_temperature,dew_point_2m,relative_humidity_2m,precipitation_probability,precipitation,snowfall,wind_speed_10m,wind_gusts_10m,wind_direction_10m,weather_code,uv_index,is_day';
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=${hourly}&daily=sunrise,sunset&past_days=1&forecast_days=7&timezone=auto`;
  const a = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat}&longitude=${lon}&hourly=us_aqi,pm2_5&forecast_days=5&timezone=auto`;
  const [w, aq] = await Promise.all([fetch(u).then((r) => r.json()), fetch(a).then((r) => r.json()).catch(() => null)]);
  if (!w.hourly) throw new Error(w.reason || 'Weather unavailable');
  const aqi = new Map();
  if (aq?.hourly) aq.hourly.time.forEach((t, i) => aqi.set(t, aq.hourly.us_aqi[i]));
  const hours = w.hourly.time.map((t, i) => ({
    time: t, date: t.slice(0, 10), hour: Number(t.slice(11, 13)),
    temp: w.hourly.temperature_2m[i], feels: w.hourly.apparent_temperature[i], dew: w.hourly.dew_point_2m[i], rh: w.hourly.relative_humidity_2m[i],
    pop: w.hourly.precipitation_probability[i] ?? 0, precip: w.hourly.precipitation[i] ?? 0, snow: w.hourly.snowfall[i] ?? 0,
    wind: w.hourly.wind_speed_10m[i], gust: w.hourly.wind_gusts_10m[i], dir: w.hourly.wind_direction_10m[i],
    code: w.hourly.weather_code[i], uv: w.hourly.uv_index[i] ?? 0, day: !!w.hourly.is_day[i], aqi: aqi.get(t) ?? null,
  }));
  const daily = w.daily.time.map((d, i) => ({ date: d, sunrise: w.daily.sunrise[i], sunset: w.daily.sunset[i] }));
  const data = { hours, daily, tz: w.timezone, fetchedAt: new Date().toISOString() };
  cache.set(key, { at: Date.now(), data });
  return data;
}

const cToF = (c) => c * 9 / 5 + 32;
export const fmtTemp = (c, units) => (c == null ? '–' : units === 'imperial' ? `${Math.round(cToF(c))}°F` : `${Math.round(c)}°C`);
export const fmtWind = (kmh, units) => (units === 'imperial' ? `${Math.round(kmh / 1.609)} mph` : `${Math.round(kmh)} km/h`);
const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass = (deg) => COMPASS[Math.round(((deg % 360) / 45)) % 8];

// ---- clothing ----
export function clothing(h, { hard = false, long = false } = {}) {
  const f = cToF(h.feels) + (hard ? 5 : 0);
  const items = [];
  let core;
  if (f >= 70) core = ['Singlet or light tee', 'Shorts', 'Cap + sunglasses'];
  else if (f >= 60) core = ['T-shirt', 'Shorts'];
  else if (f >= 50) core = ['T-shirt (light long sleeve if you run cold)', 'Shorts'];
  else if (f >= 40) core = ['Long-sleeve tech top', 'Shorts or light tights', 'Light gloves (optional)'];
  else if (f >= 30) core = ['Long-sleeve base + light jacket or vest', 'Tights', 'Light gloves', 'Ear band'];
  else if (f >= 20) core = ['Thermal long sleeve + wind jacket', 'Tights', 'Gloves', 'Hat'];
  else if (f >= 10) core = ['Base + mid layer + wind shell', 'Thermal tights', 'Mittens', 'Hat', 'Neck gaiter'];
  else core = ['Full winter kit, no exposed skin', 'Thermal tights + wind pants', 'Mittens + liner', 'Balaclava'];
  items.push(...core);
  if (h.wind > 25 || h.gust > 40) items.push('Windproof outer layer');
  if (h.pop >= 50 || h.precip > 0.3) items.push('Brimmed cap + light water-resistant shell', 'Anti-chafe balm; dry socks after');
  if (SNOW.has(h.code) || h.snow > 0) items.push('Trail shoes or slip-on traction');
  if (!h.day) items.push('Reflective vest + headlamp/clip light');
  if (h.uv >= 6) items.push('Sunscreen');
  if (long && f >= 55) items.push('Water + electrolytes');
  if (long) items.push('Gels/chews: 30–60 g carbs per hour after 45 min');
  return items;
}

// ---- pace adjustment (% slower) ----
export function paceAdjust(h) {
  const reasons = [];
  let pct = 0;
  const sum = cToF(h.temp) + cToF(h.dew);
  const heat = sum <= 100 ? 0 : sum <= 110 ? 0.5 : sum <= 120 ? 1 : sum <= 130 ? 2 : sum <= 140 ? 3 : sum <= 150 ? 4.5 : sum <= 160 ? 6 : sum <= 170 ? 8 : sum <= 180 ? 10 : 15;
  if (heat) { pct += heat; reasons.push(`Heat & humidity (temp + dew point ${Math.round(sum)}°F): +${heat}%`); }
  if (h.feels < -10) { const c = h.feels < -18 ? 4 : 2; pct += c; reasons.push(`Deep cold: +${c}%. Longer warm-up`); }
  if (h.wind > 20) { const w = h.wind > 35 ? 4 : 2; pct += w; reasons.push(`Wind ${Math.round(h.wind)} km/h: +${w}% on average (more into the wind)`); }
  if (SNOW.has(h.code) || h.snow > 0 || ICY.has(h.code)) { pct += 7; reasons.push('Snow/ice underfoot: +5–10%, run by effort'); }
  else if (h.precip > 1) { pct += 1; reasons.push('Rain: +1%'); }
  return { pct: round(pct, 1), reasons, byEffort: pct >= 6 || sum > 160 };
}

// ---- safety & treadmill call ----
export function safety(h, prefs = {}) {
  const flags = [];
  const minF = prefs.treadmillBelowF ?? 5, maxF = prefs.treadmillAboveF ?? 90;
  if (STORM.has(h.code)) flags.push({ level: 'critical', text: 'Thunderstorm: run indoors or wait it out' });
  if (ICY.has(h.code)) flags.push({ level: 'serious', text: 'Freezing rain/fog: icy surfaces likely. Avoid piers, boardwalks, bridges' });
  if (cToF(h.feels) < minF) flags.push({ level: 'serious', text: `Feels like ${Math.round(cToF(h.feels))}°F: below your treadmill threshold` });
  if (cToF(h.feels) > maxF || cToF(h.temp) + cToF(h.dew) > 170) flags.push({ level: 'serious', text: 'Heat stress risk: early morning, shade, or treadmill' });
  if (h.aqi != null && h.aqi > 150) flags.push({ level: 'serious', text: `Air quality AQI ${h.aqi}: unhealthy, run indoors` });
  else if (h.aqi != null && h.aqi > 100) flags.push({ level: 'warning', text: `AQI ${h.aqi}: unhealthy for sensitive groups. Keep it easy/short` });
  if (h.gust > 55) flags.push({ level: 'warning', text: `Gusts to ${Math.round(h.gust)} km/h: avoid exposed waterfront and piers` });
  return flags;
}

function hourPenalty(h) {
  let p = 0;
  p += h.pop / 20 + h.precip * 2;
  p += Math.max(0, h.gust - 30) / 8;
  // Running feels best around 45-60°F (7-15°C): penalty grows either side, faster in heat.
  const f = cToF(h.feels);
  p += f < 45 ? (45 - f) / 12 + (f < 25 ? (25 - f) / 6 : 0) : f > 62 ? (f - 62) / 5 : 0;
  p += h.day ? 0 : 3;
  p += h.aqi > 100 ? 4 : 0;
  p += STORM.has(h.code) ? 50 : ICY.has(h.code) ? 10 : 0;
  return p;
}

// Best hour to run that day. Sticks with your usual hour unless another is clearly better.
export function bestWindow(hours, date, { fromHour = 6, toHour = 21, preferHour = null } = {}) {
  const now = new Date();
  const cands = hours.filter((h) => h.date === date && h.hour >= fromHour && h.hour <= toHour && new Date(h.time) > new Date(now.getTime() - 3600000));
  if (!cands.length) return null;
  const best = cands.reduce((b, h) => (hourPenalty(h) < hourPenalty(b) ? h : b));
  const usual = preferHour == null ? null : cands.find((h) => h.hour === preferHour);
  return usual && hourPenalty(usual) - hourPenalty(best) < 1.5 ? usual : best;
}

// ---- route choice ----
// route: { name, tags: [...], bearing (deg of the outbound direction), distanceKm }
export function rankRoutes(routes, h) {
  const icy = ICY.has(h.code) || SNOW.has(h.code) || (h.temp <= 0 && h.precip > 0);
  const hot = cToF(h.temp) + cToF(h.dew) > 140;
  return routes.map((r) => {
    const t = new Set(r.tags || []);
    let s = 0; const pros = [], cons = [];
    if (t.has('treadmill')) {
      const bad = h.aqi > 150 || STORM.has(h.code) || cToF(h.feels) < 5 || icy;
      if (bad) pros.push('indoors beats this weather');
      return { route: r, score: bad ? 5 : -2, why: [...pros], pros, cons };
    }
    if (t.has('exposed') && h.gust > 40) { s -= 3; cons.push('exposed to gusts'); }
    if (!h.day && !t.has('lit')) { s -= 3; cons.push('not well lit'); }
    if (!h.day && t.has('lit')) { s += 1; pros.push('lit after dark'); }
    if (hot && t.has('shaded')) { s += 2; pros.push('shaded'); }
    if (hot && t.has('exposed')) { s -= 1; cons.push('sunny'); }
    if (icy && (t.has('boardwalk') || t.has('pier') || t.has('bridge'))) { s -= 4; cons.push('slippery decking/bridge'); }
    if (icy && t.has('cleared')) { s += 1; pros.push('usually cleared'); }
    if (t.has('flat')) s += 0.5;
    return { route: r, score: s, why: [...pros, ...cons], pros, cons };
  }).sort((a, b) => b.score - a.score);
}

export function windAdvice(h, route) {
  if (h.wind < 12) return 'Light wind: start whichever way you like.';
  const from = compass(h.dir);
  if (route?.bearing != null) {
    const diff = Math.abs((((route.bearing - h.dir) % 360) + 540) % 360 - 180); // 0 = heading into wind
    if (diff < 60) return `Wind from the ${from}: your outbound leg heads into it, so you get the tailwind home. Good.`;
    if (diff > 120) return `Wind from the ${from}: run this route in reverse, into the wind first, so you finish with it at your back.`;
    return `Crosswind from the ${from}: exposed stretches will feel gusty.`;
  }
  return `Wind from the ${from} at ${Math.round(h.wind)} km/h: start heading ${from}, into the wind, and come home with it behind you.`;
}

export function briefing(data, { date, hour, session = null, routes = [], prefs = {}, paces = null }) {
  const h = data.hours.find((x) => x.date === date && x.hour === hour) || data.hours.find((x) => x.date === date) || data.hours[0];
  const hard = session?.subtype === 'quality' || session?.type === 'race';
  const long = session?.subtype === 'long' || session?.type === 'race';
  const adj = paceAdjust(h);
  const ranked = rankRoutes(routes, h);
  const best = bestWindow(data.hours, date, { preferHour: hour });
  const daily = data.daily.find((d) => d.date === date);
  let adjustedPace = null;
  const base = session?.targets?.pace || (paces ? (hard ? paces.threshold : long ? paces.long : paces.easy) : null);
  if (base) adjustedPace = base.map((s) => s * (1 + adj.pct / 100));
  return {
    hour: h, summary: wmoText(h.code), clothing: clothing(h, { hard, long }), pace: adj, adjustedPace, safety: safety(h, prefs),
    bestWindow: best, wind: windAdvice(h, ranked[0]?.route), routes: ranked.slice(0, 3), sunrise: daily?.sunrise, sunset: daily?.sunset,
  };
}
