import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'baobab-e2e-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
process.env.DATA_DIR = dir;
// The calendars that are followed in the tests stand on this computer.
process.env.CALENDARS_FROM_OWN_NETWORK = 'yes';
// Every test makes its own account, all from one address.
process.env.SIGN_UPS_PER_HOUR = '5000';
await import('../apps/server/src/main.ts');
