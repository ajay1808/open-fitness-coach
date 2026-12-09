// One interface over three AI providers, all called straight from the browser with the user's own
// key: Anthropic (Claude, through its official SDK), OpenAI (Responses API) and Google (Gemini API).
// Nothing goes through a server of ours. Each provider keeps its own message format for a
// conversation (so tool calls, reasoning and thought signatures round-trip exactly); the rest of
// the app only sees: turn() → { text, toolCalls, usage, stop }, plus helpers to add a user
// message or tool results in that provider's format.
//
// Model names change often, so for OpenAI and Gemini the app reads the list of models the key can
// use and picks sensible defaults; Settings lets the user choose.

export const PROVIDERS = {
  anthropic: { id: 'anthropic', name: 'Claude', company: 'Anthropic', hint: 'sk-ant-…', host: 'api.anthropic.com',
    keysUrl: 'https://platform.claude.com/settings/keys', pricingUrl: 'https://claude.com/pricing#api', billing: 'platform.claude.com → Billing',
    signupUrl: 'https://platform.claude.com/', billingUrl: 'https://platform.claude.com/settings/billing',
    prefer: { main: ['claude-sonnet-5-5', 'claude-opus-5-5'], quick: ['claude-haiku-5-5', 'claude-sonnet-5-5'], deep: ['claude-opus-5-5', 'claude-sonnet-5-5'] } },
  openai: { id: 'openai', name: 'OpenAI (GPT)', company: 'OpenAI', hint: 'sk-…', host: 'api.openai.com',
    keysUrl: 'https://platform.openai.com/api-keys', pricingUrl: 'https://openai.com/api/pricing/', billing: 'platform.openai.com → Billing',
    signupUrl: 'https://platform.openai.com/signup', billingUrl: 'https://platform.openai.com/settings/organization/billing/overview',
    prefer: { main: ['gpt-6.2-sol', 'gpt-6.1-sol', 'gpt-6-sol', 'gpt-5.6-terra'], quick: ['gpt-6-luna', 'gpt-5.6-luna', 'gpt-5.4-mini', 'gpt-5-mini'], deep: ['gpt-6.2-astra', 'gpt-6-astra', 'gpt-6.2-sol', 'gpt-5.5'] } },
  gemini: { id: 'gemini', name: 'Gemini', company: 'Google', hint: 'AIza…', host: 'generativelanguage.googleapis.com',
    keysUrl: 'https://aistudio.google.com/apikey', pricingUrl: 'https://ai.google.dev/gemini-api/docs/pricing', billing: 'aistudio.google.com → Billing',
    signupUrl: 'https://aistudio.google.com/apikey', billingUrl: 'https://aistudio.google.com/apikey',
    prefer: { main: ['gemini-4-hydrogen', 'gemini-4-neon', 'gemini-3.1-pro-preview'], quick: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'], deep: ['gemini-4-carbon', 'gemini-4-neon', 'gemini-3.1-pro-preview'] } },
  // Any OpenAI-compatible Chat Completions server: OpenRouter, Groq, Together, a model on your own
  // computer (Ollama, LM Studio, llama.cpp, vLLM)… name, company and host are filled in from the
  // address you connect (setCustom). No web search and no half-price batch here.
  custom: { id: 'custom', name: 'Custom endpoint', company: 'your endpoint', hint: '', host: '', keysUrl: '', pricingUrl: '', billing: 'your provider’s dashboard', signupUrl: '', billingUrl: '',
    prefer: { main: [], quick: [], deep: [] } },
};

// Ready-made addresses for the common OpenAI-compatible services (any other works too).
export const CUSTOM_PRESETS = [
  { id: 'openrouter', label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', note: 'Hundreds of models with one key, prices shown per model.' },
  { id: 'groq', label: 'Groq', base: 'https://api.groq.com/openai/v1', note: 'Very fast open models; a free tier with daily limits.' },
  { id: 'ollama', label: 'Ollama', base: 'http://localhost:11434/v1', note: 'Free, on your computer. Start it with OLLAMA_ORIGINS set to this app’s address so the browser may call it.', local: true },
  { id: 'lmstudio', label: 'LM Studio', base: 'http://localhost:1234/v1', note: 'Free, on your computer. In LM Studio’s server settings, turn on CORS.', local: true },
];
// A server on this computer or the home network: free to use, and nothing leaves the network.
export const isLocalBase = (base = '') => { try { const h = new URL(base).hostname; return /^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(h) || h.endsWith('.local'); } catch { return false; } };
export function setCustom(cfg) {
  const c = PROVIDERS.custom;
  if (!cfg?.base) { Object.assign(c, { name: 'Custom endpoint', company: 'your endpoint', host: '' }); return; }
  const host = new URL(cfg.base).host;
  const preset = CUSTOM_PRESETS.find((x) => x.base === cfg.base);
  Object.assign(c, { name: preset?.label || cfg.label || host, company: preset?.label || host, host });
}

// Models picked earlier stay picked when the key can still use them. Picks from before the app
// routed jobs by difficulty (no "deep") used the top model for everything: that one becomes the
// deep model and everyday coaching moves to the balanced default.
export function keepKnown(ids, known, picks) {
  const k = { ...(known || {}) };
  if (k.main && !k.deep) { k.deep = k.main; if (k.main === picks.deep) delete k.main; }
  return Object.fromEntries(Object.entries(picks).map(([t, d]) => [t, k[t] && ids.includes(k[t]) ? k[t] : d]));
}

export function detectProvider(key = '') {
  const k = key.trim();
  if (/^sk-or-/.test(k)) return null; // an OpenRouter key: connect it under "Another service"
  if (/^sk-ant-/.test(k)) return 'anthropic';
  if (/^AIza[0-9A-Za-z_-]{20,}$/.test(k)) return 'gemini';
  if (/^sk-[A-Za-z0-9_-]{16,}/.test(k)) return 'openai';
  return null;
}

export class AiError extends Error { constructor(code, message) { super(message); this.code = code; } }

// ---------------------------------------------------------------- Anthropic
let sdk = null;
async function anthropicSdk() { if (!sdk) sdk = await import('./vendor/anthropic.mjs'); return sdk; }
const fallbacksOff = new Set();

async function anthropicClient(key) {
  const { default: Anthropic } = await anthropicSdk();
  return { Anthropic, c: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 }) };
}

function anthropicError(Anthropic, e) {
  if (e instanceof Anthropic.AuthenticationError) return new AiError('auth', 'Your Claude key was rejected. Check it in Settings → AI coach.');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('permission', 'Your Claude key isn’t allowed to use this model or feature.');
  if (e instanceof Anthropic.RateLimitError) return new AiError('rate', 'Claude is rate limiting this key. Try again in a minute.');
  if (e instanceof Anthropic.APIConnectionError) return new AiError('network', 'Can’t reach the Claude API: are you offline?');
  if (e instanceof Anthropic.APIError) return new AiError('api', `Claude API error ${e.status}: ${e.message}`);
  return e;
}

const anthropic = {
  async listModels(key) {
    const { Anthropic, c } = await anthropicClient(key);
    try {
      const out = [];
      for await (const m of c.models.list({ limit: 100 })) out.push({ id: m.id, label: m.display_name || m.id });
      return out;
    } catch (e) { throw anthropicError(Anthropic, e); }
  },
  pickDefaults(models, known) {
    const ids = models.map((m) => m.id);
    const pref = (k) => PROVIDERS.anthropic.prefer[k].find((x) => ids.includes(x));
    const main = pref('main') || ids.find((x) => /sonnet/.test(x)) || ids[0];
    return keepKnown(ids, known, { main, quick: pref('quick') || ids.find((x) => /haiku/.test(x)) || main, deep: pref('deep') || ids.find((x) => /opus/.test(x)) || main });
  },
  user(parts) {
    return { role: 'user', content: parts.map((p) => (p.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } } : { type: 'text', text: p.text })) };
  },
  text(role, text) { return { role, content: text }; },
  toolResults(results) {
    return [{ role: 'user', content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.id, content: r.content, ...(r.isError ? { is_error: true } : {}) })) }];
  },
  async turn({ key, model, system, messages, tools, schema, webSearch, maxTokens = 8000, effort }) {
    const { Anthropic, c } = await anthropicClient(key);
    const params = anthropicParams({ model, system, messages, tools, schema, webSearch, maxTokens, effort });
    let res;
    try {
      if (fallbacksOff.has(key)) res = await c.messages.create(params);
      else res = await c.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    } catch (e) {
      if (e instanceof Anthropic.BadRequestError && /fallback/i.test(e.message || '')) {
        fallbacksOff.add(key);
        try { res = await c.messages.create(params); } catch (e2) { throw anthropicError(Anthropic, e2); }
      } else throw anthropicError(Anthropic, e);
    }
    return anthropicResult(res, model);
  },
  // Message Batches: half price, usually done within the hour (at most 24 h).
  async batchSubmit({ key, model, system, messages, maxTokens, effort, id }) {
    const { Anthropic, c } = await anthropicClient(key);
    try {
      const b = await c.messages.batches.create({ requests: [{ custom_id: id, params: anthropicParams({ model, system, messages, maxTokens, effort }) }] });
      return { batchId: b.id };
    } catch (e) { throw anthropicError(Anthropic, e); }
  },
  async batchCheck({ key, batchId, id, model }) {
    const { Anthropic, c } = await anthropicClient(key);
    try {
      const b = await c.messages.batches.retrieve(batchId);
      if (b.processing_status !== 'ended') return { state: 'pending' };
      for await (const r of await c.messages.batches.results(batchId)) {
        if (r.custom_id !== id) continue;
        if (r.result?.type === 'succeeded') return { state: 'done', ...anthropicResult(r.result.message, model) };
        return { state: 'failed', error: r.result?.type || 'failed' };
      }
      return { state: 'failed', error: 'no result' };
    } catch (e) { throw anthropicError(Anthropic, e); }
  },
};

function anthropicParams({ model, system, messages, tools, schema, webSearch, maxTokens = 8000, effort }) {
  const params = {
    model, max_tokens: maxTokens, messages: cacheTail(messages),
    // Cache breakpoints: the fixed instructions, the data block, and the conversation so far, so
    // each step of a tool loop re-reads them at a tenth of the price.
    system: system.map((s, i) => ({ type: 'text', text: s, ...(i === 0 || i === system.length - 1 ? { cache_control: { type: 'ephemeral' } } : {}) })),
    output_config: { ...(effort ? { effort } : {}), ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
    ...(tools?.length || webSearch ? { tools: [...(tools || []).map((t) => ({ name: t.name, description: t.description, input_schema: t.schema, strict: true })), ...(webSearch ? [{ type: 'web_search_20260209', name: 'web_search', max_uses: 6 }] : [])] } : {}),
  };
  if (!Object.keys(params.output_config).length) delete params.output_config;
  return params;
}
function anthropicResult(res, model) {
  const u = res.usage || {};
  return {
    model: res.model || model,
    native: [{ role: 'assistant', content: res.content }],
    text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(),
    toolCalls: res.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input })),
    usage: { input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, output: u.output_tokens || 0, searches: u.server_tool_use?.web_search_requests || 0 },
    stop: res.stop_reason === 'tool_use' ? 'tool' : res.stop_reason === 'max_tokens' ? 'max' : res.stop_reason === 'refusal' ? 'refusal' : 'end',
  };
}

// The last message gets a cache breakpoint (a copy: the conversation itself is left as it is).
function cacheTail(messages) {
  if (!messages.length) return messages;
  const last = messages[messages.length - 1];
  const content = typeof last.content === 'string' ? [{ type: 'text', text: last.content }] : last.content.map((b) => ({ ...b }));
  if (!content.length) return messages;
  content[content.length - 1] = { ...content[content.length - 1], cache_control: { type: 'ephemeral' } };
  return [...messages.slice(0, -1), { ...last, content }];
}

// ---------------------------------------------------------------- shared REST helper
async function rest(provider, url, { key, body, form, asText = false, method = body || form ? 'POST' : 'GET' }) {
  const headers = form ? {} : { 'content-type': 'application/json' }; // FormData sets its own boundary
  if (provider === 'openai' || (provider === 'custom' && key && key !== 'none')) headers.authorization = `Bearer ${key}`;
  if (provider === 'gemini') headers['x-goog-api-key'] = key;
  let res;
  const name = PROVIDERS[provider].name;
  try { res = await fetch(url, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) }); }
  catch {
    throw new AiError('network', provider === 'custom'
      ? `Can’t reach ${PROVIDERS.custom.host || url}. Is it running, and does it allow calls from this app (CORS)? Ollama: start it with OLLAMA_ORIGINS set to this app’s address. LM Studio: turn on CORS in the server settings.`
      : `Can’t reach ${PROVIDERS[provider].host}: are you offline?`);
  }
  const text = await res.text();
  if (asText && res.ok) return text;
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const msg = json?.error?.message || text.slice(0, 200) || res.statusText;
    if (res.status === 401 || (res.status === 400 && /api key/i.test(msg))) throw new AiError('auth', `Your ${name} key was rejected. Check it in Settings → AI coach.`);
    if (res.status === 403) throw new AiError('permission', `Your ${name} key isn’t allowed to do this: ${msg}`);
    if ((res.status === 400 || res.status === 402) && /credit balance|billing|insufficient_quota|exceeded your current quota|payment/i.test(msg)) throw new AiError('billing', `${name}: no credit on this account yet. Add some in ${PROVIDERS[provider].billing}, then try again.`);
    if (res.status === 429) throw new AiError(/quota|billing|credit/i.test(msg) ? 'billing' : 'rate', /quota|billing|credit/i.test(msg) ? `${name}: out of credit or quota. Check ${PROVIDERS[provider].billing}.` : `${name} is rate limiting this key. Try again in a minute.`);
    const err = new AiError('api', `${name} error ${res.status}: ${msg}`);
    err.status = res.status; err.raw = msg;
    throw err;
  }
  return json;
}

// JSON Schema without the keywords some providers reject (Gemini: additionalProperties).
function plainSchema(s) {
  if (Array.isArray(s)) return s.map(plainSchema);
  if (!s || typeof s !== 'object') return s;
  const out = {};
  for (const [k, v] of Object.entries(s)) if (k !== 'additionalProperties' && k !== 'strict') out[k] = plainSchema(v);
  return out;
}

// Newest-looking first: higher version numbers, then names without a date or "preview".
const version = (id) => (id.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1] * 1;
const byNewest = (a, b) => version(b.id) - version(a.id) || (/\d{4}-\d{2}-\d{2}|preview|exp/.test(a.id) ? 1 : 0) - (/\d{4}-\d{2}-\d{2}|preview|exp/.test(b.id) ? 1 : 0) || a.id.localeCompare(b.id);

// ---------------------------------------------------------------- OpenAI (Responses API)
const noReasoning = new Set();
const openai = {
  async listModels(key) {
    const j = await rest('openai', 'https://api.openai.com/v1/models', { key });
    const skip = /audio|realtime|transcribe|tts|image|dall-e|embedding|moderation|search|whisper|instruct|codex|computer|davinci|babbage|-oss/;
    return (j.data || []).filter((m) => /^(gpt-|o\d)/.test(m.id) && !skip.test(m.id)).map((m) => ({ id: m.id, label: m.id, created: m.created }));
  },
  pickDefaults(models, known) {
    const ids = models.map((m) => m.id);
    const small = /mini|nano|luna|terra|lite/;
    const list = [...models].sort(byNewest);
    const pref = (k) => PROVIDERS.openai.prefer[k].find((x) => ids.includes(x));
    const main = pref('main') || list.find((m) => !small.test(m.id) && !/\d{4}-\d{2}-\d{2}|astra|pro/.test(m.id))?.id || list[0]?.id;
    const quick = pref('quick') || list.find((m) => /mini|luna/.test(m.id) && !/\d{4}-\d{2}-\d{2}/.test(m.id))?.id || main;
    return keepKnown(ids, known, { main, quick, deep: pref('deep') || main });
  },
  user(parts) {
    return { role: 'user', content: parts.map((p) => (p.type === 'image' ? { type: 'input_image', image_url: `data:${p.mediaType};base64,${p.data}` } : { type: 'input_text', text: p.text })) };
  },
  text(role, text) { return { role, content: text }; },
  toolResults(results) {
    return results.map((r) => ({ type: 'function_call_output', call_id: r.id, output: r.isError ? `Error: ${r.content}` : r.content }));
  },
  async turn({ key, model, system, messages, tools, schema, webSearch, maxTokens = 8000, effort }) {
    const body = openaiBody({ model, system, messages, tools, schema, webSearch, maxTokens, effort });
    let j;
    try { j = await rest('openai', 'https://api.openai.com/v1/responses', { key, body }); }
    catch (e) {
      // Older non-reasoning models reject the reasoning settings: drop them and retry once.
      if (e.status === 400 && /reasoning|encrypted_content/i.test(e.raw || '')) {
        noReasoning.add(model);
        const { reasoning, include, ...rest2 } = body;
        j = await rest('openai', 'https://api.openai.com/v1/responses', { key, body: rest2 });
      } else throw e;
    }
    return openaiResult(j, model);
  },
  // Batch API: upload one JSONL line, start a 24 h batch; half price.
  async batchSubmit({ key, model, system, messages, maxTokens, effort, id }) {
    const line = JSON.stringify({ custom_id: id, method: 'POST', url: '/v1/responses', body: openaiBody({ model, system, messages, maxTokens, effort }) });
    const form = new FormData();
    form.append('purpose', 'batch');
    form.append('file', new Blob([`${line}\n`], { type: 'application/jsonl' }), `${id}.jsonl`);
    const f = await rest('openai', 'https://api.openai.com/v1/files', { key, form });
    const b = await rest('openai', 'https://api.openai.com/v1/batches', { key, body: { input_file_id: f.id, endpoint: '/v1/responses', completion_window: '24h' } });
    return { batchId: b.id };
  },
  async batchCheck({ key, batchId, id, model }) {
    const b = await rest('openai', `https://api.openai.com/v1/batches/${encodeURIComponent(batchId)}`, { key });
    if (['validating', 'in_progress', 'finalizing', 'cancelling'].includes(b.status)) return { state: 'pending' };
    if (b.status !== 'completed' || !b.output_file_id) return { state: 'failed', error: b.status || 'failed' };
    const text = await rest('openai', `https://api.openai.com/v1/files/${encodeURIComponent(b.output_file_id)}/content`, { key, asText: true });
    const line = text.split('\n').filter((l) => l.trim()).map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((l) => l?.custom_id === id);
    if (!line?.response?.body || line.response.status_code !== 200) return { state: 'failed', error: line?.error?.message || 'no result' };
    return { state: 'done', ...openaiResult(line.response.body, model) };
  },
};

function openaiBody({ model, system, messages, tools, schema, webSearch, maxTokens = 8000, effort }) {
  return {
    model, instructions: system.join('\n\n'), input: messages, max_output_tokens: maxTokens,
    store: false, include: ['reasoning.encrypted_content'], // nothing kept on OpenAI's side between calls
    ...(tools?.length || webSearch ? { tools: [...(tools || []).map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.schema, strict: true })), ...(webSearch ? [{ type: 'web_search' }] : [])] } : {}),
    ...(schema ? { text: { format: { type: 'json_schema', name: 'result', schema, strict: true } } } : {}),
    ...(effort && !noReasoning.has(model) ? { reasoning: { effort: effort === 'max' ? 'high' : effort } } : {}),
  };
}
function openaiResult(j, model) {
  const out = j.output || [];
  const msgs = out.filter((o) => o.type === 'message');
  const parts = msgs.flatMap((m) => m.content || []);
  const refusal = parts.find((p) => p.type === 'refusal');
  const calls = out.filter((o) => o.type === 'function_call');
  const u = j.usage || {};
  const cached = u.input_tokens_details?.cached_tokens || 0;
  return {
    model: j.model || model,
    // Message items go back without their server ids (store is off); reasoning items keep theirs.
    native: out.filter((o) => o.type !== 'web_search_call').map((o) => (o.type === 'message' ? { type: 'message', role: 'assistant', content: o.content } : o)),
    text: parts.filter((p) => p.type === 'output_text').map((p) => p.text).join('\n').trim(),
    toolCalls: calls.map((c) => { let input = {}; try { input = JSON.parse(c.arguments || '{}'); } catch { /* bad JSON: empty input */ } return { id: c.call_id, name: c.name, input }; }),
    usage: { input: (u.input_tokens || 0) - cached, cacheRead: cached, cacheWrite: 0, output: u.output_tokens || 0, searches: out.filter((o) => o.type === 'web_search_call').length },
    stop: refusal ? 'refusal' : calls.length ? 'tool' : j.status === 'incomplete' && /max_output_tokens/.test(j.incomplete_details?.reason || '') ? 'max' : 'end',
  };
}

// ---------------------------------------------------------------- Google Gemini (generateContent)
const gemini = {
  async listModels(key) {
    const j = await rest('gemini', 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { key });
    const skip = /embedding|aqa|imagen|veo|tts|image|live|audio|robotics|computer|learnlm|gemma/;
    return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent') && /gemini/.test(m.name) && !skip.test(m.name))
      .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name }));
  },
  pickDefaults(models, known) {
    const ids = models.map((m) => m.id);
    const list = [...models].sort(byNewest);
    const pref = (k) => PROVIDERS.gemini.prefer[k].find((x) => ids.includes(x));
    const main = pref('main') || list.find((m) => /pro|neon/.test(m.id) && !/\d{4}-\d{2}-\d{2}|exp/.test(m.id))?.id || list.find((m) => /pro/.test(m.id))?.id || list[0]?.id;
    const quick = pref('quick') || list.find((m) => /flash/.test(m.id) && !/lite|exp|\d{4}-\d{2}-\d{2}/.test(m.id))?.id || list.find((m) => /flash/.test(m.id))?.id || main;
    return keepKnown(ids, known, { main, quick, deep: pref('deep') || main });
  },
  user(parts) {
    return { role: 'user', parts: parts.map((p) => (p.type === 'image' ? { inlineData: { mimeType: p.mediaType, data: p.data } } : { text: p.text })) };
  },
  text(role, text) { return { role: role === 'assistant' ? 'model' : 'user', parts: [{ text }] }; },
  toolResults(results) {
    return [{ role: 'user', parts: results.map((r) => ({ functionResponse: { name: r.name, ...(r.id && !r.id.startsWith('gem-') ? { id: r.id } : {}), response: r.isError ? { error: r.content } : { result: r.content } } })) }];
  },
  async turn({ key, model, system, messages, tools, schema, webSearch, maxTokens = 8000 }) {
    const j = await rest('gemini', `${GEMINI}/models/${encodeURIComponent(model)}:generateContent`, { key, body: geminiBody({ system, messages, tools, schema, webSearch, maxTokens }) });
    return geminiResult(j, model);
  },
  // Batch mode with the request inline; half price. Google's docs disagree on where the state and
  // results sit in the finished batch, so every documented place is checked; if none has them, the
  // job counts as failed and the app offers the normal (full-price) call.
  async batchSubmit({ key, model, system, messages, maxTokens, id }) {
    const j = await rest('gemini', `${GEMINI}/models/${encodeURIComponent(model)}:batchGenerateContent`, { key, body: { batch: { display_name: id, input_config: { requests: { requests: [{ request: geminiBody({ system, messages, maxTokens }), metadata: { key: id } }] } } } } });
    const name = j?.name || j?.metadata?.name;
    if (!/^batches\/[\w-]+$/.test(name || '')) throw new AiError('api', 'Gemini didn’t return a batch id.');
    return { batchId: name };
  },
  async batchCheck({ key, batchId, id, model }) {
    if (!/^batches\/[\w-]+$/.test(batchId || '')) return { state: 'failed', error: 'bad batch id' };
    const j = await rest('gemini', `${GEMINI}/${batchId}`, { key });
    const state = String(j.metadata?.state || j.state || j.response?.state || '');
    if (/FAILED|CANCELLED|EXPIRED/.test(state) || j.error) return { state: 'failed', error: j.error?.message || state };
    const list = [j.response?.inlinedResponses?.inlinedResponses, j.response?.output?.inlinedResponses?.inlinedResponses, j.metadata?.output?.inlinedResponses?.inlinedResponses,
      j.dest?.inlinedResponses?.inlinedResponses, j.response?.inlinedResponses, j.metadata?.output?.inlinedResponses, j.dest?.inlinedResponses].find(Array.isArray);
    if (!list) return /SUCCEEDED/.test(state) || j.done ? { state: 'failed', error: 'no results in the finished batch' } : { state: 'pending' };
    const hit = list.find((x) => x?.metadata?.key === id) || list[0];
    if (!hit?.response) return { state: 'failed', error: hit?.error?.message || 'no result' };
    return { state: 'done', ...geminiResult(hit.response, model) };
  },
};

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
function geminiBody({ system, messages, tools, schema, webSearch, maxTokens = 8000 }) {
  return {
    systemInstruction: { parts: [{ text: system.join('\n\n') }] },
    contents: messages,
    generationConfig: { maxOutputTokens: maxTokens, ...(schema ? { responseMimeType: 'application/json', responseJsonSchema: plainSchema(schema) } : {}) },
    ...(tools?.length ? { tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: plainSchema(t.schema) })) }] } : webSearch ? { tools: [{ googleSearch: {} }] } : {}),
  };
}
function geminiResult(j, model) {
  const cand = j.candidates?.[0];
  if (!cand) {
    if (j.promptFeedback?.blockReason) throw new AiError('refusal', `Gemini blocked this request (${j.promptFeedback.blockReason}).`);
    throw new AiError('api', 'Gemini returned no answer.');
  }
  const parts = cand.content?.parts || [];
  const calls = parts.filter((p) => p.functionCall);
  const u = j.usageMetadata || {};
  const cached = u.cachedContentTokenCount || 0;
  return {
    model: j.modelVersion || model,
    // The model turn goes back exactly as sent (it may carry thought signatures).
    native: cand.content ? [{ role: 'model', parts }] : [],
    text: parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('\n').trim(),
    toolCalls: calls.map((p, i) => ({ id: p.functionCall.id || `gem-${i}-${p.functionCall.name}`, name: p.functionCall.name, input: p.functionCall.args || {} })),
    usage: { input: (u.promptTokenCount || 0) - cached, cacheRead: cached, cacheWrite: 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0), searches: cand.groundingMetadata?.webSearchQueries?.length ? 1 : 0 },
    stop: /SAFETY|PROHIBITED|BLOCKLIST|SPII/.test(cand.finishReason || '') ? 'refusal' : calls.length ? 'tool' : cand.finishReason === 'MAX_TOKENS' ? 'max' : 'end',
  };
}

// ---------------------------------------------------------------- OpenAI-compatible (Chat Completions)
const compat = {
  async listModels(key, base) {
    const j = await rest('custom', `${base}/models`, { key });
    const skip = /embed|whisper|tts|audio|transcri|dall-e|imagen|moderation|rerank|guard/i;
    return (j?.data || j?.models || []).map((m) => {
      const id = m.id || m.name || m.model;
      const p = m.pricing; // OpenRouter lists $ per token
      return { id, label: m.name && m.name !== id ? `${m.name}` : id, ...(p && p.prompt != null && p.completion != null ? { price: { in: +p.prompt * 1e6, out: +p.completion * 1e6 } } : {}) };
    }).filter((m) => m.id && !skip.test(m.id));
  },
  pickDefaults(models, known) {
    const ids = models.map((m) => m.id);
    const small = /mini|small|flash|lite|nano|haiku|instant|fast|[^\d][1-9]b\b/i;
    const main = ids.find((x) => !small.test(x)) || ids[0];
    return keepKnown(ids, known, { main, quick: ids.find((x) => small.test(x)) || main, deep: main });
  },
  user(parts) {
    if (!parts.some((p) => p.type === 'image')) return { role: 'user', content: parts.map((p) => p.text).join('\n') };
    return { role: 'user', content: parts.map((p) => (p.type === 'image' ? { type: 'image_url', image_url: { url: `data:${p.mediaType};base64,${p.data}` } } : { type: 'text', text: p.text })) };
  },
  text(role, text) { return { role, content: text }; },
  toolResults(results) { return results.map((r) => ({ role: 'tool', tool_call_id: r.id, content: r.isError ? `Error: ${r.content}` : r.content })); },
  async turn({ key, base, model, system, messages, tools, schema, webSearch, maxTokens = 8000 }) {
    if (webSearch) throw new AiError('unsupported', 'Searching the web needs a Claude, OpenAI or Gemini key.');
    const body = { model, messages: [{ role: 'system', content: system.join('\n\n') }, ...messages], max_tokens: maxTokens,
      ...(tools?.length ? { tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) } : {}),
      ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: 'result', schema, strict: true } } } : {}) };
    let j;
    try { j = await rest('custom', `${base}/chat/completions`, { key, body }); }
    catch (e) {
      // Servers without JSON-schema output: ask for plain JSON and put the schema in the instructions.
      if (schema && e.status === 400 && /response_format|json_schema|schema/i.test(e.raw || '')) {
        body.response_format = { type: 'json_object' };
        body.messages[0] = { role: 'system', content: `${body.messages[0].content}\n\nReply with one JSON object only, matching this JSON Schema:\n${JSON.stringify(schema)}` };
        j = await rest('custom', `${base}/chat/completions`, { key, body });
      } else throw e;
    }
    return compatResult(j, model);
  },
};
function compatResult(j, model) {
  const ch = j?.choices?.[0];
  if (!ch) throw new AiError('api', `${PROVIDERS.custom.name} returned no answer.`);
  const msg = ch.message || {};
  const calls = (msg.tool_calls || []).map((c, i) => ({ ...c, id: c.id || `call_${i}_${Date.now().toString(36)}` }));
  const u = j.usage || {};
  const cached = u.prompt_tokens_details?.cached_tokens || 0;
  const text = typeof msg.content === 'string' ? msg.content : Array.isArray(msg.content) ? msg.content.map((p) => p.text || '').join('') : '';
  return {
    model: j.model || model,
    native: [{ role: 'assistant', content: msg.content ?? (calls.length ? null : ''), ...(calls.length ? { tool_calls: calls } : {}) }],
    text: text.replace(/<think>[\s\S]*?<\/think>/g, '').trim(), // local reasoning models think out loud
    toolCalls: calls.map((c) => { let input = {}; try { input = typeof c.function?.arguments === 'string' ? JSON.parse(c.function.arguments || '{}') : c.function?.arguments || {}; } catch { /* bad JSON: empty input */ } return { id: c.id, name: c.function?.name, input }; }),
    usage: { input: (u.prompt_tokens || 0) - cached, cacheRead: cached, cacheWrite: 0, output: u.completion_tokens || 0, searches: 0 },
    stop: ch.finish_reason === 'content_filter' ? 'refusal' : calls.length ? 'tool' : ch.finish_reason === 'length' ? 'max' : 'end',
  };
}

export const ADAPTERS = { anthropic, openai, gemini, custom: compat };
export const adapter = (id) => ADAPTERS[id] || anthropic;
export { plainSchema as _plainSchemaForTests };
