/** Folders, files of any kind in parts, and links for people without an account. */
import { scan } from './scan.ts';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { record } from './accounts.ts';
import type { Db, Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';
import { clean, THROUGH, type FileInfo, type Files, type Role } from './files.ts';
import { checkPassword, decrypt, encrypt, hashPassword, hashToken, newToken } from './secrets.ts';

export interface Folder { id: string; name: string; parent: string | null; role: Role; owner: string; shared: boolean; linked: boolean; createdAt: string; updatedAt: string; trashedAt: string | null }
export interface Step { id: string; name: string }
export interface Content { id: string; file: string; name: string; size: number; partSize: number }
export interface LinkInfo { token: string; password: boolean; expires: string | null; opened: number }
type Target = { file: string } | { folder: string };

export const PART = 4 * 1024 * 1024;
const VERSIONS_KEPT = 10, DEPTH = 50;

const COLUMNS = `f.id, f.name, f.parent_id, f.owner_id, f.created_at, f.updated_at, f.trashed_at, o.name AS owner, d.role AS role,
  EXISTS (SELECT 1 FROM folder_path(f.id) p WHERE EXISTS (SELECT 1 FROM folder_shares x WHERE x.folder_id = p.id) OR EXISTS (SELECT 1 FROM group_shares x WHERE x.folder_id = p.id)) AS shared, EXISTS (SELECT 1 FROM links l WHERE l.folder_id = f.id AND (l.expires_at IS NULL OR l.expires_at > now())) AS linked`;
const FROM = 'FROM folders f JOIN users o ON o.id = f.owner_id LEFT JOIN folders_of($1) d ON d.id = f.id';
const info = (r: Row, me: string): Folder => ({ id: r.id, name: r.name, parent: r.parent_id, role: r.owner_id === me ? 'owner' : r.role, owner: r.owner, shared: r.shared, linked: r.linked, createdAt: r.created_at, updatedAt: r.updated_at, trashedAt: r.trashed_at });

export class Drive {
  private db: Db; private files: Files; private key: Buffer; private scanner: string | null;
  constructor(db: Db, files: Files, key: Buffer, scanner: string | null = null) { this.scanner = scanner; this.db = db; this.files = files; this.key = key; }

  // ---- Folders -----------------------------------------------------------------------------------------------------

  async folder(user: string, folder: string, need: Role): Promise<Folder> {
    const [r] = await this.db.query(`SELECT ${COLUMNS} ${FROM} WHERE f.id = $2 AND (f.owner_id = $1 OR (d.role IS NOT NULL AND f.trashed_at IS NULL))`, [user, folder]);
    if (!r) throw notFound('This folder does not exist, or you do not have access to it.');
    const found = info(r, user);
    if (need === 'owner' && found.role !== 'owner') throw forbidden('Only the owner of this folder can do that.');
    if (need === 'editor' && found.role === 'viewer') throw forbidden('You can open this folder, but not change it.');
    if (need === 'editor' && found.trashedAt) throw forbidden('This folder is in the trash. Restore it to make changes.');
    return found;
  }
  /** The way to a folder from the top, as far as this person may see it. */
  async path(user: string, folder: string): Promise<Step[]> {
    return (await this.db.query(`SELECT p.id, p.name FROM folder_path($2) p JOIN folders f ON f.id = p.id LEFT JOIN folders_of($1) d ON d.id = p.id WHERE f.owner_id = $1 OR d.role IS NOT NULL ORDER BY p.up DESC`, [user, folder])).map((r) => ({ id: r.id, name: r.name }));
  }
  /** `in` is a folder, or null for the top. */
  async list(user: string, view: 'mine' | 'shared' | 'trash' | 'all', parent: string | null = null): Promise<Folder[]> {
    const where = { mine: parent ? 'f.parent_id = $2 AND (f.owner_id = $1 OR d.role IS NOT NULL) AND f.trashed_at IS NULL' : 'f.parent_id IS NULL AND f.owner_id = $1 AND f.trashed_at IS NULL AND $2::uuid IS NULL',
      shared: '$2::uuid IS NULL AND f.trashed_at IS NULL AND (EXISTS (SELECT 1 FROM folder_shares s WHERE s.folder_id = f.id AND s.user_id = $1) OR (f.owner_id <> $1 AND EXISTS (SELECT 1 FROM group_shares s JOIN group_people p ON p.group_id = s.group_id WHERE s.folder_id = f.id AND p.user_id = $1)))', trash: '$2::uuid IS NULL AND f.owner_id = $1 AND f.trashed_at IS NOT NULL AND f.trashed_with IS NULL',
      all: '$2::uuid IS NULL AND (f.owner_id = $1 OR d.role IS NOT NULL) AND f.trashed_at IS NULL' }[view];
    return (await this.db.query(`SELECT ${COLUMNS} ${FROM} WHERE ${where} ORDER BY lower(f.name), f.id LIMIT 5000`, [user, parent])).map((r) => info(r, user));
  }
  async createFolder(user: string, id: string, name: string, parent: string | null): Promise<Folder> {
    const above = parent ? await this.folder(user, parent, 'editor') : null;
    await this.db.tx(async (q) => {
      if (above && (await q.query('SELECT 1 FROM folder_path($1)', [parent])).length >= DEPTH) throw new UserError(400, 'too_deep', 'Folders cannot be nested deeper than this.');
      const [made] = await q.query('INSERT INTO folders (id, owner_id, parent_id, name) VALUES ($1, coalesce((SELECT owner_id FROM folders WHERE id = $3), $2), $3, $4) ON CONFLICT (id) DO NOTHING RETURNING id', [id, user, parent, clean(name)]);
      if (made) await record(q, 'folder_created', { user, detail: { name, folder: id } });
    });
    return this.folder(user, id, 'viewer');
  }
  async renameFolder(user: string, folder: string, name: string) { await this.folder(user, folder, 'editor'); await this.db.query('UPDATE folders SET name = $2, updated_at = now() WHERE id = $1', [folder, clean(name)]); }

  /** Puts a folder in another one, or at the top when `into` is null. */
  async moveFolder(user: string, folder: string, into: string | null) {
    const from = await this.folder(user, folder, 'editor'), to = into ? await this.folder(user, into, 'editor') : null;
    if (!to && from.role !== 'owner') throw forbidden('Only the owner of this folder can take it out of the folders it is in.');
    await this.db.tx(async (q) => {
      // Two moves at the same time could otherwise put two folders inside each other.
      const rows = await q.query('SELECT id, owner_id FROM folders WHERE id IN ($1, $2) ORDER BY id FOR UPDATE', [folder, into]), owner = (x: string | null) => rows.find((r) => r.id === x)?.owner_id;
      await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [owner(folder)]);
      if (into && owner(into) !== owner(folder)) throw new UserError(400, 'other_owner', 'This folder belongs to someone else. Make a new folder there and move the files into it.');
      if (into && (await q.query('SELECT 1 FROM folder_tree($1) t WHERE t.id = $2', [folder, into])).length) throw new UserError(400, 'inside_itself', 'A folder cannot be moved into itself.');
      if (into && (await q.query('SELECT 1 FROM folder_path($1)', [into])).length >= DEPTH) throw new UserError(400, 'too_deep', 'Folders cannot be nested deeper than this.');
      await q.query('UPDATE folders SET parent_id = $2, updated_at = now() WHERE id = $1', [folder, into]);
    });
  }
  /** Moves a file. In a folder of someone else it becomes theirs, like everything there; the person keeps the access that the folder gives. */
  async moveFile(user: string, file: string, into: string | null) {
    const f = await this.files.access(user, file, 'editor'), to = into ? await this.folder(user, into, 'editor') : null;
    if (!to && f.role !== 'owner') throw forbidden('Only the owner of this file can take it out of the folder.');
    await this.db.tx(async (q) => {
      const [a] = await q.query('SELECT owner_id FROM files WHERE id = $1 FOR UPDATE', [file]), [b] = into ? await q.query('SELECT owner_id FROM folders WHERE id = $1', [into]) : [undefined];
      if (b && b.owner_id !== a!.owner_id) {
        if (f.role !== 'owner') throw new UserError(400, 'other_owner', 'Only the owner of this file can move it to a folder of someone else. You can make a copy instead.');
        await this.files.room(q, b.owner_id, await this.files.sizeOf(q, file));
        await q.query('DELETE FROM shares WHERE file_id = $1 AND user_id = $2', [file, b.owner_id]); await q.query('UPDATE files SET owner_id = $2 WHERE id = $1', [file, b.owner_id]);
      }
      await q.query('UPDATE files SET folder_id = $2 WHERE id = $1', [file, into]);
      await record(q, 'file_moved', { user, file, detail: { to: to?.name ?? null } });
    });
  }
  /** Everything inside goes along, and comes back with it. What was already in the trash stays there on its own. Gives the files that were touched. */
  async trashFolder(user: string, folder: string, trashed: boolean): Promise<string[]> {
    const f = await this.folder(user, folder, 'owner');
    return this.db.tx(async (q) => {
      if (trashed) {
        await q.query('UPDATE folders SET trashed_at = now(), trashed_with = CASE WHEN id <> $1 THEN $1::uuid END WHERE id IN (SELECT id FROM folder_tree($1)) AND trashed_at IS NULL', [folder]);
        const files = await q.query('UPDATE files SET trashed_at = now(), trashed_with = $1 WHERE folder_id IN (SELECT id FROM folder_tree($1)) AND trashed_at IS NULL RETURNING id', [folder]);
        await record(q, 'folder_trashed', { user, detail: { name: f.name } }); return files.map((r) => r.id);
      }
      const files = await q.query('UPDATE files SET trashed_at = NULL, trashed_with = NULL WHERE trashed_with = $1 RETURNING id', [folder]);
      // When the folder above is still in the trash, or gone, it comes back at the top.
      await q.query('UPDATE folders SET trashed_at = NULL, trashed_with = NULL, parent_id = CASE WHEN id = $1 AND EXISTS (SELECT 1 FROM folders p WHERE p.id = folders.parent_id AND p.trashed_at IS NOT NULL) THEN NULL ELSE parent_id END WHERE id = $1 OR trashed_with = $1', [folder]);
      await record(q, 'folder_restored', { user, detail: { name: f.name } }); return files.map((r) => r.id);
    });
  }
  async removeFolder(user: string, folder: string): Promise<string[]> {
    const f = await this.folder(user, folder, 'owner'); if (!f.trashedAt) throw new UserError(409, 'not_in_trash', 'Move the folder to the trash first.');
    return this.db.tx(async (q) => { const files = await q.query('SELECT id FROM files WHERE folder_id IN (SELECT id FROM folder_tree($1))', [folder]); await q.query('DELETE FROM folders WHERE id = $1', [folder]); await record(q, 'folder_deleted', { user, detail: { name: f.name, files: files.length } }); return files.map((r) => r.id); });
  }
  /** Deletes everything in the trash. */
  async emptyTrash(user: string): Promise<string[]> {
    return this.db.tx(async (q) => {
      const files = await q.query('DELETE FROM files WHERE owner_id = $1 AND trashed_at IS NOT NULL RETURNING id', [user]);
      await q.query('DELETE FROM folders WHERE owner_id = $1 AND trashed_at IS NOT NULL', [user]);
      await record(q, 'trash_emptied', { user, detail: { files: files.length } }); return files.map((r) => r.id);
    });
  }

  async folderPeople(user: string, folder: string) {
    await this.folder(user, folder, 'viewer');
    return (await this.db.query(`SELECT u.id, u.name, u.email, 'owner' AS role, 0 AS n, f.created_at, NULL AS via, NULL::int AS many FROM folders f JOIN users u ON u.id = f.owner_id WHERE f.id = $1
      UNION ALL SELECT u.id, u.name, u.email, s.role, 1, s.created_at, CASE WHEN p.up > 0 THEN p.name END, NULL FROM folder_path($1) p JOIN folder_shares s ON s.folder_id = p.id JOIN users u ON u.id = s.user_id
      UNION ALL SELECT g.id, g.name, '', s.role, 1, s.created_at, CASE WHEN p.up > 0 THEN p.name END, (SELECT count(*)::int FROM group_people m WHERE m.group_id = g.id) FROM folder_path($1) p JOIN group_shares s ON s.folder_id = p.id JOIN org_groups g ON g.id = s.group_id ORDER BY n, created_at`, [folder])).map(({ id, name, email, role, via, many }) => ({ id, name, email, role: role as Role, via: via as string | null, ...(many !== null ? { group: many as number } : {}) }));
  }
  async shareFolder(user: string, folder: string, email: string, role: 'viewer' | 'editor'): Promise<string> {
    const f = await this.folder(user, folder, 'owner'), [other] = await this.db.query('SELECT id, name FROM users WHERE email = $1', [email.toLowerCase()]);
    if (!other) throw new UserError(404, 'no_account', 'Nobody has a Baobab account with that email yet. Ask them to register first, or share with a link.');
    if (other.id === user) throw new UserError(400, 'self', 'This folder is already yours.');
    await this.db.tx(async (q) => { await q.query('INSERT INTO folder_shares (folder_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (folder_id, user_id) DO UPDATE SET role = $3', [folder, other.id, role]); await record(q, 'folder_shared', { user, detail: { name: f.name, with: other.name, role } }); });
    return other.id;
  }
  async unshareFolder(user: string, folder: string, other: string) {
    const f = await this.folder(user, folder, other === user ? 'viewer' : 'owner');
    await this.db.tx(async (q) => { await q.query('DELETE FROM folder_shares WHERE folder_id = $1 AND user_id = $2', [folder, other]); if (other === user && (await q.query('SELECT 1 FROM group_people p JOIN group_shares s ON s.group_id = p.group_id WHERE p.user_id = $2 AND s.folder_id = $1', [folder, other])).length) throw new UserError(409, 'through_group', THROUGH); await record(q, 'folder_unshared', { user, detail: { name: f.name, user: other } }); });
  }
  async filesIn(folder: string): Promise<string[]> { return (await this.db.query('SELECT id FROM files WHERE folder_id IN (SELECT id FROM folder_tree($1))', [folder])).map((r) => r.id); }

  // ---- Files of any kind --------------------------------------------------------------------------------------------

  /** Starts an upload, or says how far an earlier try came. The space is set aside at once. */
  async begin(user: string, file: string, id: string, name: string, size: number): Promise<{ part: number; have: number[]; complete: boolean }> {
    const f = await this.files.access(user, file, 'editor'); if (f.kind !== 'file') throw new UserError(400, 'wrong_kind', 'This file is edited in Baobab and cannot be replaced by an upload.');
    return this.db.tx(async (q) => {
      const [was] = await q.query('SELECT file_id, size, part_size, complete FROM contents WHERE id = $1', [id]);
      if (was) { if (was.file_id !== file || Number(was.size) !== size) throw new UserError(409, 'id_taken', 'This upload could not be continued. Start it again.'); return { part: was.part_size, complete: was.complete, have: (await q.query('SELECT n FROM parts WHERE content_id = $1 ORDER BY n', [id])).map((r) => r.n) }; }
      const [o] = await q.query('SELECT owner_id FROM files WHERE id = $1 FOR UPDATE', [file]);
      // Uploads nobody came back for do not keep their space.
      await q.query(`DELETE FROM contents WHERE NOT complete AND created_at < now() - interval '7 days' AND file_id IN (SELECT id FROM files WHERE owner_id = $1)`, [o!.owner_id]);
      await this.files.room(q, o!.owner_id, size);
      await q.query('INSERT INTO contents (id, file_id, name, size, part_size, created_by) VALUES ($1, $2, $3, $4, $5, $6)', [id, file, clean(name), size, PART, user]);
      return { part: PART, have: [], complete: false };
    });
  }
  async putPart(user: string, file: string, id: string, n: number, data: Buffer) {
    await this.files.access(user, file, 'editor');
    const [c] = await this.db.query('SELECT size, part_size, complete FROM contents WHERE id = $1 AND file_id = $2', [id, file]); if (!c) throw notFound('This upload is not known. Start it again.'); if (c.complete) return;
    if (data.length !== Math.min(c.part_size, Number(c.size) - n * c.part_size)) throw new UserError(400, 'wrong_size', 'A part of this file was damaged on the way. Try again.');
    await this.db.query('INSERT INTO parts (content_id, n, data) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, n, data]);
  }
  /** For a file that is only passed through. */
  async check(data: Buffer) {
    if (!this.scanner) return; let found: string | null; try { found = await scan(this.scanner, (async function* () { yield data; })()); } catch { throw new UserError(503, 'scanner_away', 'Files cannot be checked for viruses right now. Try again later.'); }
    if (found) throw new UserError(422, 'virus', `This file was refused, because it contains a virus (${found}).`);
  }
  async finish(user: string, file: string, id: string) {
    await this.files.access(user, file, 'editor');
    if (this.scanner) {
      const [c] = await this.db.query('SELECT c.id, c.file_id, c.name, c.size::float8 AS size, c.part_size, c.complete, (SELECT count(*) FROM parts WHERE content_id = c.id)::int AS n FROM contents c WHERE id = $1 AND file_id = $2', [id, file]);
      if (c && !c.complete && c.n === Math.ceil(c.size / c.part_size)) {
        let found: string | null; try { found = await scan(this.scanner, this.bytes({ id: c.id, file: c.file_id, name: c.name, size: c.size, partSize: c.part_size })); } catch { throw new UserError(503, 'scanner_away', 'Files cannot be checked for viruses right now. It is tried again by itself.'); }
        if (found) { await this.db.query('DELETE FROM contents WHERE id = $1', [id]); await record(this.db, 'virus_found', { user, file, detail: { name: c.name, virus: found } }); throw new UserError(422, 'virus', `This file was refused, because it contains a virus (${found}).`); }
      }
    }
    await this.db.tx(async (q) => {
      const [c] = await q.query('SELECT name, size, part_size, complete, (SELECT count(*) FROM parts WHERE content_id = c.id)::int AS n FROM contents c WHERE id = $1 AND file_id = $2 FOR UPDATE', [id, file]);
      if (!c) throw notFound('This upload is not known. Start it again.'); if (c.complete) return;
      if (c.n !== Math.ceil(Number(c.size) / c.part_size)) throw new UserError(409, 'not_complete', 'Some parts of this file have not arrived yet.');
      await q.query('UPDATE contents SET complete = true, created_at = now() WHERE id = $1', [id]);
      await q.query('UPDATE files SET content_id = $2, updated_at = now(), updated_by = $3 WHERE id = $1', [file, id, user]);
      await q.query(`DELETE FROM contents WHERE id IN (SELECT id FROM contents WHERE file_id = $1 AND complete ORDER BY created_at DESC OFFSET ${VERSIONS_KEPT})`, [file]);
      await record(q, 'file_uploaded', { user, file, detail: { name: c.name } });
    });
  }
  async uploads(user: string, file: string) { await this.files.access(user, file, 'viewer'); return (await this.db.query('SELECT c.id, c.name, c.size::float8 AS size, c.created_at, u.name AS by, c.id = f.content_id AS now FROM contents c JOIN files f ON f.id = c.file_id LEFT JOIN users u ON u.id = c.created_by WHERE c.file_id = $1 AND c.complete ORDER BY c.created_at DESC', [file])).map((r) => ({ id: r.id, name: r.name, size: r.size, at: r.created_at, by: r.by, now: r.now })); }
  async useUpload(user: string, file: string, id: string) {
    await this.files.access(user, file, 'editor');
    const [r] = await this.db.query('UPDATE files SET content_id = $2, updated_at = now(), updated_by = $3 WHERE id = $1 AND EXISTS (SELECT 1 FROM contents WHERE id = $2 AND file_id = $1 AND complete) RETURNING id', [file, id, user]); if (!r) throw notFound();
  }
  /** What a file holds now, or one of its earlier uploads. */
  async content(file: string, id?: string): Promise<Content | null> {
    const [r] = await this.db.query('SELECT c.id, c.name, c.size::float8 AS size, c.part_size FROM contents c JOIN files f ON f.id = c.file_id WHERE c.file_id = $1 AND c.complete AND c.id = coalesce($2::uuid, f.content_id)', [file, id ?? null]);
    return r ? { id: r.id, file, name: r.name, size: r.size, partSize: r.part_size } : null;
  }
  /** The bytes from `from` up to and including `to`, one part in memory at a time. */
  async *bytes(c: Content, from = 0, to = c.size - 1): AsyncGenerator<Buffer> {
    for (let n = Math.floor(from / c.partSize); n * c.partSize <= to; n++) {
      const [r] = await this.db.query('SELECT data FROM parts WHERE content_id = $1 AND n = $2', [c.id, n]); if (!r) throw notFound();
      yield (r.data as Buffer).subarray(Math.max(0, from - n * c.partSize), Math.min(c.partSize, to - n * c.partSize + 1));
    }
  }

  // ---- Links ---------------------------------------------------------------------------------------------------------

  private async owned(user: string, x: Target) { if ('file' in x) await this.files.access(user, x.file, 'owner'); else await this.folder(user, x.folder, 'owner'); }
  private at = (x: Target): [string, string] => ('file' in x ? ['file_id', x.file] : ['folder_id', x.folder]);
  async link(user: string, x: Target): Promise<LinkInfo | null> {
    await this.owned(user, x); const [column, id] = this.at(x), [r] = await this.db.query(`SELECT id, token, password_hash, expires_at, opened::float8 AS opened FROM links WHERE ${column} = $1`, [id]);
    return r ? { token: decrypt(this.key, r.token, `link:${r.id}`).toString(), password: !!r.password_hash, expires: r.expires_at, opened: r.opened } : null;
  }
  /** Makes the link, or changes its password or last day. Without a value they stay as they are; null takes them away. */
  async setLink(user: string, x: Target, more: { password?: string | null; expires?: string | null }): Promise<LinkInfo> {
    await this.owned(user, x); const [column, id] = this.at(x), hash = more.password ? await hashPassword(more.password) : null;
    await this.db.tx(async (q) => {
      const token = newToken(), link = randomUUID(), [made] = await q.query(`INSERT INTO links (id, ${column}, token_hash, token, created_by) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (${column}) DO NOTHING RETURNING id`, [link, id, hashToken(token), encrypt(this.key, Buffer.from(token), `link:${link}`), user]);
      if (more.password !== undefined) await q.query(`UPDATE links SET password_hash = $2 WHERE ${column} = $1`, [id, hash]); if (more.expires !== undefined) await q.query(`UPDATE links SET expires_at = $2 WHERE ${column} = $1`, [id, more.expires]);
      if (made) await record(q, 'link_made', { user, ...('file' in x ? { file: x.file } : { detail: { folder: x.folder } }) });
    });
    return (await this.link(user, x))!;
  }
  async unlink(user: string, x: Target) { await this.owned(user, x); const [column, id] = this.at(x); await this.db.query(`DELETE FROM links WHERE ${column} = $1`, [id]); await record(this.db, 'link_removed', { user, ...('file' in x ? { file: x.file } : { detail: { folder: x.folder } }) }); }

  /** Someone with the password gets this in return and shows it with each request, so that the slow check of the password happens once. */
  private pass(link: Row) { return createHmac('sha256', this.key).update(`pass:${link.id}:${link.password_hash}`).digest('base64url'); }
  private async byToken(token: string): Promise<Row> {
    const [r] = await this.db.query(`SELECT l.*, u.name AS owner FROM links l JOIN users u ON u.id = l.created_by LEFT JOIN files f ON f.id = l.file_id LEFT JOIN folders d ON d.id = l.folder_id
      WHERE l.token_hash = $1 AND (l.expires_at IS NULL OR l.expires_at > now()) AND coalesce(f.trashed_at, d.trashed_at) IS NULL AND l.created_by = coalesce(f.owner_id, d.owner_id)`, [hashToken(token)]);
    if (!r) throw notFound('This link does not work any more. Ask the person who sent it for a new one.'); return r;
  }
  async enter(token: string, password: string): Promise<string> { const l = await this.byToken(token); if (!l.password_hash) return ''; if (!(await checkPassword(password, l.password_hash))) throw new UserError(403, 'wrong_password', 'This password is not right.'); return this.pass(l); }
  /** What a link opens, for a visitor with or without an account. */
  async visit(token: string, pass: string | undefined): Promise<{ file: string | null; folder: string | null; owner: string }> {
    const l = await this.byToken(token);
    if (l.password_hash) { const want = Buffer.from(this.pass(l)), got = Buffer.from(pass ?? ''); if (want.length !== got.length || !timingSafeEqual(want, got)) throw new UserError(403, 'needs_password', 'This link needs a password.'); }
    return { file: l.file_id, folder: l.folder_id, owner: l.owner };
  }
  async counted(token: string) { await this.db.query('UPDATE links SET opened = opened + 1 WHERE token_hash = $1', [hashToken(token)]); }
  private static SEEN = `f.id, f.kind, f.title, f.updated_at, c.size::float8 AS size, c.name AS content`;
  private seen = (r: Row) => ({ id: r.id as string, kind: r.kind as FileInfo['kind'], title: r.title as string, updatedAt: r.updated_at as string, size: r.size as number | null, name: r.content as string | null });
  /** One file behind a link. */
  async linkedFile(at: { file: string | null; folder: string | null }, file: string) {
    const [r] = await this.db.query(`SELECT ${Drive.SEEN} FROM files f LEFT JOIN contents c ON c.id = f.content_id WHERE f.id = $1 AND f.trashed_at IS NULL AND (f.id = $2 OR f.folder_id IN (SELECT id FROM folder_tree($3) WHERE $3::uuid IS NOT NULL))`, [file, at.file, at.folder]);
    if (!r) throw notFound(); return this.seen(r);
  }
  async linkedFolder(at: { folder: string | null }, folder: string) {
    if (!at.folder || !(await this.db.query('SELECT 1 FROM folder_tree($1) t JOIN folders f ON f.id = t.id WHERE t.id = $2 AND f.trashed_at IS NULL', [at.folder, folder])).length) throw notFound();
    const path = (await this.db.query('SELECT id, name FROM folder_path($1) ORDER BY up DESC', [folder])).map((r) => ({ id: r.id as string, name: r.name as string }));
    return { path: path.slice(path.findIndex((p) => p.id === at.folder)), folders: (await this.db.query('SELECT id, name FROM folders WHERE parent_id = $1 AND trashed_at IS NULL ORDER BY lower(name) LIMIT 1000', [folder])).map((r) => ({ id: r.id as string, name: r.name as string })),
      files: (await this.db.query(`SELECT ${Drive.SEEN} FROM files f LEFT JOIN contents c ON c.id = f.content_id WHERE f.folder_id = $1 AND f.trashed_at IS NULL ORDER BY lower(f.title), f.id LIMIT 1000`, [folder])).map(this.seen) };
  }
}
