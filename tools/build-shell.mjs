#!/usr/bin/env node
// Rewrites the SHELL list in sw.js from the files on disk (every module, stylesheet and font the app
// needs offline) and bumps VERSION so installed copies pick up the change.
// Usage: node tools/build-shell.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
const files = [
  './', 'index.html', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  ...walk('css').filter((f) => f.endsWith('.css')),
  ...(fs.existsSync(path.join(ROOT, 'fonts')) ? walk('fonts').filter((f) => /\.(woff2|css)$/.test(f)) : []),
  ...walk('js').filter((f) => /\.m?js$/.test(f)).sort(),
];
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const d = new Date();
const stamp = `ofc-${d.toISOString().slice(0, 10)}-${d.toISOString().slice(11, 16).replace(':', '')}`;
const out = sw
  .replace(/const SHELL = \[[\s\S]*?\];/, `const SHELL = [\n${files.map((f) => `  '${f}',`).join('\n')}\n];`)
  .replace(/const VERSION = '[^']+';/, `const VERSION = '${stamp}';`);
fs.writeFileSync(path.join(ROOT, 'sw.js'), out);
console.log(`sw.js: ${files.length} files, VERSION ${stamp}`);
