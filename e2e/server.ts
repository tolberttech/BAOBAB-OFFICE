import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'baobab-e2e-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
process.env.DATA_DIR = dir;
await import('../apps/server/src/main.ts');
