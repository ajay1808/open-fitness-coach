#!/usr/bin/env node
// Checks the translation dictionaries in js/i18n/: every value is a non-empty string, and lists
// keys whose English text no longer appears anywhere in the app's code (the screen text changed,
// so the translation is stale). Run: node tools/i18n-check.mjs [code]
// To find English strings a screen still shows untranslated, use the in-app collector described
// in CONTRIBUTING.md → Translations.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
(function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { if (!['vendor', 'i18n'].includes(f)) walk(p); } else if (f.endsWith('.js')) files.push(p);
  }
})(join(root, 'js'));
const source = files.map((f) => readFileSync(f, 'utf8')).join('\n').replace(/\\'/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

const only = process.argv[2];
let bad = 0;
for (const f of readdirSync(join(root, 'js/i18n')).filter((x) => x.endsWith('.js'))) {
  const code = f.replace('.js', '');
  if (only && only !== code) continue;
  const mod = await import(pathToFileURL(join(root, 'js/i18n', f)).href);
  const keys = Object.keys(mod.strings || {});
  const empty = keys.filter((k) => typeof mod.strings[k] !== 'string' || !mod.strings[k].trim());
  const stale = keys.filter((k) => !source.includes(k.replace(/\s+/g, ' ')));
  const badPatterns = (mod.patterns || []).filter(([re, rep]) => !(re instanceof RegExp) || !['string', 'function'].includes(typeof rep));
  console.log(`${code}: ${keys.length} strings, ${(mod.patterns || []).length} patterns`);
  if (empty.length) { bad++; console.log(`  empty or not text (${empty.length}):\n    ${empty.join('\n    ')}`); }
  if (badPatterns.length) { bad++; console.log(`  malformed patterns: ${badPatterns.length}`); }
  if (stale.length) console.log(`  not found in the code, maybe stale or built from parts (${stale.length}):\n    ${stale.slice(0, 60).join('\n    ')}${stale.length > 60 ? '\n    …' : ''}`);
}
process.exit(bad ? 1 : 0);
