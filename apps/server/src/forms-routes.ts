/** The addresses of forms: for those who make them, and for those who answer. */
import { answerBook, answerCsv, answerTable } from '@baobab/forms/table';
import { MAX_FILE, readForm, withOld } from '@baobab/forms';
import { isZone } from '@baobab/calendar';
import { fillDoc } from '@baobab/sheets';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import * as Y from 'yjs';
import { z } from 'zod';
import type { Session } from './accounts.ts';
import { notFound } from './errors.ts';
import type { Flows } from './flows.ts';
import type { Forms } from './forms.ts';
import type { Notices } from './notices.ts';
import type { Hub } from './hub.ts';
import type { Limiter } from './limits.ts';
import type { Live } from './live.ts';
import type { SheetWorker } from './sheets.ts';
import { namer } from './zip.ts';

const id = z.uuid(), when = z.iso.datetime({ offset: true }).transform((s) => new Date(s).toISOString()).nullable();
/** "www.example.org/page" or "http://localhost:8080" becomes the website it stands on. Only plain names get through, because they end up in a header. */
const website = z.string().trim().max(300).transform((s, c) => { try { const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`), host = u.host.replace(/^www\./, ''); if (/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d+)?$/.test(host) && (host.includes('.') || u.hostname === 'localhost')) return `${u.protocol}//${host}`; } catch { /* Said below. */ } c.addIssue({ code: 'custom', message: 'This is not the address of a website.' }); return z.NEVER; });
const settings = z.object({ open: z.boolean(), signed: z.boolean(), once: z.boolean(), named: z.boolean(), opens: when, closes: when, most: z.number().int().min(1, 'At least one answer must be possible.').max(50_000, 'A form can take 50,000 answers.').nullable(), notify: z.boolean(), frames: z.array(website).max(20, 'At most 20 websites can be named.').transform((all) => [...new Set(all)]).nullable(), /** A new address: the old one stops working. */ fresh: z.boolean() }).partial();
const word = z.string().trim().min(1).max(60), flowing = z.object({ file: id, title: z.string().max(200), name: z.string().max(31), heads: z.object({ no: word, at: word, name: word, email: word, seconds: word, points: word, of: word, question: word, deleted: word }), zone: z.string().max(60).refine(isZone, 'This time zone is not known.') });
export async function answersBook(forms: Forms, live: Live, file: string, zone = 0) { const f = readForm(await live.current(file)), { asked, answers } = await forms.all(file); return { title: f.meta.title, count: answers.length, rows: answerTable(f, withOld(f, asked), answers, zone) }; }
export async function answersXlsx(sheets: SheetWorker, title: string, rows: Parameters<typeof answerBook>[1]) { const doc = new Y.Doc(); fillDoc(doc, answerBook(title, rows)); return sheets.write(doc, 'xlsx'); }

export function formsRoutes(app: FastifyInstance, o: { me: (r: FastifyRequest) => Promise<Session>; maybe: (r: FastifyRequest) => Promise<Session | null>; limiter: Limiter; forms: Forms; flows: Flows; hub: Hub; live: Live; sheets: SheetWorker; notices: Notices; download: (reply: FastifyReply, name: string, type: string, data: Uint8Array) => FastifyReply; /** Pictures may be shown by the browser itself. */ show: (reply: FastifyReply, name: string, data: Buffer) => FastifyReply; zip: (reply: FastifyReply, title: string, list: AsyncIterable<{ name: string; data: Uint8Array }>) => FastifyReply; /** Looks for viruses. */ check: (data: Buffer) => Promise<void> }) {
  const { me, maybe, limiter, forms, flows, hub, live, sheets, notices, download, show, zip } = o, at = (r: FastifyRequest, key = 'id') => { const p = id.safeParse((r.params as Record<string, string>)[key]); if (!p.success) throw notFound(); return p.data; }, tell = async (file: string, more: object = {}) => hub.tell(await forms.readers(file), { t: 'form', file, ...more }), token = (r: FastifyRequest) => (r.params as { token: string }).token.slice(0, 100);
  app.get('/api/files/:id/form', async (r) => ({ form: await forms.settings((await me(r)).user.id, at(r)) }));
  app.put('/api/files/:id/form', async (r) => { const { user } = await me(r), b = settings.parse(r.body); limiter.hit(`form:${user.id}`, 300, 3600); await live.flush(at(r)).catch(() => {}); const form = await forms.set(user.id, at(r), b as Parameters<Forms['set']>[2]); await tell(at(r)); return { form }; });
  app.get('/api/files/:id/answers', async (r) => forms.answers((await me(r)).user.id, at(r), z.object({ since: z.coerce.number().int().min(0).default(0) }).parse(r.query).since));
  app.get('/api/files/:id/answers/export', async (r, reply) => {
    const { user } = await me(r), q = z.object({ format: z.enum(['xlsx', 'csv']), zone: z.coerce.number().int().min(-900).max(900).default(0) }).parse(r.query); limiter.hit(`export-file:${user.id}`, 300, 3600); await forms.settings(user.id, at(r)); const { title, rows } = await answersBook(forms, live, at(r), q.zone);
    return q.format === 'csv' ? download(reply, `${title} (answers).csv`, 'text/csv; charset=utf-8', Buffer.from(answerCsv(rows))) : download(reply, `${title} (answers).xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', await answersXlsx(sheets, title, rows));
  });
  app.get('/api/files/:id/answers/files', async (r, reply) => { const { user } = await me(r), { title } = readForm(await live.current((await forms.settings(user.id, at(r)), at(r)))).meta; limiter.hit(`zip:${user.id}`, 60, 3600); const name = namer(); return zip(reply, `${title} (files)`, (async function* () { for await (const f of forms.sentFiles(at(r))) yield { ...f, name: name(f.name) }; })()); });
  app.get('/api/files/:id/answers/files/:file', async (r, reply) => { const f = await forms.file((await me(r)).user.id, at(r), at(r, 'file')); return (r.query as { show?: string }).show !== undefined ? show(reply, f.name, f.data) : download(reply, f.name, 'application/octet-stream', f.data); });
  app.patch('/api/files/:id/answers/:answer', async (r) => { const { user } = await me(r), b = z.object({ given: z.record(z.string().regex(/^[a-z0-9]{1,16}$/), z.number().min(0).max(1000).nullable()).refine((x) => Object.keys(x).length <= 300) }).parse(r.body); await forms.grade(user.id, at(r), at(r, 'answer'), b.given); await tell(at(r), { changed: true }); await flows.poke(at(r), true); return { ok: true }; });
  app.post('/api/files/:id/answers/delete', async (r) => { const { user } = await me(r), b = z.object({ ids: z.array(id).min(1).max(1000).nullable() }).parse(r.body); await forms.remove(user.id, at(r), b.ids); await tell(at(r), { changed: true }); await flows.poke(at(r), true); return { ok: true }; });

  // Spreadsheets that are kept up to date with the answers
  app.get('/api/files/:id/flows', async (r) => ({ flows: await flows.of((await me(r)).user.id, at(r)) }));
  app.post('/api/files/:id/flows', async (r) => { const { user } = await me(r), b = flowing.parse(r.body); limiter.hit(`flow:${user.id}`, 60, 3600); await live.flush(at(r)).catch(() => {}); await flows.start(user.id, at(r), { ...b, title: b.title.trim() || 'Answers' }); return { flows: await flows.of(user.id, at(r)) }; });
  app.get('/api/files/:id/incoming', async (r) => ({ flows: await flows.into((await me(r)).user.id, at(r)) }));
  app.post('/api/flows/:id/resume', async (r) => { const { user } = await me(r); limiter.hit(`flow:${user.id}`, 60, 3600); return { trouble: await flows.resume(user.id, at(r)) }; });
  app.delete('/api/flows/:id', async (r) => { await flows.stop((await me(r)).user.id, at(r)); return { ok: true }; });

  // A whole school can stand behind one address, so the limits here are wide.
  app.get('/api/answer/:token', async (r) => { limiter.hit(`answer-look:${r.ip}`, 3000, 600); return forms.door(token(r), (await maybe(r))?.user ?? null); });
  app.get('/api/answer/:token/pictures/:hash', async (r, reply) => { limiter.hit(`answer-look:${r.ip}`, 3000, 600); const a = await forms.picture(token(r), (r.params as { hash: string }).hash); return reply.header('Content-Type', a.type).header('Cache-Control', 'private, max-age=86400').send(a.data); });
  // Files come one by one while somebody fills in the form, only from people with an account.
  app.put('/api/answer/:token/files/:file', { bodyLimit: MAX_FILE }, async (r) => { const { user } = await me(r), b = z.object({ question: z.string().max(16), name: z.string().max(1000) }).parse(r.query); limiter.hit(`answer-file:${user.id}`, 200, 3600); if (!Buffer.isBuffer(r.body)) throw notFound(); await o.check(r.body); return forms.take(token(r), user, { ...b, id: at(r, 'file'), data: r.body }); });
  app.delete('/api/answer/:token/files/:file', async (r) => { await forms.untake((await me(r)).user.id, at(r, 'file')); return { ok: true }; });
  app.post('/api/answer/:token', { bodyLimit: 512 * 1024 }, async (r) => {
    limiter.hit(`answer:${r.ip}`, 1000, 3600); const b = z.object({ id, seconds: z.number().int().min(0).max(1e7).nullable().default(null), data: z.record(z.string().max(16), z.unknown()) }).parse(r.body), { file, title, owner, notify, fresh, ...say } = await forms.send(token(r), (await maybe(r))?.user ?? null, b);
    if (fresh) { hub.tell(await forms.readers(file), { t: 'form', file }); await flows.poke(file); } if (fresh && notify) { hub.tell([owner], { t: 'answered', file, title }); notices.answered(owner, file, title); } return say;
  });
}
