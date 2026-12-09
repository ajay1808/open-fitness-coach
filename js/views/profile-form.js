// Profile form sections, shared by onboarding and Settings. Every input saves on change
// (data-p = dotted path in the profile). Changes that affect training rebuild the plan.
import * as store from '../store.js';
import { askConsent } from '../privacy.js';
import * as app from '../app.js';
import { today, DOW_SHORT, addDays, fmtDate, LOCALE } from '../lib/dates.js';
import { DIET_PATTERNS } from '../data/foods.js';
import { GUARDRAIL_TEMPLATES, TAG_LABELS, TEMPLATE_BY_ID, CONDITION_GROUPS, COMMON_IDS, searchConditions } from '../data/guardrails.js';
import { CHECKINS, CHECKIN_BY_KEY, CHECKIN_GROUPS, CONDITION_CHECKINS, MODE_LABEL, customItem } from '../data/checkins.js';
import * as ai from '../ai.js';
import { ACTIVITIES, ACTIVITY_BY_ID, ACTIVITY_GROUPS, searchActivities, mainActivity, activityFor, customActivity } from '../data/activities.js';
import { MED_CLASSES, matchMedication, MED_CLASS_BY_ID, GENERAL_MED_NOTE } from '../data/medications.js';
import { STORES, REGIONS, KINDS, storesIn, searchStores, myStores, regionOf, guessRegion, keepStoresFor } from '../data/stores.js';
import { RACE_PACKS } from '../data/races.js';
import { defaultSchedule } from '../engine/plan.js';
import { geocode } from '../engine/routing.js';
import { targetsExplainer } from '../engine/targets.js';
import { html, icon, U, seg, bindSegs, toast, busy, $, $$, round, sheet, formData } from '../ui.js';

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const EQUIPMENT = [['db', 'Dumbbells'], ['bench', 'Bench'], ['mat', 'Mat'], ['band', 'Resistance bands'], ['wall', 'Wall space'], ['anchor', 'Spot to anchor feet (Nordics)'], ['pullup', 'Pull-up bar'], ['kb', 'Kettlebell'], ['barbell', 'Barbell & rack'], ['cable', 'Cable machine'], ['treadmill', 'Treadmill'], ['gym', 'Gym cardio machines'], ['bike', 'Bike or indoor trainer'], ['pool', 'Pool access'], ['ball', 'Football / ball']];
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
const PLAN_PATHS = ['main', 'schedule', 'sports', 'guardrails', 'medications', 'equipment', 'sessionMin', 'fitness', 'horizonWeeks', 'focus', 'birthYear'];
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
    ${secMain(p)}
    <div class="field"><span>Also train</span>${chips('focus', [['strength', 'Strength'], ['run', 'Running']], p.focus || ['run', 'strength'])}</div>
    ${(p.focus || ['run']).includes('run') ? html`<div class="grid2">${num('fitness.longestRunKm', 'Longest run lately', { unit: 'd', step: 0.5, ph: '0 if none' })}<div class="small muted" style="align-self:end;padding-bottom:10px">Sets where your running starts.</div></div>
    <details class="gmore"><summary>Have a recent race or timed run? (sets your paces)</summary><div class="grid2" style="margin-top:8px">${num('fitness.recentRun.distKm', 'Distance', { unit: 'd', step: 0.01 })}<label class="field">Time (mm:ss)<input data-p="fitness.recentRun.timeSec" data-t="dur" value="${p.fitness?.recentRun?.timeSec ? `${Math.floor(Math.round(p.fitness.recentRun.timeSec) / 60)}:${String(Math.round(p.fitness.recentRun.timeSec) % 60).padStart(2, '0')}` : ''}" placeholder="32:30"></label></div></details>` : ''}
    <p class="small muted" style="margin:0">Training for a race? ${p.onboarded ? html`Add it in <a href="#/races">Train → Races</a>` : 'After setup, add it in Train → Races'} (or ask your coach to find one) and the plan builds toward it.</p>
  </div>`;
}

// ---------- main activity: names the fourth tab and shapes the sport sessions ----------
let actQuery = '';
const POPULAR = ['run', 'walk', 'cycle', 'swim', 'badminton', 'tennis', 'pickleball', 'football', 'basketball', 'yoga', 'fitness', 'strength'];
const sportName = (a) => a.label.replace(/ \(.*\)$/, '').split(' or ')[0];
const actChip = (a, cur) => html`<button type="button" class="chip ${cur === a.id ? 'on' : ''}" data-act="main-pick" data-id="${a.id}" aria-pressed="${cur === a.id}">${icon(a.icon, 14)} ${a.label}</button>`;
function actResults(p) {
  const cur = mainActivity(p).id;
  const q = actQuery.trim();
  const list = q ? searchActivities(q) : POPULAR.map((id) => ACTIVITY_BY_ID[id]);
  return html`<div class="chips" style="margin-top:8px">${list.map((a) => actChip(a, cur))}</div>
    ${q && !list.length ? html`<div class="row wrap small" style="margin-top:8px"><span class="muted">Not listed.</span><button class="btn sm" data-act="main-custom" type="button">${icon('plus', 14)} Use “${q}”</button></div>` : ''}`;
}
function secMain(p) {
  const act = mainActivity(p);
  const i = (p.sports || []).findIndex((s) => activityFor(s.name, s.activityId).id === act.id);
  const sp = i >= 0 ? p.sports[i] : null;
  const cardio = (p.sports || []).findIndex((s) => s.activityId === 'cardio');
  return html`<div class="field" id="main-act"><span>Your main activity (it names the ${act.tab} tab)</span>
    <input type="search" id="act-q" value="${actQuery}" placeholder="Search: badminton, cycling, yoga, cricket…" autocomplete="off" aria-label="Search activities">
    <div id="act-results">${actResults(p)}</div>
    <details class="gmore" style="margin-top:6px"><summary>All activities</summary>${ACTIVITY_GROUPS.map((g) => html`<div class="field" style="margin-top:8px"><span>${g}</span><div class="chips">${ACTIVITIES.filter((a) => a.group === g).map((a) => actChip(a, act.id))}</div></div>`)}</details>
    ${sp ? html`<div class="field" style="margin-top:8px"><span>${sportName(act)} days</span><div class="days">${DAYS.map((d) => html`<label><input type="checkbox" data-sport="${i}" data-f="days" value="${d}" ${(sp.days || []).includes(d) ? 'checked' : ''}>${DOW_SHORT[d]}</label>`)}</div>
      <span class="small muted">${act.sessions.length > 1 ? `The last day each week is ${act.sessions.at(-1).name.toLowerCase()}; the others are ${act.sessions[0].name.toLowerCase()}.` : ''}</span></div>` : ''}
    ${act.id === 'fitness' ? html`<div class="row wrap small" style="margin-top:8px">${cardio >= 0 ? html`<span class="muted">Cardio days are set under Training → Sports.</span>` : html`<button class="btn sm" data-act="add-cardio" type="button">${icon('plus', 14)} Add cardio days</button><span class="muted">Walks, bike, elliptical or swims, twice a week.</span>`}</div>` : ''}
  </div>`;
}
async function pickMain(id, name, onChange) {
  const p = structuredClone(app.profile() || defaultProfile());
  const act = id === 'custom' ? customActivity(name) : ACTIVITY_BY_ID[id];
  if (!act) return;
  const was = mainActivity(p).id;
  p.main = id === 'custom' ? { id, name: act.label } : { id };
  const focus = new Set(p.focus?.length ? p.focus : ['run', 'strength']);
  if (id === 'run') focus.add('run'); else if (was === 'run') focus.delete('run');
  if (['fitness', 'strength'].includes(id) || !focus.size) focus.add('strength');
  p.focus = [...focus];
  if (act.sessions.length && id !== 'run' && !(p.sports || []).some((s) => activityFor(s.name, s.activityId).id === act.id)) {
    p.sports = [...(p.sports || []), { name: sportName(act), activityId: act.id === 'custom' ? null : act.id, days: [], rampWeeks: act.ramp, active: true }];
  }
  await store.put(p);
  await app.regeneratePlan({ reason: `main activity: ${act.label}` });
  actQuery = '';
  toast(act.view === 'run' ? 'Running it is: the Run tab has weather and routes' : `${act.tab} tab added${act.sessions.length ? '. Pick your usual days.' : ''}`);
  onChange?.('main');
}

// ---------- health: conditions and the daily check-in ----------
let condQuery = '';
const myGuards = (p) => (p.guardrails || []).filter((g) => g.active !== false);
const condOf = (g) => ({ ...(TEMPLATE_BY_ID[g.templateId] || {}), ...g });
const tagText = (tags = []) => tags.map((t) => TAG_LABELS[t] || t).join(', ');
// What a condition changes, from its start date: "until Jan 13: no …; then until Mar 10: no …".
export function condRules(c, now = today()) {
  const parts = [], caution = new Set(c.caution || []);
  let end = c.start || now;
  for (const ph of c.phases || []) {
    const from = end; end = addDays(from, ph.weeks * 7);
    if (end <= now) continue;
    if (ph.avoid?.length) parts.push(`${from > now ? 'then ' : ''}until ${fmtDate(end, 'md')}: no ${tagText(ph.avoid)}`);
    (ph.caution || []).forEach((t) => caution.add(t));
  }
  if (c.always?.length) parts.push(`always: no ${tagText(c.always)}`);
  if (caution.size) parts.push(`careful with ${tagText([...caution])}`);
  if (!parts.length && (c.phases || []).length) parts.push('the early limits are over; tips and warning signs still apply');
  return parts.join('; ');
}
const condChip = (t, ids) => html`<button type="button" class="chip ${ids.has(t.id) ? 'on' : ''}" data-act="${ids.has(t.id) ? 'cond-del' : 'cond-add'}" data-id="${t.id}" aria-pressed="${ids.has(t.id)}">${t.label}</button>`;

function condResults(p) {
  const ids = new Set(myGuards(p).map((g) => g.templateId));
  const q = condQuery.trim();
  if (!q) return html`<div class="chips" style="margin-top:8px">${COMMON_IDS.map((id) => TEMPLATE_BY_ID[id]).filter(Boolean).map((t) => condChip(t, ids))}</div><p class="small muted" style="margin:6px 0 0">Common ones. Search for more, or browse them all below.</p>`;
  const found = searchConditions(q, 10);
  if (!found.length) return html`<div class="row wrap small" style="margin-top:8px"><span class="muted">Nothing called “${q}” yet.</span><button class="btn sm" data-act="cond-describe" type="button">${icon('edit', 14)} Describe it instead</button></div>`;
  return html`<div class="list" style="margin-top:6px">${found.map((t) => html`<div class="li"><div class="grow"><div class="t">${t.label}</div><div class="s">${t.group}</div></div>${ids.has(t.id) ? html`<span class="pill good">${icon('check', 14)} Added</span>` : html`<button class="btn sm" data-act="cond-add" data-id="${t.id}" type="button">${icon('plus', 14)} Add</button>`}</div>`)}</div>`;
}

function condCard(g) {
  const c = condOf(g);
  const rules = condRules(c);
  const items = (c.checkIns || CONDITION_CHECKINS[c.templateId] || []).map((k) => CHECKIN_BY_KEY[k]?.label).filter(Boolean);
  const more = (c.care?.length || 0) + (c.food?.length || 0) + (c.redFlags?.length || 0);
  return html`<div class="card flat">
    <div class="row" style="align-items:flex-start"><div class="grow"><b>${c.label}</b>${g.custom ? html` <span class="pill teal">your own</span>` : ''}${rules ? html`<div class="small muted" style="margin-top:2px">${rules[0].toUpperCase() + rules.slice(1)}.</div>` : ''}</div>
      <button class="icon-btn" data-act="cond-del" data-id="${g.templateId}" type="button" aria-label="Remove ${c.label}">${icon('trash', 18)}</button></div>
    ${c.phases?.length ? html`<label class="field" style="margin-top:8px">Since (surgery, injury or start date)<input type="date" data-guard-start="${g.templateId}" value="${g.start || today()}"></label>` : ''}
    ${items.length ? html`<div class="small" style="margin-top:6px">${icon('check', 14)} Your check-in asks: ${items.join(', ').toLowerCase()}</div>` : ''}
    ${more ? html`<details style="margin-top:6px"><summary class="small">Tips and warning signs</summary>
      ${c.care?.length ? html`<ul class="small" style="padding-left:18px;margin:6px 0 0">${c.care.map((x) => html`<li>${x}</li>`)}</ul>` : ''}
      ${c.food?.length ? html`<p class="small" style="margin:6px 0 0"><b>Food:</b> ${c.food.join(' ')}</p>` : ''}
      ${c.redFlags?.length ? html`<div class="msg warning" style="margin-top:6px">${icon('alert', 16)}<div class="small">${c.redFlags.join(' ')}</div></div>` : ''}
    </details>` : ''}
  </div>`;
}

function describeForm() {
  const hasAi = ai.hasKey();
  return html`<div class="stack" style="margin-top:8px" id="cond-describe">
    <label class="field">In your own words<textarea id="cond-text" rows="3" maxlength="600" placeholder="e.g. Torn calf muscle 3 weeks ago, walking is fine now. Or: my shoulders slip out of joint easily."></textarea></label>
    <label class="field">Since (leave as today if it’s ongoing)<input type="date" id="cond-since" value="${today()}"></label>
    <div class="row wrap">${hasAi ? html`<button class="btn teal sm" data-act="cond-ai" type="button">${icon('sparkles', 14)} Set it up with AI</button>` : ''}
      <button class="btn sm" data-act="cond-manual" type="button">${icon('edit', 14)} ${hasAi ? 'Set it up myself' : 'Set it up'}</button></div>
    <p class="small muted" style="margin:0">${hasAi ? `The AI option sends only what you typed to ${ai.providerInfo()?.company || 'your AI provider'}. ` : ''}You review what it will change before anything is saved.</p>
  </div>`;
}

// Your check-in: items from your conditions, items you added, your own. Tap to switch one off.
function checkInRows(p) {
  const rows = [], seen = new Set();
  const push = (r) => { if (r.item && !seen.has(r.key)) { seen.add(r.key); rows.push(r); } };
  app.restrictions(today()).checkIns.forEach((k) => push({ key: k, item: CHECKIN_BY_KEY[k], src: 'condition' }));
  (p.checkIns || []).forEach((x) => push(typeof x === 'string' ? { key: x, item: CHECKIN_BY_KEY[x], src: 'added' } : { key: x.key, item: customItem(x), src: 'own' }));
  return rows;
}
function secCheckIn(p) {
  const off = new Set(p.checkInsOff || []);
  const rows = checkInRows(p);
  const glucose = rows.some((r) => r.item.type === 'glucose' && !off.has(r.key));
  return html`<div class="card flat" id="checkin-set"><b>${icon('check', 16)} Your daily check-in</b>
    <p class="small muted" style="margin:4px 0 8px">Everyone answers sleep, energy, soreness and illness. ${rows.length ? 'You also get these (tap to switch one off):' : 'Your conditions add their own items; you can add any item too.'}</p>
    ${rows.length ? html`<div class="list">${rows.map((r) => html`<div class="li"><label class="row grow" style="cursor:pointer;gap:10px"><input type="checkbox" data-ci="${r.key}" ${off.has(r.key) ? '' : 'checked'}><span class="grow"><span class="t">${r.item.label}</span><span class="s" style="display:block">${r.src === 'condition' ? 'from your conditions' : r.src === 'own' ? `your own · when bad: ${(MODE_LABEL[r.item.mode] || 'note it').toLowerCase()}` : 'you added'}</span></span></label>
      ${r.src === 'condition' ? '' : html`<button class="icon-btn" data-act="ci-del" data-key="${r.key}" type="button" aria-label="Remove ${r.item.label}">${icon('x', 16)}</button>`}</div>`)}</div>` : ''}
    <div class="row wrap" style="margin-top:8px"><button class="btn sm" data-act="ci-add" type="button">${icon('plus', 14)} Add an item</button></div>
    ${glucose ? html`<label class="field" style="margin-top:8px">Glucose unit<select data-p="glucoseUnit"><option value="mgdl" ${(p.glucoseUnit || (regionOf(p) === 'us' ? 'mgdl' : 'mmol')) === 'mgdl' ? 'selected' : ''}>mg/dL</option><option value="mmol" ${(p.glucoseUnit || (regionOf(p) === 'us' ? 'mgdl' : 'mmol')) === 'mmol' ? 'selected' : ''}>mmol/L</option></select></label>` : ''}
    <label class="field" style="margin-top:8px">When an answer calls for it (pain, a wound problem, illness…)<select data-p="checkInAdapt"><option value="auto">Change today’s plan; I can undo it</option><option value="off" ${p.checkInAdapt === 'off' ? 'selected' : ''}>Don’t change the plan, just tell me</option></select></label>
  </div>`;
}

export function secHealth(p) {
  const mine = myGuards(p);
  const ids = new Set(mine.map((g) => g.templateId));
  const meds = p.medications || [];
  return html`<div class="stack">
    <p class="small muted" style="margin:0">Add anything that applies, or nothing. Movements that could aggravate it never appear in your plan, and your daily check-in asks about it. Your own clinician’s advice always comes first.</p>
    <div class="field"><span>Find a condition, injury or surgery</span>
      <input type="search" id="cond-q" value="${condQuery}" placeholder="Search ${GUARDRAIL_TEMPLATES.length} conditions: knee, asthma, pregnancy…" autocomplete="off" aria-label="Search health conditions">
      <div id="cond-results">${condResults(p)}</div></div>
    ${mine.length ? html`<div class="field"><span>Yours</span><div class="stack" style="gap:8px">${mine.map((g) => condCard(g))}</div></div>` : ''}
    <details class="gmore" id="cond-describe-box"><summary>Not on the list? Describe it</summary>${describeForm()}</details>
    <details class="gmore"><summary>Browse all ${GUARDRAIL_TEMPLATES.length} by type</summary>${CONDITION_GROUPS.map((gr) => html`<div class="field" style="margin-top:10px"><span>${gr}</span><div class="chips">${GUARDRAIL_TEMPLATES.filter((t) => t.group === gr).map((t) => condChip(t, ids))}</div></div>`)}</details>
    ${secCheckIn(p)}
    <details class="card flat" id="meds" ${meds.length ? 'open' : ''}><summary><b>${icon('alert', 16)} Medicines & supplements (optional)</b></summary><div class="row" style="margin-top:8px"><span class="grow"></span><button class="btn sm" data-act="add-med" type="button">${icon('plus', 16)} Add</button></div>
      <p class="small muted">Optional and stays private. Some medicines change how you handle heat, hydration, hard exercise or certain foods; the app shows the general precautions and adjusts the plan where it matters (for example, no sprints or jumps on fluoroquinolone antibiotics).</p>
      ${meds.length ? meds.map((m, i) => { const c = (m.classId && MED_CLASS_BY_ID[m.classId]) || matchMedication(m.name); return html`<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        <div class="row"><div class="grow"><b>${m.name}</b> <span class="pill ${c?.severity === 'high' ? 'warning' : 'teal'}">${c ? c.label : 'Not recognised'}</span><div class="small muted">${m.start ? `from ${m.start}` : ''}${m.end ? ` to ${m.end}` : m.start ? ', ongoing' : ''}</div></div>
          <button class="icon-btn" data-act="edit-med" data-i="${i}" type="button" aria-label="Edit ${m.name}">${icon('edit', 18)}</button><button class="icon-btn" data-act="del-med" data-i="${i}" type="button" aria-label="Remove ${m.name}">${icon('trash', 18)}</button></div>
        ${c ? html`<ul class="small" style="padding-left:18px;margin:6px 0 0">${[...c.training, ...c.food].map((x) => html`<li>${x}</li>`)}</ul>` : html`<p class="small muted">${GENERAL_MED_NOTE}</p>`}</div>`; }) : ''}
      <p class="small muted" style="margin-top:10px">General precautions only, not medical advice and not a full interaction check. Never start, stop or change a medicine based on this app: ask your prescriber or pharmacist.</p></details>
  </div>`;
}

// Review (and edit) a condition before it's saved: from the AI, or filled in by hand.
function customCondSheet(draft, onChange) {
  const d = { label: '', weeks: 0, avoid: [], caution: [], care: [], food: [], redFlags: [], checkIns: [], foodAvoid: [], ...draft };
  const match = d.matchId && TEMPLATE_BY_ID[d.matchId];
  const tagBoxes = (name, on) => html`<div class="chips">${Object.entries(TAG_LABELS).map(([k, v]) => html`<label class="chip"><input type="checkbox" name="${name}" value="${k}" data-multi ${on.includes(k) ? 'checked' : ''}>${v}</label>`)}</div>`;
  sheet({ title: d.fromAi ? 'Check what the AI suggests' : 'Set up your condition', body: html`<form id="ccf" class="stack">
    ${match ? html`<div class="msg info">${icon('sparkles', 18)}<div class="small">This sounds like <b>${match.label}</b>, which is on the list with tested guardrails. <button class="btn sm" data-act="use-match" type="button" style="margin-top:6px">Add ${match.label} instead</button></div></div>` : ''}
    <label class="field">Name<input name="label" required maxlength="60" value="${d.label}" placeholder="e.g. Torn calf muscle"></label>
    <label class="field">How long the limits apply<select name="weeks">${[[0, 'While it’s on my list'], [2, '2 weeks'], [4, '4 weeks'], [6, '6 weeks'], [8, '8 weeks'], [12, '12 weeks'], [26, '6 months']].map(([v, l]) => html`<option value="${v}" ${Number(d.weeks) === v ? 'selected' : ''}>${l}</option>`)}</select></label>
    <div class="field"><span>Leave out of my plan</span>${tagBoxes('avoid', d.avoid)}</div>
    <details class="gmore" ${d.caution.length ? 'open' : ''}><summary>Allow, but flag as “careful”</summary>${tagBoxes('caution', d.caution)}</details>
    <div class="field"><span>Ask in my daily check-in</span><div class="chips">${CHECKINS.map((c) => html`<label class="chip"><input type="checkbox" name="checkIns" value="${c.key}" data-multi ${d.checkIns.includes(c.key) ? 'checked' : ''}>${c.label}</label>`)}</div></div>
    <label class="field">Tips for training (one per line)<textarea name="care" rows="3">${d.care.join('\n')}</textarea></label>
    <label class="field">Warning signs: stop and get help (one per line)<textarea name="redFlags" rows="2">${d.redFlags.join('\n')}</textarea></label>
    ${d.food.length || d.foodAvoid.length ? html`<p class="small" style="margin:0"><b>Food:</b> ${d.food.join(' ')}${d.foodAvoid.length ? ` Adds to foods to avoid: ${d.foodAvoid.join(', ')}.` : ''}</p>` : ''}
    ${d.seeClinician ? html`<p class="small muted" style="margin:0">${icon('alert', 14)} ${d.seeClinician}</p>` : ''}
    <p class="small muted" style="margin:0">General training limits, not medical advice. Your clinician’s advice comes first.</p>
  </form>`,
  footer: html`<button class="btn primary block" data-act="save-cond" type="button">${icon('check', 18)} Add to my conditions</button>`,
  onMount: (el, api) => {
    el.onclick = async (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'use-match') { api.close(); await addCondition(match.id, d.start, onChange); return; }
      if (b.dataset.act !== 'save-cond') return;
      const f = $('#ccf', el);
      if (!f.reportValidity()) return;
      const v = formData(f);
      const weeks = Number(v.weeks) || 0;
      const lines = (x) => String(x || '').split('\n').map((t) => t.trim()).filter(Boolean).slice(0, 6);
      const avoid = v.avoid || [], caution = v.caution || [];
      const g = { templateId: `custom-${Date.now().toString(36)}`, custom: true, active: true, label: v.label.slice(0, 60), group: 'Your own', start: d.start || today(),
        phases: weeks ? [{ weeks, avoid, caution }] : [], always: weeks ? [] : avoid, caution: weeks ? [] : caution,
        care: lines(v.care), redFlags: lines(v.redFlags), food: d.food.slice(0, 3), checkIns: v.checkIns || [] };
      const p = structuredClone(app.profile());
      p.guardrails = [...(p.guardrails || []), g];
      if (d.foodAvoid.length) p.diet = { ...(p.diet || {}), allergies: [...new Set([...(p.diet?.allergies || []), ...d.foodAvoid])] };
      await store.put(p);
      await app.regeneratePlan({ reason: `condition: ${g.label}` });
      api.close();
      toast(`Added ${g.label}. Plan updated.`);
      onChange?.('guardrails');
    };
  } });
}

async function addCondition(id, start, onChange) {
  const t = TEMPLATE_BY_ID[id]; if (!t) return;
  const p = structuredClone(app.profile() || defaultProfile());
  const list = (p.guardrails || []).filter((g) => g.templateId !== id);
  p.guardrails = [...list, { templateId: id, start: start || today(), active: true }];
  const extra = (t.addAvoid || []).filter((a) => !(p.diet?.allergies || []).includes(a));
  if (extra.length) p.diet = { ...(p.diet || {}), allergies: [...(p.diet?.allergies || []), ...extra] };
  await store.put(p);
  await app.regeneratePlan({ reason: `condition: ${t.label}` });
  const items = (CONDITION_CHECKINS[id] || []).map((k) => CHECKIN_BY_KEY[k]?.label.toLowerCase()).filter(Boolean);
  toast(`Added ${t.label}${extra.length ? `; ${extra.join(', ')} added to foods to avoid` : ''}${items.length ? `. Check-in now asks: ${items.join(', ')}` : ''}`, { ms: 5000 });
  onChange?.('guardrails');
}

function checkInAddSheet(onChange) {
  const have = new Set(app.checkInItems(today()).map((c) => c.key));
  sheet({ title: 'Add to your check-in', body: html`<div class="stack">
    <p class="small muted" style="margin:0">Each item knows when to change your plan: pain above 3–5/10 makes the day easier or swaps impact for cross-training, a wound or chest warning stops training and tells you who to call.</p>
    ${CHECKIN_GROUPS.map((g) => html`<div class="field"><span>${g}</span><div class="chips">${CHECKINS.filter((c) => c.group === g).map((c) => html`<button type="button" class="chip ${have.has(c.key) ? 'on' : ''}" data-ci-lib="${c.key}" ${have.has(c.key) ? 'disabled' : ''}>${have.has(c.key) ? icon('check', 12) : ''}${c.label}</button>`)}</div></div>`)}
    <details class="gmore"><summary>Make your own</summary><form id="ci-own" class="stack" style="margin-top:8px">
      <label class="field">What to ask<input name="label" required maxlength="50" placeholder="e.g. Back stiffness, Stress, Glucose after a run"></label>
      <label class="field">Answer as<select name="type"><option value="scale">0–10 scale</option><option value="yesno">Yes or no</option><option value="number">A number (just track it)</option></select></label>
      <div class="grid2"><label class="field">0–10: counts as bad from<input name="badFrom" type="number" min="1" max="10" value="5"></label>
      <label class="field">Number: unit<input name="unit" maxlength="12" placeholder="e.g. mg/dL"></label></div>
      <label class="field">When it’s bad<select name="mode">${['note', 'easy', 'no-impact', 'rest', 'stop'].map((m) => html`<option value="${m}">${MODE_LABEL[m]}</option>`)}</select></label>
      <button class="btn primary sm" type="submit" style="justify-self:start">${icon('plus', 14)} Add</button></form></details>
  </div>`,
  onMount: (el, api) => {
    const save = async (entry, label) => {
      const p = structuredClone(app.profile());
      const key = typeof entry === 'string' ? entry : entry.key;
      p.checkIns = [...(p.checkIns || []).filter((x) => (typeof x === 'string' ? x : x.key) !== key), entry];
      p.checkInsOff = (p.checkInsOff || []).filter((k) => k !== key);
      await store.put(p);
      api.close(); toast(`Added “${label}” to your check-in`); onChange?.('checkIns');
    };
    el.onclick = async (e) => { const c = e.target.closest('[data-ci-lib]'); if (c && !c.disabled) await save(c.dataset.ciLib, CHECKIN_BY_KEY[c.dataset.ciLib].label); };
    el.onsubmit = async (e) => {
      e.preventDefault();
      const v = formData(e.target);
      await save({ key: `my-${Date.now().toString(36)}`, label: v.label.slice(0, 50), type: v.type, badFrom: Number(v.badFrom) || 5, mode: v.type === 'number' ? 'note' : v.mode, unit: v.unit || '' }, v.label);
    };
  } });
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
      <label class="field">Usual run time<select data-p="schedule.runHour" data-t="num">${Array.from({ length: 17 }, (_, i) => i + 5).map((h) => html`<option value="${h}" ${(s.runHour ?? 7) === h ? 'selected' : ''}>${new Date(2000, 0, 1, h).toLocaleTimeString(LOCALE, { hour: 'numeric' })}</option>`)}</select></label>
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
let storeQuery = '';
let storeTimer = null;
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
  const customs = custom.map((c) => ({ ...c, custom: true }));
  const found = searchStores(storeQuery, region, customs);
  const offered = [...mine, ...found.filter((s) => !ids.includes(s.id))];
  const total = storesIn(region).length;
  const metric = REGIONS[region]?.packs !== 'us';
  return html`<div class="stack">
    <label class="field">Country or region<select data-p="region">${Object.entries(REGIONS).map(([k, v]) => html`<option value="${k}" ${region === k ? 'selected' : ''}>${v.label}</option>`)}</select></label>
    <div class="field"><span>Where you shop (tap each one you use)</span>
      <input type="search" id="store-q" value="${storeQuery}" placeholder="Search ${total} stores: name, state or kind (e.g. Texas, Indian)" autocomplete="off" aria-label="Search stores">
      <div class="chips" id="store-chips" style="margin-top:8px">${offered.map((s) => { const i = ids.indexOf(s.id); return html`<button type="button" class="chip ${i >= 0 ? 'on' : ''}" data-act="store-toggle" data-id="${s.id}" aria-pressed="${i >= 0}" title="${s.area || ''}">${i >= 0 && ids.length > 1 ? html`<b class="num">${i + 1}</b>` : ''}${s.label}${s.area && storeQuery ? html` <span class="muted small">${s.area}</span>` : ''}</button>`; })}</div>
      ${storeQuery && !found.length ? html`<p class="small muted" style="margin:6px 0 0">No store called “${storeQuery}”. Add it below with “Add a store that isn’t listed”.</p>` : !storeQuery ? html`<p class="small muted" style="margin:6px 0 0">Showing popular stores. Search to see all ${total}, including regional chains.</p>` : ''}</div>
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
  if (!root._storeSearch) root.addEventListener('input', (e) => {
    if (e.target.id === 'act-q') {
      actQuery = e.target.value.slice(0, 40);
      clearTimeout(storeTimer);
      storeTimer = setTimeout(() => { const box = $('#act-results', root); if (box) box.innerHTML = String(actResults(app.profile() || {})); }, 100);
      return;
    }
    if (e.target.id === 'cond-q') { // conditions: redraw only the results under the box
      condQuery = e.target.value.slice(0, 60);
      clearTimeout(storeTimer);
      storeTimer = setTimeout(() => { const box = $('#cond-results', root); if (box) box.innerHTML = String(condResults(app.profile() || {})); }, 100);
      return;
    }
    if (e.target.id !== 'store-q') return;
    storeQuery = e.target.value.slice(0, 40);
    clearTimeout(storeTimer);
    storeTimer = setTimeout(() => { // redraw just the store chips, keeping the cursor in the box
      const p = app.profile() || {};
      const box = document.createElement('div');
      box.innerHTML = String(secShop(p));
      const fresh = box.querySelector('#store-chips')?.parentElement, cur = $('#store-chips', root)?.parentElement;
      if (fresh && cur) { const q = $('#store-q', cur), sel = [q.selectionStart, q.selectionEnd]; cur.replaceWith(fresh); const nq = $('#store-q', fresh); nq.focus(); nq.setSelectionRange(...sel); }
    }, 120);
  });
  root._storeSearch = true;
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
    if (t.dataset.ci) { // switch a check-in item on or off
      const off = new Set(app.profile().checkInsOff || []);
      if (t.checked) off.delete(t.dataset.ci); else off.add(t.dataset.ci);
      await setP('checkInsOff', [...off]);
      onChange?.('checkIns');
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
      if (t.dataset.f === 'days') s.days = $$('input[data-f=days]', t.closest('.days') || root).filter((x) => x.checked).map((x) => Number(x.value));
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

async function healthClick(a, b, root, onChange) {
  const p = app.profile() || defaultProfile();
  if (a === 'cond-add') await addCondition(b.dataset.id, today(), onChange);
  if (a === 'cond-del') {
    const g = (p.guardrails || []).find((x) => x.templateId === b.dataset.id);
    await setP('guardrails', (p.guardrails || []).filter((x) => x.templateId !== b.dataset.id));
    toast(`Removed ${condOf(g || { templateId: b.dataset.id }).label || 'it'}`, { action: 'Undo', onAction: () => g && setP('guardrails', [...(app.profile().guardrails || []), g]) });
    onChange?.('guardrails');
  }
  if (a === 'cond-describe') {
    const box = $('#cond-describe-box', root); if (box) { box.open = true; const t = $('#cond-text', root); if (t && !t.value) t.value = condQuery; t?.focus(); }
  }
  if (a === 'cond-ai' || a === 'cond-manual') {
    const text = ($('#cond-text', root)?.value || '').trim();
    const start = $('#cond-since', root)?.value || today();
    if (a === 'cond-manual') { customCondSheet({ label: text.length <= 60 ? text : '', care: text.length > 60 ? [text.slice(0, 200)] : [], start }, onChange); return; }
    if (!text) { toast('Describe it in a few words first'); $('#cond-text', root)?.focus(); return; }
    await busy(b, async () => {
      try {
        const r = await ai.describeCondition({ text, tags: Object.keys(TAG_LABELS), checkIns: CHECKINS.map((c) => c.key), allergens: ALLERGENS,
          conditions: GUARDRAIL_TEMPLATES.map((t) => `${t.id} | ${t.label}`).join('\n') });
        customCondSheet({ ...r, fromAi: true, start }, onChange);
      } catch (err) { toast(err.message || 'The AI couldn’t do that right now. Set it up yourself instead.'); }
    }, 'Working it out…');
  }
  if (a === 'ci-add') checkInAddSheet(onChange);
  if (a === 'ci-del') {
    const key = b.dataset.key;
    await setP('checkIns', (p.checkIns || []).filter((x) => (typeof x === 'string' ? x : x.key) !== key));
    onChange?.('checkIns');
  }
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
    if (a.startsWith('cond-') || a.startsWith('ci-')) { await healthClick(a, b, root, onChange); return true; }
    if (a === 'main-pick') { await pickMain(b.dataset.id, null, onChange); return true; }
    if (a === 'main-custom') { await pickMain('custom', actQuery.trim(), onChange); return true; }
    if (a === 'add-cardio') { await setP('sports', [...(p.sports || []), { name: 'Cardio', activityId: 'cardio', days: [2, 5], rampWeeks: 1, active: true }]); toast('Cardio on Tuesdays and Fridays: change the days under Training'); onChange?.('sports'); return true; }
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
