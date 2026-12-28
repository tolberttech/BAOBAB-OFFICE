import { existsSync } from 'node:fs';
import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const config = loadConfig();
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
