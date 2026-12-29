/** Organisations: who is in one, who runs it, and its rules. The rules about sharing outside are enforced by the database (migration 011). */
import { randomUUID } from 'node:crypto';
import { record, type Accounts, type Client, type User } from './accounts.ts';
import type { Db, Queryable, Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';
import { decrypt, encrypt, hashPassword, hashToken, newRecoveryCode, newToken } from './secrets.ts';

export type OrgRole = 'owner' | 'admin' | 'member';
export interface Rules { /** With whom members may share: everyone also by open addresses, named people with accounts, or only the organisation. */ outside: 'all' | 'people' | 'none'; /** Whether everyone needs two-step sign-in. */ mfa: boolean; /** Days after which things are deleted for ever, or never. */ trash: number | null; messages: number | null; log: number | null }
export const START: Rules = { outside: 'all', mfa: false, trash: null, messages: null, log: null };
export interface Member { id: string; name: string; email: string; role: OrgRole; managed: boolean; suspended: boolean; mfa: boolean; seen: string | null; used: number; files: number; joined: boolean }
const RANK: Record<OrgRole, number> = { member: 0, admin: 1, owner: 2 };
/** What administrators see of what people do: signing in, sharing, deleting and running the organisation. Never what somebody wrote or opened. */
export const LOGGED = ['registered', 'signed_in', 'signed_out', 'login_failed', 'password_changed', 'mfa_on', 'mfa_off', 'password_reset_by_operator', 'mfa_reset_by_operator', 'shared', 'unshared', 'folder_shared', 'folder_unshared', 'link_made', 'link_removed', 'sent_in_chat', 'form_opened', 'form_closed', 'flow_started', 'flow_stopped', 'calendar_address', 'data_exported', 'file_deleted', 'folder_deleted', 'trash_emptied', 'virus_found', 'team_made', 'team_deleted', 'team_people_added', 'team_person_removed'];
/** Everything of members that people outside can still see. $1 is the organisation. */
const OURS = 'SELECT id FROM users WHERE org_id = $1', NOT_OURS = `(SELECT org_id FROM users x WHERE x.id = `;
const OUT = {
  files: `FROM shares s USING_FILES f WHERE f.id = s.file_id AND f.owner_id IN (${OURS}) AND ${NOT_OURS}s.user_id) IS DISTINCT FROM $1`,
  folders: `FROM folder_shares s USING_FOLDERS f WHERE f.id = s.folder_id AND f.owner_id IN (${OURS}) AND ${NOT_OURS}s.user_id) IS DISTINCT FROM $1`,
  calendars: `FROM calendar_people s USING_CALENDARS f WHERE f.id = s.calendar_id AND f.owner_id IN (${OURS}) AND ${NOT_OURS}s.user_id) IS DISTINCT FROM $1`,
}, count = (s: string) => `SELECT count(*)::int AS n ${s.replace(/USING_(\w+)/, (_, x: string) => `, ${x.toLowerCase()}`)}`, end = (s: string) => `DELETE ${s.replace(/USING_(\w+)/, (_, x: string) => `USING ${x.toLowerCase()}`)}`;
const SENT = `message_files f JOIN files x ON x.id = f.file_id JOIN messages m ON m.id = f.message_id WHERE f.role IS NOT NULL AND x.owner_id IN (${OURS}) AND EXISTS (SELECT 1 FROM people_of(m.chat_id) p JOIN users u ON u.id = p.id WHERE u.org_id IS DISTINCT FROM $1)`;

export class Orgs {
  private db: Db; private accounts: Accounts; private key: Buffer;
  constructor(db: Db, accounts: Accounts, key: Buffer) { this.db = db; this.accounts = accounts; this.key = key; }
  private need(u: User, role: OrgRole) { if (!u.org) throw notFound('You are not in an organisation.'); if (RANK[u.org.role] < RANK[role]) throw forbidden(role === 'owner' ? 'Only an owner of the organisation can do that.' : 'Only administrators of the organisation can do that.'); return u.org.id; }
  /** Locks the organisation, so that two changes at once cannot leave it without an owner, and asks again who is asking. */
  private async hold(q: Queryable, u: User, role: OrgRole): Promise<Row> { const org = this.need(u, role), [o] = await q.query('SELECT * FROM orgs WHERE id = $1 FOR UPDATE', [org]), [me] = await q.query('SELECT org_id, org_role FROM users WHERE id = $1', [u.id]); if (!o || me?.org_id !== org || RANK[me!.org_role as OrgRole] < RANK[role]) throw forbidden('Your role in the organisation has changed. Load the page again.'); return o; }
  private async owners(q: Queryable, org: string) { if (!(await q.query(`SELECT 1 FROM users WHERE org_id = $1 AND org_role = 'owner' AND suspended_at IS NULL`, [org])).length) throw new UserError(409, 'last_owner', 'Make somebody else an owner first. An organisation cannot be without one.'); }
  /** Somebody of the organisation over whom the one who asks has a say: administrators over members, owners over everyone. */
  private async below(q: Queryable, u: User, other: string, managed = false): Promise<Row> {
    const [m] = await q.query('SELECT * FROM users WHERE id = $1 AND org_id = $2 FOR UPDATE', [other, u.org!.id]); if (!m) throw notFound('This person is not in your organisation.'); if (u.org!.role !== 'owner' && m.org_role !== 'member') throw forbidden('Only an owner can do that with an administrator.');
    if (managed && !m.managed) throw forbidden('This person joined with an account of their own, so only they can do that.'); return m;
  }

  async create(u: User, name: string) { await this.db.tx(async (q) => { const [me] = await q.query('SELECT org_id FROM users WHERE id = $1 FOR UPDATE', [u.id]); if (me!.org_id) throw new UserError(409, 'in_one', 'You are in an organisation already.'); const id = randomUUID(); await q.query('INSERT INTO orgs (id, name, rules) VALUES ($1, $2, $3::jsonb)', [id, name, JSON.stringify(START)]); await q.query(`UPDATE users SET org_id = $2, org_role = 'owner', managed = false WHERE id = $1`, [u.id, id]); await record(q, 'org_made', { user: u.id, detail: { name } }); }); }
  async view(u: User) {
    const org = this.need(u, 'member'), admin = RANK[u.org!.role] > 0, [o] = await this.db.query('SELECT * FROM orgs WHERE id = $1', [org]);
    const rows = await this.db.query(`SELECT u.id, u.name, u.email, u.org_role, u.managed, u.suspended_at, u.totp_enabled ${admin ? ', (SELECT max(s.seen_at) FROM sessions s WHERE s.user_id = u.id) AS seen, (SELECT count(*)::int FROM files f WHERE f.owner_id = u.id) AS files' : ''} FROM users u WHERE u.org_id = $1 ORDER BY lower(u.name), u.id`, [org]);
    const members = rows.map((r) => ({ id: r.id, name: r.name, email: r.email, role: r.org_role, managed: r.managed, suspended: !!r.suspended_at, ...(admin ? { mfa: r.totp_enabled, seen: r.seen, files: r.files } : {}) }));
    return { id: org, name: o!.name, rules: { ...START, ...o!.rules } as Rules, members, ...(admin ? { invites: await this.invites(org), outside: await this.outside(org) } : {}) };
  }
  private async outside(org: string) {
    const n = async (sql: string) => Number((await this.db.query(sql, [org]))[0]!.n), [files, folders, calendars, links, feeds, sent, chats] = [await n(count(OUT.files)), await n(count(OUT.folders)), await n(count(OUT.calendars)), await n(`SELECT (SELECT count(*) FROM links WHERE created_by IN (${OURS}))::int + (SELECT count(*) FROM call_links WHERE created_by IN (${OURS}) AND expires_at > now())::int AS n`), await n(`SELECT count(*)::int AS n FROM calendars WHERE feed IS NOT NULL AND owner_id IN (${OURS})`), await n(`SELECT count(*)::int AS n FROM ${SENT}`),
      await n(`SELECT (SELECT count(*) FROM teams t WHERE EXISTS (SELECT 1 FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = t.id AND u.org_id = $1) AND EXISTS (SELECT 1 FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = t.id AND u.org_id IS DISTINCT FROM $1))::int + (SELECT count(*) FROM chats c WHERE c.kind <> 'channel' AND EXISTS (SELECT 1 FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = c.id AND u.org_id = $1) AND EXISTS (SELECT 1 FROM chat_members m JOIN users u ON u.id = m.user_id WHERE m.chat_id = c.id AND u.org_id IS DISTINCT FROM $1))::int AS n`)];
    return { people: files + folders + calendars + sent, links: links + feeds, chats };
  }
  /** Ends what was shared before a rule was made, as far as the rule of today forbids it. Gives the files whose open connections must be looked at again. */
  async endOutside(u: User): Promise<string[]> {
    return this.db.tx(async (q) => {
      const o = await this.hold(q, u, 'admin'), rule = (o.rules as Rules).outside, org = [o.id]; if (rule === 'all') throw new UserError(409, 'allowed', 'The rules allow sharing outside. Change the rule first.');
      await q.query(`DELETE FROM links WHERE created_by IN (${OURS})`, org); await q.query(`DELETE FROM call_links WHERE created_by IN (${OURS})`, org); await q.query(`UPDATE calendars SET feed = NULL, feed_hash = NULL WHERE owner_id IN (${OURS})`, org); let files: Row[] = [];
      if (rule === 'none') { files = [...await q.query(`${end(OUT.files)} RETURNING s.file_id AS id`, org), ...await q.query(`SELECT f.id FROM files f WHERE f.folder_id IS NOT NULL AND f.owner_id IN (${OURS})`, org), ...await q.query(`SELECT f.file_id AS id FROM ${SENT}`, org)]; await q.query(end(OUT.folders), org); await q.query(end(OUT.calendars), org); await q.query(`UPDATE message_files SET role = NULL WHERE (message_id, n) IN (SELECT f.message_id, f.n FROM ${SENT})`, org); }
      if (rule === 'none') { await q.query(`UPDATE files SET folder_id = NULL WHERE folder_id IS NOT NULL AND owner_id IN (${OURS}) AND NOT folder_meets(folder_id, owner_id)`, org); await q.query(`UPDATE folders SET parent_id = NULL WHERE parent_id IS NOT NULL AND owner_id IN (${OURS}) AND NOT folder_meets(parent_id, owner_id)`, org); }
      await record(q, 'org_outside_ended', { user: u.id }); return [...new Set(files.map((f) => f.id as string))];
    });
  }
  async change(u: User, b: { name?: string | undefined; rules?: Partial<Rules> | undefined }) {
    await this.db.tx(async (q) => {
      const o = await this.hold(q, u, 'admin'), rules = { ...START, ...o.rules, ...b.rules }; if (b.rules?.mfa && !o.rules.mfa && !u.mfa) throw new UserError(409, 'mfa_first', 'Turn on two-step sign-in for yourself first, in your settings.');
      await q.query('UPDATE orgs SET name = $2, rules = $3::jsonb WHERE id = $1', [o.id, b.name ?? o.name, JSON.stringify(rules)]); if (b.name && b.name !== o.name) await record(q, 'org_renamed', { user: u.id, detail: { name: b.name } }); const news = Object.fromEntries(Object.entries(b.rules ?? {}).filter(([k, v]) => v !== (o.rules as any)[k])); if (Object.keys(news).length) await record(q, 'org_rules', { user: u.id, detail: news });
    });
  }

  // ---- Coming in ---------------------------------------------------------------------------------------------------------------

  private async invites(org: string) { return (await this.db.query('SELECT i.*, u.name AS by FROM org_invites i LEFT JOIN users u ON u.id = i.created_by WHERE i.org_id = $1 AND i.expires_at > now() AND i.uses_left > 0 ORDER BY i.created_at DESC', [org])).map((i) => ({ id: i.id, token: decrypt(this.key, i.token, `invite:${i.id}`).toString(), role: i.role, left: i.uses_left, used: i.used, expires: i.expires_at, by: i.by })); }
  async invite(u: User, b: { role: 'admin' | 'member'; uses: number; days: number }) { await this.db.tx(async (q) => { const o = await this.hold(q, u, b.role === 'admin' ? 'owner' : 'admin'), id = randomUUID(), token = newToken(); await q.query(`INSERT INTO org_invites (id, org_id, token_hash, token, role, uses_left, expires_at, created_by) VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(days => $7::int), $8)`, [id, o.id, hashToken(token), encrypt(this.key, Buffer.from(token), `invite:${id}`), b.role, b.uses, b.days, u.id]); await record(q, 'org_invited', { user: u.id, detail: { role: b.role, uses: b.uses } }); }); }
  async uninvite(u: User, id: string) { await this.db.query('DELETE FROM org_invites WHERE id = $1 AND org_id = $2', [id, this.need(u, 'admin')]); }
  private async door(q: Queryable, token: string, lock = false): Promise<Row> { const [i] = await q.query(`SELECT i.*, o.name FROM org_invites i JOIN orgs o ON o.id = i.org_id WHERE i.token_hash = $1 AND i.expires_at > now() AND i.uses_left > 0${lock ? ' FOR UPDATE OF i' : ''}`, [hashToken(token)]); if (!i) throw notFound('This invitation is not valid any more. Ask for a new one.'); return i; }
  async look(token: string) { const i = await this.door(this.db, token); return { name: i.name as string, role: i.role as OrgRole }; }
  private async enter(q: Queryable, i: Row, user: string, managed: boolean) { await q.query('UPDATE org_invites SET uses_left = uses_left - 1, used = used + 1 WHERE id = $1', [i.id]); await q.query('UPDATE users SET org_id = $2, org_role = $3, managed = $4 WHERE id = $1', [user, i.org_id, i.role, managed]); await record(q, 'org_joined', { user, detail: { managed } }); }
  /** Somebody who has an account already. It stays theirs. */
  async join(u: User, token: string) { await this.db.tx(async (q) => { const [me] = await q.query('SELECT org_id FROM users WHERE id = $1 FOR UPDATE', [u.id]); if (me!.org_id) throw new UserError(409, 'in_one', 'You are in an organisation already. Leave it first, in your settings.'); await this.enter(q, await this.door(q, token, true), u.id, false); }); }
  /** A new account that belongs to the organisation. Works also when registration is closed for others. */
  async register(token: string, b: { email: string; name: string; password: string }, client: Client) { const i = await this.look(token); void i; return this.accounts.register(b, client, async (q, user) => this.enter(q, await this.door(q, token, true), user, true)); }

  // ---- The people --------------------------------------------------------------------------------------------------------------

  async setMember(u: User, other: string, b: { role?: OrgRole | undefined; suspended?: boolean | undefined }) {
    await this.db.tx(async (q) => {
      const o = await this.hold(q, u, b.role !== undefined ? 'owner' : 'admin'), m = await this.below(q, u, other, b.suspended !== undefined); if (other === u.id && b.suspended) throw new UserError(400, 'self', 'You cannot lock yourself out.');
      if (b.role && b.role !== m.org_role) { await q.query('UPDATE users SET org_role = $2 WHERE id = $1', [other, b.role]); await record(q, 'org_role', { user: u.id, detail: { with: m.name, role: b.role } }); }
      if (b.suspended !== undefined && b.suspended !== !!m.suspended_at) { await q.query('UPDATE users SET suspended_at = CASE WHEN $2 THEN now() END WHERE id = $1', [other, b.suspended]); if (b.suspended) await q.query('DELETE FROM sessions WHERE user_id = $1', [other]); await record(q, b.suspended ? 'org_suspended' : 'org_restored', { user: u.id, detail: { with: m.name } }); }
      await this.owners(q, o.id);
    });
  }
  /** Lets somebody in again who is locked out. The person must choose a password of their own at once, and sees in their activity that this happened. */
  async reset(u: User, other: string, what: 'password' | 'mfa'): Promise<string | null> {
    if (other === u.id) throw new UserError(400, 'self', 'Do this for yourself in your settings.'); const password = what === 'password' ? newRecoveryCode() : null, hash = password && await hashPassword(password);
    await this.db.tx(async (q) => {
      await this.hold(q, u, 'admin'); const m = await this.below(q, u, other, true);
      if (hash) { await q.query('UPDATE users SET password_hash = $2, must_change = true WHERE id = $1', [other, hash]); await q.query('DELETE FROM sessions WHERE user_id = $1', [other]); } else { await q.query('UPDATE users SET totp_enabled = false, totp_secret = NULL, totp_last_step = 0 WHERE id = $1', [other]); await q.query('DELETE FROM recovery_codes WHERE user_id = $1', [other]); }
      await record(q, what === 'password' ? 'org_password_reset' : 'org_mfa_reset', { user: u.id, detail: { with: m.name } }); await record(q, what === 'password' ? 'password_reset_by_admin' : 'mfa_reset_by_admin', { user: other, detail: { with: u.name } });
    }); return password;
  }
  /** Takes somebody out. An own account goes on without the organisation. One of the organisation is deleted; its files go to somebody who stays. */
  async remove(u: User, other: string, heir: string | null): Promise<{ deleted: boolean; files: string[] }> {
    return this.db.tx(async (q) => {
      const o = await this.hold(q, u, 'admin'), m = await this.below(q, u, other); if (other === u.id) throw new UserError(400, 'self', 'Leave the organisation in your settings.'); if (!m.managed) { await q.query(`UPDATE users SET org_id = NULL, org_role = 'member' WHERE id = $1`, [other]); await record(q, 'org_removed', { user: u.id, detail: { with: m.name } }); await this.owners(q, o.id); return { deleted: false, files: [] }; }
      let files: string[] = (await q.query('SELECT id FROM files WHERE owner_id = $1', [other])).map((f) => f.id); if (heir) {
        const [h] = await q.query('SELECT id, name FROM users WHERE id = $1 AND org_id = $2', [heir, o.id]); if (!h || heir === other) throw new UserError(400, 'heir', 'Choose somebody of the organisation who stays.');
        const folders = (await q.query('SELECT 1 FROM folders WHERE owner_id = $1 LIMIT 1', [other])).length; if (files.length || folders) {
          const box = randomUUID(); await q.query('INSERT INTO folders (id, owner_id, name) VALUES ($1, $2, $3)', [box, heir, `Files of ${m.name}`.slice(0, 200)]); await q.query('UPDATE folders SET parent_id = $1 WHERE owner_id = $2 AND parent_id IS NULL', [box, other]); await q.query('UPDATE files SET folder_id = $1 WHERE owner_id = $2 AND folder_id IS NULL', [box, other]);
          await q.query('UPDATE folders SET owner_id = $2 WHERE owner_id = $1', [other, heir]); await q.query('UPDATE files SET owner_id = $2 WHERE owner_id = $1', [other, heir]); await q.query('UPDATE links SET created_by = $2 WHERE created_by = $1', [other, heir]);
          await q.query('DELETE FROM shares s USING files f WHERE f.id = s.file_id AND s.user_id = f.owner_id AND f.owner_id = $1', [heir]); await q.query('DELETE FROM folder_shares s USING folders f WHERE f.id = s.folder_id AND s.user_id = f.owner_id AND f.owner_id = $1', [heir]);
        }
      }
      await q.query('UPDATE audit SET user_id = NULL WHERE user_id = $1 AND org_id = $2', [other, o.id]); await record(q, 'org_deleted', { user: u.id, detail: { with: m.name, files: files.length } }); await q.query('DELETE FROM users WHERE id = $1', [other]); await this.owners(q, o.id); return { deleted: true, files };
    });
  }
  /** Leaving with an account of one's own. The last one closes the organisation. */
  async leave(u: User) { await this.db.tx(async (q) => { const o = await this.hold(q, u, 'member'); if (u.org!.managed) throw forbidden('This account belongs to the organisation. Ask an administrator.'); await record(q, 'org_left', { user: u.id }); if ((await q.query('SELECT 1 FROM users WHERE org_id = $1 LIMIT 2', [o.id])).length === 1) { await q.query(`UPDATE users SET org_role = 'member' WHERE id = $1`, [u.id]); await q.query('DELETE FROM orgs WHERE id = $1', [o.id]); return; } await q.query(`UPDATE users SET org_id = NULL, org_role = 'member' WHERE id = $1`, [u.id]); await this.owners(q, o.id); }); }
  /** Before somebody deletes their own account. */
  async mayGo(u: User) { if (!u.org) return; if (u.org.managed) throw forbidden('This account belongs to your organisation. Ask an administrator to delete it.'); await this.leave(u); }

  // ---- What happened -----------------------------------------------------------------------------------------------------------

  async log(u: User, o: { before?: number | undefined; who?: string | undefined; most: number }) {
    const org = this.need(u, 'admin'), rows = await this.db.query(`SELECT a.id::float8 AS id, a.at, a.action, a.detail, a.ip, coalesce(x.name, a.actor) AS who, CASE WHEN a.action <> 'file_deleted' THEN f.title END AS title FROM audit a LEFT JOIN users x ON x.id = a.user_id LEFT JOIN files f ON f.id = a.file_id WHERE a.org_id = $1 AND (a.action = ANY($2::text[]) OR a.action LIKE 'org\\_%') AND ($3::float8 IS NULL OR a.id < $3::float8) AND ($4::uuid IS NULL OR a.user_id = $4::uuid) ORDER BY a.id DESC LIMIT $5`, [org, LOGGED, o.before ?? null, o.who ?? null, o.most + 1]);
    return { more: rows.length > o.most, entries: rows.slice(0, o.most).map((r) => ({ id: r.id, at: r.at, action: r.action, who: r.who, title: r.title ?? r.detail.title ?? r.detail.name ?? null, with: r.detail.with ?? null, role: r.detail.role ?? null, ip: r.ip })) };
  }

  /** Deletes for ever what the rules no longer keep. Gives the files that are gone and the chats that changed. */
  async sweep(): Promise<{ files: string[]; chats: string[] }> {
    const files: string[] = [], chats: string[] = [], old = (n: string) => `now() - make_interval(days => ${n}::int)`;
    for (const o of await this.db.query("SELECT id, rules FROM orgs WHERE rules->>'trash' IS NOT NULL OR rules->>'messages' IS NOT NULL OR rules->>'log' IS NOT NULL")) await this.db.tx(async (q) => {
      const r = o.rules as Rules; if (r.log) await q.query(`DELETE FROM audit WHERE org_id = $1 AND at < ${old('$2')}`, [o.id, r.log]);
      if (r.trash) { files.push(...(await q.query(`DELETE FROM files WHERE owner_id IN (SELECT id FROM users WHERE org_id = $1) AND trashed_at < ${old('$2')} RETURNING id`, [o.id, r.trash])).map((f) => f.id)); await q.query(`DELETE FROM folders d WHERE d.owner_id IN (SELECT id FROM users WHERE org_id = $1) AND d.trashed_at < ${old('$2')} AND NOT EXISTS (SELECT 1 FROM files f WHERE f.folder_id IN (SELECT id FROM folder_tree(d.id)))`, [o.id, r.trash]); }
      if (r.messages) {
        // Only where everybody is of the organisation: what others wrote is not its own.
        const gone = await q.query(`SELECT m.id, m.chat_id FROM messages m WHERE m.created_at < ${old('$2')} AND m.deleted_at IS NULL AND m.event IS NULL AND m.chat_id IN (SELECT c.id FROM chats c WHERE EXISTS (SELECT 1 FROM people_of(c.id)) AND NOT EXISTS (SELECT 1 FROM people_of(c.id) p JOIN users u ON u.id = p.id WHERE u.org_id IS DISTINCT FROM $1)) LIMIT 5000`, [o.id, r.messages]); if (!gone.length) return; const ids = [gone.map((m) => m.id)]; await q.query('SELECT pg_advisory_xact_lock(724005)');
        for (const t of ['message_files', 'reactions', 'votes']) await q.query(`DELETE FROM ${t} WHERE message_id = ANY($1::uuid[])`, ids); await q.query(`UPDATE messages SET body = '', poll = NULL, pinned_at = NULL, mentions = '{}', everyone = false, deleted_at = now(), rev = nextval('message_rev') WHERE id = ANY($1::uuid[])`, ids); chats.push(...new Set(gone.map((m) => m.chat_id as string)));
      }
    }); return { files, chats };
  }
}
