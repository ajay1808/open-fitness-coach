// "Your AI coach": the key panel used by setup and Settings. Paste a key from Claude, OpenAI or
// Gemini; the app recognises which, checks it straight away (lists models for free, then one tiny
// test message so billing problems show up now, not mid-chat), and picks models. Keys stay on this
// device and go only to that company.
import * as store from '../store.js';
import * as ai from '../ai.js';
import { html, icon, toast, busy, usd, confirmSheet } from '../ui.js';

// The result of the last key check, kept here so it survives the screen redrawing.
let lastCheck = '';

const PURPOSE = { food: 'Food logging', label: 'Label reading', coach: 'Coach chat', races: 'Race finder', review: 'Weekly review', setup: 'Key check', 'team:planner': 'Training planner', 'team:nutrition': 'Nutritionist', 'team:logger': 'Logger', 'team:recovery': 'Recovery & health', 'team:scout': 'Race scout' };

function providerCards() {
  return html`<div class="ai-providers">${Object.values(ai.PROVIDERS).map((p) => html`<a class="ai-prov" href="${p.keysUrl}" target="_blank" rel="noopener"><b>${p.name.replace(/ \(.*\)$/, '')}</b><span class="small muted">${p.company}</span><span class="small">Get a key ${icon('external', 12)}</span></a>`)}</div>`;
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
      ${has ? html`<b>Add another key</b>` : providerCards()}
      <div class="row"><input type="password" id="ai-key" placeholder="Paste a Claude, OpenAI or Gemini key" aria-label="AI key" autocomplete="off" autocapitalize="off" spellcheck="false" style="flex:1"><button class="btn primary" data-ai="connect" type="button">Connect</button></div>
      <div class="small muted" id="ai-detect" aria-live="polite">You pay the AI company per use (a typical day of logging and chatting costs a few cents). The key never leaves this device except to that company, and isn’t in backups or sync.</div>
    </div>` : ''}
    <div id="ai-check" aria-live="polite">${lastCheck}</div>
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
          lastCheck = html`<div class="msg warning">${icon('alert', 18, 'ic')}<div>Connected to ${r.info.name}, but a test message failed: ${err.message}</div></div>`;
          toast(`Saved, but check your ${r.info.company} account`);
          rerender?.();
          return;
        }
        lastCheck = html`<div class="msg good">${icon('check', 18, 'ic')}<div><b>Connected to ${r.info.name}.</b> ${r.count} models available; using ${ai.modelLabel(r.models.main)}${r.models.quick !== r.models.main ? ` (and ${ai.modelLabel(r.models.quick)} for food logging)` : ''}.${hello ? html`<div class="small" style="margin-top:4px">Coach: “${hello}”</div>` : ''}</div></div>`;
        rerender?.();
        toast(`${r.info.name} connected`);
      } catch (err) {
        show(html`<div class="msg bad">${icon('alert', 18, 'ic')}<div>${err.message}</div></div>`);
      }
    }, 'Checking…');
    return true;
  }
  if (act === 'use') { ai.useProvider(b.dataset.p); toast(`Using ${ai.PROVIDERS[b.dataset.p].name}`); rerender?.(); return true; }
  if (act === 'rm') {
    if (await confirmSheet(`Remove the ${ai.PROVIDERS[b.dataset.p].name} key from this device? Delete it in your ${ai.PROVIDERS[b.dataset.p].company} account too if you no longer need it.`, { ok: 'Remove' })) { ai.removeKey(b.dataset.p); rerender?.(); }
    return true;
  }
  return false;
}
