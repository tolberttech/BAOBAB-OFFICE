/** PostgreSQL: a server when DATABASE_URL is set, otherwise the same engine embedded in this process (PGlite) for development, tests and small installs. */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

export type Row = Record<string, any>;
export interface Queryable { query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Db extends Queryable { tx<T>(work: (q: Queryable) => Promise<T>): Promise<T>; close(): Promise<void>; engine: 'server' | 'embedded' }

export async function openDb(url: string | null, dataDir: string | null): Promise<Db> {
  const db = url ? server(url) : await embedded(dataDir);
  await migrate(db);
  return db;
}

function server(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  pool.on('error', (error) => console.error('Database connection lost:', error.message));
  return {
    engine: 'server',
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    async tx(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work({ query: async (sql, params) => (await client.query(sql, params)).rows as any });
        await client.query('COMMIT');
        return result;
      } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; } finally { client.release(); }
    },
    close: () => pool.end(),
  };
}

async function embedded(dataDir: string | null): Promise<Db> {
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const lite = await PGlite.create(dataDir ? join(dataDir, 'pg') : undefined);
  // PGlite returns bytes as Uint8Array; the pg driver returns Buffers. Everything above this file sees Buffers.
  const fix = (rows: Row[]) => { for (const r of rows) for (const k in r) if (r[k] instanceof Uint8Array) r[k] = Buffer.from(r[k].buffer, r[k].byteOffset, r[k].byteLength); return rows as any; };
  // PGlite parses json columns; so does pg.
  return {
    engine: 'embedded',
    query: async (sql, params) => fix((await lite.query<Row>(sql, params)).rows),
    tx: (work) => lite.transaction((t) => work({ query: async (sql, params) => fix((await t.query<Row>(sql, params)).rows) })) as Promise<any>,
    close: () => lite.close(),
  };
}

const MIGRATIONS = join(import.meta.dirname, '../migrations');

async function migrate(db: Db): Promise<void> {
  await db.tx(async (q) => {
    // Two servers starting together must not both migrate.
    await q.query('SELECT pg_advisory_xact_lock(724001)');
    await q.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, hash text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const done = new Map((await q.query('SELECT name, hash FROM migrations')).map((r) => [r.name, r.hash]));
    for (const name of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
      const sql = readFileSync(join(MIGRATIONS, name), 'utf8').replace(/\r\n/g, '\n'), hash = createHash('sha256').update(sql).digest('hex');
      if (done.has(name)) {
        if (done.get(name) !== hash) throw new Error(`Migration ${name} was changed after it ran. Add a new migration instead.`);
        continue;
      }
      for (const statement of sql.replace(/^\s*--.*$/gm, '').split(/;\s*(?:\n|$)/).filter((s) => s.trim())) await q.query(statement);
      await q.query('INSERT INTO migrations (name, hash) VALUES ($1, $2)', [name, hash]);
    }
  });
}
