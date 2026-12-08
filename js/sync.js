// Optional sync to the user's own PRIVATE GitHub repository via the GitHub REST API.
// Each shard is a JSON file: <dir>/core.json and <dir>/log/YYYY-MM.json.
// The token is a fine-grained personal access token scoped to that one repo (Contents: read & write).
// It is kept in this device's localStorage only and is never written into synced data.
import * as store from './store.js';
import { parseShard, shardFile, shardOf } from './lib/records.js';

const API = 'https://api.github.com';
let running = null;
let timer = null;
const statusListeners = new Set();
let status = { state: 'off', at: null, message: '' };

export const config = () => store.local('github', null);
export const setConfig = (c) => store.setLocal('github', c);
export const getStatus = () => status;
export function onStatus(fn) { statusListeners.add(fn); return () => statusListeners.delete(fn); }
function setStatus(s) { status = { ...status, ...s }; statusListeners.forEach((f) => f(status)); }

function b64decode(s) {
  const bin = atob(s.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function gh(cfg, path, opts = {}) {
  const res = await fetch(API + path, {
    ...opts,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(`GitHub ${res.status}: ${text.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? {} : res.json();
}

const repoPath = (cfg) => `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
const filePath = (cfg, shard) => `${(cfg.dir || 'app-data').replace(/\/$/, '')}/${shard}`;

// Where to make a token, with the name and Contents: Read and write filled in. (GitHub can't
// pre-select the repository: that one choice is the person's.)
export const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?name=Open+Fitness+Coach+sync&description=Sync+for+Open+Fitness+Coach&expires_in=366&contents=write';
export const TOKENS_URL = 'https://github.com/settings/personal-access-tokens';

// "ajay/repo", "https://github.com/ajay/repo(.git)" or plain names → { owner, repo }.
export function parseRepo(owner = '', repo = '') {
  const both = `${owner} ${repo}`;
  const m = both.match(/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#\s]|$)/i) || repo.trim().match(/^([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  if (m) return { owner: m[1], repo: m[2] };
  return { owner: owner.trim().replace(/^@/, ''), repo: repo.trim().replace(/\.git$/, '') };
}

export async function testConnection(cfg) {
  let repo;
  try { repo = await gh(cfg, repoPath(cfg)); } catch (e) {
    if (e.status === 401) throw Object.assign(new Error('GitHub didn’t accept this token. Copy it again (it starts with github_pat_), or make a new one: it may have expired.'), { fix: 'token' });
    throw e;
  }
  if (!repo) throw await whyNotFound(cfg);
  return { private: repo.private, defaultBranch: repo.default_branch, canPush: repo.permissions?.push !== false };
}

// A 404 means "no such repository" or "this token can't see it". Work out which, in plain words.
async function whyNotFound(cfg) {
  const want = `${cfg.owner}/${cfg.repo}`;
  const me = await gh(cfg, '/user').catch(() => null);
  const seen = await gh(cfg, '/user/repos?per_page=100&sort=updated').then((l) => (l || []).filter((r) => r.private).map((r) => r.full_name)).catch(() => null);
  const close = (seen || []).find((n) => n.toLowerCase().replace(/[^a-z0-9/]/g, '') === want.toLowerCase().replace(/[^a-z0-9/]/g, ''));
  let msg;
  if (close) msg = `Did you mean ${close}? Check the owner and repository spelling.`;
  else if (seen && !seen.length) msg = `The token works, but it can’t see any private repository. On GitHub, open the token and choose Edit → Repository access → Only select repositories → ${cfg.repo}, with Permissions → Contents: Read and write. Save, then tap Test & connect again (the token stays the same).`;
  else if (seen?.length) msg = `This token can see ${seen.slice(0, 3).join(', ')}${seen.length > 3 ? '…' : ''}, but not ${want}. Check the spelling, or add ${cfg.repo} to the token’s repository access on GitHub.`;
  else msg = `GitHub can’t find ${want} with this token. Check the spelling, and that the token’s Repository access includes it (Only select repositories → ${cfg.repo}) with Contents: Read and write.`;
  if (me?.login && cfg.owner && me.login.toLowerCase() !== cfg.owner.toLowerCase() && !close) msg += ` (This token belongs to ${me.login}; Owner says ${cfg.owner}.)`;
  return Object.assign(new Error(msg), { fix: 'access' });
}

async function listRemote(cfg) {
  const branch = cfg.branch || 'main';
  const tree = await gh(cfg, `${repoPath(cfg)}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  const out = new Map();
  if (!tree) return out;
  const prefix = filePath(cfg, '');
  for (const t of tree.tree || []) {
    if (t.type === 'blob' && t.path.startsWith(prefix) && t.path.endsWith('.json')) out.set(t.path.slice(prefix.length), t.sha);
  }
  return out;
}

async function readShard(cfg, shard) {
  const branch = cfg.branch || 'main';
  const f = await gh(cfg, `${repoPath(cfg)}/contents/${filePath(cfg, shard)}?ref=${encodeURIComponent(branch)}`);
  if (!f) return null;
  let text;
  if (f.encoding === 'base64' && f.content) text = b64decode(f.content);
  else { // >1 MB files come without inline content
    const blob = await gh(cfg, `${repoPath(cfg)}/git/blobs/${f.sha}`);
    text = b64decode(blob.content);
  }
  return { sha: f.sha, records: parseShard(text), text };
}

async function writeShard(cfg, shard, text, sha) {
  const body = {
    message: `app: update ${shard}`,
    content: b64encode(text),
    branch: cfg.branch || 'main',
    ...(sha ? { sha } : {}),
  };
  const r = await gh(cfg, `${repoPath(cfg)}/contents/${filePath(cfg, shard)}`, { method: 'PUT', body: JSON.stringify(body) });
  return r.content.sha;
}

async function syncShard(cfg, shard, remoteSha, shas, attempt = 0) {
  const known = shas[shard];
  let remote = null;
  if (remoteSha && remoteSha !== known) {
    remote = await readShard(cfg, shard);
    if (remote) await store.applyIncoming(remote.records);
  }
  const dirty = new Set(store.getMeta('dirty', []));
  if (!dirty.has(shard) && remoteSha) { shas[shard] = remoteSha; return; }
  const local = store.inShard(shard);
  if (!local.length && !remoteSha) return;
  const text = shardFile(shard, local);
  if (remote && remote.text === text) { shas[shard] = remoteSha; return; }
  try {
    shas[shard] = await writeShard(cfg, shard, text, remoteSha || undefined);
  } catch (e) {
    if ((e.status === 409 || e.status === 422) && attempt < 2) {
      const fresh = await readShard(cfg, shard);
      shas[shard] = null;
      return syncShard(cfg, shard, fresh?.sha || null, shas, attempt + 1);
    }
    throw e;
  }
}

export async function syncNow({ reason = 'manual' } = {}) {
  const cfg = config();
  if (!cfg || !cfg.token || !cfg.owner || !cfg.repo) { setStatus({ state: 'off', message: 'Sync not set up' }); return; }
  if (!navigator.onLine) { setStatus({ state: 'offline', message: 'Offline: changes are saved on this device' }); return; }
  if (running) return running;
  running = (async () => {
    setStatus({ state: 'syncing', message: `Syncing (${reason})…` });
    try {
      const remote = await listRemote(cfg);
      const shas = { ...store.getMeta('shas', {}) };
      const dirty = new Set(store.getMeta('dirty', []));
      const shardSet = new Set([...remote.keys(), ...dirty]);
      // core first so profile/plan settings arrive before logs
      const ordered = [...shardSet].sort((a, b) => (a === 'core.json' ? -1 : b === 'core.json' ? 1 : a.localeCompare(b)));
      for (const shard of ordered) {
        await syncShard(cfg, shard, remote.get(shard) || null, shas);
        dirty.delete(shard);
        await store.setMeta('shas', shas);
        const d2 = new Set(store.getMeta('dirty', [])); d2.delete(shard); await store.setMeta('dirty', [...d2]);
      }
      setStatus({ state: 'ok', at: new Date().toISOString(), message: 'Synced' });
    } catch (e) {
      console.error(e);
      setStatus({ state: 'error', message: e.message });
    } finally {
      running = null;
    }
  })();
  return running;
}

// Debounced sync after local edits.
export function scheduleSync(ms = 4000) {
  if (!config()?.token) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow({ reason: 'changes' }), ms);
}

export function startAutoSync() {
  if (!config()?.token) { setStatus({ state: 'off', message: 'Sync not set up' }); return; }
  syncNow({ reason: 'open' });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow({ reason: 'resume' }); });
  window.addEventListener('online', () => syncNow({ reason: 'online' }));
  store.subscribe((c) => { if (c.type === 'put' || c.type === 'remove') scheduleSync(); });
}

export { shardOf };
