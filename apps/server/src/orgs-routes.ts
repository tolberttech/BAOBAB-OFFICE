/** The addresses of organisations. */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Accounts, Client, Session, User } from './accounts.ts';
import { notFound } from './errors.ts';
import type { Limiter } from './limits.ts';
import type { Groups } from './groups.ts';
import type { Orgs } from './orgs.ts';

const id = z.uuid(), name = z.string().trim().min(1, 'Give the organisation a name.').max(100), days = z.number().int().min(1, 'Keep it for a day at least.').max(3650).nullable(), proof = { password: z.string().max(200), code: z.string().max(30).optional() };
const rules = z.object({ outside: z.enum(['all', 'people', 'none']), mfa: z.boolean(), trash: days, messages: days, log: days }).partial().strict();
const cell = (v: unknown) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`; };

export function orgRoutes(app: FastifyInstance, o: { me: (r: FastifyRequest) => Promise<Session>; limiter: Limiter; orgs: Orgs; groups: Groups; accounts: Accounts; client: (r: FastifyRequest) => Client; setCookie: (reply: FastifyReply, token: string) => unknown; /** Somebody may no longer do what they could: their open connections end. */ out: (user: string) => Promise<void>; /** The same for files that are not shared any more, or gone. */ closed: (files: string[], gone: boolean) => Promise<void>; tidy: () => Promise<void>; account: z.ZodType<{ email: string; name: string; password: string }> }) {
  const { me, limiter, groups, orgs, accounts, client, setCookie, out, closed, tidy } = o, at = (r: FastifyRequest) => { const p = id.safeParse((r.params as { id: string }).id); if (!p.success) throw notFound(); return p.data; }, token = (r: FastifyRequest) => (r.params as { token: string }).token.slice(0, 100);
  const user = async (r: FastifyRequest): Promise<User> => { const u = (await me(r)).user; if (r.method !== 'GET') limiter.hit(`org:${u.id}`, 300, 3600); return u; };

  app.get('/api/org', async (r) => orgs.view(await user(r)));
  app.post('/api/org', async (r) => { const u = await user(r); await orgs.create(u, z.object({ name }).parse(r.body).name); return { ok: true }; });
  app.patch('/api/org', async (r) => { const u = await user(r); await orgs.change(u, z.object({ name: name.optional(), rules: rules.optional() }).parse(r.body)); return orgs.view(u); });
  app.post('/api/org/leave', async (r) => { await orgs.leave(await user(r)); return { ok: true }; });
  app.post('/api/org/outside/end', async (r) => { const u = await user(r); await closed(await orgs.endOutside(u), false); return orgs.view(u); });
  app.post('/api/org/invites', async (r) => { const u = await user(r); await orgs.invite(u, z.object({ role: z.enum(['admin', 'member']).default('member'), uses: z.number().int().min(1).max(5000).default(1), days: z.number().int().min(1).max(90).default(14) }).parse(r.body ?? {})); return orgs.view(u); });
  app.delete('/api/org/invites/:id', async (r) => { const u = await user(r); await orgs.uninvite(u, at(r)); return orgs.view(u); });
  app.patch('/api/org/members/:id', async (r) => { const u = await user(r), b = z.object({ role: z.enum(['owner', 'admin', 'member']).optional(), suspended: z.boolean().optional() }).parse(r.body); await orgs.setMember(u, at(r), b); if (b.suspended) await out(at(r)); return { ok: true }; });
  app.post('/api/org/members/:id/reset', async (r) => { const u = await user(r), b = z.object({ what: z.enum(['password', 'mfa']), ...proof }).parse(r.body); await accounts.confirm(u.id, b.password, b.code); const password = await orgs.reset(u, at(r), b.what); if (password) await out(at(r)); return { password }; });
  app.post('/api/org/members/:id/remove', async (r) => { const u = await user(r), b = z.object({ heir: id.nullable(), ...proof }).parse(r.body); await accounts.confirm(u.id, b.password, b.code); const done = await orgs.remove(u, at(r), b.heir); await out(at(r)); if (done.deleted) { await closed(done.files, b.heir === null); await tidy(); } return { ok: true }; });
  app.get('/api/org/groups', async (r) => { const u = await user(r); return { groups: (r.query as { names?: string }).names !== undefined ? await groups.named(u) : await groups.list(u) }; });
  app.put('/api/org/groups/:id', async (r) => { const u = await user(r); await closed(await groups.put(u, at(r), z.object({ name, people: z.array(id).max(1000) }).parse(r.body)), false); return { groups: await groups.list(u) }; });
  app.delete('/api/org/groups/:id', async (r) => { const u = await user(r); await closed(await groups.remove(u, at(r)), false); return { groups: await groups.list(u) }; });
  app.get('/api/org/log', async (r, reply) => {
    const u = await user(r), q = z.object({ before: z.coerce.number().optional(), who: id.optional(), format: z.enum(['csv']).optional() }).parse(r.query); if (!q.format) return orgs.log(u, { ...q, most: 100 }); limiter.hit(`export-file:${u.id}`, 300, 3600);
    const { entries } = await orgs.log(u, { ...q, most: 50_000 }), rows = [['Time', 'Who', 'What', 'About', 'With', 'Role', 'Address'], ...entries.map((e) => [new Date(e.at).toISOString(), e.who, e.action, e.title, e.with, e.role, e.ip])]; return reply.header('Content-Type', 'text/csv; charset=utf-8').header('Content-Disposition', 'attachment; filename="activity.csv"').send(`\uFEFF${rows.map((x) => x.map(cell).join(',')).join('\r\n')}`);
  });

  app.get('/api/join/:token', async (r) => { limiter.hit(`join:${r.ip}`, 600, 900); return orgs.look(token(r)); });
  app.post('/api/join/:token', async (r) => { await orgs.join(await user(r), token(r)); return { ok: true }; });
  app.post('/api/join/:token/register', async (r, reply) => { limiter.hit(`join:${r.ip}`, 600, 900); const made = await orgs.register(token(r), o.account.parse(r.body), client(r)); setCookie(reply, made.token); return { user: made.user }; });
}
