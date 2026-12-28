import { existsSync } from 'node:fs';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import staticFiles from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { strToU8, zipSync } from 'fflate';
import type * as Y from 'yjs';
import { z } from 'zod';
import { exportDocx } from '@baobab/docs/docx';
import { readDeck } from '@baobab/slides';
import { exportPptx } from '@baobab/slides/pptx';
import { Accounts, record, type Session } from './accounts.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { UserError } from './errors.ts';
import { Files, MAX_ASSET, MAX_ORIGINAL, readContent, readDocument, type FileInfo, type View } from './files.ts';
import { Limiter } from './limits.ts';
import { CLOSE, Live } from './live.ts';
import { PdfMaker } from './pdf.ts';
import { SheetWorker } from './sheets.ts';

const text = (max: number) => z.string().trim().min(1).max(max);
const email = z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a complete email address.');
const password = z.string().min(10, 'Use at least 10 characters for your password.').max(200);
const anyPassword = z.string().min(1).max(200), code = z.string().max(40).optional();
const id = z.uuid();

const FORMATS: Record<FileInfo['kind'], string[]> = { document: ['docx', 'pdf'], spreadsheet: ['xlsx', 'csv', 'pdf'], presentation: ['pptx', 'pdf'] };
const TYPES = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', csv: 'text/csv; charset=utf-8', pdf: 'application/pdf' };
const WEB = join(import.meta.dirname, '../../web/dist');
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

export async function createApp(config: Config, db: Db) {
  const limiter = new Limiter(), accounts = new Accounts(db, config.secretKey, limiter), files = new Files(db, config.storageLimit), live = new Live(files), pdf = new PdfMaker(config.soffice), sheets = new SheetWorker();
  const app = Fastify({ trustProxy: config.trustProxy, bodyLimit: 1024 * 1024, logger: config.logLevel === 'silent' ? false : { level: config.logLevel, redact: ['req.headers.cookie', 'req.headers.authorization'] }, forceCloseConnections: true });
  const COOKIE = config.production ? '__Host-baobab' : 'baobab';
  await app.register(cookie);
  app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: MAX_ORIGINAL }, (_r, body, done) => done(null, body));

  // ---- Every request -----------------------------------------------------------------------------------------------

  const sameSite = (r: { headers: FastifyRequest['headers'] }): boolean => {
    const origin = r.headers.origin;
    if (!origin) return !r.headers['sec-fetch-site'] || ['same-origin', 'none'].includes(String(r.headers['sec-fetch-site']));
    try { return config.publicUrl ? origin === config.publicUrl : new URL(origin).host === r.headers.host; } catch { return false; }
  };
  app.addHook('onRequest', async (request, reply) => {
    reply.headers(SECURITY);
    if (config.production) reply.header('Strict-Transport-Security', 'max-age=31536000');
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store');
    // Another website must not be able to act for a signed-in person.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !sameSite(request)) throw new UserError(403, 'other_site', 'This request came from another website.');
  });
  app.setErrorHandler((error: any, request, reply) => {
    if (error instanceof UserError) return reply.status(error.status).send({ error: error.code, message: error.message });
    if (error instanceof z.ZodError) return reply.status(400).send({ error: 'invalid', message: error.issues[0]?.message.startsWith('Invalid') || error.issues[0]?.message.startsWith('Too') ? `Check this value: ${error.issues[0].path.join('.') || 'request'}.` : error.issues[0]?.message });
    if (error.statusCode === 413) return reply.status(413).send({ error: 'too_large', message: 'This file is too large.' });
    if (error.statusCode < 500) return reply.status(error.statusCode).send({ error: 'invalid', message: 'The request could not be understood.' });
    request.log.error(error);
    return reply.status(500).send({ error: 'server', message: 'Something went wrong on the server. Your work on this device is safe. Try again shortly.' });
  });

  const client = (r: FastifyRequest) => ({ ip: r.ip, agent: String(r.headers['user-agent'] ?? '') });
  const me = async (r: FastifyRequest): Promise<Session> => {
    const session = await accounts.session(r.cookies[COOKIE]);
    if (!session) throw new UserError(401, 'signed_out', 'Sign in to continue.');
    limiter.hit(`api:${session.user.id}`, 1200, 60);
    return session;
  };
  const setCookie = (reply: FastifyReply, token: string) => reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: config.production, maxAge: 30 * 86400 });
  const fileId = (r: FastifyRequest) => { const p = id.safeParse((r.params as { id: string }).id); if (!p.success) throw new UserError(404, 'not_found', 'This file does not exist, or you do not have access to it.'); return p.data; };
  const download = (reply: FastifyReply, name: string, type: string, data: Uint8Array) => reply
    .header('Content-Type', type).header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(safeName(name)).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`).send(Buffer.from(data));

  // ---- Accounts ----------------------------------------------------------------------------------------------------

  app.get('/api/health', async () => { await db.query('SELECT 1'); return { ok: true }; });
  app.get('/api/info', async () => ({ registration: config.allowRegistration, pdf: pdf.available }));
  app.post('/api/register', async (r, reply) => {
    if (!config.allowRegistration) throw new UserError(403, 'closed', 'New accounts are closed on this server. Ask its administrator.');
    const { token, user } = await accounts.register(z.object({ email, name: text(100), password }).parse(r.body), client(r));
    setCookie(reply, token);
    return { user };
  });
  app.post('/api/login', async (r, reply) => {
    const { token, user } = await accounts.login(z.object({ email, password: anyPassword, code }).parse(r.body), client(r));
    setCookie(reply, token);
    return { user };
  });
  app.post('/api/logout', async (r, reply) => {
    const session = await accounts.session(r.cookies[COOKIE]);
    if (session) { await accounts.endSession(session.user.id, session.id); await record(db, 'signed_out', { user: session.user.id, ip: r.ip }); }
    reply.clearCookie(COOKIE, { path: '/', secure: config.production });
    return { ok: true };
  });
  app.get('/api/me', async (r) => { const { user } = await me(r); return { user, storage: await files.usage(user.id) }; });
  app.patch('/api/me', async (r) => { const { user } = await me(r), { name } = z.object({ name: text(100) }).parse(r.body); await accounts.rename(user.id, name); return { user: { ...user, name } }; });
  app.post('/api/me/password', async (r) => { const s = await me(r); await accounts.changePassword(s.user, s.id, z.object({ password: anyPassword, next: password, code }).parse(r.body), client(r)); return { ok: true }; });
  app.post('/api/me/mfa', async (r) => { const { user } = await me(r); return accounts.startMfa(user, z.object({ password: anyPassword }).parse(r.body).password); });
  app.post('/api/me/mfa/confirm', async (r) => { const { user } = await me(r); return { codes: await accounts.finishMfa(user, z.object({ code: text(10) }).parse(r.body).code, client(r)) }; });
  app.post('/api/me/mfa/off', async (r) => { const { user } = await me(r); await accounts.stopMfa(user, z.object({ password: anyPassword, code }).parse(r.body), client(r)); return { ok: true }; });
  app.get('/api/me/sessions', async (r) => { const s = await me(r); return { current: s.id, sessions: await accounts.sessions(s.user.id) }; });
  app.delete('/api/me/sessions/:id', async (r) => { const s = await me(r); await accounts.endSession(s.user.id, id.parse((r.params as { id: string }).id)); return { ok: true }; });
  app.get('/api/me/activity', async (r) => accounts.activity((await me(r)).user.id));

  const docx = async (file: string, doc: Y.Doc, author: string) => exportDocx(readDocument(doc), { asset: async (h) => (await files.asset(file, h))?.data ?? null, author });
  /** Any file in the form Microsoft Office reads. */
  const office = async (f: { id: string; kind: FileInfo['kind'] }, doc: Y.Doc, author: string): Promise<{ type: 'docx' | 'xlsx' | 'pptx'; data: Uint8Array }> => {
    if (f.kind === 'spreadsheet') return { type: 'xlsx', data: await sheets.write(doc, 'xlsx') };
    if (f.kind === 'presentation') return { type: 'pptx', data: await exportPptx(readDeck(doc), { asset: async (h) => (await files.asset(f.id, h))?.data ?? null, author }) };
    return { type: 'docx', data: await docx(f.id, doc, author) };
  };
  /** Everything the person owns: each file in its Office format and as open JSON, its pictures and the file it came from. */
  app.get('/api/me/export', async (r, reply) => {
    const { user } = await me(r);
    limiter.hit(`export:${user.id}`, 5, 3600);
    const zip: Record<string, Uint8Array> = {}, taken = new Set<string>();
    for (const f of await db.query('SELECT id, kind, title, trashed_at FROM files WHERE owner_id = $1 ORDER BY created_at', [user.id])) {
      const doc = await live.current(f.id), made = await office(f as { id: string; kind: FileInfo['kind'] }, doc, user.name);
      let name = `${f.trashed_at ? 'Trash/' : { docx: 'Documents/', xlsx: 'Spreadsheets/', pptx: 'Presentations/' }[made.type]}${safeName(f.title)}`;
      if (taken.has(name.toLowerCase())) name += ` (${f.id.slice(0, 8)})`;
      taken.add(name.toLowerCase());
      zip[`${name}.${made.type}`] = made.data;
      zip[`${name}.json`] = strToU8(JSON.stringify(readContent(f.kind, doc), null, 1));
      const original = await files.original(f.id);
      if (original) zip[`${name} (as imported)${/\.[a-z]{3,4}$/i.exec(original.name)?.[0] ?? ''}`] = original.data;
    }
    zip['account.json'] = strToU8(JSON.stringify({ user, exportedAt: new Date().toISOString(), activity: await accounts.activity(user.id) }, null, 1));
    await record(db, 'data_exported', { user: user.id, ip: r.ip });
    return download(reply, 'Baobab Office export.zip', 'application/zip', zipSync(zip, { level: 1 }));
  });
  app.post('/api/me/delete', async (r, reply) => {
    const { user } = await me(r), input = z.object({ password: anyPassword, code }).parse(r.body);
    await accounts.confirm(user.id, input.password, input.code);
    const owned = await db.query('SELECT id FROM files WHERE owner_id = $1', [user.id]);
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
    for (const f of owned) await live.kick(f.id, undefined, CLOSE.gone);
    await live.kickUser(user.id);
    reply.clearCookie(COOKIE, { path: '/', secure: config.production });
    return { ok: true };
  });

  // ---- Files -------------------------------------------------------------------------------------------------------

  app.get('/api/files', async (r) => {
    const { user } = await me(r), q = z.object({ view: z.enum(['recent', 'mine', 'shared', 'starred', 'trash']).default('recent'), q: z.string().max(200).default(''), offset: z.coerce.number().int().min(0).default(0) }).parse(r.query);
    return files.list(user.id, q.view as View, q.q, q.offset);
  });
  app.put('/api/files/:id', async (r) => { const { user } = await me(r); const b = z.object({ title: text(200), kind: z.enum(['document', 'spreadsheet', 'presentation']).default('document') }).parse(r.body); return files.create(user.id, fileId(r), b.title, b.kind); });
  app.get('/api/files/:id', async (r) => { const { user } = await me(r), f = await files.access(user.id, fileId(r), 'viewer'); await files.opened(user.id, f.id); return f; });
  app.patch('/api/files/:id', async (r) => {
    const { user } = await me(r), file = fileId(r), b = z.object({ starred: z.boolean().optional(), trashed: z.boolean().optional() }).parse(r.body);
    if (b.starred !== undefined) await files.star(user.id, file, b.starred);
    if (b.trashed !== undefined) { if (b.trashed) await live.flush(file).catch(() => {}); await files.trash(user.id, file, b.trashed); await live.kick(file); }
    return files.access(user.id, file, 'viewer');
  });
  app.delete('/api/files/:id', async (r) => { const { user } = await me(r), file = fileId(r); await files.remove(user.id, file); await live.kick(file, undefined, CLOSE.gone); return { ok: true }; });
  app.post('/api/files/:id/copy', async (r) => { const { user } = await me(r), file = fileId(r); await files.access(user.id, file, 'viewer'); await live.flush(file); return files.copy(user.id, file); });

  app.get('/api/files/:id/people', async (r) => files.people((await me(r)).user.id, fileId(r)));
  app.post('/api/files/:id/people', async (r) => {
    const { user } = await me(r), file = fileId(r), b = z.object({ email, role: z.enum(['viewer', 'editor']) }).parse(r.body);
    limiter.hit(`share:${user.id}`, 100, 3600);
    // The new person should see the name and text as they are now.
    await files.access(user.id, file, 'owner');
    await live.flush(file);
    await live.kick(file, await files.share(user.id, file, b.email, b.role));
    return files.people(user.id, file);
  });
  app.delete('/api/files/:id/people/:user', async (r) => {
    const { user } = await me(r), file = fileId(r), other = id.parse((r.params as { user: string }).user);
    await files.unshare(user.id, file, other);
    await live.kick(file, other);
    return { ok: true };
  });

  app.get('/api/files/:id/versions', async (r) => files.versions((await me(r)).user.id, fileId(r)));
  app.post('/api/files/:id/versions', async (r) => {
    const { user } = await me(r), file = fileId(r), { name } = z.object({ name: text(100) }).parse(r.body);
    const { kind } = await files.access(user.id, file, 'editor');
    await live.flush(file);
    return { id: await files.nameVersion(user.id, file, kind, await live.current(file), name) };
  });
  app.get('/api/files/:id/versions/:version', async (r) => files.version((await me(r)).user.id, fileId(r), id.parse((r.params as { version: string }).version)));
  app.get('/api/files/:id/activity', async (r) => files.activity((await me(r)).user.id, fileId(r)));

  const raw = (r: FastifyRequest): Buffer => { if (!Buffer.isBuffer(r.body) || !r.body.length) throw new UserError(400, 'empty', 'The file is empty.'); return r.body; };
  app.put('/api/files/:id/assets/:hash', { bodyLimit: MAX_ASSET }, async (r) => { await files.putAsset((await me(r)).user.id, fileId(r), (r.params as { hash: string }).hash, raw(r)); return { ok: true }; });
  app.get('/api/files/:id/assets/:hash', async (r, reply) => {
    const f = await files.access((await me(r)).user.id, fileId(r), 'viewer'), a = await files.asset(f.id, (r.params as { hash: string }).hash);
    if (!a) throw new UserError(404, 'not_found', 'This picture has not been uploaded yet.');
    return reply.header('Content-Type', a.type).send(a.data);
  });
  app.put('/api/files/:id/original', { bodyLimit: MAX_ORIGINAL }, async (r) => { await files.putOriginal((await me(r)).user.id, fileId(r), text(255).parse((r.query as { name?: string }).name), raw(r)); return { ok: true }; });
  app.get('/api/files/:id/original', async (r, reply) => {
    const f = await files.access((await me(r)).user.id, fileId(r), 'viewer'), o = await files.original(f.id);
    if (!o) throw new UserError(404, 'not_found', 'This file was not imported from a file.');
    return download(reply, o.name, 'application/octet-stream', o.data);
  });
  app.get('/api/files/:id/export', async (r, reply) => {
    const { user } = await me(r), f = await files.access(user.id, fileId(r), 'viewer'), { format, sheet } = z.object({ format: z.enum(['docx', 'xlsx', 'pptx', 'csv', 'pdf']), sheet: z.string().max(64).optional() }).parse(r.query);
    if (!FORMATS[f.kind].includes(format)) throw new UserError(400, 'wrong_format', 'This kind of file cannot be saved in that format.');
    limiter.hit(`${format === 'pdf' ? 'pdf' : 'export-file'}:${user.id}`, format === 'pdf' ? 60 : 300, 3600);
    const doc = await live.current(f.id), made = format === 'csv' ? { type: 'xlsx' as const, data: await sheets.write(doc, 'csv', sheet) } : await office(f, doc, user.name);
    const data = format === 'pdf' ? await pdf.make(made.data, made.type) : made.data;
    await record(db, 'exported', { user: user.id, file: f.id, ip: r.ip, detail: { format } });
    return download(reply, `${f.title}.${format}`, TYPES[format], data);
  });

  // ---- Live editing ------------------------------------------------------------------------------------------------

  app.server.on('upgrade', async (request, socket, head) => {
    const refuse = (status: string) => { socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    socket.on('error', () => socket.destroy());
    try {
      const match = /^\/api\/files\/([0-9a-f-]{36})\/live$/.exec(new URL(request.url ?? '', 'http://x').pathname);
      if (!match || !id.safeParse(match[1]).success) return refuse('404 Not Found');
      if (!request.headers.origin || !sameSite(request)) return refuse('403 Forbidden');
      const token = app.parseCookie(request.headers.cookie ?? '')[COOKIE], session = await accounts.session(token);
      if (!session) return refuse('401 Unauthorized');
      const user = session.user.id, file = match[1]!, access = await files.access(user, file, 'viewer').catch(() => null);
      if (!access) return refuse('403 Forbidden');
      // A file in the trash can be read, not changed.
      const role = access.trashedAt ? 'viewer' : access.role;
      const check = async () => { const s = await accounts.session(token), now = s && await files.access(user, file, 'viewer').catch(() => null); return !!now && (now.trashedAt ? 'viewer' : now.role) === role; };
      await live.connect(request, socket, head, file, user, role, check);
    } catch (error) { app.log.error(error); refuse('500 Internal Server Error'); }
  });

  // ---- The web app -------------------------------------------------------------------------------------------------

  if (existsSync(WEB)) {
    await app.register(staticFiles, { root: WEB, wildcard: false, cacheControl: false, setHeaders: (reply, path) => { reply.header('Cache-Control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache'); } });
  }
  app.setNotFoundHandler((r, reply) => {
    if (r.method === 'GET' && !r.url.startsWith('/api/') && !/\.\w+$/.test(r.url.split('?')[0]!) && existsSync(WEB)) return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    return reply.status(404).send({ error: 'not_found', message: 'There is nothing at this address.' });
  });
  app.addHook('preClose', async () => { await live.close(); limiter.close(); });
  return { app, accounts, files, live };
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/^\.+/, '').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Untitled';
