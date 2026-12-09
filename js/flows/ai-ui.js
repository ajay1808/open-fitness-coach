// "Your AI coach": the key panel used by setup and Settings. Paste a key from Claude, OpenAI or
// Gemini; the app recognises which, checks it straight away (lists models for free, then one tiny
// test message so billing problems show up now, not mid-chat), and picks models. Keys stay on this
// device and go only to that company.
import * as store from '../store.js';
import * as ai from '../ai.js';
import { html, raw, icon, toast, busy, usd, confirmSheet } from '../ui.js';
import { fmtDate } from '../lib/dates.js';

// The result of the last key check, kept here so it survives the screen redrawing.
let lastCheck = '';

const PURPOSE = { food: 'Food logging', label: 'Label reading', coach: 'Coach chat (lead)', races: 'Race finder', review: 'Weekly review', setup: 'Key check', 'team:planner': 'Training planner', 'team:nutrition': 'Nutritionist', 'team:logger': 'Logger', 'team:recovery': 'Recovery & health', 'team:scout': 'Race scout' };

// ---------- "No key yet?": pick a company, then a few steps with buttons to the right pages ----------
let picked = null;
const GUIDES = {
  gemini: { tag: 'Free to start', why: 'No card needed. Daily limits; on the free tier Google may use your chats to improve its products.',
    steps: [['Open Google AI Studio and sign in with your Google account.', 'Open AI Studio', 'keysUrl'],
      ['Tap <b>Create API key</b> (accept the terms if asked).'],
      ['Copy the key (it starts with <b>AIza</b>) and paste it below.']],
    note: 'Hit the daily limit, or want Google not to use your chats? Turn on billing in AI Studio.' },
  anthropic: { tag: 'Pay as you go', why: 'Buy a little credit first ($5 goes a long way), then make a key.',
    steps: [['Create an account on the Claude Console (separate from the Claude app).', 'Open Claude Console', 'signupUrl'],
      ['Add credit: <b>Settings → Billing → Buy credits</b>.', 'Open Billing', 'billingUrl'],
      ['Make a key: <b>Settings → API keys → Create key</b>. Copy it straight away: it’s shown only once.', 'Open API keys', 'keysUrl'],
      ['Paste it below (it starts with <b>sk-ant-</b>).']],
    note: 'A Claude Pro subscription doesn’t pay for this: API credit is bought separately.' },
  openai: { tag: 'Pay as you go', why: 'Add $5 or more of credit first. Handy if you already have an OpenAI account.',
    steps: [['Sign in to the OpenAI platform (your ChatGPT login works).', 'Open OpenAI platform', 'signupUrl'],
      ['Add credit: <b>Settings → Billing → Add payment details</b>, then buy $5 or more. Turn off auto recharge if you don’t want automatic top-ups.', 'Open Billing', 'billingUrl'],
      ['Make a key: <b>API keys → Create new secret key</b>. Copy it straight away: it’s shown only once.', 'Open API keys', 'keysUrl'],
      ['Paste it below (it starts with <b>sk-</b>).']],
    note: 'ChatGPT Plus doesn’t include API credit: it’s billed separately.' },
};
const ORDER = ['gemini', 'anthropic', 'openai'];

function keyGuide() {
  return html`<div class="stack">
    <p class="small" style="margin:0"><b>No key yet?</b> Pick one and follow the steps (2–5 minutes). Your coach runs on that company’s AI: you pay them directly, usually a few cents a day, and your chats go only to them.</p>
    <div class="ai-providers" role="radiogroup" aria-label="AI company">${ORDER.map((id) => { const p = ai.PROVIDERS[id]; return html`<button type="button" role="radio" aria-checked="${picked === id}" class="ai-prov ${picked === id ? 'on' : ''}" data-ai="pick" data-p="${id}"><b>${p.name.replace(/ \(.*\)$/, '')}</b><span class="small muted">${p.company}</span><span class="small">${GUIDES[id].tag}</span><span class="small muted">~${perMonth(ai.estimateMonthly(defaultsFor(id), 'typical', id).usd)}/month</span></button>`; })}</div>
    ${picked ? html`${guideSteps(picked)}${costCard(picked, defaultsFor(picked), { before: true })}` : html`<p class="small muted" style="margin:0">Monthly figures are for typical use with each company’s recommended models. Tap one for details.</p>`}
  </div>`;
}
function guideSteps(id) {
  const g = GUIDES[id], p = ai.PROVIDERS[id];
  return html`<div class="card flat stack" style="padding:12px">
    <p class="small" style="margin:0">${g.why}</p>
    <ol class="ai-steps">${g.steps.map(([t, label, url]) => html`<li><span>${raw(t)}</span>${label ? html`<a class="btn sm" href="${p[url]}" target="_blank" rel="noopener">${label} ${icon('external', 12)}</a>` : ''}</li>`)}</ol>
    <p class="small muted" style="margin:0">${g.note}</p></div>`;
}

// What a month costs with these models: light, typical and heavy use, plus a cheaper option.
const defaultsFor = (pid) => { const pr = ai.PROVIDERS[pid].prefer; return { main: pr.main[0], quick: pr.quick[0], deep: pr.deep[0] }; };
const perMonth = (v) => (v < 0.995 ? usd(v) : `$${v < 9.95 ? v.toFixed(2).replace(/\.00$/, '') : Math.round(v)}`);
function costCard(pid, m, { before = false } = {}) {
  const est = Object.fromEntries(Object.keys(ai.USAGE).map((k) => [k, ai.estimateMonthly(m, k, pid)]));
  const missing = [...new Set(Object.values(est).flatMap((e) => e.missing))];
  const prefer = ai.PROVIDERS[pid].prefer;
  const cheaper = [...prefer.main.slice(1), ...prefer.quick].map((x) => ({ x, v: ai.estimateMonthly({ ...m, main: x }, 'typical', pid).usd })).filter((c) => c.x !== m.main && c.v > 0 && c.v < est.typical.usd * 0.7).sort((a, b) => b.v - a.v)[0];
  const free = [m.main, m.quick, m.deep].every((x) => !x || ai.priceOf(x)?.free);
  const promo = [m.main, m.quick, m.deep].map((x) => ai.priceOf(x)).find((x) => x?.promoUntil);
  const mine = before ? null : ai.projectMonth();
  return html`<div class="card flat cost-card">
    <div class="row"><b class="grow">What it costs</b><span class="small muted">per month</span></div>
    ${missing.length ? html`<p class="small" style="margin:6px 0 0">No price known for ${missing.join(', ')}. Add it under Models and prices to see an estimate.</p>` : html`
    <div class="grid3" style="margin-top:8px">${Object.entries(ai.USAGE).map(([k, u]) => html`<div class="stat ${k === 'typical' ? 'on' : ''}"><span class="v num">${perMonth(est[k].usd)}</span><span class="l">${u.label}</span></div>`)}</div>
    <p class="small muted" style="margin:6px 0 0">Light: ${ai.USAGE.light.desc}. Typical: ${ai.USAGE.typical.desc}. Heavy: ${ai.USAGE.heavy.desc}.</p>`}
    ${mine != null ? html`<p class="small" style="margin:6px 0 0"><b>At your pace so far: about ${perMonth(mine)} a month.</b></p>` : ''}
    <p class="small" style="margin:6px 0 0">Each job uses the cheapest model that does it well: ${ai.modelLabel(m.quick)} for logging and routing, ${ai.modelLabel(m.main)} for coaching${m.deep && m.deep !== m.main ? `, ${ai.modelLabel(m.deep)} only for weekly reviews, injuries and big replans` : ''}.${cheaper ? ` Cheaper: ${ai.modelLabel(cheaper.x)} for coaching, about ${perMonth(cheaper.v)} typical.` : ''}${free ? ' Google’s free tier costs nothing within its daily limits, but Google may use those chats to improve its products.' : ''}</p>
    ${pid === 'custom' ? html`<p class="small muted" style="margin:6px 0 0">${ai.customConfig()?.local ? 'It runs on your own computer: no charge, and your data stays on your network.' : missing.length ? 'Enter each model’s price (from your provider’s site) under Models and prices to see estimates.' : `Prices from ${ai.PROVIDERS.custom.company}’s model list. You pay them directly: set a monthly budget here and a spend limit on their site.`}</p>`
    : html`<p class="small muted" style="margin:6px 0 0">Estimates from ${ai.PROVIDERS[pid].company}’s prices on ${fmtDate(ai.PRICES_CHECKED, 'md')}, ${ai.PRICES_CHECKED.slice(0, 4)}${promo ? ` (an introductory price ends ${fmtDate(promo.promoUntil, 'md')})` : ''}. You pay ${ai.PROVIDERS[pid].company} directly: set a monthly budget here and a spend limit on their site.</p>`}
  </div>`;
}

// After connecting: where things are, in the app and at the AI company.
function whereThings(pid) {
  const p = ai.PROVIDERS[pid];
  return html`<ul class="small where">
    <li><b>Coach</b> tab: talk to your coach team (“had a burrito bowl”, “I’m away Friday”, “my knee hurts”).</li>
    <li><b>Settings → AI coach</b>: spend this month, a monthly budget, which models it uses, or another key.</li>
    ${p.billingUrl ? html`<li><a href="${p.billingUrl}" target="_blank" rel="noopener">${p.company}’s dashboard ${icon('external', 12)}</a>: usage, credit and billing (the real charges).</li>` : ''}</ul>`;
}

function connected() {
  const keys = ai.keys(), cur = ai.provider();
  const list = Object.keys(ai.PROVIDERS).filter((id) => keys[id]);
  if (!list.length) return '';
  return html`<div class="pv-list">${list.map((id) => html`<div class="pv-row"><span class="pill ${id === cur ? 'good' : ''}">${id === cur ? 'In use' : 'Saved'}</span>
    <div class="grow"><b>${ai.PROVIDERS[id].name}</b><div class="small muted">${keys[id] === 'none' ? 'No key needed' : html`Key …${keys[id].slice(-4)}, on this device only`}. Sent only to ${ai.PROVIDERS[id].host}.</div>
      <div class="row wrap" style="margin-top:6px">${id !== cur ? html`<button class="btn sm" data-ai="use" data-p="${id}" type="button">Use this one</button>` : ''}<button class="btn sm ghost danger" data-ai="rm" data-p="${id}" type="button">Remove</button></div></div></div>`)}</div>`;
}

function modelPickers() {
  const pid = ai.provider();
  if (!pid) return '';
  const m = ai.models(pid);
  const list = pid === 'anthropic' ? Object.entries(ai.MODELS).map(([id, v]) => ({ id, label: v.label })) : (m.list || []).map((x) => ({ id: x.id, label: x.label }));
  if (m.main && !list.some((x) => x.id === m.main)) list.unshift({ id: m.main, label: m.main });
  const est = (which, id) => { const e = ai.estimateMonthly({ ...m, [which]: id }, 'typical', pid); return e.missing.length ? '' : ` · ~${perMonth(e.usd)}/mo`; };
  const opts = (sel, which) => list.map((x) => html`<option value="${x.id}" ${sel === x.id ? 'selected' : ''}>${x.label}${est(which, x.id)}</option>`);
  const price = (which) => {
    const id = m[which];
    const known = ai.priceOf(id);
    if (known && !known.custom) return '';
    const pr = (store.local('aiPrices') || {})[id] || {};
    return html`<div class="grid2 small"><label class="field">Input $ per 1M tokens<input type="number" min="0" step="0.01" data-ai-price="${id}" data-k="in" value="${pr.in ?? ''}" placeholder="from pricing page"></label><label class="field">Output $ per 1M tokens<input type="number" min="0" step="0.01" data-ai-price="${id}" data-k="out" value="${pr.out ?? ''}"></label></div>`;
  };
  const seen = new Set();
  return html`<details class="gmore"><summary>Models and prices</summary><div class="stack" style="margin-top:8px">
    <p class="small muted" style="margin:0">Messages with one clear job (log a meal, move a run) go straight to one specialist; the rest go through a quick lead coach. Each tier below has its own model.</p>
    ${['quick', 'main', 'deep'].map((t) => { const pr = seen.has(m[t]) ? '' : price(t); seen.add(m[t]); return html`<label class="field">${ai.TIERS[t].label} <span class="small muted">· ${ai.TIERS[t].desc}</span><select data-ai-model="${t}">${opts(m[t], t)}</select></label>${pr}`; })}
    ${m.routedFrom ? html`<p class="small" style="margin:0">Changed to save money: ${ai.modelLabel(m.routedFrom)} now does only the deep-thinking jobs. Pick it for Coaching too if you prefer.</p>` : ''}
    <p class="small muted" style="margin:0">Monthly figures are for typical use. Prices change: if ${ai.PROVIDERS[pid].pricingUrl ? html`${ai.PROVIDERS[pid].company}’s <a href="${ai.PROVIDERS[pid].pricingUrl}" target="_blank" rel="noopener">pricing page</a>` : 'your provider'} shows something different, or a model has no figure, enter its price and the app uses yours.</p>
  </div></details>`;
}

function spendCard() {
  const s = ai.spend();
  return html`<div class="card flat"><div class="row"><b class="grow">AI spend</b><span class="small muted">${s.calls} call${s.calls === 1 ? '' : 's'} total</span></div>
    <div class="grid3" style="margin-top:8px"><div class="stat"><span class="v">${usd(s.today)}</span><span class="l">today</span></div><div class="stat"><span class="v">${usd(s.month)}</span><span class="l">this month${s.budget ? ` of ${usd(s.budget)}` : ''}</span></div><div class="stat"><span class="v">${usd(s.total)}</span><span class="l">all time</span></div></div>
    ${s.budget ? html`<div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, (s.month / s.budget) * 100)}%;background:${s.month > s.budget * 0.8 ? 'var(--bad)' : 'var(--lagoon)'}"></i></div>` : ''}
    ${Object.keys(s.byPurpose).length ? html`<table class="t" style="margin-top:10px"><tr><th>This month</th><th class="r">Cost</th></tr>${Object.entries(s.byPurpose).map(([k, v]) => html`<tr><td>${PURPOSE[k] || k}</td><td class="r">${usd(v)}</td></tr>`)}</table>` : ''}
    ${ai.projectMonth() != null ? html`<p class="small" style="margin:8px 0 0">At your pace (last 2 weeks): about <b>${perMonth(ai.projectMonth())}</b> a month.</p>` : ''}
    ${s.cache.calls >= 3 ? html`<p class="small" style="margin:8px 0 0">Prompt caching: ${Math.round(s.cache.readShare * 100)}% of this month’s prompt tokens were re-read from cache${s.cache.savedUsd > 0 ? html`, saving about ${usd(s.cache.savedUsd)}` : ''}.</p>` : ''}
    ${s.unpriced ? html`<p class="small" style="margin:8px 0 0">${s.unpriced} call${s.unpriced === 1 ? '' : 's'} this month have no price (${s.unpricedModels.join(', ')}): add it under Models and prices.</p>` : ''}
    <p class="small muted" style="margin:8px 0 0">Estimates from token counts. Your AI company’s billing page is the source of truth; set a spend limit there too.</p>
    <label class="field" style="margin-top:8px">Monthly budget in the app (USD, blank = none)<input type="number" id="budget" min="0" step="1" value="${s.budget ?? ''}"></label>
    ${ai.canBatch() ? html`<label class="row small" style="cursor:pointer;margin-top:10px;align-items:flex-start;gap:8px"><input type="checkbox" id="auto-review" ${store.local('autoReview') ? 'checked' : ''}><span>Write my weekly review every Monday, at half price (sent to the AI company’s batch queue; it shows up in Progress, usually within the hour)</span></label>` : ''}</div>`;
}

// ---------- any OpenAI-compatible service, or a model on this computer ----------
let customPick = null;
const presetNote = (id) => {
  const p = ai.CUSTOM_PRESETS.find((x) => x.id === id);
  if (!p) return '';
  return html`<span>${p.note}</span>${id === 'ollama' ? html` <span>For example:</span> <code>OLLAMA_ORIGINS=${location.origin} ollama serve</code>` : ''}${p.local ? html` <span>Works in Chrome, Edge and Firefox on a computer (the browser may ask to allow access to your local network); Safari may block it.</span>` : ''}`;
};
function customBox() {
  const cur = ai.customConfig();
  const base = ai.CUSTOM_PRESETS.find((x) => x.id === customPick)?.base || cur?.base || '';
  return html`<details class="gmore" ${customPick ? 'open' : ''}><summary>Another service or a model on your computer</summary><div class="stack" style="margin-top:8px">
    <p class="small" style="margin:0">Anything that speaks the OpenAI chat format works: OpenRouter, Groq and others, or a free model running on your own computer with Ollama or LM Studio. The race finder (web search) and the half-price weekly review need Claude, OpenAI or Gemini. Small local models follow the coach’s tools less reliably: try a few messages and check what it changed.</p>
    <div class="row wrap" style="gap:6px">${ai.CUSTOM_PRESETS.map((p) => html`<button type="button" class="btn sm ${customPick === p.id ? 'primary' : ''}" data-ai="custom-preset" data-p="${p.id}">${p.label}</button>`)}</div>
    <p class="small muted" id="ai-cnote" style="margin:0">${customPick ? presetNote(customPick) : 'Pick one, or enter any address below.'}</p>
    <label class="field">Address<input id="ai-base" type="url" placeholder="https://openrouter.ai/api/v1" value="${base}" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <label class="field">Key <span class="small muted">· leave blank if it needs none (Ollama, LM Studio)</span><input id="ai-ckey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
    <div class="row"><button class="btn" data-ai="custom-connect" type="button">Connect</button></div>
  </div></details>`;
}

export function aiPanel({ setup = false } = {}) {
  const has = ai.hasKey();
  return html`<div class="stack" id="aip">
    ${connected()}
    ${!has || !setup ? html`<div class="stack">
      ${has ? html`<details class="gmore"><summary>Add another key</summary><div style="margin-top:8px">${keyGuide()}</div></details>` : keyGuide()}
      <div class="ai-keyrow"><input type="password" id="ai-key" placeholder="Paste your key here" aria-label="AI key" autocomplete="off" autocapitalize="off" spellcheck="false">${navigator.clipboard?.readText ? html`<button class="btn" data-ai="paste" type="button">Paste</button>` : ''}<button class="btn primary" data-ai="connect" type="button">Connect</button></div>
      <div class="small muted" id="ai-detect" aria-live="polite">The key stays on this device and goes only to that company. It’s never in backups or sync.</div>
      ${customBox()}
    </div>` : ''}
    <div id="ai-check" aria-live="polite">${lastCheck}</div>
    ${has && !setup && !lastCheck ? html`<details class="gmore"><summary>Where things are</summary>${whereThings(ai.provider())}</details>` : ''}
    ${has ? costCard(ai.provider(), ai.models()) : ''}
    ${has ? modelPickers() : ''}
    ${has && !setup ? spendCard() : ''}
  </div>`;
}

export function aiInput(e) {
  if (e.target.id !== 'ai-key') return false;
  const pid = ai.detectProvider(e.target.value);
  const el = document.getElementById('ai-detect');
  const v = e.target.value.trim();
  const a = (id) => `${/^[AEIOU]/.test(ai.PROVIDERS[id].name) ? 'an' : 'a'} ${ai.PROVIDERS[id].name}`;
  const partial = /^sk-ant-/.test(v) ? 'anthropic' : /^AIza/.test(v) ? 'gemini' : /^sk-/.test(v) ? 'openai' : null;
  if (el && v.length > 8) el.textContent = pid ? `Looks like ${a(pid)} key from ${ai.PROVIDERS[pid].company}.`
    : partial ? `Starts like ${a(partial)} key but looks cut off: copy the whole key again.` : 'Not a key format we know yet: Claude keys start sk-ant-, OpenAI sk-, Gemini AIza.';
  return true;
}

export async function aiChange(e) {
  const t = e.target;
  if (t.dataset.aiModel) { ai.setModels({ [t.dataset.aiModel]: t.value }); toast('Model saved'); return true; }
  if (t.dataset.aiPrice) {
    const cur = (store.local('aiPrices') || {})[t.dataset.aiPrice] || {};
    ai.setPrice(t.dataset.aiPrice, { ...cur, [t.dataset.k]: t.value === '' ? null : Number(t.value) });
    toast('Price saved'); return true;
  }
  if (t.id === 'auto-review') { store.setLocal('autoReview', t.checked); toast(t.checked ? 'Weekly review on: every Monday, half price' : 'Weekly review off'); return true; }
  if (t.id === 'budget') { const pr = store.prefs(); await store.put({ ...pr, aiBudgetUsd: t.value === '' ? null : Number(t.value) }); toast('Budget saved'); return true; }
  return false;
}

// rerender(): redraw the panel's view after a change.
const showCheck = (h) => { lastCheck = h; const el = document.getElementById('ai-check'); if (el) el.innerHTML = String(h); };
// One tiny message after connecting, so a key without credit (or a server that can't chat) shows
// up now rather than mid-chat.
async function afterConnect(r, rerender) {
  let hello = '';
  try {
    const t = await ai.turn({ tier: 'quick', purpose: 'setup', maxTokens: 1024, effort: 'low', system: ['You are a running and nutrition coach.'], messages: [ai.userMsg('Say hello to your new athlete in under 12 words.')] });
    hello = t.text;
  } catch (err) {
    lastCheck = html`<div class="msg warning">${icon('alert', 18, 'ic')}<div>Saved ${r.info.name}, but a test message failed: ${err.message}${(err.code === 'billing' || err.code === 'rate') && r.info.billingUrl ? html` <a href="${r.info.billingUrl}" target="_blank" rel="noopener">Open billing ${icon('external', 12)}</a>` : ''}</div></div>`;
    toast(`Saved, but check ${r.info.company}`);
    rerender?.();
    return;
  }
  lastCheck = html`<div class="msg good">${icon('check', 18, 'ic')}<div><b>Connected to ${r.info.name}.</b> ${r.count} models available; using ${ai.modelLabel(r.models.quick)} for quick jobs, ${ai.modelLabel(r.models.main)} for coaching and ${ai.modelLabel(r.models.deep || r.models.main)} for deep thinking.${r.local ? ' It runs on your computer: free, and your data stays on your network.' : ''}${hello ? html`<div class="small" style="margin-top:4px">Coach: “${hello}”</div>` : ''}${whereThings(r.provider)}</div></div>`;
  picked = null;
  rerender?.();
  toast(`${r.info.name} connected`);
}

export async function aiClick(e, rerender) {
  const b = e.target.closest('[data-ai]');
  if (!b) return false;
  const act = b.dataset.ai;
  if (act === 'connect') {
    const input = document.getElementById('ai-key');
    const key = input?.value.trim();
    if (!key) { toast('Paste a key first'); input?.focus(); return true; }
    await busy(b, async () => {
      try {
        const r = await ai.connectKey(key);
        input.value = '';
        await afterConnect(r, rerender);
      } catch (err) { showCheck(html`<div class="msg bad">${icon('alert', 18, 'ic')}<div>${err.message}</div></div>`); }
    }, 'Checking…');
    return true;
  }
  if (act === 'custom-preset') {
    customPick = b.dataset.p;
    const p = ai.CUSTOM_PRESETS.find((x) => x.id === customPick);
    const base = document.getElementById('ai-base'), note = document.getElementById('ai-cnote');
    if (base && p) base.value = p.base;
    if (note) note.innerHTML = String(presetNote(customPick));
    document.querySelectorAll('[data-ai=custom-preset]').forEach((x) => x.classList.toggle('primary', x.dataset.p === customPick));
    return true;
  }
  if (act === 'custom-connect') {
    const base = document.getElementById('ai-base')?.value.trim();
    const keyEl = document.getElementById('ai-ckey');
    if (!base) { toast('Enter the address first'); document.getElementById('ai-base')?.focus(); return true; }
    await busy(b, async () => {
      try {
        const r = await ai.connectCustom({ base, key: keyEl?.value || '' });
        if (keyEl) keyEl.value = '';
        customPick = null;
        await afterConnect(r, rerender);
      } catch (err) { showCheck(html`<div class="msg bad">${icon('alert', 18, 'ic')}<div>${err.message}</div></div>`); }
    }, 'Checking…');
    return true;
  }
  if (act === 'pick') { picked = picked === b.dataset.p ? null : b.dataset.p; rerender?.(); return true; }
  if (act === 'paste') {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      const input = document.getElementById('ai-key');
      if (!t) { toast('Nothing copied yet'); return true; }
      input.value = t; aiInput({ target: input });
      if (ai.detectProvider(t)) document.querySelector('[data-ai=connect]')?.click();
    } catch { toast('Long-press the box and choose Paste'); document.getElementById('ai-key')?.focus(); }
    return true;
  }
  if (act === 'use') { ai.useProvider(b.dataset.p); toast(`Using ${ai.PROVIDERS[b.dataset.p].name}`); rerender?.(); return true; }
  if (act === 'rm') {
    if (await confirmSheet(`Remove the ${ai.PROVIDERS[b.dataset.p].name} key from this device? Delete it in your ${ai.PROVIDERS[b.dataset.p].company} account too if you no longer need it.`, { ok: 'Remove' })) { ai.removeKey(b.dataset.p); rerender?.(); }
    return true;
  }
  return false;
}
