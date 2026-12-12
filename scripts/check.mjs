// Lint gate: syntax-check every JS file (no eslint dependency needed).
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const roots = ['src', 'server', 'tests', 'scripts'];
let files = [];
for (const r of roots) {
  const walk = (d) => { for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|mjs)$/.test(f)) files.push(p);
  } };
  walk(r);
}
for (const f of files) execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
console.log(`lint: ${files.length} files syntax-OK`);
