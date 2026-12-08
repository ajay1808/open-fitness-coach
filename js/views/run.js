// Run: hour-by-hour run weather, the briefing (wear / pace / wind / route), and a route planner
// on OpenStreetMap (MapLibre + OpenFreeMap tiles, OSRM/BRouter routing, Open-Meteo elevation).
import * as store from '../store.js';
import * as app from '../app.js';
import { today, addDays, relDay, range } from '../lib/dates.js';
import { fetchWeather, fmtTemp, compass, wmoText, rankRoutes } from '../engine/weather.js';
import { route, generateRoute, elevationGain, simplify, bearing, destination, lineLength, gpxFor, haversine } from '../engine/routing.js';
import { html, icon, U, round, sheet, toast, busy, $, $$, loadScript, loadCss, download, seg, bindSegs, segVal, confirmSheet, formData } from '../ui.js';
import { renderBrief, runHour } from '../flows/weather.js';
import { allowed, askConsent, SERVICE_BY_ID } from '../privacy.js';

export const title = 'Run';
export const live = false; // owns its map; updates itself

const ML = 'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl';
// Subresource Integrity: the browser refuses these files if unpkg ever serves different bytes.
const ML_SRI = { js: 'sha384-5+cfbwT0iiub6VsQAdn6yz16nr6sDiQoHx6tm4O8OVYXHYOxcffFmCJBL0dgdvGp', css: 'sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK' };
// OpenFreeMap: free vector tiles, no key. Dark style follows the app theme.
const isDark = () => document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
const styleUrl = () => `https://tiles.openfreemap.org/styles/${isDark() ? 'fiord' : 'liberty'}`;
const TAGS = [['lit', 'Well lit'], ['shaded', 'Shaded'], ['exposed', 'Exposed to wind'], ['flat', 'Flat'], ['boardwalk', 'Boardwalk / pier'], ['bridge', 'Bridge'], ['cleared', 'Usually cleared of snow'], ['treadmill', 'Treadmill / indoor']];

const FIT_PAD = { top: 40, bottom: 56, left: 40, right: 64 }; // clear of the zoom buttons and attribution
let st = null;

function sessionFor(date) { return app.planFor(date).find((s) => ['run', 'race', 'sport'].includes(s.type) && s.status !== 'moved') || null; }

export function render(params) {
  const loc = app.profile()?.location;
  const date = params.date || today();
  st = { date, hour: Number(params.hour) || runHour(date), waypoints: [], current: null, map: null, data: null, markers: [] };
  return html`
  <div class="row" style="margin:8px 0 10px"><h1 class="grow">Run</h1><span class="small muted">${loc?.name ? html`${icon('pin', 14)} ${loc.name.split(',')[0]}` : ''}</span></div>
  ${!loc?.lat ? html`<div class="card row"><div class="grow"><b>Where do you run?</b><div class="small muted">Set your home location for weather and routes.</div></div><a class="btn primary sm" href="#/settings?s=location">Set location</a></div>` : ''}
  <div class="hrow" id="days">${range(today(), addDays(today(), 6)).map((d) => html`<button class="chip ${d === date ? 'on' : ''}" data-day="${d}" type="button">${relDay(d)}</button>`)}</div>
  <div class="hrow" id="hours" style="margin-top:8px"><div class="skeleton" style="height:84px;flex:1"></div></div>
  <div id="brief" class="card" style="margin-top:10px"><div class="skeleton" style="min-height:140px"></div></div>

  <div class="section"><h2>Routes</h2><span class="spacer"></span><button class="btn ghost sm" data-act="treadmill" type="button">${icon('plus', 16)} Indoor option</button></div>
  <div class="card stack">
    <div class="map" id="map" aria-label="Route map"></div>
    <div class="row wrap" style="gap:8px">
      <label class="field" style="width:110px">Distance (${U.dUnit()})<input id="gen-km" type="number" step="0.5" inputmode="decimal" value="${U.dOut(sessionFor(date)?.targets?.distKm || 5)}"></label>
      <div class="field tight"><span>Shape</span>${seg('shape', [['loop', 'Loop'], ['out-back', 'Out & back']], 'loop')}</div>
      <button class="btn teal" data-act="gen" type="button" style="align-self:end">${icon('wind', 18)} Generate into the wind</button>
    </div>
    <p class="small muted" style="margin:0">Or tap the map to add waypoints: the route snaps to footpaths. Starts from your home location unless you tap elsewhere first.</p>
    <div class="row wrap"><span id="route-stats" class="grow small"></span>
      <button class="btn sm" data-act="undo" type="button">Undo</button><button class="btn sm" data-act="clear" type="button">Clear</button>
      <button class="btn sm" data-act="gpx" type="button">${icon('download', 16)} GPX</button><button class="btn primary sm" data-act="save" type="button">${icon('check', 16)} Save</button></div>
  </div>
  <div id="saved" style="margin-top:10px"></div>
  <p class="small muted" style="margin-top:10px">Weather: Open-Meteo. Map © OpenStreetMap contributors, OpenFreeMap. Routing: OSRM (FOSSGIS) with BRouter fallback. Always use your own judgment about traffic, lighting and footing.</p>`;
}

async function loadWeather(root) {
  const loc = app.profile()?.location;
  if (!loc?.lat) { $('#hours', root).innerHTML = ''; $('#brief', root).innerHTML = '<div class="small muted">No location set.</div>'; return; }
  if (!allowed('weather')) { $('#hours', root).innerHTML = ''; $('#brief', root).innerHTML = String(offCard('weather', 'Run weather')); return; }
  try { st.data = await fetchWeather(loc.lat, loc.lon); }
  catch (e) { $('#brief', root).innerHTML = String(html`<div class="small muted">Weather unavailable: ${e.message}</div>`); return; }
  drawHours(root); drawBrief(root); drawSaved(root);
}

function drawHours(root) {
  const u = U.units();
  const hours = st.data.hours.filter((h) => h.date === st.date && h.hour >= 5 && h.hour <= 22);
  $('#hours', root).innerHTML = String(html`${hours.map((h) => html`<button class="hcell ${h.hour === st.hour ? 'sel' : ''}" data-hour="${h.hour}" type="button" aria-label="${h.hour}:00 ${wmoText(h.code)}">
    <span class="muted">${new Date(2000, 0, 1, h.hour).toLocaleTimeString(undefined, { hour: 'numeric' })}</span><span class="t">${fmtTemp(h.feels, u).replace(/°[CF]/, '°')}</span>
    <span class="muted">${h.pop >= 20 ? `${h.pop}%` : wmoText(h.code).split(' ')[0]}</span><span class="muted">${Math.round(u === 'imperial' ? h.wind / 1.609 : h.wind)}${compass(h.dir)}</span></button>`)}`);
  $('#hours', root).querySelector('.sel')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}

function drawBrief(root) {
  const s = sessionFor(st.date);
  $('#brief', root).innerHTML = String(html`${s ? html`<div class="small muted" style="margin-bottom:6px">${relDay(st.date)}: <b>${s.title}</b></div>` : html`<div class="small muted" style="margin-bottom:6px">${relDay(st.date)}: no run planned</div>`}<div class="brief" style="margin-top:0">${renderBrief(st.data, { date: st.date, hour: st.hour, session: s })}</div>`);
}

function drawSaved(root) {
  const routes = store.all('route');
  const el = $('#saved', root);
  if (!routes.length) { el.innerHTML = String(html`<div class="card flat small muted">Saved routes appear here, ranked for the selected hour: lit after dark, sheltered in wind, no icy boardwalks.</div>`); return; }
  const h = st.data?.hours.find((x) => x.date === st.date && x.hour === st.hour);
  const all = h ? rankRoutes(routes, h) : routes.map((r) => ({ route: r, pros: [], cons: [], score: 0 }));
  el.innerHTML = String(html`<div class="card"><b>Saved routes</b>${h ? html`<span class="small muted"> · ranked for ${new Date(2000, 0, 1, st.hour).toLocaleTimeString(undefined, { hour: 'numeric' })}</span>` : ''}<div class="list">${all.map(({ route: r, pros, cons }, i) => html`
    <div class="li"><span class="pill ${i === 0 && h ? 'good' : ''} num">${i + 1}</span><div class="grow"><div class="t">${r.name}</div><div class="s">${r.distanceKm ? U.d(r.distanceKm) : 'indoor'}${r.ascentM ? ` · ${U.imperial() ? `${Math.round(r.ascentM * 3.281)} ft` : `${r.ascentM} m`} climb` : ''}${(r.tags || []).length ? ` · ${r.tags.join(', ')}` : ''}</div>${pros?.length || cons?.length ? html`<div class="s">At ${new Date(2000, 0, 1, st.hour).toLocaleTimeString(undefined, { hour: 'numeric' })}: ${pros?.length ? html`<span style="color:var(--good)">${pros.join(', ')}</span>` : ''}${pros?.length && cons?.length ? ' · ' : ''}${cons?.length ? html`<span style="color:var(--warn)">${cons.join(', ')}</span>` : ''}</div>` : ''}</div>
      ${r.coords?.length ? html`<button class="icon-btn" data-show="${r.id}" type="button" aria-label="Show ${r.name}">${icon('route', 18)}</button>` : ''}
      <button class="icon-btn" data-del-route="${r.id}" type="button" aria-label="Delete ${r.name}">${icon('trash', 18)}</button></div>`)}</div></div>`);
}

// ---------- map ----------
// Shown instead of a feature whose outside service is off.
const offCard = (id, what) => html`<div class="empty small"><p><b>${what} is off.</b> Turning it on ${SERVICE_BY_ID[id].sends.replace(/^the /, 'sends the ')} to ${SERVICE_BY_ID[id].who.split(' (')[0]}${id === 'maps' ? ' and others' : ''}.</p><button class="btn sm teal" data-act="allow" data-svc="${id}" type="button">Turn on</button></div>`;

async function initMap(root) {
  const el = $('#map', root);
  const loc = app.profile()?.location;
  if (!allowed('maps')) { el.classList.add('off'); el.innerHTML = String(offCard('maps', 'The map')); return; }
  el.classList.remove('off');
  el.innerHTML = '';
  try {
    loadCss(`${ML}.css`, ML_SRI.css);
    await loadScript(`${ML}.js`, ML_SRI.js);
  } catch { el.innerHTML = String(html`<div class="empty small"><p>Map couldn’t load (offline?). The loop generator still works.</p></div>`); return; }
  if (!el.isConnected) return;
  const center = loc?.lat ? [loc.lon, loc.lat] : [0, 20];
  // cooperativeGestures: the page scrolls past the map; ctrl/⌘+scroll or two fingers move the map.
  const map = new window.maplibregl.Map({ container: el, style: styleUrl(), center, zoom: loc?.lat ? 13.5 : 1.5, attributionControl: { compact: true }, cooperativeGestures: true });
  st.map = map;
  map.addControl(new window.maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.addControl(new window.maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), 'top-right');
  map.on('load', () => {
    map.addSource('route', { type: 'geojson', data: line([]) });
    map.addSource('saved', { type: 'geojson', data: line([]) });
    map.addLayer({ id: 'saved', type: 'line', source: 'saved', paint: { 'line-color': '#0b7285', 'line-width': 4, 'line-opacity': 0.75 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', paint: { 'line-color': '#ffffff', 'line-width': 8 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    map.addLayer({ id: 'route', type: 'line', source: 'route', paint: { 'line-color': '#f2461f', 'line-width': 5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    if (loc?.lat) new window.maplibregl.Marker({ color: '#0b7285', scale: 0.7 }).setLngLat(center).addTo(map);
  });
  map.on('click', async (e) => {
    const p = [e.lngLat.lng, e.lngLat.lat];
    if (!st.waypoints.length && loc?.lat && haversine([loc.lon, loc.lat], p) > 120) st.waypoints.push([loc.lon, loc.lat]);
    st.waypoints.push(p);
    await recompute(root);
  });
}
const line = (coords) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });

function drawMarkers() {
  st.markers.forEach((m) => m.remove());
  st.markers = [];
  if (!st.map || !window.maplibregl) return;
  st.waypoints.forEach((p, i) => {
    const d = document.createElement('div');
    d.style.cssText = `width:14px;height:14px;border-radius:50%;background:${i === 0 ? '#0b7285' : '#f2461f'};border:3px solid #fff;box-shadow:0 1px 4px rgb(0 0 0 / .35)`;
    st.markers.push(new window.maplibregl.Marker({ element: d }).setLngLat(p).addTo(st.map));
  });
}

function showRoute(coords, fit = true) {
  if (!st.map?.getSource) return;
  const src = st.map.getSource('route');
  if (src) src.setData(line(coords));
  if (fit && coords.length > 1) {
    const b = coords.reduce((bb, c) => bb.extend(c), new window.maplibregl.LngLatBounds(coords[0], coords[0]));
    st.map.fitBounds(b, { padding: FIT_PAD, duration: 500 });
  }
}

async function recompute(root) {
  drawMarkers();
  if (st.waypoints.length < 2) { st.current = null; showRoute([], false); stats(root); return; }
  $('#route-stats', root).textContent = 'Routing…';
  try {
    const r = await route(st.waypoints);
    st.current = { ...r, ascentM: r.ascentM ?? null };
    showRoute(r.coords, false);
    stats(root);
    if (r.ascentM == null) elevationGain(r.coords).then((g) => { if (g && st.current?.coords === r.coords) { st.current.ascentM = g.ascentM; stats(root); } }).catch(() => {});
  } catch (e) { $('#route-stats', root).textContent = `Routing failed: ${e.message}`; }
}

function stats(root) {
  const c = st.current;
  $('#route-stats', root).innerHTML = c ? String(html`<b class="num" style="font-size:20px">${U.d(c.distanceM / 1000, 2)}</b>${c.ascentM != null ? html` · ${U.imperial() ? `${Math.round(c.ascentM * 3.281)} ft` : `${c.ascentM} m`} climb` : ''} <span class="muted">· ${c.engine}</span>`) : '<span class="muted">No route yet</span>';
}

function saveSheet(root) {
  if (!st.current?.coords?.length) { toast('Draw or generate a route first'); return; }
  const coords = simplify(st.current.coords);
  const ahead = coords.find((c) => haversine(coords[0], c) > 400) || coords[1];
  sheet({ title: 'Save route', body: html`<form id="rf" class="stack"><label class="field">Name<input name="name" required placeholder="e.g. Waterfront to Liberty State Park" autofocus></label>
    <div class="field"><span>Conditions</span><div class="chips">${TAGS.filter(([k]) => k !== 'treadmill').map(([k, l]) => html`<label class="chip"><input type="checkbox" name="tags" data-multi value="${k}"> ${l}</label>`)}</div></div>
    <p class="small muted">Tags let the weather briefing pick the right route: lit after dark, shaded in heat, sheltered in wind, no boardwalks or bridges when icy.</p></form>`,
  footer: html`<button class="btn primary block" data-act="ok" type="button">Save route</button>`,
  onMount: (el, api) => { el.onclick = async (e) => {
    if (!e.target.closest('[data-act=ok]')) return;
    const f = $('#rf', el); if (!f.reportValidity()) return;
    const d = formData(f);
    await store.put({ kind: 'route', name: d.name, tags: d.tags || [], coords, distanceKm: round(st.current.distanceM / 1000, 2), ascentM: st.current.ascentM ?? null, bearing: Math.round(bearing(coords[0], ahead)), start: coords[0] });
    api.close(); toast('Route saved'); drawSaved(root);
  }; } });
}

export function bind(root, params) {
  bindSegs(root);
  loadWeather(root);
  initMap(root);
  root.onclick = async (e) => {
    const day = e.target.closest('[data-day]');
    if (day) { st.date = day.dataset.day; st.hour = runHour(st.date); $$('#days .chip', root).forEach((c) => c.classList.toggle('on', c === day)); if (st.data) { drawHours(root); drawBrief(root); drawSaved(root); } return; }
    const hr = e.target.closest('[data-hour]');
    if (hr) { st.hour = Number(hr.dataset.hour); $$('#hours .hcell', root).forEach((c) => c.classList.toggle('sel', c === hr)); drawBrief(root); drawSaved(root); return; }
    const sh = e.target.closest('[data-show]');
    if (sh) { const r = store.get(sh.dataset.show); if (r && st.map?.getSource) { st.map.getSource('saved').setData(line(r.coords)); const b = r.coords.reduce((bb, c) => bb.extend(c), new window.maplibregl.LngLatBounds(r.coords[0], r.coords[0])); st.map.fitBounds(b, { padding: FIT_PAD, duration: 500 }); $('#map', root).scrollIntoView({ behavior: 'smooth', block: 'center' }); } return; }
    const dr = e.target.closest('[data-del-route]');
    if (dr) { const r = store.get(dr.dataset.delRoute); if (await confirmSheet(`Delete route “${r.name}”?`, { ok: 'Delete', danger: true })) { await store.remove(r.id); drawSaved(root); } return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    if (a === 'allow') { if (await askConsent(b.dataset.svc)) { if (b.dataset.svc === 'maps') initMap(root); else loadWeather(root); } return; }
    if (a === 'gen' && !(await askConsent('maps'))) return;
    if (a === 'undo') { st.waypoints.pop(); await recompute(root); }
    if (a === 'clear') { st.waypoints = []; await recompute(root); st.map?.getSource?.('saved')?.setData(line([])); }
    if (a === 'save') saveSheet(root);
    if (a === 'gpx') { if (!st.current) { toast('No route yet'); return; } download(`route-${round(st.current.distanceM / 1000, 1)}km.gpx`, gpxFor('Open Fitness Coach route', st.current.coords), 'application/gpx+xml'); }
    if (a === 'treadmill') { if (store.all('route').some((r) => (r.tags || []).includes('treadmill'))) { toast('You already have an indoor option'); return; } await store.put({ kind: 'route', name: 'Treadmill / indoor', tags: ['treadmill', 'flat', 'lit'], coords: [], distanceKm: null }); drawSaved(root); toast('Indoor option added: it gets recommended on storm, ice and bad-air days'); }
    if (a === 'gen') {
      const loc = app.profile()?.location;
      const start = st.waypoints[0] || (loc?.lat ? [loc.lon, loc.lat] : st.map ? [st.map.getCenter().lng, st.map.getCenter().lat] : null);
      if (!start) { toast('Set your location first'); return; }
      const km = U.dIn($('#gen-km', root).value) || 5;
      const h = st.data?.hours.find((x) => x.date === st.date && x.hour === st.hour);
      const heading = h && h.wind >= 8 ? h.dir : Math.round(Math.random() * 360);
      await busy(b, async () => {
        const r = await generateRoute(start, km, { headingDeg: heading, shape: segVal(root, 'shape') || 'loop' });
        st.waypoints = r.waypoints.slice(0, -1);
        st.current = { ...r, ascentM: r.ascentM ?? null };
        drawMarkers(); showRoute(r.coords); stats(root);
        if (r.ascentM == null) elevationGain(r.coords).then((g) => { if (g && st.current?.coords === r.coords) { st.current.ascentM = g.ascentM; stats(root); } }).catch(() => {});
        toast(h && h.wind >= 8 ? `Heads out ${compass(heading)} into the wind, tailwind home` : 'Light wind: random direction. Generate again for another option');
      }, 'Routing…');
    }
  };
  return () => { try { st?.map?.remove(); } catch { /* already gone */ } };
}
export { destination, lineLength };
