import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';
import { opener } from './opener.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = loadConfig();
// Where Baobab is developed, older files are opened here. On a real server that is a program of its own: files of strangers do not belong next to the database.
if (!config.production && !config.opener && config.soffice) { const o = opener(config.soffice); await new Promise<void>((go) => o.listen(0, '127.0.0.1', go)); o.unref(); config.opener = `http://127.0.0.1:${(o.address() as AddressInfo).port}`; }
const db = await openDb(config.databaseUrl, config.dataDir);
const { app } = await createApp(config, db);
await app.listen({ host: config.host, port: config.port });
console.log(`Baobab Office is ready at http://${config.host === '0.0.0.0' ? 'localhost' : config.host}:${config.port} (${db.engine} database)`);

let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, async () => {
  if (stopping) return;
  stopping = true;
  await app.close();
  await db.close();
  process.exit(0);
});
