import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import cookie from '@fastify/cookie';
import staticFiles from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { Readable } from 'node:stream';
import { strToU8 } from 'fflate';
import * as Y from 'yjs';
import { readPlan } from '@baobab/plans';
import { readNotebook } from '@baobab/notes';
import { bookPaper, pagePaper } from '@baobab/notes/paper';
import { planBook } from '@baobab/plans/table';
import { fillDoc, logosOf } from '@baobab/sheets';
import { z } from 'zod';
import { hasIndex } from '@baobab/docs';
import { exportDocx, pagesSaid } from '@baobab/docs/docx';
import { wordChart } from '@baobab/sheets/xlsx';
import { formPaper } from '@baobab/forms/paper';
import { readForm } from '@baobab/forms';
import { readDeck } from '@baobab/slides';
import { exportPptx, wordDiagram } from '@baobab/slides/pptx';
import { Accounts, record, type Session } from './accounts.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { Drive, PART, type Content } from './drive.ts';
import { notFound, UserError } from './errors.ts';
import { Files, ONLY, MAX_MEDIA, MAX_ORIGINAL, readContent, readDocument, readOpen, type FileInfo, type Made, type View } from './files.ts';
import { Limiter } from './limits.ts';
import { calendarRoutes } from './calendar-routes.ts';
import { Calendars } from './calendar.ts';
import { Calls } from './calls.ts';
import { Guests } from './guests.ts';
import { Flows } from './flows.ts';
import { Follow } from './follow.ts';
import { Forms } from './forms.ts';
import { answersBook, answersXlsx, formsRoutes } from './forms-routes.ts';
import { Hub } from './hub.ts';
import { CLOSE, Live } from './live.ts';
import { isZone } from '@baobab/calendar';
import { Notices } from './notices.ts';
import { Planned, Statuses } from './planned.ts';
import { Groups } from './groups.ts';
import { Orgs } from './orgs.ts';
import { Rooms } from './rooms.ts';
import { orgRoutes } from './orgs-routes.ts';
import { newKind } from './opener.ts';
import { stampLogos } from './logos.ts';
import { PdfMaker } from './pdf.ts';
import { UploadWords, wordsIn } from './words.ts';
import { canOpen, myTasks } from './tasks.ts';
import { SheetWorker } from './sheets.ts';
import { Teams } from './teams.ts';
import { teamsRoutes } from './teams-routes.ts';
import { namer, zipStream, type Entry } from './zip.ts';

const text = (max: number) => z.string().trim().min(1).max(max);
const email = z.string().trim().max(254).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a complete email address.');
const password = z.string().min(10, 'Use at least 10 characters for your password.').max(200);
const anyPassword = z.string().min(1).max(200), code = z.string().max(40).optional();
const id = z.uuid();

const FORMATS: Record<FileInfo['kind'], string[]> = { file: [], document: ['docx', 'pdf'], spreadsheet: ['xlsx', 'csv', 'pdf'], presentation: ['pptx', 'pdf'], form: ['docx', 'pdf'], plan: ['xlsx', 'pdf'], notebook: ['docx', 'pdf'] };
const TYPES = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', csv: 'text/csv; charset=utf-8', pdf: 'application/pdf' };
/** What the browser may show itself. Never web pages or SVG pictures: they can hold programs. */
const SHOWN: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac' };
const WEB = join(import.meta.dirname, '../../web/dist');
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; media-src 'self' blob:; worker-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self), geolocation=()',
};

export async function createApp(config: Config, db: Db) {
  const limiter = new Limiter(), accounts = new Accounts(db, config.secretKey, limiter, config.signUps), files = new Files(db, config.storageLimit), drive = new Drive(db, files, config.secretKey, config.scanner), words = new UploadWords(db, drive), live = new Live(files), pdf = new PdfMaker(config.soffice), sheets = new SheetWorker(), teams = new Teams(db), calendars = new Calendars(db, teams, config.secretKey), follow = new Follow(db, calendars, config.secretKey, config.ownNetwork), forms = new Forms(db, files, live, config.secretKey), flows = new Flows(db, files, live, sheets), groups = new Groups(db), orgs = new Orgs(db, accounts, config.secretKey), hub = new Hub(), notices = new Notices(db, hub, config.secretKey, config.publicUrl?.startsWith('https:') ? config.publicUrl : 'https://baobab-office.invalid', config.push, (e) => app.log.error(e));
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
    if (error.code === 'BO001') return reply.status(403).send({ error: 'outside', message: 'The rules of an organisation do not allow sharing with people outside it.' });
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
    if (session.user.needs && !/^\/api\/me(\/password|\/mfa(\/confirm)?|\/notices)?(\?|$)/.test(r.url)) throw new UserError(403, `needs_${session.user.needs}`, session.user.needs === 'mfa' ? 'Your organisation needs two-step sign-in. Turn it on to go on.' : 'Choose a password of your own to go on.');
    return session;
  };
  const setCookie = (reply: FastifyReply, token: string) => reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: config.production, maxAge: 30 * 86400 });
  const fileId = (r: FastifyRequest) => { const p = id.safeParse((r.params as { id: string }).id); if (!p.success) throw new UserError(404, 'not_found', 'This file does not exist, or you do not have access to it.'); return p.data; };
  const disposition = (how: 'attachment' | 'inline', name: string) => `${how}; filename*=UTF-8''${encodeURIComponent(safeName(name)).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`;
  const download = (reply: FastifyReply, name: string, type: string, data: Uint8Array) => reply
    .header('Content-Type', type).header('Content-Disposition', disposition('attachment', name)).send(Buffer.from(data));
  /** An uploaded file, whole or the piece that was asked for, as players do to jump inside a film. Only pictures, sound and film are ever shown by the browser itself. */
  const sendContent = (r: FastifyRequest, reply: FastifyReply, c: Content, title: string) => {
    const end = /\.([a-z0-9]+)$/i.exec(c.name)?.[1]?.toLowerCase() ?? '', shown = (r.query as { show?: string }).show !== undefined ? SHOWN[end] : undefined, name = title.toLowerCase().endsWith(`.${end}`) || !end ? title : `${title}.${end}`;
    reply.header('Content-Type', shown ?? 'application/octet-stream').header('Content-Disposition', disposition(shown ? 'inline' : 'attachment', name)).header('Accept-Ranges', 'bytes').header('Content-Security-Policy', "default-src 'none'; sandbox");
    const range = /^bytes=(\d*)-(\d*)$/.exec(r.headers.range ?? ''); let from = 0, to = c.size - 1;
    if (range && (range[1] || range[2])) {
      if (range[1]) { from = Number(range[1]); if (range[2]) to = Math.min(to, Number(range[2])); } else from = Math.max(0, c.size - Number(range[2]));
      if (from > to) return reply.status(416).header('Content-Range', `bytes */${c.size}`).send(); reply.status(206).header('Content-Range', `bytes ${from}-${to}/${c.size}`);
    }
    reply.header('Content-Length', to - from + 1); return c.size ? reply.send(Readable.from(drive.bytes(c, from, to), { objectMode: false })) : reply.send('');
  };

  // ---- Accounts ----------------------------------------------------------------------------------------------------

  app.get('/api/health', async () => { await db.query('SELECT 1'); return { ok: true }; });
  app.get('/api/info', async () => ({ registration: config.allowRegistration, pdf: pdf.available, older: !!config.opener }));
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
  const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), wants = z.object({ messages: z.boolean(), calls: z.boolean(), events: z.boolean(), forms: z.boolean(), shares: z.boolean(), tasks: z.boolean().default(true), words: z.boolean(), quiet: z.object({ from: time, to: time }).nullable(), lang: z.string().regex(/^[a-z]{2}$/).optional() });
  app.get('/api/me/notices', async (r) => ({ key: notices.sender.key, wants: await notices.device((await me(r)).id) }));
  app.put('/api/me/notices', async (r) => { const s = await me(r), b = z.object({ endpoint: z.url().max(1000), seal: z.string().max(100), auth: z.string().max(40), zone: z.string().max(60).refine(isZone, 'This time zone is not known.'), wants }).parse(r.body); limiter.hit(`notices:${s.user.id}`, 100, 3600); await notices.set(s.user.id, s.id, b); return { ok: true }; });
  app.delete('/api/me/notices', async (r) => { await notices.drop((await me(r)).id); return { ok: true }; });
  app.post('/api/me/notices/test', async (r) => { const s = await me(r); limiter.hit(`notices-test:${s.user.id}`, 20, 3600); return { sent: await notices.test(s.id) }; });
  app.get('/api/me/activity', async (r) => accounts.activity((await me(r)).user.id));

  const docx = async (file: string, doc: Y.Doc, author: string, paper = false) => {
    const content = readDocument(doc), write = (more: { ask?: boolean; pages?: (number | undefined)[] } = {}) => exportDocx(content, { ...more, asset: async (h) => (await files.asset(file, h))?.data ?? null, chart: async (d) => wordChart.write(d), diagram: async (...d) => wordDiagram.write(...d), author, pdf: paper });
    // LibreOffice does not make an index. A first PDF says on which page each marked word comes, and the second one has the index with each page once.
    if (!paper || !hasIndex(content.doc)) return write(); const first = await pdf.make(await write({ ask: true }), 'docx'), pages = pagesSaid(await wordsIn('index.pdf', new Uint8Array(first), '#0=')); return write(pages ? { pages } : {});
  };
  const picture = (file: string) => async (h: string) => (await files.asset(file, h))?.data ?? null;
  const press = async ({ data, type, finish }: Awaited<ReturnType<typeof office>>) => { const made = await pdf.make(data, type); return finish ? finish(made) : made; };
  /** Any file in the form Microsoft Office reads, or with `pdf` in the form that makes the best PDF. */
  const office = async (f: { id: string; kind: Made }, doc: Y.Doc, author: string, pdf = false, /** Only this page of a notebook, or this sheet. */ page?: string): Promise<{ type: 'docx' | 'xlsx' | 'pptx'; data: Uint8Array; /** What is still missing in its PDF. */ finish?: (pdf: Buffer) => Promise<Buffer> }> => {
    if (f.kind === 'spreadsheet') return { type: 'xlsx', data: await sheets.write(doc, pdf ? 'pdf' : 'xlsx', { asset: picture(f.id), sheet: page }), ...(pdf ? { finish: (made: Buffer) => stampLogos(made, logosOf(doc), picture(f.id)) } : {}) };
    if (f.kind === 'presentation') return { type: 'pptx', data: await exportPptx(readDeck(doc), { asset: async (h) => (await files.asset(f.id, h))?.data ?? null, author, still: pdf }) };
    if (f.kind === 'plan') { const d = new Y.Doc(); fillDoc(d, planBook(readPlan(doc))); return { type: 'xlsx', data: await sheets.write(d, pdf ? 'pdf' : 'xlsx') }; }
    if (f.kind === 'notebook') { const n = readNotebook(doc), one = page && n.pages.find((p) => p.id === page); if (page && !one) throw new UserError(404, 'not_found', 'This page does not exist.'); return { type: 'docx', data: await exportDocx(one ? pagePaper(one) : bookPaper(n), { asset: picture(f.id), chart: async (d) => wordChart.write(d), diagram: async (...d) => wordDiagram.write(...d), author, pdf }) }; }
    if (f.kind === 'form') return { type: 'docx', data: await exportDocx(formPaper(readForm(doc)), { asset: picture(f.id), author, pdf }) };
    return { type: 'docx', data: await docx(f.id, doc, author, pdf) };
  };
  /** A file as it goes into a zip: Office files in their Office format, others as they were uploaded. With `all` also as open JSON, and the file it was imported from. */
  async function* entries(f: { id: string; kind: FileInfo['kind']; title: string }, author: string, at: string, name: (s: string) => string, all = false): AsyncGenerator<Entry> {
    if (f.kind === 'file') { const c = await drive.content(f.id); if (c) { const end = /\.[a-z0-9]{1,8}$/i.exec(c.name)?.[0] ?? '', title = safeName(f.title); yield { name: name(at + (title.toLowerCase().endsWith(end.toLowerCase()) ? title : title + end)), data: drive.bytes(c) }; } return; }
    const doc = await live.current(f.id), made = await office({ id: f.id, kind: f.kind }, doc, author), base = name(`${at}${safeName(f.title)}.${made.type}`); yield { name: base, data: made.data }; if (!all) return;
    yield { name: name(`${base.slice(0, -5)}.json`), data: strToU8(JSON.stringify(readContent(f.kind, doc), null, 1)) }; if (f.kind === 'form') { const a = await answersBook(forms, live, f.id); if (a.count) yield { name: name(`${base.slice(0, -5)} (answers).xlsx`), data: await answersXlsx(sheets, a.title, a.rows) }; for await (const s of forms.sentFiles(f.id)) yield { name: name(`${base.slice(0, -5)} (files)/${s.name}`), data: s.data }; } const original = await files.original(f.id); if (original) yield { name: name(`${base.slice(0, -5)} (as imported)${/\.[a-z]{3,4}$/i.exec(original.name)?.[0] ?? ''}`), data: original.data };
  }
  const sendZip = (reply: FastifyReply, title: string, list: AsyncIterable<Entry>) => reply.header('Content-Type', 'application/zip').header('Content-Disposition', disposition('attachment', `${title}.zip`)).send(zipStream(list));
  /** Everything the person owns: each file in its Office format and as open JSON, its pictures and the file it came from. */
  app.get('/api/me/export', async (r, reply) => {
    const { user } = await me(r);
    limiter.hit(`export:${user.id}`, 5, 3600);
    const activity = await accounts.activity(user.id), chats = await teams.export(user.id), later = await new Planned(db, teams).list(user.id); await record(db, 'data_exported', { user: user.id, ip: r.ip });
    const rows = await db.query("SELECT f.id, f.kind, f.title, f.trashed_at, (SELECT string_agg(p.name, '/' ORDER BY p.up DESC) FROM folder_path(f.folder_id) p) AS path FROM files f WHERE f.owner_id = $1 ORDER BY f.created_at", [user.id]), name = namer();
    return sendZip(reply, 'Baobab Office export', (async function* () {
      yield { name: 'account.json', data: strToU8(JSON.stringify({ user, exportedAt: new Date().toISOString(), activity }, null, 1)) };
      yield { name: 'chats.json', data: strToU8(JSON.stringify(chats, null, 1)) }; if (later.length) yield { name: 'planned messages.json', data: strToU8(JSON.stringify(later, null, 1)) };
      const given = await forms.mine(user.id); if (given.length) yield { name: 'form answers.json', data: strToU8(JSON.stringify(given, null, 1)) };
      for (const [n, c] of (await calendars.export(user.id)).entries()) yield { name: `calendars/${n + 1} ${c.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')}.ics`, data: strToU8(c.data) };
      for (const f of rows) for await (const e of entries({ id: f.id, kind: f.kind, title: f.title }, user.name, `${f.trashed_at ? 'Trash' : 'Files'}/${f.path ? `${(f.path as string).split('/').map(safeName).join('/')}/` : ''}`, name, true)) yield e;
    })());
  });
  app.post('/api/me/delete', async (r, reply) => {
    const { user } = await me(r), input = z.object({ password: anyPassword, code }).parse(r.body);
    await accounts.confirm(user.id, input.password, input.code); await orgs.mayGo(user);
    const owned = await db.query('SELECT id FROM files WHERE owner_id = $1', [user.id]);
    await db.query('DELETE FROM users WHERE id = $1', [user.id]);
    for (const f of owned) await live.kick(f.id, undefined, CLOSE.gone);
    await live.kickUser(user.id); hub.kick(user.id); await teams.tidy();
    reply.clearCookie(COOKIE, { path: '/', secure: config.production });
    return { ok: true };
  });

  // ---- Tasks -------------------------------------------------------------------------------------------------------

  app.get('/api/tasks', async (r) => ({ tasks: await myTasks(db, (await me(r)).user.id) }));
  files.onTasks = (x) => { void (async () => { const open = await canOpen(db, x.file, x.touched); hub.tell([...open], { t: 'tasks', file: x.file }); if (x.given.length) { const by = x.by ? (await db.query('SELECT name FROM users WHERE id = $1', [x.by]))[0]?.name : null; for (const user of new Set(x.given.map((g) => g.user))) if (open.has(user)) notices.given(user, by ?? null, x.plan, x.given.filter((g) => g.user === user), x.file); } for (const user of new Set(x.ready.map((g) => g.user))) if (open.has(user)) notices.ready(user, x.plan, x.ready.filter((g) => g.user === user), x.file); })().catch((e) => app.log.error(e)); };

  // ---- Files -------------------------------------------------------------------------------------------------------

  app.get('/api/files', async (r) => {
    const { user } = await me(r), q = z.object({ view: z.enum(['recent', 'mine', 'shared', 'starred', 'trash']).default('recent'), q: z.string().max(200).default(''), offset: z.coerce.number().int().min(0).default(0), folder: z.union([z.literal('top'), id]).optional(), sort: z.enum(['updated', 'name', 'size']).default('updated'), only: z.enum(ONLY).optional() }).parse(r.query);
    const at = q.folder === 'top' ? null : q.folder, found = await files.list(user.id, q.view as View, q.q, q.offset, q.q ? undefined : at, q.sort, q.only);
    if (q.offset || q.q) return found; if (at) { const folder = await drive.folder(user.id, at, 'viewer'); return { ...found, folder, path: await drive.path(user.id, at), folders: await drive.list(user.id, 'mine', at) }; }
    return { ...found, folders: q.view === 'mine' && at === null ? await drive.list(user.id, 'mine') : q.view === 'shared' || q.view === 'trash' ? await drive.list(user.id, q.view) : [] };
  });
  app.put('/api/files/:id', async (r) => { const { user } = await me(r); const b = z.object({ title: text(200), kind: z.enum(['document', 'spreadsheet', 'presentation', 'form', 'plan', 'notebook', 'file']).default('document'), folder: id.nullish() }).parse(r.body); return files.create(user.id, fileId(r), b.title, b.kind, b.folder ?? null); });
  app.get('/api/files/:id', async (r) => { const { user } = await me(r), f = await files.access(user.id, fileId(r), 'viewer'); await files.opened(user.id, f.id); return f; });
  app.patch('/api/files/:id', async (r) => {
    const { user } = await me(r), file = fileId(r), b = z.object({ starred: z.boolean().optional(), trashed: z.boolean().optional(), folder: id.nullable().optional(), title: text(200).optional() }).parse(r.body);
    if (b.title !== undefined) await files.rename(user.id, file, b.title);
    if (b.folder !== undefined) { await live.flush(file).catch(() => {}); await drive.moveFile(user.id, file, b.folder); await live.kick(file); }
    if (b.starred !== undefined) await files.star(user.id, file, b.starred);
    if (b.trashed !== undefined) { if (b.trashed) await live.flush(file).catch(() => {}); await files.trash(user.id, file, b.trashed); await live.kick(file); }
    return files.access(user.id, file, 'viewer');
  });
  app.delete('/api/files/:id', async (r) => { const { user } = await me(r), file = fileId(r); await files.remove(user.id, file); await live.kick(file, undefined, CLOSE.gone); return { ok: true }; });
  app.post('/api/files/:id/copy', async (r) => { const { user } = await me(r), file = fileId(r); await files.access(user.id, file, 'viewer'); await live.flush(file); const made = await files.copy(user.id, file); words.poke(); return made; });

  app.get('/api/files/:id/people', async (r) => files.people((await me(r)).user.id, fileId(r), (r.query as { each?: string }).each !== undefined));
  const groupId = (r: FastifyRequest) => id.parse((r.params as { group: string }).group), given = z.object({ role: z.enum(['viewer', 'editor']) }), pathTo = (kind: FileInfo['kind'], file: string) => `/${{ document: 'd', spreadsheet: 's', presentation: 'p', form: 'q', plan: 't', notebook: 'n', file: 'f' }[kind]}/${file}`;
  /** What the people of a group may do has changed: their open connections are made anew. */
  const again = async (list: string[], group: string) => { const people = await groups.members(group); for (const f of list) for (const p of people) await live.kick(f, p); };
  app.put('/api/files/:id/groups/:group', async (r) => { const { user } = await me(r), file = fileId(r); limiter.hit(`share:${user.id}`, 100, 3600); const { title, kind } = await files.access(user.id, file, 'owner'); await live.flush(file); for (const p of await groups.share(user, 'file', file, title, groupId(r), given.parse(r.body).role)) notices.shared(p, user.name, title, pathTo(kind, file)); await again([file], groupId(r)); return files.people(user.id, file); });
  app.delete('/api/files/:id/groups/:group', async (r) => { const { user } = await me(r), file = fileId(r), { title } = await files.access(user.id, file, 'owner'); await groups.unshare(user, 'file', file, title, groupId(r)); await again([file], groupId(r)); return { ok: true }; });
  app.put('/api/folders/:id/groups/:group', async (r) => { const { user } = await me(r), folder = folderId(r); limiter.hit(`share:${user.id}`, 100, 3600); const { name } = await drive.folder(user.id, folder, 'owner'); for (const p of await groups.share(user, 'folder', folder, name, groupId(r), given.parse(r.body).role)) notices.shared(p, user.name, name, `/folder/${folder}`); await again(await drive.filesIn(folder), groupId(r)); return drive.folderPeople(user.id, folder); });
  app.delete('/api/folders/:id/groups/:group', async (r) => { const { user } = await me(r), folder = folderId(r), { name } = await drive.folder(user.id, folder, 'owner'); await groups.unshare(user, 'folder', folder, name, groupId(r)); await again(await drive.filesIn(folder), groupId(r)); return { ok: true }; });
  app.post('/api/files/:id/people', async (r) => {
    const { user } = await me(r), file = fileId(r), b = z.object({ email, role: z.enum(['viewer', 'editor']) }).parse(r.body);
    limiter.hit(`share:${user.id}`, 100, 3600);
    // The new person should see the name and text as they are now.
    await files.access(user.id, file, 'owner');
    await live.flush(file);
    const had = (await files.people(user.id, file)).map((p) => p.id), other = await files.share(user.id, file, b.email, b.role), { title, kind } = await files.access(user.id, file, 'owner'); await live.kick(file, other);
    if (!had.includes(other)) notices.shared(other, user.name, title, pathTo(kind, file));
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
    const { kind } = await files.access(user.id, file, 'editor'); if (kind === 'file') throw new UserError(400, 'wrong_kind', 'Upload a new file to make a new version.');
    await live.flush(file);
    return { id: await files.nameVersion(user.id, file, kind, await live.current(file), name) };
  });
  app.get('/api/files/:id/versions/:version', async (r) => files.version((await me(r)).user.id, fileId(r), id.parse((r.params as { version: string }).version)));
  app.get('/api/files/:id/activity', async (r) => files.activity((await me(r)).user.id, fileId(r)));

  const upload = (r: FastifyRequest) => id.parse((r.params as { upload: string }).upload), folderId = (r: FastifyRequest) => { const p = id.safeParse((r.params as { id: string }).id); if (!p.success) throw new UserError(404, 'not_found', 'This folder does not exist, or you do not have access to it.'); return p.data; };
  const raw = (r: FastifyRequest): Buffer => { if (!Buffer.isBuffer(r.body) || !r.body.length) throw new UserError(400, 'empty', 'The file is empty.'); return r.body; };
  app.put('/api/files/:id/assets/:hash', { bodyLimit: MAX_MEDIA }, async (r) => { await files.putAsset((await me(r)).user.id, fileId(r), (r.params as { hash: string }).hash, raw(r)); return { ok: true }; });
  app.get('/api/files/:id/assets/:hash', async (r, reply) => {
    const f = await files.access((await me(r)).user.id, fileId(r), 'viewer'), a = await files.asset(f.id, (r.params as { hash: string }).hash);
    if (!a) throw new UserError(404, 'not_found', 'This picture has not been uploaded yet.');
    return reply.header('Content-Type', a.type).send(a.data);
  });
  app.put('/api/files/:id/original', { bodyLimit: MAX_ORIGINAL }, async (r) => { await files.putOriginal((await me(r)).user.id, fileId(r), text(255).parse((r.query as { name?: string }).name), raw(r)); return { ok: true }; });
  /** A file of an older or another program comes back as one that Baobab reads. Nothing is kept here. */
  app.post('/api/newer', { bodyLimit: MAX_ORIGINAL }, async (r, reply) => {
    const { user } = await me(r), { from } = z.object({ from: z.string().regex(/^[a-z]{3,5}$/) }).parse(r.query), to = newKind(from), data = raw(r); if (!to) throw new UserError(400, 'wrong_format', 'Baobab does not know this kind of file.');
    if (!config.opener) throw new UserError(501, 'no_older', 'This server cannot open files of older programs. Save the file as .docx, .xlsx or .pptx first.'); limiter.hit(`newer:${user.id}`, 60, 3600); await drive.check(data);
    const answer = await fetch(`${config.opener}/${from}`, { method: 'POST', body: new Uint8Array(data), signal: AbortSignal.timeout(180_000), redirect: 'error' }).catch(() => null);
    if (answer?.status === 422) throw new UserError(422, 'not_readable', 'This file could not be opened. It may be damaged, or locked with a password.');
    if (!answer?.ok) { app.log.error(`The opener of older files answered ${answer?.status ?? 'nothing'}`); throw new UserError(503, 'busy', 'Files of older programs cannot be opened right now. Try again in a minute.'); }
    return reply.header('Content-Type', TYPES[to]).send(Buffer.from(await answer.arrayBuffer()));
  });
  app.get('/api/files/:id/original', async (r, reply) => {
    const f = await files.access((await me(r)).user.id, fileId(r), 'viewer'), o = await files.original(f.id);
    if (!o) throw new UserError(404, 'not_found', 'This file was not imported from a file.');
    return download(reply, o.name, 'application/octet-stream', o.data);
  });
  app.get('/api/files/:id/export', async (r, reply) => {
    const { user } = await me(r), f = await files.access(user.id, fileId(r), 'viewer'), { format, sheet, page } = z.object({ page: z.string().max(64).optional(), format: z.enum(['docx', 'xlsx', 'pptx', 'csv', 'pdf']), sheet: z.string().max(64).optional() }).parse(r.query);
    if (!FORMATS[f.kind].includes(format)) throw new UserError(400, 'wrong_format', 'This kind of file cannot be saved in that format.');
    limiter.hit(`${format === 'pdf' ? 'pdf' : 'export-file'}:${user.id}`, format === 'pdf' ? 60 : 300, 3600);
    const doc = await live.current(f.id), made = format === 'csv' ? { type: 'xlsx' as const, data: await sheets.write(doc, 'csv', { sheet }) } : await office({ id: f.id, kind: f.kind as Made }, doc, user.name, format === 'pdf', page ?? (format === 'pdf' && f.kind === 'spreadsheet' ? sheet : undefined));
    const data = format === 'pdf' ? await press(made) : made.data;
    await record(db, 'exported', { user: user.id, file: f.id, ip: r.ip, detail: { format } });
    return download(reply, `${f.title}.${format}`, TYPES[format], data);
  });

  // ---- Drive -------------------------------------------------------------------------------------------------------

  app.put('/api/files/:id/uploads/:upload', async (r) => { const { user } = await me(r), b = z.object({ name: text(255), size: z.number().int().min(0).max(config.storageLimit) }).parse(r.body); return drive.begin(user.id, fileId(r), upload(r), b.name, b.size); });
  app.put('/api/files/:id/uploads/:upload/parts/:n', { bodyLimit: PART }, async (r) => { const { user } = await me(r); await drive.putPart(user.id, fileId(r), upload(r), z.coerce.number().int().min(0).max(100_000).parse((r.params as { n: string }).n), raw(r)); return { ok: true }; });
  app.post('/api/files/:id/uploads/:upload/done', async (r) => { const { user } = await me(r), file = fileId(r); await drive.finish(user.id, file, upload(r)); words.poke(); return files.access(user.id, file, 'viewer'); });
  app.get('/api/files/:id/uploads', async (r) => drive.uploads((await me(r)).user.id, fileId(r)));
  app.post('/api/files/:id/uploads/:upload/use', async (r) => { const { user } = await me(r), file = fileId(r); await drive.useUpload(user.id, file, upload(r)); words.poke(); return files.access(user.id, file, 'viewer'); });
  app.get('/api/files/:id/content', async (r, reply) => {
    const { user } = await me(r), f = await files.access(user.id, fileId(r), 'viewer'), c = await drive.content(f.id, z.object({ upload: id.optional() }).parse(r.query).upload);
    if (!c) throw new UserError(404, 'not_found', 'This file has not been uploaded completely yet.'); return sendContent(r, reply, c, f.title);
  });

  app.get('/api/folders', async (r) => drive.list((await me(r)).user.id, 'all'));
  app.put('/api/folders/:id', async (r) => { const { user } = await me(r), b = z.object({ name: text(200), parent: id.nullish() }).parse(r.body); return drive.createFolder(user.id, folderId(r), b.name, b.parent ?? null); });
  app.patch('/api/folders/:id', async (r) => {
    const { user } = await me(r), folder = folderId(r), b = z.object({ name: text(200).optional(), parent: id.nullable().optional(), trashed: z.boolean().optional() }).parse(r.body);
    if (b.name !== undefined) await drive.renameFolder(user.id, folder, b.name); if (b.parent !== undefined) { await drive.moveFolder(user.id, folder, b.parent); for (const f of await drive.filesIn(folder)) await live.kick(f); }
    if (b.trashed !== undefined) { if (b.trashed) for (const f of await drive.filesIn(folder)) await live.flush(f).catch(() => {}); for (const f of await drive.trashFolder(user.id, folder, b.trashed)) await live.kick(f); }
    return drive.folder(user.id, folder, 'viewer');
  });
  app.delete('/api/folders/:id', async (r) => { const { user } = await me(r); for (const f of await drive.removeFolder(user.id, folderId(r))) await live.kick(f, undefined, CLOSE.gone); return { ok: true }; });
  app.delete('/api/trash', async (r) => { const { user } = await me(r), gone = await drive.emptyTrash(user.id); for (const f of gone) await live.kick(f, undefined, CLOSE.gone); return { files: gone }; });
  app.get('/api/folders/:id/people', async (r) => drive.folderPeople((await me(r)).user.id, folderId(r)));
  app.post('/api/folders/:id/people', async (r) => {
    const { user } = await me(r), folder = folderId(r), b = z.object({ email, role: z.enum(['viewer', 'editor']) }).parse(r.body); limiter.hit(`share:${user.id}`, 100, 3600);
    const had = (await drive.folderPeople(user.id, folder)).map((p) => p.id), other = await drive.shareFolder(user.id, folder, b.email, b.role); for (const f of await drive.filesIn(folder)) await live.kick(f, other); if (!had.includes(other)) notices.shared(other, user.name, (await drive.folder(user.id, folder, 'owner')).name, `/folder/${folder}`); return drive.folderPeople(user.id, folder);
  });
  app.delete('/api/folders/:id/people/:user', async (r) => { const { user } = await me(r), folder = folderId(r), other = id.parse((r.params as { user: string }).user); await drive.unshareFolder(user.id, folder, other); for (const f of await drive.filesIn(folder)) await live.kick(f, other); return { ok: true }; });

  /** Several files and folders as one zip. */
  app.get('/api/zip', async (r, reply) => {
    const { user } = await me(r), ids = z.string().max(20_000).default('').transform((s) => s.split(',').filter(Boolean)).pipe(z.array(id).max(500)), q = z.object({ files: ids, folders: ids }).parse(r.query); limiter.hit(`zip:${user.id}`, 60, 3600);
    const chosen = await Promise.all(q.files.map((f) => files.access(user.id, f, 'viewer'))), folders = await Promise.all(q.folders.map((f) => drive.folder(user.id, f, 'viewer'))); if (chosen.length + folders.length === 0) throw new UserError(400, 'empty', 'Choose at least one file.');
    return sendZip(reply, folders.length === 1 && !chosen.length ? folders[0]!.name : chosen.length === 1 && !folders.length ? chosen[0]!.title : 'Baobab files', inside(chosen, folders, user.name));
  });
  async function* inside(chosen: { id: string; kind: FileInfo['kind']; title: string }[], folders: { id: string; name: string }[], author: string): AsyncGenerator<Entry> {
    const name = namer(); for (const f of chosen) yield* entries(f, author, '', name);
    for (const top of folders) {
      const base = name(safeName(top.name)), rows = await db.query("SELECT f.id, f.kind, f.title, (SELECT string_agg(p.name, '/' ORDER BY p.up DESC) FROM folder_path(f.folder_id) p WHERE p.up < (SELECT q.up FROM folder_path(f.folder_id) q WHERE q.id = $1)) AS path FROM files f WHERE f.trashed_at IS NULL AND f.folder_id IN (SELECT id FROM folder_tree($1)) ORDER BY f.title", [top.id]);
      for (const f of rows) yield* entries({ id: f.id, kind: f.kind, title: f.title }, author, `${base}/${f.path ? `${(f.path as string).split('/').map(safeName).join('/')}/` : ''}`, name);
    }
  }

  for (const [where, target] of [['files', (r: FastifyRequest) => ({ file: fileId(r) })], ['folders', (r: FastifyRequest) => ({ folder: folderId(r) })]] as const) {
    app.get(`/api/${where}/:id/link`, async (r) => ({ link: await drive.link((await me(r)).user.id, target(r)) }));
    app.put(`/api/${where}/:id/link`, async (r) => { const { user } = await me(r), b = z.object({ password: z.string().min(4, 'Use at least 4 characters for the password of a link.').max(200).nullable().optional(), expires: z.iso.datetime({ offset: true }).nullable().optional() }).parse(r.body ?? {}); limiter.hit(`link:${user.id}`, 100, 3600); if ('file' in target(r)) await live.flush(fileId(r)).catch(() => {}); return { link: await drive.setLink(user.id, target(r), b) }; });
    app.delete(`/api/${where}/:id/link`, async (r) => { await drive.unlink((await me(r)).user.id, target(r)); return { link: null }; });
  }

  // ---- Visitors with a link ----------------------------------------------------------------------------------------

  const token = (r: FastifyRequest) => (r.params as { token: string }).token.slice(0, 100), visitor = (r: FastifyRequest) => { limiter.hit(`visit:${r.ip}`, 1200, 60); const q = (r.query as { pass?: unknown }).pass; return drive.visit(token(r), typeof q === 'string' ? q : String(r.headers['x-link-pass'] ?? '')); };
  app.post('/api/open/:token', async (r) => { limiter.hit(`enter:${r.ip}`, 20, 900); limiter.hit(`enter:${token(r)}`, 100, 3600); return { pass: await drive.enter(token(r), z.object({ password: anyPassword }).parse(r.body).password) }; });
  app.get('/api/open/:token', async (r) => { const at = await visitor(r); await drive.counted(token(r)); return { owner: at.owner, folder: at.folder, file: at.file ? await drive.linkedFile(at, at.file) : null }; });
  app.get('/api/open/:token/folders/:id', async (r) => drive.linkedFolder(await visitor(r), folderId(r)));
  const linked = async (r: FastifyRequest) => drive.linkedFile(await visitor(r), fileId(r));
  app.get('/api/open/:token/files/:id', async (r) => { const f = await linked(r); return { ...f, body: f.kind === 'file' ? null : readOpen(f.kind, await live.current(f.id)) }; });
  app.get('/api/open/:token/files/:id/assets/:hash', async (r, reply) => { const f = await linked(r), a = await files.asset(f.id, (r.params as { hash: string }).hash); if (!a) throw new UserError(404, 'not_found', 'This picture does not exist.'); return reply.header('Content-Type', a.type).send(a.data); });
  app.get('/api/open/:token/files/:id/content', async (r, reply) => { const f = await linked(r), c = await drive.content(f.id); if (!c) throw new UserError(404, 'not_found', 'This file has not been uploaded completely yet.'); return sendContent(r, reply, c, f.title); });
  app.get('/api/open/:token/files/:id/export', async (r, reply) => {
    const f = await linked(r), { format } = z.object({ format: z.enum(['office', 'pdf']) }).parse(r.query); if (f.kind === 'file') throw new UserError(400, 'wrong_format', 'This kind of file cannot be saved in that format.'); limiter.hit(`${format}:${r.ip}`, format === 'pdf' ? 20 : 100, 3600);
    const made = await office({ id: f.id, kind: f.kind }, await live.current(f.id), 'Baobab Office', format === 'pdf'); return format === 'pdf' ? download(reply, `${f.title}.pdf`, TYPES.pdf, await press(made)) : download(reply, `${f.title}.${made.type}`, TYPES[made.type], made.data);
  });

  const planned = new Planned(db, teams), calls = new Calls(hub, teams, config.relay, async (m) => hub.tell(await teams.people(m.chat), { t: 'message', message: m }), (c) => notices.call(c)); calls.onKnock = (chat, name, inside) => notices.knocks(chat, name, inside);
  orgRoutes(app, { me, limiter, groups, orgs, accounts, client, setCookie, account: z.object({ email, name: text(100), password }), tidy: () => teams.tidy(), out: async (user) => { await live.kickUser(user); hub.kick(user); }, closed: async (list, gone) => { for (const f of list) await live.kick(f, undefined, gone ? CLOSE.gone : undefined); } });
  const sweep = async () => { await forms.sweep(); const done = await orgs.sweep(); for (const f of done.files) await live.kick(f, undefined, CLOSE.gone); for (const c of done.chats) hub.tell(await teams.people(c), { t: 'chats' }); };
  const sweeping = setInterval(() => void sweep().catch((e) => app.log.error(e)), 3600_000).unref(); app.addHook('preClose', async () => { clearInterval(sweeping); clearInterval(bringing); await flows.close(); }); const bring = () => void flows.sweep().catch((e) => app.log.error(e)), bringing = setInterval(bring, 600_000).unref(); app.addHook('onReady', async () => bring());
  calendarRoutes(app, { me, limiter, calendars, follow, rooms: new Rooms(db), hub, notices });
  // Uploads from before, and those that another server left behind.
  const seek = setInterval(() => words.poke(), 600_000).unref(); app.addHook('onReady', async () => words.poke()); app.addHook('preClose', async () => { clearInterval(seek); await words.close(); });
  const reread = () => void follow.sweep(async (c) => hub.tell(await calendars.audience(c), { t: 'calendar' })).catch((e) => app.log.error(e)), rereading = setInterval(reread, 300_000).unref(); app.addHook('onReady', async () => reread()); app.addHook('preClose', async () => { clearInterval(rereading); await follow.close(); });
  formsRoutes(app, { me, maybe: async (r) => accounts.session(r.cookies[COOKIE]), limiter, forms, flows, hub, live, sheets, notices, download, zip: sendZip, check: (data) => drive.check(data), show: (reply, name, data) => { const type = SHOWN[/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '']; return reply.header('Content-Type', type ?? 'application/octet-stream').header('Content-Disposition', disposition(type ? 'inline' : 'attachment', name)).header('Content-Security-Policy', "default-src 'none'; sandbox").header('Cache-Control', 'private, max-age=3600').send(data); } });
  const guests = new Guests(db, config.secretKey, teams);
  teamsRoutes(app, { me, maybe: async (r) => accounts.session(r.cookies[COOKIE]), guests, limiter, teams, hub, live, files, calls, notices, statuses: new Statuses(db), planned, calendars });

  // ---- Live editing ------------------------------------------------------------------------------------------------

  app.server.on('upgrade', async (request, socket, head) => {
    const refuse = (status: string) => { socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); socket.destroy(); };
    socket.on('error', () => socket.destroy());
    try {
      const teamsLive = new URL(request.url ?? '', 'http://x').pathname === '/api/live', match = /^\/api\/files\/([0-9a-f-]{36})\/live$/.exec(new URL(request.url ?? '', 'http://x').pathname);
      const door = /^\/api\/meet\/([\w-]{20,100})\/live$/.exec(new URL(request.url ?? '', 'http://x').pathname);
      if (door) { if (!request.headers.origin || !sameSite(request)) return refuse('403 Forbidden'); try { limiter.hit(`meet:${door[1]}`, 300, 3600); } catch { return refuse('429 Too Many Requests'); } const at = await guests.open(door[1]!).catch(() => null); if (!at) return refuse('404 Not Found'); return hub.connectGuest(request, socket, head, at.chat); }
      if (!teamsLive && (!match || !id.safeParse(match[1]).success)) return refuse('404 Not Found');
      if (!request.headers.origin || !sameSite(request)) return refuse('403 Forbidden');
      const token = app.parseCookie(request.headers.cookie ?? '')[COOKIE], session = await accounts.session(token);
      if (!session || session.user.needs) return refuse('401 Unauthorized');
      if (teamsLive) return hub.connect(request, socket, head, session.user.id, session.id, async () => !!await accounts.session(token));
      const user = session.user.id, file = match![1]!, access = await files.access(user, file, 'viewer').catch(() => null);
      if (!access) return refuse('403 Forbidden'); if (access.kind === 'file') return refuse('404 Not Found');
      // A file in the trash can be read, not changed.
      const role = access.trashedAt ? 'viewer' : access.role;
      const check = async () => { const s = await accounts.session(token), now = s && await files.access(user, file, 'viewer').catch(() => null); return !!now && (now.trashedAt ? 'viewer' : now.role) === role; };
      await live.connect(request, socket, head, file, user, role, check);
    } catch (error) { app.log.error(error); refuse('500 Internal Server Error'); }
  });

  // ---- The web app -------------------------------------------------------------------------------------------------

  if (existsSync(WEB)) {
    await app.register(staticFiles, { root: WEB, wildcard: false, preCompressed: true, cacheControl: false, setHeaders: (reply, path) => { reply.header('Cache-Control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      // The programs that read words in scans and hide the room in a call are WebAssembly. Only their own workers may run that, not the pages of the app.
      if (/[\\/](ocr|backdrop)[\\/].*worker[^\\/]*$/.test(path)) reply.header('Content-Security-Policy', `${SECURITY['Content-Security-Policy'].replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'")}`); } });
  }
  // A form inside another website. Every other page refuses to be shown there, so that nobody can be led to press something in Baobab without knowing it.
  app.get('/e/:token', async (r, reply) => {
    limiter.hit(`answer-look:${r.ip}`, 3000, 600); const where = await forms.framing((r.params as { token: string }).token.slice(0, 100));
    if (where) reply.header('Content-Security-Policy', SECURITY['Content-Security-Policy'].replace("frame-ancestors 'none'", `frame-ancestors ${where}`)).header('Cross-Origin-Resource-Policy', 'cross-origin');
    if (!existsSync(WEB)) throw notFound(); return reply.header('Cache-Control', 'no-store').type('text/html; charset=utf-8').send(await readFile(join(WEB, 'index.html')));
  });
  app.setNotFoundHandler((r, reply) => {
    if (r.method === 'GET' && !r.url.startsWith('/api/') && !/\.\w+$/.test(r.url.split('?')[0]!) && existsSync(WEB)) return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    return reply.status(404).send({ error: 'not_found', message: 'There is nothing at this address.' });
  });
  app.addHook('preClose', async () => { await live.close(); await notices.close(); hub.close(); limiter.close(); });
  return { app, accounts, files, live, drive, teams, notices, orgs, flows, follow, words, sweep, config };
}

const safeName = (name: string) => name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/^\.+/, '').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Untitled';
