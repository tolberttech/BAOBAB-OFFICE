// Writes THIRD_PARTY_NOTICES.txt: the licences of everything that ships, which those licences require us to pass on.
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ALLOWED = new Set(['MIT', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'BlueOak-1.0.0', 'Unlicense', 'CC0-1.0', '(MIT OR Apache-2.0)', '(MIT AND Zlib)', '(MIT OR GPL-3.0-or-later)']);
let list = '';
try { list = execSync('npm ls --omit=dev --all --parseable', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1e8 }); } catch (e) { list = e.stdout; }
const seen = new Map();
for (const dir of new Set(list.trim().split('\n'))) {
  if (!dir.includes('node_modules')) continue;
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  if (p.name.startsWith('@baobab/')) continue;
  const licence = typeof p.license === 'string' ? p.license : p.licenses?.map((l) => l.type).join(' OR ') ?? 'UNKNOWN';
  const text = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)).map((f) => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n');
  seen.set(`${p.name}@${p.version}`, { licence, text });
}
const refused = [...seen].filter(([, { licence }]) => !ALLOWED.has(licence));
if (refused.length) { console.error('These licences have not been approved for a product that is sold. Check them before shipping:\n' + refused.map(([n, { licence }]) => `  ${n}: ${licence}`).join('\n')); process.exit(1); }
const out = [...seen].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, { licence, text }]) => `${'='.repeat(80)}\n${name}  (${licence})\n\n${text || 'The package contains no licence file; its package.json names the licence above.'}\n`).join('\n');
writeFileSync('THIRD_PARTY_NOTICES.txt', `Baobab Office contains the following open-source software. Made by: npm run notices\n\n${out}`);
console.log(`${seen.size} packages`);
