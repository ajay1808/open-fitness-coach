// Pure record logic shared by the app and the CLI (tools/fitctl.mjs).
// A record is { id, kind, updatedAt (ISO), deleted?, date? ('YYYY-MM-DD'), ...fields }.
// Records with a date live in monthly shards (log/YYYY-MM.json); everything else in core.json.
// Merging is per record: the newer updatedAt wins; deletions are tombstones (deleted: true).

export const SCHEMA = 'open-fitness-coach/1';

export const shardOf = (r) => (r.date ? `log/${r.date.slice(0, 7)}.json` : 'core.json');

export function uid(prefix = 'r') {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rnd}`;
}

export const newer = (a, b) => !b || (a.updatedAt || '') > (b.updatedAt || '');

// Merge two record lists. Returns merged list plus flags telling which side changed.
export function mergeLists(localList, remoteList) {
  const map = new Map();
  for (const r of localList) map.set(r.id, r);
  let localChanged = false;
  for (const r of remoteList) {
    const l = map.get(r.id);
    if (!l || newer(r, l)) { map.set(r.id, r); localChanged = true; }
  }
  const remoteIds = new Map(remoteList.map((r) => [r.id, r]));
  let remoteChanged = false;
  for (const [id, r] of map) {
    const rr = remoteIds.get(id);
    if (!rr || newer(r, rr)) { remoteChanged = true; break; }
  }
  return { merged: [...map.values()], localChanged, remoteChanged };
}

export function sortRecords(list) {
  return [...list].sort((a, b) =>
    (a.date || '').localeCompare(b.date || '') || (a.kind || '').localeCompare(b.kind || '') || a.id.localeCompare(b.id));
}

// One record per line: small git diffs, easy for people (and Claude Code) to read and edit.
export function shardFile(shard, records) {
  const lines = sortRecords(records).map((r) => `  ${JSON.stringify(r)}`);
  return `{"schema": ${JSON.stringify(SCHEMA)}, "shard": ${JSON.stringify(shard.replace(/\.json$/, ''))}, "records": [\n${lines.join(',\n')}\n]}\n`;
}

export function parseShard(text) {
  const obj = JSON.parse(text);
  if (Array.isArray(obj)) return obj;
  return Array.isArray(obj.records) ? obj.records : [];
}

export function validateRecord(r) {
  const errs = [];
  if (!r || typeof r !== 'object') return ['not an object'];
  if (!r.id) errs.push('missing id');
  if (!r.kind) errs.push('missing kind');
  if (!r.updatedAt) errs.push('missing updatedAt');
  if (r.date && !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) errs.push('bad date');
  return errs;
}
