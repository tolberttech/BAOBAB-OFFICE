/** Groups of an organisation: who is in them, and what is shared with them. That nothing leaves the organisation is enforced by the database (migration 024). */
import { record, type User } from './accounts.ts';
import type { Db, Queryable, Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';

export interface Group { id: string; name: string; people: string[] }
const MOST = 200;
/** Files a group can open, also inside shared folders. $1 is the group. */
const REACHES = 'SELECT file_id AS id FROM group_shares WHERE group_id = $1 AND file_id IS NOT NULL UNION SELECT f.id FROM group_shares s, LATERAL folder_tree(s.folder_id) t JOIN files f ON f.folder_id = t.id WHERE s.group_id = $1 AND s.folder_id IS NOT NULL';

export class Groups {
  private db: Db;
  constructor(db: Db) { this.db = db; }
  /** Every member may see the groups, to share with them. */
  async list(u: User): Promise<Group[]> { return u.org ? (await this.db.query(`SELECT g.id, g.name, coalesce((SELECT json_agg(p.user_id) FROM group_people p WHERE p.group_id = g.id), '[]') AS people FROM org_groups g WHERE g.org_id = $1 ORDER BY lower(g.name)`, [u.org.id])) as Row[] as Group[] : []; }
  /** With the names of the others in them, for inviting them all. */
  async named(u: User): Promise<{ id: string; name: string; people: { id: string; name: string }[] }[]> { return u.org ? (await this.db.query(`SELECT g.id, g.name, json_agg(json_build_object('id', x.id, 'name', x.name) ORDER BY lower(x.name)) AS people FROM org_groups g JOIN group_people p ON p.group_id = g.id JOIN users x ON x.id = p.user_id AND x.suspended_at IS NULL AND x.id <> $2 WHERE g.org_id = $1 GROUP BY g.id ORDER BY lower(g.name)`, [u.org.id, u.id])) as any[] : []; }
  /** Locks the organisation as other changes to its people do, and asks again who is asking. */
  private async hold(q: Queryable, u: User): Promise<string> { if (!u.org) throw notFound('You are not in an organisation.'); await q.query('SELECT 1 FROM orgs WHERE id = $1 FOR UPDATE', [u.org.id]); const [me] = await q.query('SELECT org_id, org_role FROM users WHERE id = $1', [u.id]); if (me?.org_id !== u.org.id || me!.org_role === 'member') throw forbidden('Only administrators of the organisation can do that.'); return u.org.id; }
  /** Makes a group or changes it. Gives the files whose open connections must be looked at again. */
  async put(u: User, id: string, b: { name: string; people: string[] }): Promise<string[]> {
    return this.db.tx(async (q) => {
      const org = await this.hold(q, u), [was] = await q.query('SELECT org_id, name FROM org_groups WHERE id = $1', [id]), people = [...new Set(b.people)]; if (was && was.org_id !== org) throw notFound('This group does not exist any more.');
      if ((await q.query('SELECT 1 FROM org_groups WHERE org_id = $1 AND lower(name) = lower($2) AND id <> $3', [org, b.name, id])).length) throw new UserError(409, 'same_name', 'There is a group with this name already.'); if (!was && (await q.query('SELECT count(*)::int AS n FROM org_groups WHERE org_id = $1', [org]))[0]!.n >= MOST) throw new UserError(409, 'too_many', 'An organisation can have 200 groups.');
      if ((await q.query('SELECT 1 FROM users WHERE id = ANY($1::uuid[]) AND org_id = $2', [people, org])).length !== people.length) throw new UserError(409, 'not_member', 'Somebody in this list is not in your organisation any more. Load the page again.');
      if (was) await q.query('UPDATE org_groups SET name = $2 WHERE id = $1', [id, b.name]); else await q.query('INSERT INTO org_groups (id, org_id, name) VALUES ($1, $2, $3)', [id, org, b.name]);
      const out = await q.query('DELETE FROM group_people WHERE group_id = $1 AND NOT user_id = ANY($2::uuid[]) RETURNING 1', [id, people]), come = await q.query('INSERT INTO group_people (group_id, user_id) SELECT $1, x FROM unnest($2::uuid[]) x ON CONFLICT DO NOTHING RETURNING 1', [id, people]);
      if (!was || out.length || come.length || was.name !== b.name) await record(q, was ? 'org_group_changed' : 'org_group_made', { user: u.id, detail: { name: b.name, came: come.length, went: out.length } }); return out.length || (was && come.length) ? (await q.query(REACHES, [id])).map((r) => r.id as string) : [];
    });
  }
  async remove(u: User, id: string): Promise<string[]> { return this.db.tx(async (q) => { const org = await this.hold(q, u), files = (await q.query(REACHES, [id])).map((r) => r.id as string), [g] = await q.query('DELETE FROM org_groups WHERE id = $1 AND org_id = $2 RETURNING name', [id, org]); if (!g) return []; await record(q, 'org_group_removed', { user: u.id, detail: { name: g.name } }); return files; }); }

  async members(group: string): Promise<string[]> { return (await this.db.query('SELECT user_id AS id FROM group_people WHERE group_id = $1', [group])).map((r) => r.id as string); }
  /** Whether the caller owns the file or folder is asked before. Gives those for whom it is new. */
  async share(u: User, what: 'file' | 'folder', id: string, title: string, group: string, role: 'viewer' | 'editor'): Promise<string[]> {
    return this.db.tx(async (q) => {
      const [g] = await q.query('SELECT id, name FROM org_groups WHERE id = $1 AND org_id = $2', [group, u.org?.id ?? null]); if (!g) throw notFound('This group does not exist any more.');
      const fresh = (await q.query(what === 'file' ? 'SELECT p.user_id AS id FROM group_people p JOIN files f ON f.id = $2 WHERE p.group_id = $1 AND p.user_id <> f.owner_id AND NOT EXISTS (SELECT 1 FROM shares_of(p.user_id) s WHERE s.file_id = f.id) AND NOT EXISTS (SELECT 1 FROM folders_of(p.user_id) d WHERE d.id = f.folder_id)' : 'SELECT p.user_id AS id FROM group_people p JOIN folders f ON f.id = $2 WHERE p.group_id = $1 AND p.user_id <> f.owner_id AND NOT EXISTS (SELECT 1 FROM folders_of(p.user_id) d WHERE d.id = f.id)', [group, id])).map((r) => r.id as string);
      await q.query(`INSERT INTO group_shares (group_id, ${what}_id, role) VALUES ($1, $2, $3) ON CONFLICT (group_id, ${what}_id) DO UPDATE SET role = $3`, [group, id, role]);
      await record(q, what === 'file' ? 'shared' : 'folder_shared', { user: u.id, ...(what === 'file' ? { file: id } : {}), detail: { with: g.name, role, ...(what === 'folder' ? { name: title } : {}) } }); return fresh;
    });
  }
  async unshare(u: User, what: 'file' | 'folder', id: string, title: string, group: string) { await this.db.tx(async (q) => { const [g] = await q.query(`DELETE FROM group_shares s USING org_groups g WHERE g.id = s.group_id AND s.group_id = $1 AND s.${what}_id = $2 RETURNING g.name`, [group, id]); if (g) await record(q, what === 'file' ? 'unshared' : 'folder_unshared', { user: u.id, ...(what === 'file' ? { file: id } : {}), detail: { with: g.name, ...(what === 'folder' ? { name: title } : {}) } }); }); }
}
