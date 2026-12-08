// Profile form sections, shared by onboarding and Settings. Every input saves on change
// (data-p = dotted path in the profile). Changes that affect training rebuild the plan.
import * as store from '../store.js';
import { askConsent } from '../privacy.js';
import * as app from '../app.js';
import { today, DOW_SHORT } from '../lib/dates.js';
import { DIET_PATTERNS } from '../data/foods.js';
import { GUARDRAIL_TEMPLATES, TAG_LABELS } from '../data/guardrails.js';
import { MED_CLASSES, matchMedication, MED_CLASS_BY_ID, GENERAL_MED_NOTE } from '../data/medications.js';
import { STORES, REGIONS, KINDS, storesIn, myStores, regionOf, guessRegion, keepStoresFor } from '../data/stores.js';
import { RACE_PACKS } from '../data/races.js';
import { defaultSchedule } from '../engine/plan.js';
import { geocode } from '../engine/routing.js';
import { targetsExplainer } from '../engine/targets.js';
import { html, icon, U, seg, bindSegs, toast, busy, $, $$, round, sheet, formData } from '../ui.js';

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const EQUIPMENT = [['db', 'Dumbbells'], ['bench', 'Bench'], ['mat', 'Mat'], ['band', 'Resistance bands'], ['wall', 'Wall space'], ['anchor', 'Spot to anchor feet (Nordics)'], ['pullup', 'Pull-up bar'], ['kb', 'Kettlebell'], ['barbell', 'Barbell & rack'], ['cable', 'Cable machine'], ['treadmill', 'Treadmill'], ['gym', 'Gym cardio machines'], ['ball', 'Football / ball']];
const ALLERGENS = ['dairy', 'egg', 'gluten', 'soy', 'nuts', 'peanut', 'sesame', 'fish', 'shellfish'];
const CUISINES = [['asian', 'East Asian'], ['indian', 'Indian'], ['mediterranean', 'Mediterranean'], ['mexican', 'Mexican']];

export function defaultProfile() {
  const us = /-US$/.test(navigator.language || '');
  return { id: 'profile', kind: 'profile', units: us ? 'imperial' : 'metric', bodyGoal: 'maintain', focus: ['run', 'strength'], sex: '', schedule: { ...defaultSchedule(), mode: 'auto', availableDays: [] }, sessionMin: 45,
    equipment: ['mat', 'band', 'wall'], equipmentPrefs: { dbIncrementKg: 2, dbMaxKg: null }, diet: { pattern: 'omnivore', allergies: [], cuisines: [], dislikes: '', slots: ['breakfast', 'lunch', 'dinner', 'snack', 'snack'], maxPrepMin: null, noAlcohol: false },
    guardrails: [], medications: [], sports: [], store: 'supermarket', region: guessRegion(), stores: ['supermarket'], racePack: 'none', weatherPrefs: { treadmillBelowF: 5, treadmillAboveF: 90 }, fitness: {}, horizonWeeks: 20, startDate: today(), onboarded: false };
}

// ---------- path helpers ----------
const getPath = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setPath(o, path, v) {
  const ks = path.split('.');
  let cur = o;
  ks.slice(0, -1).forEach((k) => { cur[k] = cur[k] && typeof cur[k] === 'object' ? { ...cur[k] } : {}; cur = cur[k]; });
  cur[ks.at(-1)] = v;
}
const PLAN_PATHS = ['schedule', 'sports', 'guardrails', 'medications', 'equipment', 'sessionMin', 'fitness', 'horizonWeeks', 'focus', 'birthYear'];
let planTimer = null;
export async function setP(path, value) {
  const p = structuredClone(app.profile() || defaultProfile());
  setPath(p, path, value);
  // Ticking free days lets the coach pick; picking days per session means "my own days".
  if (path === 'schedule.availableDays') p.schedule = { ...p.schedule, mode: 'auto', by: 'auto' };
  if (path === 'region') setStores(p, keepStoresFor(storeIds(p), value, p.customStores));
  if (/^schedule\.(runDays|longRunDay|strengthDays|mobilityDays)$/.test(path)) p.schedule = { ...p.schedule, mode: 'custom', by: 'user' };
  const s = p.schedule || {};
  p.sessionsPerWeek = (s.runDays?.length || 0) + (s.strengthDays?.length || 0) + (p.sports || []).filter((x) => x.active !== false).reduce((a, x) => a + (x.days || s.sportDays || []).length, 0);
  await store.put(p);
  if (p.onboarded && PLAN_PATHS.some((x) => path.startsWith(x))) {
    clearTimeout(planTimer);
    planTimer = setTimeout(() => app.regeneratePlan({ reason: `settings: ${path.split('.')[0]}` }).then(() => toast('Plan updated to match your settings')), 900);
  }
}

// ---------- input builders ----------
const num = (path, label, { unit = null, step = 1, value = undefined, ph = '' } = {}) => {
  const raw = value !== undefined ? value : getPath(app.profile() || {}, path);
  const shown = unit === 'w' ? U.wOut(raw) : unit === 'len' ? U.lenOut(raw) : unit === 'd' ? U.dOut(raw) : raw ?? '';
  const lab = unit === 'w' ? `${label} (${U.wUnit()})` : unit === 'len' ? `${label} (${U.lenUnit()})` : unit === 'd' ? `${label} (${U.dUnit()})` : label;
  return html`<label class="field">${lab}<input type="number" inputmode="decimal" step="${step}" data-p="${path}" data-t="num" ${unit ? html`data-u="${unit}"` : ''} value="${shown}" placeholder="${ph}"></label>`;
};
const days = (path, label, value = []) => html`<div class="field"><span>${label}</span><div class="days">${DAYS.map((d) => html`<label><input type="checkbox" data-p="${path}" data-multi data-t="num" value="${d}" ${value.includes(d) ? 'checked' : ''}>${DOW_SHORT[d]}</label>`)}</div></div>`;
const chips = (path, opts, value = []) => html`<div class="chips">${opts.map(([v, l]) => html`<label class="chip"><input type="checkbox" data-p="${path}" data-multi value="${v}" ${value.includes(v) ? 'checked' : ''}>${l}</label>`)}</div>`;

// ---------- sections ----------
export function secAbout(p) {
  return html`<div class="stack">
    <label class="field">First name (optional)<input data-p="name" value="${p.name || ''}" autocomplete="given-name"></label>
    <div class="field"><span>Units</span>${seg('p:units', [['metric', 'kg · km · °C'], ['imperial', 'lb · mi · °F']], p.units)}</div>
    <div class="field"><span>Sex (for calorie estimates)</span>${seg('p:sex', [['male', 'Male'], ['female', 'Female'], ['other', 'Prefer not to say']], p.sex || 'other')}</div>
    <div class="grid3">${num('birthYear', 'Birth year', { ph: '1995' })}${num('heightCm', 'Height', { unit: 'len', step: 0.5 })}${num('weightKg', 'Weight', { unit: 'w', step: 0.1 })}</div>
  </div>`;
}

export function secGoals(p) {
  return html`<div class="stack">
    <div class="field"><span>Body goal</span>${seg('p:bodyGoal', [['lose', 'Lose fat'], ['recomp', 'Lose fat + build muscle'], ['maintain', 'Maintain'], ['gain', 'Build muscle']], p.bodyGoal)}</div>
    <div class="field"><span>What do you want to train?</span>${chips('focus', [['run', 'Running'], ['strength', 'Strength']], p.focus || ['run', 'strength'])}</div>
    ${(p.focus || ['run']).includes('run') ? html`<div class="grid2">${num('fitness.longestRunKm', 'Longest run lately', { unit: 'd', step: 0.5, ph: '0 if none' })}<div class="small muted" style="align-self:end;padding-bottom:10px">Sets where your running starts.</div></div>
    <details class="gmore"><summary>Have a recent race or timed run? (sets your paces)</summary><div class="grid2" style="margin-top:8px">${num('fitness.recentRun.distKm', 'Distance', { unit: 'd', step: 0.01 })}<label class="field">Time (mm:ss)<input data-p="fitness.recentRun.timeSec" data-t="dur" value="${p.fitness?.recentRun?.timeSec ? `${Math.floor(Math.round(p.fitness.recentRun.timeSec) / 60)}:${String(Math.round(p.fitness.recentRun.timeSec) % 60).padStart(2, '0')}` : ''}" placeholder="32:30"></label></div></details>` : ''}
    <p class="small muted" style="margin:0">Training for a race? ${p.onboarded ? html`Add it in <a href="#/races">Train → Races</a>` : 'After setup, add it in Train → Races'} (or ask your coach to find one) and the plan builds toward it.</p>
  </div>`;
}

export function secHealth(p) {
  const g = p.guardrails || [];
  const meds = p.medications || [];
  return html`<div class="stack">
    <p class="small muted" style="margin:0">Tick anything that applies (or nothing). Movements that could aggravate it never appear in your plan. Your own clinician’s advice always comes first.</p>
    <div class="check-list">${GUARDRAIL_TEMPLATES.map((t) => { const cur = g.find((x) => x.templateId === t.id); const on = cur && cur.active !== false; return html`<div class="check-row ${on ? 'on' : ''}">
      <label class="row" style="cursor:pointer"><input type="checkbox" data-guard="${t.id}" ${on ? 'checked' : ''}><span class="grow">${t.label}</span></label>
      ${on && t.phases?.length ? html`<label class="field" style="margin-top:8px">Since (surgery, injury or start date)<input type="date" data-guard-start="${t.id}" value="${cur.start || today()}"></label><p class="small muted" style="margin:4px 0 0">${t.phases.map((ph, i) => `${i ? 'then ' : 'First '}${ph.weeks} weeks: no ${ph.avoid.map((x) => TAG_LABELS[x] || x).join(', ')}`).join('; ')}.</p>` : ''}</div>`; })}</div>

    <details class="card flat" id="meds" ${meds.length ? 'open' : ''}><summary><b>${icon('alert', 16)} Medicines & supplements (optional)</b></summary><div class="row" style="margin-top:8px"><span class="grow"></span><button class="btn sm" data-act="add-med" type="button">${icon('plus', 16)} Add</button></div>
      <p class="small muted">Optional and stays private. Some medicines change how you handle heat, hydration, hard exercise or certain foods; the app shows the general precautions and adjusts the plan where it matters (for example, no sprints or jumps on fluoroquinolone antibiotics).</p>
      ${meds.length ? meds.map((m, i) => { const c = (m.classId && MED_CLASS_BY_ID[m.classId]) || matchMedication(m.name); return html`<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        <div class="row"><div class="grow"><b>${m.name}</b> <span class="pill ${c?.severity === 'high' ? 'warning' : 'teal'}">${c ? c.label : 'Not recognised'}</span><div class="small muted">${m.start ? `from ${m.start}` : ''}${m.end ? ` to ${m.end}` : m.start ? ', ongoing' : ''}</div></div>
          <button class="icon-btn" data-act="edit-med" data-i="${i}" type="button" aria-label="Edit ${m.name}">${icon('edit', 18)}</button><button class="icon-btn" data-act="del-med" data-i="${i}" type="button" aria-label="Remove ${m.name}">${icon('trash', 18)}</button></div>
        ${c ? html`<ul class="small" style="padding-left:18px;margin:6px 0 0">${[...c.training, ...c.food].map((x) => html`<li>${x}</li>`)}</ul>` : html`<p class="small muted">${GENERAL_MED_NOTE}</p>`}</div>`; }) : ''}
      <p class="small muted" style="margin-top:10px">General precautions only, not medical advice and not a full interaction check. Never start, stop or change a medicine based on this app: ask your prescriber or pharmacist.</p></details>
  </div>`;
}

export function secSports(p) {
  const sports = p.sports || [];
  return html`<div class="card flat"><div class="row"><b class="grow">Sports you play (optional)</b><button class="btn sm" data-act="add-sport" type="button">${icon('plus', 16)} Add</button></div>
      ${sports.length ? sports.map((s, i) => html`<div class="stack" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        <div class="row"><input data-sport="${i}" data-f="name" value="${s.name}" style="flex:1"><button class="icon-btn" data-act="del-sport" data-i="${i}" type="button" aria-label="Remove ${s.name}">${icon('trash', 18)}</button></div>
        <div class="field"><span>Usual days</span><div class="days">${DAYS.map((d) => html`<label><input type="checkbox" data-sport="${i}" data-f="days" value="${d}" ${(s.days || []).includes(d) ? 'checked' : ''}>${DOW_SHORT[d]}</label>`)}</div></div>
        <label class="field">Weeks of skills & prevention before full games<input type="number" data-sport="${i}" data-f="rampWeeks" value="${s.rampWeeks ?? 4}" min="0" max="12"></label></div>`) : html`<p class="small muted" style="margin:4px 0 0">Football, basketball, tennis… Game days count as training days.</p>`}</div>`;
}

export function secTraining(p) {
  const s = { ...defaultSchedule(), ...(p.schedule || {}) };
  const auto = s.mode === 'auto', mine = !auto && s.by !== 'ai'; // profiles from before modes existed are their own days
  return html`<div class="stack">
    ${days('schedule.availableDays', 'Days you can train', s.availableDays || [])}
    <p class="small muted" style="margin:0">Tick every day you <i>could</i> train. Your coach picks which days get a run, strength or rest, and every week keeps rest days.</p>
    <div class="field"><span>Time per session</span>${seg('p:sessionMin', [['30', '30 min'], ['45', '45 min'], ['60', '60 min']], String(p.sessionMin || 45))}</div>
    ${secSports(p)}
    <details class="gmore" ${mine ? 'open' : ''}><summary>${auto ? 'Choose the days for each session yourself' : mine ? 'Your own days (in use)' : 'Days your coach picked (change them here)'}</summary><div class="stack" style="margin-top:8px">
      ${days('schedule.runDays', 'Run days', s.runDays)}
      <label class="field">Long run day<select data-p="schedule.longRunDay" data-t="num">${DAYS.map((d) => html`<option value="${d}" ${s.longRunDay === d ? 'selected' : ''}>${DOW_SHORT[d]}</option>`)}</select></label>
      ${days('schedule.strengthDays', 'Strength days', s.strengthDays)}
      ${days('schedule.mobilityDays', 'Stretching (10 min) on rest days', s.mobilityDays)}
      <label class="field">Usual run time<select data-p="schedule.runHour" data-t="num">${Array.from({ length: 17 }, (_, i) => i + 5).map((h) => html`<option value="${h}" ${(s.runHour ?? 7) === h ? 'selected' : ''}>${new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric' })}</option>`)}</select></label>
      <p class="small muted" style="margin:0">The plan still keeps you to safe limits (rest days, runs per week for your level) and says what it changed.</p></div></details>
  </div>`;
}

export function secEquipment(p) {
  const e = p.equipment || [];
  return html`<div class="stack">
    <div class="field" style="margin:0"><span>Equipment you have</span></div>
    <p class="small muted" style="margin:0">No equipment is fine: you get bodyweight, band and backpack versions.</p>
    ${chips('equipment', EQUIPMENT, e)}
    ${e.includes('db') ? html`<div class="grid2">${num('equipmentPrefs.dbMaxKg', 'Heaviest dumbbell', { unit: 'w', step: 0.5 })}${num('equipmentPrefs.dbIncrementKg', 'Smallest jump between dumbbells', { unit: 'w', step: 0.5 })}</div>` : ''}
  </div>`;
}

export function secFoodBasics(p) {
  const d = p.diet || {};
  return html`<div class="stack">
    <label class="field">How you eat<select data-p="diet.pattern">${Object.entries(DIET_PATTERNS).map(([k, v]) => html`<option value="${k}" ${d.pattern === k ? 'selected' : ''}>${v.label}</option>`)}</select></label>
    <div class="field"><span>Avoid (allergies or by choice)</span>${chips('diet.allergies', ALLERGENS.map((a) => [a, a]), d.allergies || [])}</div>
    <p class="small muted" style="margin:0">Cuisines, snacks, cooking time and targets are in Settings → Food.</p>
  </div>`;
}

export function secFood(p) {
  const d = p.diet || {};
  const snacks = (d.slots || []).filter((x) => x === 'snack').length;
  return html`<div class="stack">
    <label class="field">Eating pattern<select data-p="diet.pattern">${Object.entries(DIET_PATTERNS).map(([k, v]) => html`<option value="${k}" ${d.pattern === k ? 'selected' : ''}>${v.label}</option>`)}</select></label>
    <div class="field"><span>Avoid (allergies or by choice)</span>${chips('diet.allergies', ALLERGENS.map((a) => [a, a]), d.allergies || [])}</div>
    <div class="field"><span>Cuisines you enjoy</span>${chips('diet.cuisines', CUISINES, d.cuisines || [])}</div>
    <label class="field">Foods you dislike (comma separated)<input data-p="diet.dislikes" value="${d.dislikes || ''}" placeholder="e.g. mushroom, tempeh"></label>
    <div class="field"><span>Snacks per day</span>${seg('p:snacks', [['0', 'None'], ['1', '1'], ['2', '2'], ['3', '3']], String(snacks))}</div>
    <div class="field"><span>Longest you’ll cook for one meal</span>${seg('p:diet.maxPrepMin', [['', 'Any'], ['10', '10 min'], ['20', '20 min'], ['30', '30 min']], String(d.maxPrepMin ?? ''))}</div>
    <label class="row"><input type="checkbox" data-p="diet.noAlcohol" ${d.noAlcohol ? 'checked' : ''}> No alcohol</label>
    <div class="card flat"><b>Daily targets</b><p class="small muted">${targetsExplainer(p, app.weightNow())} Fiber 14 g per 1,000 kcal. Leave blank for automatic targets.</p>
      <div class="grid2">${num('targets.kcal.0', 'Calories min', { step: 10 })}${num('targets.kcal.1', 'Calories max', { step: 10 })}${num('targets.protein.0', 'Protein min (g)')}${num('targets.protein.1', 'Protein max (g)')}${num('targets.fiber.0', 'Fiber min (g)')}${num('targets.fiber.1', 'Fiber max (g)')}${num('targets.probiotic', 'Probiotic servings a day (blank: don’t track)')}</div></div>
  </div>`;
}

export function secPlace(p) {
  const loc = p.location;
  return html`<div class="stack">
    <div class="field"><span>Home location (for weather, routes and races)</span>
      <div class="row"><input id="loc-q" placeholder="Search a neighborhood or address" value=""><button class="btn" data-act="loc-search" type="button">${icon('search', 18)}</button></div>
      <button class="btn ghost sm" data-act="loc-gps" type="button" style="justify-self:start">${icon('pin', 16)} Use my current location</button>
      <div id="loc-res"></div>
      <div class="small ${loc ? '' : 'muted'}">${loc ? html`${icon('check', 14)} ${loc.name} (${round(loc.lat, 3)}, ${round(loc.lon, 3)})` : 'Not set'}</div></div>
    <p class="small muted" style="margin:0">Stored with your data only. Searching sends what you type to OpenStreetMap’s Nominatim; “current location” asks your browser once and stays on this device. Weather sends only the coordinates to Open-Meteo.</p>
    <div class="grid2"><label class="field">Treadmill below (feels-like °F)<input type="number" data-p="weatherPrefs.treadmillBelowF" data-t="num" value="${p.weatherPrefs?.treadmillBelowF ?? 5}"></label><label class="field">Treadmill above (°F)<input type="number" data-p="weatherPrefs.treadmillAboveF" data-t="num" value="${p.weatherPrefs?.treadmillAboveF ?? 90}"></label></div>
    <label class="field">Race list region<select data-p="racePack">${Object.entries(RACE_PACKS).map(([k, v]) => html`<option value="${k}" ${p.racePack === k ? 'selected' : ''}>${v.label}</option>`)}<option value="none" ${p.racePack === 'none' ? 'selected' : ''}>None (use the AI race finder)</option></select></label>
  </div>`;
}

// Where you shop: your region (pack sizes, which chains) and your stores, main store first.
const storeIds = (p) => (p.stores?.length ? p.stores : [p.store || 'supermarket']);
function setStores(p, ids) {
  p.region = p.region || regionOf(p);
  p.stores = ids;
  p.store = ids.find((id) => STORES[id]) || 'supermarket'; // for older app versions on your other devices
}
export function secShop(p) {
  const region = regionOf(p);
  const mine = myStores(p), ids = mine.map((s) => s.id);
  const custom = p.customStores || [];
  const offered = [...storesIn(region), ...custom];
  const metric = REGIONS[region]?.packs !== 'us';
  return html`<div class="stack">
    <label class="field">Country or region<select data-p="region">${Object.entries(REGIONS).map(([k, v]) => html`<option value="${k}" ${region === k ? 'selected' : ''}>${v.label}</option>`)}</select></label>
    <div class="field"><span>Where you shop (tap each one you use)</span>
      <div class="chips">${offered.map((s) => { const i = ids.indexOf(s.id); return html`<button type="button" class="chip ${i >= 0 ? 'on' : ''}" data-act="store-toggle" data-id="${s.id}" aria-pressed="${i >= 0}">${i >= 0 && ids.length > 1 ? html`<b class="num">${i + 1}</b>` : ''}${s.label}</button>`; })}</div></div>
    ${ids.length > 1 ? html`<div class="field"><span>Order: each item goes to the first store that has it</span><div class="list store-order">${mine.map((s, i) => html`<div class="li"><span class="pill ${i === 0 ? 'good' : ''} num">${i + 1}</span><div class="grow t">${s.label}${i === 0 ? html` <span class="small muted">main store</span>` : ''}</div>${i > 0 ? html`<button class="btn ghost sm" data-act="store-up" data-id="${s.id}" type="button">${i === 1 ? 'Make main' : 'Move up'}</button>` : ''}</div>`)}</div></div>` : ''}
    <details class="gmore"><summary>Add a store that isn’t listed</summary>
      <div class="stack" style="margin-top:8px">
        <div class="grid2"><label class="field">Store name<input id="store-name" maxlength="40" autocomplete="off" placeholder="e.g. Corner market"></label>
        <label class="field">Kind<select id="store-kind">${Object.entries(KINDS).map(([k, v]) => html`<option value="${k}">${v.label}</option>`)}</select></label></div>
        <button class="btn sm" data-act="store-add" type="button" style="justify-self:start">${icon('plus', 14)} Add store</button>
        ${custom.length ? html`<div class="row wrap small">Your stores: ${custom.map((c) => html`<button class="btn ghost sm" data-act="store-del" data-id="${c.id}" type="button" aria-label="Delete ${c.label}">${c.label} ${icon('x', 12)}</button>`)}</div>` : ''}
      </div></details>
    <p class="small muted" style="margin:0">Your region sets the pack sizes on the shopping list (${metric ? 'g, kg and litres' : 'oz, lb and counts'}) and which stores are listed. Pack sizes are typical, not your store’s exact ones. On the list you can move any item to another of your stores.</p>
  </div>`;
}

// ---------- binding ----------
export function bindProfileForm(root, { onChange = null } = {}) {
  bindSegs(root, async (name, v) => {
    if (!name.startsWith('p:')) return;
    const path = name.slice(2);
    if (path === 'snacks') { const p = app.profile(); const slots = ['breakfast', 'lunch', 'dinner', ...Array(Number(v)).fill('snack')]; await setP('diet.slots', slots); void p; }
    else if (path === 'sessionMin') await setP(path, Number(v));
    else if (path === 'diet.maxPrepMin') await setP(path, v === '' ? null : Number(v));
    else await setP(path, v);
    onChange?.(path);
  });
  root.onchange = async (e) => {
    const t = e.target;
    if (t.dataset.p) {
      const path = t.dataset.p;
      let v;
      if (t.dataset.multi != null) v = $$(`input[data-p="${path}"]`, root).filter((x) => x.checked).map((x) => (t.dataset.t === 'num' ? Number(x.value) : x.value));
      else if (t.type === 'checkbox') v = t.checked;
      else if (t.dataset.t === 'dur') { const parts = t.value.split(':').map(Number); v = t.value ? parts.reduce((a, x) => a * 60 + x, 0) * (parts.length === 1 ? 60 : 1) : null; }
      else if (t.dataset.t === 'num') { v = t.value === '' ? null : Number(t.value); if (v != null) v = t.dataset.u === 'w' ? round(U.wIn(v), 2) : t.dataset.u === 'len' ? round(U.lenIn(v), 1) : t.dataset.u === 'd' ? round(U.dIn(v), 2) : v; }
      else v = t.value;
      if (/\.\d+$/.test(path)) { // array element like targets.kcal.0
        const base = path.replace(/\.\d+$/, ''), idx = Number(path.split('.').pop());
        const arr = [...(getPath(app.profile(), base) || [null, null])]; arr[idx] = v;
        await setP(base, arr.every((x) => x == null) ? undefined : arr);
      } else await setP(path, v);
      onChange?.(path);
      return;
    }
    if (t.dataset.guard || t.dataset.guardStart) {
      const id = t.dataset.guard || t.dataset.guardStart;
      const list = [...(app.profile().guardrails || [])];
      const i = list.findIndex((x) => x.templateId === id);
      if (t.dataset.guard) { if (t.checked) { if (i >= 0) list[i] = { ...list[i], active: true }; else list.push({ templateId: id, start: today(), active: true }); } else if (i >= 0) list.splice(i, 1); }
      else if (i >= 0) list[i] = { ...list[i], start: t.value };
      await setP('guardrails', list);
      onChange?.('guardrails');
      return;
    }
    if (t.dataset.sport != null) {
      const list = structuredClone(app.profile().sports || []);
      const s = list[Number(t.dataset.sport)];
      if (t.dataset.f === 'days') s.days = $$(`input[data-sport="${t.dataset.sport}"][data-f=days]`, root).filter((x) => x.checked).map((x) => Number(x.value));
      else if (t.dataset.f === 'rampWeeks') s.rampWeeks = Number(t.value);
      else s.name = t.value.trim() || s.name;
      await setP('sports', list);
    }
  };
}

async function storeClick(a, b, root, p0) {
  const p = structuredClone(p0 || defaultProfile());
  const ids = [...storeIds(p)];
  const id = b.dataset.id;
  if (a === 'store-toggle') {
    const i = ids.indexOf(id);
    if (i >= 0) { if (ids.length === 1) { toast('Keep at least one store'); return; } ids.splice(i, 1); } else ids.push(id);
    setStores(p, ids);
  }
  if (a === 'store-up') { const i = ids.indexOf(id); if (i > 0) { [ids[i - 1], ids[i]] = [ids[i], ids[i - 1]]; setStores(p, ids); } }
  if (a === 'store-add') {
    const name = $('#store-name', root)?.value.trim();
    if (!name) { toast('Type the store’s name'); $('#store-name', root)?.focus(); return; }
    const sid = `my-${Date.now().toString(36)}`;
    p.customStores = [...(p.customStores || []), { id: sid, label: name.slice(0, 40), kind: $('#store-kind', root)?.value || 'supermarket' }];
    setStores(p, [...ids, sid]);
    toast(`Added ${name}`);
  }
  if (a === 'store-del') {
    p.customStores = (p.customStores || []).filter((c) => c.id !== id);
    const rest = ids.filter((x) => x !== id);
    setStores(p, rest.length ? rest : ['supermarket']);
    if (p.storeFor) p.storeFor = Object.fromEntries(Object.entries(p.storeFor).filter(([, v]) => v !== id));
  }
  await store.put(p);
}

// Click handler for the profile sections; views call it from their own root.onclick.
export async function profileClick(e, root, onChange = null) {
  const l = e.target.closest('[data-loc]');
  if (l && root._locRes) {
    const r = root._locRes[Number(l.dataset.loc)];
    await setP('location', { lat: round(r.lat, 4), lon: round(r.lon, 4), name: r.name.split(',').slice(0, 3).join(',') });
    toast('Location saved'); onChange?.('location');
    return true;
  }
  {
    const b = e.target.closest('[data-act]'); if (!b) return false;
    const a = b.dataset.act;
    const p = app.profile();
    if (a === 'add-sport') { const eq = new Set(p.equipment || []); eq.add('ball'); await setP('equipment', [...eq]); await setP('sports', [...(p.sports || []), { name: (p.sports || []).length ? 'Sport' : 'Football', days: [0], rampWeeks: 4, active: true }]); onChange?.('sports'); }
    if (a === 'del-sport') { const list = [...(p.sports || [])]; list.splice(Number(b.dataset.i), 1); await setP('sports', list); onChange?.('sports'); }
    if (a.startsWith('store-')) { await storeClick(a, b, root, p); onChange?.('stores'); return true; }
    if (a === 'add-med') medSheet(null, onChange);
    if (a === 'edit-med') medSheet(Number(b.dataset.i), onChange);
    if (a === 'del-med') { const list = [...(p.medications || [])]; list.splice(Number(b.dataset.i), 1); await setP('medications', list); onChange?.('medications'); }
    if (a === 'loc-search') {
      const q = $('#loc-q', root).value.trim(); if (!q) return true;
      if (!(await askConsent('maps'))) return true;
      await busy(b, async () => {
        const res = await geocode(q);
        $('#loc-res', root).innerHTML = String(res.length ? html`<div class="list">${res.map((r, i) => html`<div class="li" data-loc="${i}" style="cursor:pointer">${icon('pin', 16)}<span class="grow small">${r.name}</span></div>`)}</div>` : html`<p class="small muted">No match.</p>`);
        root._locRes = res;
      }, '');
    }
    if (a === 'loc-gps') {
      if (!navigator.geolocation) { toast('Location not available'); return; }
      navigator.geolocation.getCurrentPosition(async (pos) => { await setP('location', { lat: round(pos.coords.latitude, 4), lon: round(pos.coords.longitude, 4), name: 'Current location' }); toast('Location saved'); onChange?.('location'); }, () => toast('Location permission denied'), { enableHighAccuracy: false, timeout: 10000 });
    }
    return ['add-sport', 'del-sport', 'add-med', 'edit-med', 'del-med', 'loc-search', 'loc-gps'].includes(a);
  }
}

function medSheet(idx, onChange) {
  const p = app.profile();
  const m = idx != null ? p.medications[idx] : {};
  sheet({ title: idx != null ? 'Edit medication' : 'Add medication or supplement', body: html`<form id="mf" class="stack">
    <label class="field">Name (generic or brand)<input name="name" required value="${m.name || ''}" placeholder="e.g. atorvastatin, Cipro, levothyroxine" autofocus></label>
    <div id="med-match" class="small"></div>
    <label class="field">Type (if not recognised)<select name="classId"><option value="">Auto-detect</option>${MED_CLASSES.map((c) => html`<option value="${c.id}" ${m.classId === c.id ? 'selected' : ''}>${c.label}</option>`)}</select></label>
    <div class="grid2"><label class="field">Started<input type="date" name="start" value="${m.start || ''}"></label><label class="field">Ends (for a short course)<input type="date" name="end" value="${m.end || ''}"></label></div>
    <label class="field">Notes<input name="notes" value="${m.notes || ''}" placeholder="dose, timing, what your doctor said"></label>
    <p class="small muted">General precautions only. Not medical advice and not a full interaction check.</p></form>`,
  footer: html`<button class="btn primary block" data-act="ok" type="button">Save</button>`,
  onMount: (el, api) => {
    const f = $('#mf', el);
    const show = () => { const c = (f.classId.value && MED_CLASS_BY_ID[f.classId.value]) || matchMedication(f.name.value); $('#med-match', el).innerHTML = String(c ? html`<span class="pill teal">${c.label}</span><ul style="padding-left:18px;margin:6px 0 0">${[...c.training, ...c.food].map((x) => html`<li>${x}</li>`)}</ul>` : f.name.value.trim() ? html`<span class="muted">${GENERAL_MED_NOTE}</span>` : ''); };
    f.name.oninput = show; f.classId.onchange = show; show();
    el.onclick = async (e) => {
      if (!e.target.closest('[data-act=ok]')) return;
      if (!f.reportValidity()) return;
      const d = formData(f);
      const list = [...(app.profile().medications || [])];
      const rec = { name: d.name, classId: d.classId || null, start: d.start || null, end: d.end || null, notes: d.notes, active: true };
      if (idx != null) list[idx] = rec; else list.push(rec);
      api.close();
      await setP('medications', list);
      onChange?.('medications');
      toast('Saved. Precautions now show on Today, Food and session details.');
    };
  } });
}

export { EQUIPMENT };
