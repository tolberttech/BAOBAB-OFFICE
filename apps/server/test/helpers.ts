import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { TestContext } from 'node:test';
import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';
import { WebSocket } from 'ws';
import * as sync from 'y-protocols/sync';
import * as Y from 'yjs';
import { createApp } from '../src/app.ts';
import type { Config } from '../src/config.ts';
import { openDb } from '../src/db.ts';

export const PASSWORD = 'a long password 1';

export async function start(t: TestContext, over: Partial<Config> = {}) {
  // TEST_DATABASE_URL runs the same tests against a PostgreSQL server. Each test uses new accounts, so they can share one database.
  const db = await openDb(process.env.TEST_DATABASE_URL ?? null, null);
  const config: Config = { ownNetwork: false, relay: { servers: [], secret: null, only: false, grace: 300 }, production: false, host: '127.0.0.1', port: 0, dataDir: '', databaseUrl: null, publicUrl: null, secretKey: randomBytes(32), allowRegistration: true, trustProxy: false, push: { hosts: ['http://127.0.0.1:47123'], delay: 0, tick: 3_600_000 }, storageLimit: 50 * 1024 * 1024, soffice: null, opener: null, scanner: null, logLevel: 'silent', ...over };
  const made = await createApp(config, db);
  await made.app.listen({ port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${(made.app.server.address() as AddressInfo).port}`;
  t.after(async () => { await made.app.close(); await db.close(); });
  return { ...made, db, base, person: (name = 'Ama') => person(base, name) };
}

export type Person = Awaited<ReturnType<typeof person>>;
async function person(base: string, name: string) {
  const email = `${name.toLowerCase()}-${randomUUID().slice(0, 8)}@example.org`;
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const binary = body instanceof Uint8Array;
    const response = await fetch(base + path, {
      method, body: body === undefined ? undefined : binary ? body as Uint8Array<ArrayBuffer> : JSON.stringify(body),
      headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : { 'content-type': binary ? 'application/octet-stream' : 'application/json' }), ...headers },
    });
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0]!;
    const bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, bytes, get json(): any { return JSON.parse(bytes.toString()); } };
  };
  const registered = await call('POST', '/api/register', { email, name, password: PASSWORD });
  return {
    name, email, call, id: registered.json.user?.id as string, get cookie() { return cookie; }, set cookie(c: string) { cookie = c; },
    async file(title = 'Test', kind = 'document') { const id = randomUUID(); await call('PUT', `/api/files/${id}`, { title, kind }); return id; },
    open: (file: string, doc = new Y.Doc()) => connect(base, cookie, file, doc),
  };
}

/** A minimal browser: the same messages the web app sends. */
export async function connect(base: string, cookie: string, file: string, doc: Y.Doc, origin = base) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/files/${file}/live`, { headers: { cookie, origin } });
  ws.binaryType = 'nodebuffer';
  const saved = { vector: new Map<number, number>() };
  const frame = (write: (e: encoding.Encoder) => void) => { const e = encoding.createEncoder(); encoding.writeVarUint(e, 0); write(e); return encoding.toUint8Array(e); };
  let synced = false, code: number | null = null;
  ws.on('message', (data: Buffer) => {
    const d = decoding.createDecoder(new Uint8Array(data)), kind = decoding.readVarUint(d);
    if (kind === 0) {
      const e = encoding.createEncoder(); encoding.writeVarUint(e, 0);
      const step = sync.readSyncMessage(d, e, doc, 'server');
      if (encoding.length(e) > 1) ws.send(encoding.toUint8Array(e));
      if (step === sync.messageYjsSyncStep2) synced = true;
    } else if (kind === 2) saved.vector = Y.decodeStateVector(decoding.readVarUint8Array(d));
  });
  doc.on('update', (u: Uint8Array, from: unknown) => { if (from !== 'server' && ws.readyState === 1) ws.send(frame((e) => sync.writeUpdate(e, u))); });
  ws.on('close', (c) => { code = c; });
  await new Promise<void>((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
  ws.send(frame((e) => sync.writeSyncStep1(e, doc)));
  await until(() => synced || code !== null);
  return {
    ws, doc, get code() { return code; },
    text: () => doc.getXmlFragment('body').toString(),
    write(s: string) { doc.transact(() => { const p = new Y.XmlElement('paragraph'); p.insert(0, [new Y.XmlText(s)]); const f = doc.getXmlFragment('body'); f.insert(f.length, [p]); }); },
    saved: () => until(() => { for (const [c, n] of Y.decodeStateVector(Y.encodeStateVector(doc))) if ((saved.vector.get(c) ?? 0) < n) return false; return true; }),
    async close() { ws.close(); await until(() => code !== null); },
  };
}

export async function until(done: () => boolean | Promise<boolean>, ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await done())) { if (Date.now() > end) throw new Error('Waited too long.'); await new Promise((r) => setTimeout(r, 15)); }
}
