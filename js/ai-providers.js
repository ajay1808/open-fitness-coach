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
};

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
    const params = {
      model, max_tokens: maxTokens, messages: cacheTail(messages),
      // Cache breakpoints: the fixed instructions, the data block, and the conversation so far, so
      // each step of a tool loop re-reads them at a tenth of the price.
      system: system.map((s, i) => ({ type: 'text', text: s, ...(i === 0 || i === system.length - 1 ? { cache_control: { type: 'ephemeral' } } : {}) })),
      output_config: { ...(effort ? { effort } : {}), ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
      ...(tools?.length || webSearch ? { tools: [...(tools || []).map((t) => ({ name: t.name, description: t.description, input_schema: t.schema, strict: true })), ...(webSearch ? [{ type: 'web_search_20260209', name: 'web_search', max_uses: 6 }] : [])] } : {}),
    };
    if (!Object.keys(params.output_config).length) delete params.output_config;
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
    const u = res.usage || {};
    return {
      model: res.model || model,
      native: [{ role: 'assistant', content: res.content }],
      text: res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim(),
      toolCalls: res.content.filter((b) => b.type === 'tool_use').map((b) => ({ id: b.id, name: b.name, input: b.input })),
      usage: { input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), cacheRead: u.cache_read_input_tokens || 0, cacheWrite: u.cache_creation_input_tokens || 0, output: u.output_tokens || 0, searches: u.server_tool_use?.web_search_requests || 0 },
      stop: res.stop_reason === 'tool_use' ? 'tool' : res.stop_reason === 'max_tokens' ? 'max' : res.stop_reason === 'refusal' ? 'refusal' : 'end',
    };
  },
};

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
async function rest(provider, url, { key, body, method = body ? 'POST' : 'GET' }) {
  const headers = { 'content-type': 'application/json' };
  if (provider === 'openai') headers.authorization = `Bearer ${key}`;
  if (provider === 'gemini') headers['x-goog-api-key'] = key;
  let res;
  const name = PROVIDERS[provider].name;
  try { res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new AiError('network', `Can’t reach ${PROVIDERS[provider].host}: are you offline?`); }
  const text = await res.text();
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
    const body = {
      model, instructions: system.join('\n\n'), input: messages, max_output_tokens: maxTokens,
      store: false, include: ['reasoning.encrypted_content'], // nothing kept on OpenAI's side between calls
      ...(tools?.length || webSearch ? { tools: [...(tools || []).map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.schema, strict: true })), ...(webSearch ? [{ type: 'web_search' }] : [])] } : {}),
      ...(schema ? { text: { format: { type: 'json_schema', name: 'result', schema, strict: true } } } : {}),
      ...(effort && !noReasoning.has(model) ? { reasoning: { effort: effort === 'max' ? 'high' : effort } } : {}),
    };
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
  },
};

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
    const body = {
      systemInstruction: { parts: [{ text: system.join('\n\n') }] },
      contents: messages,
      generationConfig: { maxOutputTokens: maxTokens, ...(schema ? { responseMimeType: 'application/json', responseJsonSchema: plainSchema(schema) } : {}) },
      ...(tools?.length ? { tools: [{ functionDeclarations: tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: plainSchema(t.schema) })) }] } : webSearch ? { tools: [{ googleSearch: {} }] } : {}),
    };
    const j = await rest('gemini', `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, { key, body });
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
  },
};

export const ADAPTERS = { anthropic, openai, gemini };
export const adapter = (id) => ADAPTERS[id] || anthropic;
export { plainSchema as _plainSchemaForTests };
