// "Your AI coach": the key panel used by setup and Settings. Paste a key from Claude, OpenAI or
// Gemini; the app recognises which, checks it straight away (lists models for free, then one tiny
// test message so billing problems show up now, not mid-chat), and picks models. Keys stay on this
// device and go only to that company.
import * as store from '../store.js';
import * as ai from '../ai.js';
import { html, raw, icon, toast, busy, usd, confirmSheet } from '../ui.js';

// The result of the last key check, kept here so it survives the screen redrawing.
let lastCheck = '';

const PURPOSE = { food: 'Food logging', label: 'Label reading', coach: 'Coach chat', races: 'Race finder', review: 'Weekly review', setup: 'Key check', 'team:planner': 'Training planner', 'team:nutrition': 'Nutritionist', 'team:logger': 'Logger', 'team:recovery': 'Recovery & health', 'team:scout': 'Race scout' };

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
    <div class="ai-providers" role="radiogroup" aria-label="AI company">${ORDER.map((id) => { const p = ai.PROVIDERS[id]; return html`<button type="button" role="radio" aria-checked="${picked === id}" class="ai-prov ${picked === id ? 'on' : ''}" data-ai="pick" data-p="${id}"><b>${p.name.replace(/ \(.*\)$/, '')}</b><span class="small muted">${p.company}</span><span class="small">${GUIDES[id].tag}</span></button>`; })}</div>
    ${picked ? guideSteps(picked) : ''}
  </div>`;
}
function guideSteps(id) {
  const g = GUIDES[id], p = ai.PROVIDERS[id];
  return html`<div class="card flat stack" style="padding:12px">
    <p class="small" style="margin:0">${g.why}</p>
    <ol class="ai-steps">${g.steps.map(([t, label, url]) => html`<li><span>${raw(t)}</span>${label ? html`<a class="btn sm" href="${p[url]}" target="_blank" rel="noopener">${label} ${icon('external', 12)}</a>` : ''}</li>`)}</ol>
    <p class="small muted" style="margin:0">${g.note}</p></div>`;
}

// After connecting: where things are, in the app and at the AI company.
function whereThings(pid) {
  const p = ai.PROVIDERS[pid];
  return html`<ul class="small where">
    <li><b>Coach</b> tab: talk to your coach team (“had a burrito bowl”, “I’m away Friday”, “my knee hurts”).</li>
    <li><b>Settings → AI coach</b>: spend this month, a monthly budget, which models it uses, or another key.</li>
    <li><a href="${p.billingUrl}" target="_blank" rel="noopener">${p.company}’s dashboard ${icon('external', 12)}</a>: usage, credit and billing (the real charges).</li></ul>`;
}

function connected() {
  const keys = ai.keys(), cur = ai.provider();
  const list = Object.keys(ai.PROVIDERS).filter((id) => keys[id]);
  if (!list.length) return '';
  return html`<div class="pv-list">${list.map((id) => html`<div class="pv-row"><span class="pill ${id === cur ? 'good' : ''}">${id === cur ? 'In use' : 'Saved'}</span>
    <div class="grow"><b>${ai.PROVIDERS[id].name}</b><div class="small muted">Key …${keys[id].slice(-4)}, on this device only. Sent only to ${ai.PROVIDERS[id].host}.</div>
      <div class="row wrap" style="margin-top:6px">${id !== cur ? html`<button class="btn sm" data-ai="use" data-p="${id}" type="button">Use this one</button>` : ''}<button class="btn sm ghost danger" data-ai="rm" data-p="${id}" type="button">Remove</button></div></div></div>`)}</div>`;
}

function modelPickers() {
  const pid = ai.provider();
  if (!pid) return '';
  const m = ai.models(pid);
  const list = pid === 'anthropic' ? Object.entries(ai.MODELS).map(([id, v]) => ({ id, label: v.label })) : (m.list || []).map((x) => ({ id: x.id, label: x.label }));
  if (m.main && !list.some((x) => x.id === m.main)) list.unshift({ id: m.main, label: m.main });
  const opts = (sel) => list.map((x) => html`<option value="${x.id}" ${sel === x.id ? 'selected' : ''}>${x.label}</option>`);
  const price = (which) => {
    const id = m[which];
    if (pid === 'anthropic' && ai.MODELS[id]) return '';
    const pr = (store.local('aiPrices') || {})[id] || {};
    return html`<div class="grid2 small"><label class="field">Input $ per 1M tokens<input type="number" min="0" step="0.01" data-ai-price="${id}" data-k="in" value="${pr.in ?? ''}" placeholder="from pricing page"></label><label class="field">Output $ per 1M tokens<input type="number" min="0" step="0.01" data-ai-price="${id}" data-k="out" value="${pr.out ?? ''}"></label></div>`;
  };
  return html`<details class="gmore"><summary>Models and prices</summary><div class="stack" style="margin-top:8px">
    <label class="field">Coach team, plans, races and reviews<select data-ai-model="main">${opts(m.main)}</select></label>${price('main')}
    <label class="field">Food and label logging (a cheaper model is fine)<select data-ai-model="quick">${opts(m.quick)}</select></label>${m.quick !== m.main ? price('quick') : ''}
    ${pid !== 'anthropic' ? html`<p class="small muted" style="margin:0">${ai.PROVIDERS[pid].company} changes prices often, so enter your models’ prices from <a href="${ai.PROVIDERS[pid].pricingUrl}" target="_blank" rel="noopener">their pricing page</a> to see costs in dollars. Without them the app still counts tokens.</p>` : ''}
  </div></details>`;
}

function spendCard() {
  const s = ai.spend();
  return html`<div class="card flat"><div class="row"><b class="grow">AI spend</b><span class="small muted">${s.calls} calls total</span></div>
    <div class="grid3" style="margin-top:8px"><div class="stat"><span class="v">${usd(s.today)}</span><span class="l">today</span></div><div class="stat"><span class="v">${usd(s.month)}</span><span class="l">this month${s.budget ? ` of ${usd(s.budget)}` : ''}</span></div><div class="stat"><span class="v">${usd(s.total)}</span><span class="l">all time</span></div></div>
    ${s.budget ? html`<div class="bar" style="margin-top:10px"><i style="width:${Math.min(100, (s.month / s.budget) * 100)}%;background:${s.month > s.budget * 0.8 ? 'var(--bad)' : 'var(--lagoon)'}"></i></div>` : ''}
    ${Object.keys(s.byPurpose).length ? html`<table class="t" style="margin-top:10px"><tr><th>This month</th><th class="r">Cost</th></tr>${Object.entries(s.byPurpose).map(([k, v]) => html`<tr><td>${PURPOSE[k] || k}</td><td class="r">${usd(v)}</td></tr>`)}</table>` : ''}
    ${s.unpriced ? html`<p class="small" style="margin:8px 0 0">${s.unpriced} call${s.unpriced === 1 ? '' : 's'} this month have no price (${s.unpricedModels.join(', ')}): add it under Models and prices.</p>` : ''}
    <p class="small muted" style="margin:8px 0 0">Estimates from token counts. Your AI company’s billing page is the source of truth; set a spend limit there too.</p>
    <label class="field" style="margin-top:8px">Monthly budget in the app (USD, blank = none)<input type="number" id="budget" min="0" step="1" value="${s.budget ?? ''}"></label></div>`;
}

export function aiPanel({ setup = false } = {}) {
  const has = ai.hasKey();
  return html`<div class="stack" id="aip">
    ${connected()}
    ${!has || !setup ? html`<div class="stack">
      ${has ? html`<details class="gmore"><summary>Add another key</summary><div style="margin-top:8px">${keyGuide()}</div></details>` : keyGuide()}
      <div class="ai-keyrow"><input type="password" id="ai-key" placeholder="Paste your key here" aria-label="AI key" autocomplete="off" autocapitalize="off" spellcheck="false">${navigator.clipboard?.readText ? html`<button class="btn" data-ai="paste" type="button">Paste</button>` : ''}<button class="btn primary" data-ai="connect" type="button">Connect</button></div>
      <div class="small muted" id="ai-detect" aria-live="polite">The key stays on this device and goes only to that company. It’s never in backups or sync.</div>
    </div>` : ''}
    <div id="ai-check" aria-live="polite">${lastCheck}</div>
    ${has && !setup && !lastCheck ? html`<details class="gmore"><summary>Where things are</summary>${whereThings(ai.provider())}</details>` : ''}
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
  if (t.id === 'budget') { const pr = store.prefs(); await store.put({ ...pr, aiBudgetUsd: t.value === '' ? null : Number(t.value) }); toast('Budget saved'); return true; }
  return false;
}

// rerender(): redraw the panel's view after a change.
export async function aiClick(e, rerender) {
  const b = e.target.closest('[data-ai]');
  if (!b) return false;
  const act = b.dataset.ai;
  if (act === 'connect') {
    const input = document.getElementById('ai-key');
    const key = input?.value.trim();
    if (!key) { toast('Paste a key first'); input?.focus(); return true; }
    await busy(b, async () => {
      const show = (h) => { lastCheck = h; const el = document.getElementById('ai-check'); if (el) el.innerHTML = String(h); };
      try {
        const r = await ai.connectKey(key);
        input.value = '';
        // One tiny message, so a key without credit shows up now rather than mid-chat.
        let hello = '';
        try {
          const t = await ai.turn({ tier: 'quick', purpose: 'setup', maxTokens: 1024, effort: 'low', system: ['You are a running and nutrition coach.'], messages: [ai.userMsg('Say hello to your new athlete in under 12 words.')] });
          hello = t.text;
        } catch (err) {
          lastCheck = html`<div class="msg warning">${icon('alert', 18, 'ic')}<div>Key saved for ${r.info.name}, but a test message failed: ${err.message}${err.code === 'billing' || err.code === 'rate' ? html` <a href="${r.info.billingUrl}" target="_blank" rel="noopener">Open billing ${icon('external', 12)}</a>` : ''}</div></div>`;
          toast(`Saved, but check your ${r.info.company} account`);
          rerender?.();
          return;
        }
        lastCheck = html`<div class="msg good">${icon('check', 18, 'ic')}<div><b>Connected to ${r.info.name}.</b> ${r.count} models available; using ${ai.modelLabel(r.models.main)}${r.models.quick !== r.models.main ? ` (and ${ai.modelLabel(r.models.quick)} for food logging)` : ''}.${hello ? html`<div class="small" style="margin-top:4px">Coach: “${hello}”</div>` : ''}${whereThings(r.provider)}</div></div>`;
        picked = null;
        rerender?.();
        toast(`${r.info.name} connected`);
      } catch (err) {
        show(html`<div class="msg bad">${icon('alert', 18, 'ic')}<div>${err.message}</div></div>`);
      }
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
