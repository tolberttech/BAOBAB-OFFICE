import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { cleanMeta, imageType, isAssetId, mediaType, plainText, sha256Hex, Y_BODY, Y_COMMENTS, Y_META, type Comment, type DocumentContent } from '@baobab/docs';
import { Book, typedText, type Workbook } from '@baobab/sheets';
import { planText, readPlan, type Plan } from '@baobab/plans';
import { notebookText, readNotebook, type Notebook } from '@baobab/notes';
import { formText, openForm, readForm, type FormContent } from '@baobab/forms';
import { readDeck, type Presentation } from '@baobab/slides';
import { deckText } from '@baobab/slides/text';
import { yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap';
import * as Y from 'yjs';
import { keepTasks, type Told } from './tasks.ts';
import { record } from './accounts.ts';
import type { Db, Queryable, Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';

export type Role = 'owner' | 'editor' | 'viewer';
/** What is edited in Baobab. */
export type Made = 'document' | 'spreadsheet' | 'presentation' | 'form' | 'plan' | 'notebook';
/** `file` is anything else: it is kept as it was uploaded. */
export type Kind = Made | 'file';
export interface FileInfo { /** The folder it is in, when this person can open that folder. */ folder: string | null; /** The bytes of an upload, and its name when it was uploaded. */ size: number | null; content: string | null; name: string | null; linked: boolean; id: string; kind: Kind; title: string; preview: string; /** The place where the words of a search stand. */ hit?: string; role: Role; owner: string; starred: boolean; shared: boolean; createdAt: string; updatedAt: string; openedAt: string | null; trashedAt: string | null; updatedBy: string | null; original: string | null }
export type View = 'recent' | 'mine' | 'shared' | 'starred' | 'trash';

export const MAX_ASSET = 15 * 1024 * 1024, /** A sound or a video in a presentation. */ MAX_MEDIA = 50 * 1024 * 1024, MAX_ORIGINAL = 50 * 1024 * 1024, MAX_STATE = 30 * 1024 * 1024;
export const THROUGH = 'This is shared with a group you are in, so it stays in your list. Its owner can change that.';
const AUTO_VERSION_MINUTES = 10, AUTO_VERSIONS_KEPT = 100, PAGE = 100;
/** PostgreSQL text cannot hold a zero byte. */
export const clean = (s: string) => s.replaceAll('\0', '');

/** Only files of one kind: one of Baobab's own, or an upload, which is a PDF or another file. */
export const ONLY = ['document', 'spreadsheet', 'presentation', 'form', 'plan', 'notebook', 'pdf', 'other'] as const;
export type Only = (typeof ONLY)[number];
const COLUMNS = `f.id, f.kind, f.title, left(f.body, 200) AS preview, f.owner_id, f.created_at, f.updated_at, f.trashed_at, o.name AS owner, b.name AS updated_by,
  least(s.role, d.role) AS share_role, CASE WHEN f.owner_id = $1 OR d.role IS NOT NULL THEN f.folder_id END AS folder, c.size::float8 AS size, c.id AS content, c.name AS content_name, EXISTS (SELECT 1 FROM links l WHERE l.file_id = f.id AND (l.expires_at IS NULL OR l.expires_at > now())) AS linked, coalesce(u.starred, false) AS starred, u.opened_at, (EXISTS (SELECT 1 FROM shares x WHERE x.file_id = f.id) OR EXISTS (SELECT 1 FROM group_shares x WHERE x.file_id = f.id) OR EXISTS (SELECT 1 FROM message_files x WHERE x.file_id = f.id AND x.role IS NOT NULL) OR (f.folder_id IS NOT NULL AND EXISTS (SELECT 1 FROM folder_path(f.folder_id) p WHERE EXISTS (SELECT 1 FROM folder_shares x WHERE x.folder_id = p.id) OR EXISTS (SELECT 1 FROM group_shares x WHERE x.folder_id = p.id)))) AS shared, (SELECT name FROM originals g WHERE g.file_id = f.id) AS original`;
const FROM = `FROM files f JOIN users o ON o.id = f.owner_id LEFT JOIN users b ON b.id = f.updated_by LEFT JOIN shares_of($1) s ON s.file_id = f.id LEFT JOIN user_files u ON u.file_id = f.id AND u.user_id = $1 LEFT JOIN folders_of($1) d ON d.id = f.folder_id LEFT JOIN contents c ON c.id = f.content_id`;
const info = (r: Row, me: string): FileInfo => ({
  folder: r.folder, size: r.size, content: r.content, name: r.content_name, linked: r.linked, id: r.id, kind: r.kind, title: r.title, preview: r.preview, ...(r.hit ? { hit: r.hit } : {}), role: r.owner_id === me ? 'owner' : r.share_role, owner: r.owner, starred: r.starred, shared: r.shared,
  createdAt: r.created_at, updatedAt: r.updated_at, openedAt: r.opened_at, trashedAt: r.trashed_at, updatedBy: r.updated_by, original: r.original,
});

/** The whole content in plain form, as versions keep it. */
export const readContent = (kind: Made, doc: Y.Doc): DocumentContent | Workbook | Presentation | FormContent | Plan | Notebook => (kind === 'notebook' ? readNotebook(doc) : kind === 'plan' ? readPlan(doc) : kind === 'form' ? readForm(doc) : kind === 'spreadsheet' ? new Book(doc, { still: true }).toWorkbook() : kind === 'presentation' ? readDeck(doc) : readDocument(doc));
/** The same for people with only a link: which answers of a quiz are right is not for them, nor what people said about a task. */
export const readOpen = (kind: Made, doc: Y.Doc) => (kind === 'plan' ? ((p) => ({ ...p, tasks: p.tasks.map((t) => ({ ...t, comments: [], files: [] })) }))(readPlan(doc)) : kind === 'form' ? openForm(readForm(doc)) : readContent(kind, doc));
export function readDocument(doc: Y.Doc): DocumentContent {
  const json = yXmlFragmentToProsemirrorJSON(doc.getXmlFragment(Y_BODY)) as DocumentContent['doc'];
  if (!json.content?.length) json.content = [{ type: 'paragraph' }];
  return { doc: json, meta: cleanMeta(doc.getMap(Y_META).toJSON()), comments: Object.values(doc.getMap(Y_COMMENTS).toJSON()) as Comment[] };
}

export class Files {
  /** Told after the tasks of a plan were stored. */
  onTasks: ((t: Told) => void) | null = null;
  db: Db; private limit: number;
  constructor(db: Db, storageLimit: number) { this.db = db; this.limit = storageLimit; }

  /** Every read and write goes through here, so that access is decided in one place. A file in the trash is visible only to its owner. */
  async access(user: string, file: string, need: Role): Promise<FileInfo> {
    const [r] = await this.db.query(`SELECT ${COLUMNS} ${FROM} WHERE f.id = $2 AND (f.owner_id = $1 OR (least(s.role, d.role) IS NOT NULL AND f.trashed_at IS NULL))`, [user, file]);
    if (!r) throw notFound();
    const found = info(r, user);
    if (need === 'owner' && found.role !== 'owner') throw forbidden('Only the owner of this file can do that.');
    if (need === 'editor' && found.role === 'viewer') throw forbidden('You can read this file, but not change it.');
    if (need === 'editor' && found.trashedAt) throw forbidden('This file is in the trash. Restore it to make changes.');
    return found;
  }

  /** With `folder` only what is in that folder, or, for null, what is in none. */
  async list(user: string, view: View, search: string, offset: number, folder?: string | null, sort: 'updated' | 'name' | 'size' = 'updated', only?: Only): Promise<{ files: FileInfo[]; more: boolean }> {
    const where = {
      recent: '(f.owner_id = $1 OR least(s.role, d.role) IS NOT NULL) AND f.trashed_at IS NULL', mine: `${folder ? '(f.owner_id = $1 OR d.role IS NOT NULL)' : 'f.owner_id = $1'} AND f.trashed_at IS NULL`, shared: 's.role IS NOT NULL AND f.owner_id <> $1 AND f.trashed_at IS NULL',
      starred: '(f.owner_id = $1 OR least(s.role, d.role) IS NOT NULL) AND u.starred AND f.trashed_at IS NULL', trash: 'f.owner_id = $1 AND f.trashed_at IS NOT NULL AND f.trashed_with IS NULL',
    }[view];
    const params: unknown[] = [user, offset], sorted = !only ? '' : only === 'pdf' ? "AND f.kind = 'file' AND c.name ILIKE '%.pdf'" : only === 'other' ? "AND f.kind = 'file' AND coalesce(c.name, '') NOT ILIKE '%.pdf'" : `AND f.kind = $${params.push(only)}`;
    let match = '', inside = '', found = 0; if (folder === null) inside = 'AND f.folder_id IS NULL'; else if (folder) { params.push(folder); inside = `AND f.folder_id = $${params.length}`; }
    // The last word may be half typed, so it also matches the start of longer words.
    const words = search.match(/[\p{L}\p{N}]+/gu)?.slice(0, 12);
    if (search.trim()) { if (!words) return { files: [], more: false }; found = params.push(words.at(-1)!.toLowerCase()); params.push(words.map((w, i) => `'${w}'${i === words.length - 1 ? ':*' : ''}`).join(' & ')); match = `AND f.words @@ to_tsquery('simple', $${params.length})`; }
    const order = sort === 'name' ? 'lower(f.title) ASC, f.updated_at' : sort === 'size' ? 'c.size' : view === 'recent' ? 'greatest(u.opened_at, CASE WHEN f.owner_id = $1 THEN f.updated_at END)' : view === 'trash' ? 'f.trashed_at' : 'f.updated_at';
    const rows = await this.db.query(`SELECT ${COLUMNS}${found ? `, (SELECT CASE WHEN n > 0 THEN substr(f.body, greatest(1, n - 40), 200) END FROM (SELECT position($${found} in lower(f.body)) AS n) x) AS hit` : ''} ${FROM} WHERE ${where} ${inside} ${sorted} ${match} ORDER BY ${order} DESC NULLS LAST, f.id LIMIT ${PAGE + 1} OFFSET $2`, params);
    return { files: rows.slice(0, PAGE).map((r) => info(r, user)), more: rows.length > PAGE };
  }

  /** The browser chooses the id, so a file made offline keeps its address, and sending the request twice makes one file. */
  async create(user: string, id: string, title: string, kind: Kind, folder: string | null = null): Promise<FileInfo> {
    await this.db.tx(async (q) => {
      // In a folder it belongs to the owner of the folder. When the folder is gone or closed to this person by now, the file is made at the top, so that work done offline is never refused.
      const [into] = folder ? await q.query(`SELECT f.id, f.owner_id FROM folders f LEFT JOIN folders_of($1) d ON d.id = f.id WHERE f.id = $2 AND f.trashed_at IS NULL AND (f.owner_id = $1 OR d.role = 'editor')`, [user, folder]) : [undefined], owner = into?.owner_id ?? user;
      const [made] = await q.query(`INSERT INTO files (id, owner_id, kind, title, updated_by, folder_id) VALUES ($1, $5, $4, $3, $2, $6) ON CONFLICT (id) DO NOTHING RETURNING id`, [id, user, clean(title), kind, owner, into?.id ?? null]);
      if (!made) {
        const [existing] = await q.query(`SELECT f.owner_id FROM files f LEFT JOIN folders_of($1) d ON d.id = f.folder_id WHERE f.id = $2 AND (f.owner_id = $1 OR d.role = 'editor')`, [user, id]);
        if (!existing) throw new UserError(409, 'id_taken', 'This file could not be created. Try again.');
        return;
      }
      await q.query('INSERT INTO user_files (user_id, file_id, opened_at) VALUES ($1, $2, now()) ON CONFLICT DO NOTHING', [user, id]);
      await record(q, 'file_created', { user, file: id });
    });
    return this.access(user, id, 'editor');
  }

  async opened(user: string, file: string) {
    await this.db.query('INSERT INTO user_files (user_id, file_id, opened_at) VALUES ($1, $2, now()) ON CONFLICT (user_id, file_id) DO UPDATE SET opened_at = now()', [user, file]);
  }
  async star(user: string, file: string, starred: boolean) {
    await this.access(user, file, 'viewer');
    await this.db.query('INSERT INTO user_files (user_id, file_id, starred) VALUES ($1, $2, $3) ON CONFLICT (user_id, file_id) DO UPDATE SET starred = $3', [user, file, starred]);
  }
  /** Only for uploads: what is edited in Baobab holds its own title, which the page changes. */
  async rename(user: string, file: string, title: string) { await this.access(user, file, 'editor'); await this.db.query(`UPDATE files SET title = $2, updated_at = now(), updated_by = $3 WHERE id = $1 AND kind = 'file'`, [file, clean(title), user]); }
  async trash(user: string, file: string, trashed: boolean) {
    await this.access(user, file, 'owner');
    await this.db.query('UPDATE files SET trashed_at = CASE WHEN $2 THEN now() END, trashed_with = NULL, folder_id = CASE WHEN NOT $2 AND EXISTS (SELECT 1 FROM folders p WHERE p.id = folder_id AND p.trashed_at IS NOT NULL) THEN NULL ELSE folder_id END WHERE id = $1', [file, trashed]);
    await record(this.db, trashed ? 'file_trashed' : 'file_restored', { user, file });
  }
  async remove(user: string, file: string) {
    const f = await this.access(user, file, 'owner');
    if (!f.trashedAt) throw new UserError(409, 'not_in_trash', 'Move the file to the trash first.');
    await this.db.tx(async (q) => {
      await q.query('DELETE FROM files WHERE id = $1', [file]);
      await record(q, 'file_deleted', { user, file, detail: { title: f.title } });
    });
  }

  async copy(user: string, file: string): Promise<FileInfo> {
    const source = await this.access(user, file, 'viewer'), id = randomUUID();
    const doc = await this.load(file);
    doc.getMap(Y_META).set('title', `Copy of ${source.title}`.slice(0, 200));
    await this.db.tx(async (q) => {
      // Next to the first one when this person may add files there, otherwise among their own files.
      const [into] = await q.query(`SELECT p.id, p.owner_id FROM files f JOIN folders p ON p.id = f.folder_id LEFT JOIN folders_of($1) d ON d.id = p.id WHERE f.id = $2 AND (p.owner_id = $1 OR d.role = 'editor')`, [user, file]), owner = into?.owner_id ?? user;
      await this.room(q, owner, await this.sizeOf(q, file));
      await q.query(`INSERT INTO files (id, owner_id, kind, title, body, state, updated_by, folder_id) SELECT $1, $6, kind, $3, body, $4, $2, $7 FROM files WHERE id = $5`, [id, user, `Copy of ${source.title}`.slice(0, 200), source.kind === 'file' ? null : Buffer.from(Y.encodeStateAsUpdate(doc)), file, owner, into?.id ?? null]);
      if (source.content) {
        const content = randomUUID(); await q.query('INSERT INTO contents (id, file_id, name, size, part_size, complete, created_by) SELECT $1, $2, name, size, part_size, true, $3 FROM contents WHERE id = $4', [content, id, user, source.content]);
        await q.query('INSERT INTO parts (content_id, n, data) SELECT $1, n, data FROM parts WHERE content_id = $2', [content, source.content]); await q.query('UPDATE files SET content_id = $2 WHERE id = $1', [id, content]);
      }
      if (source.kind === 'plan') await keepTasks(q, id, readPlan(doc), user);
      await q.query('INSERT INTO assets (file_id, hash, type, data) SELECT $1, hash, type, data FROM assets WHERE file_id = $2', [id, file]);
      await record(q, 'file_created', { user, file: id, detail: { copyOf: file } });
    });
    return this.access(user, id, 'editor');
  }

  // ---- Sharing -----------------------------------------------------------------------------------------------------

  /** A group is one entry, with the number of people in it, unless everybody is asked for by name. */
  async people(user: string, file: string, each = false) {
    await this.access(user, file, 'viewer');
    const all = (await this.db.query(`SELECT u.id, u.name, u.email, 'owner' AS role, 0 AS n, f.created_at, NULL AS via, NULL::int AS many FROM files f JOIN users u ON u.id = f.owner_id WHERE f.id = $1
      UNION ALL SELECT u.id, u.name, u.email, s.role, 1, s.created_at, NULL, NULL FROM shares s JOIN users u ON u.id = s.user_id WHERE s.file_id = $1
      UNION ALL SELECT g.id, g.name, '', s.role, 1, s.created_at, NULL, (SELECT count(*)::int FROM group_people m WHERE m.group_id = g.id) FROM group_shares s JOIN org_groups g ON g.id = s.group_id WHERE s.file_id = $1
      UNION ALL SELECT g.id, g.name, '', s.role, 2, s.created_at, p.name, (SELECT count(*)::int FROM group_people m WHERE m.group_id = g.id) FROM files f CROSS JOIN LATERAL folder_path(f.folder_id) p JOIN group_shares s ON s.folder_id = p.id JOIN org_groups g ON g.id = s.group_id WHERE f.id = $1
      UNION ALL SELECT u.id, u.name, u.email, s.role, 2, s.created_at, p.name, NULL FROM files f CROSS JOIN LATERAL folder_path(f.folder_id) p JOIN folder_shares s ON s.folder_id = p.id JOIN users u ON u.id = s.user_id WHERE f.id = $1 ORDER BY n, created_at`, [file])).map(({ id, name, email, role, via, many }) => ({ id, name, email, role: role as Role, /** The shared folder that lets them in. */ via: via as string | null, ...(many !== null ? { /** How many people are in this group. */ group: many as number } : {}) }));
    if (!each || !all.some((p) => p.group !== undefined)) return all;
    const alone = all.filter((p) => p.group === undefined), known = new Set(alone.map((p) => p.id)), others = await this.db.query('SELECT DISTINCT u.id, u.name, u.email FROM group_people p JOIN users u ON u.id = p.user_id WHERE p.group_id = ANY($1::uuid[]) ORDER BY u.name', [all.filter((p) => p.group !== undefined).map((p) => p.id)]); return [...alone, ...others.filter((p) => !known.has(p.id)).map((p) => ({ id: p.id, name: p.name, email: p.email, role: 'viewer' as Role, via: null }))];
  }
  async share(user: string, file: string, email: string, role: 'viewer' | 'editor'): Promise<string> {
    await this.access(user, file, 'owner');
    const [other] = await this.db.query('SELECT id, name FROM users WHERE email = $1', [email.toLowerCase()]);
    if (!other) throw new UserError(404, 'no_account', 'Nobody has a Baobab account with that email yet. Ask them to register first, or share with a link.');
    if (other.id === user) throw new UserError(400, 'self', 'This file is already yours.');
    await this.db.tx(async (q) => {
      await q.query('INSERT INTO shares (file_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (file_id, user_id) DO UPDATE SET role = $3', [file, other.id, role]);
      await record(q, 'shared', { user, file, detail: { with: other.name, role } });
    });
    return other.id;
  }
  async unshare(user: string, file: string, other: string) {
    // People may remove themselves; only the owner may remove others.
    await this.access(user, file, other === user ? 'viewer' : 'owner');
    await this.db.tx(async (q) => {
      await q.query('DELETE FROM shares WHERE file_id = $1 AND user_id = $2', [file, other]);
      if (other === user && (await q.query('SELECT 1 FROM group_people p JOIN group_shares s ON s.group_id = p.group_id WHERE p.user_id = $2 AND s.file_id = $1', [file, other])).length) throw new UserError(409, 'through_group', THROUGH);
      await q.query('DELETE FROM user_files WHERE file_id = $1 AND user_id = $2', [file, other]);
      await record(q, 'unshared', { user, file, detail: { user: other } });
    });
  }

  // ---- Content -----------------------------------------------------------------------------------------------------

  async load(file: string): Promise<Y.Doc> {
    const [r] = await this.db.query('SELECT state FROM files WHERE id = $1', [file]);
    if (!r) throw notFound();
    const doc = new Y.Doc();
    if (r.state) Y.applyUpdate(doc, r.state);
    return doc;
  }

  /** Takes in what another server process has stored since. */
  async catchUp(file: string, doc: Y.Doc) { const [r] = await this.db.query('SELECT state FROM files WHERE id = $1', [file]); if (!r) throw notFound(); if (r.state) Y.applyUpdate(doc, r.state, 'store'); }

  /** Merges with what is stored instead of replacing it, so two server processes holding the same file cannot lose each other's work. */
  async save(file: string, doc: Y.Doc, by: string | null): Promise<void> {
    let told: Told | null = null; await this.db.tx(async (q) => {
      const [r] = await q.query('SELECT state, kind FROM files WHERE id = $1 FOR UPDATE', [file]);
      if (!r) throw notFound();
      if (r.state) Y.applyUpdate(doc, r.state, 'store');
      const state = Buffer.from(Y.encodeStateAsUpdate(doc));
      if (state.length > MAX_STATE) throw new UserError(413, 'too_large', 'This file has grown too large to save.');
      const plan = r.kind === 'plan' ? readPlan(doc) : null, body = plan ? planText(plan).slice(0, 200_000) : r.kind === 'notebook' ? notebookText(readNotebook(doc)).slice(0, 200_000) : r.kind === 'form' ? formText(readForm(doc)).slice(0, 200_000) : r.kind === 'spreadsheet' ? typedText(doc) : r.kind === 'presentation' ? deckText(doc) : plainText(readDocument(doc).doc).slice(0, 200_000), title = doc.getMap(Y_META).get('title');
      await q.query('UPDATE files SET state = $2, title = coalesce($3, title), body = $4, updated_at = now(), updated_by = coalesce($5, updated_by) WHERE id = $1', [file, state, typeof title === 'string' && title.trim() ? clean(title.trim().slice(0, 200)) : null, clean(body), by]);
      const [last] = await q.query(`SELECT 1 FROM versions WHERE file_id = $1 AND created_at > now() - interval '${AUTO_VERSION_MINUTES} minutes' LIMIT 1`, [file]);
      if (!last) await this.addVersion(q, file, r.kind, doc, by, null); told = plan && await keepTasks(q, file, plan, by);
    }); if (told) this.onTasks?.(told);
  }

  private async addVersion(q: Queryable, file: string, kind: Made, doc: Y.Doc, by: string | null, name: string | null): Promise<string> {
    const id = randomUUID(), content = JSON.stringify(readContent(kind, doc)).replaceAll('\\u0000', '');
    await q.query('INSERT INTO versions (id, file_id, name, content, size, created_by) VALUES ($1, $2, $3, $4, $5, $6)', [id, file, name, content, content.length, by]);
    // Named versions are kept until someone deletes the file; automatic ones make room for newer ones.
    await q.query(`DELETE FROM versions WHERE id IN (SELECT id FROM versions WHERE file_id = $1 AND name IS NULL ORDER BY created_at DESC OFFSET ${AUTO_VERSIONS_KEPT})`, [file]);
    return id;
  }
  async nameVersion(user: string, file: string, kind: Made, doc: Y.Doc, name: string) {
    const id = await this.db.tx((q) => this.addVersion(q, file, kind, doc, user, name));
    await record(this.db, 'version_saved', { user, file, detail: { name } });
    return id;
  }
  /** Keeps the last state of an editing session, unless a version already holds exactly that. */
  async closeVersion(file: string, doc: Y.Doc, by: string | null) {
    const [f] = await this.db.query('SELECT kind, (SELECT content FROM versions WHERE file_id = $1 ORDER BY created_at DESC LIMIT 1) AS last FROM files WHERE id = $1', [file]);
    if (f && !isDeepStrictEqual(f.last, JSON.parse(JSON.stringify(readContent(f.kind, doc))))) await this.db.tx((q) => this.addVersion(q, file, f.kind, doc, by, null));
  }
  async versions(user: string, file: string) {
    await this.access(user, file, 'viewer');
    return (await this.db.query('SELECT v.id, v.name, v.created_at, u.name AS by FROM versions v LEFT JOIN users u ON u.id = v.created_by WHERE v.file_id = $1 ORDER BY v.created_at DESC', [file])).map((r) => ({ id: r.id, name: r.name, at: r.created_at, by: r.by }));
  }
  async version(user: string, file: string, id: string): Promise<DocumentContent | Workbook | Presentation | FormContent> {
    await this.access(user, file, 'viewer');
    const [r] = await this.db.query('SELECT content FROM versions WHERE file_id = $1 AND id = $2', [file, id]);
    if (!r) throw notFound();
    return r.content;
  }

  // ---- Pictures, originals and storage -------------------------------------------------------------------------------

  async usage(user: string): Promise<{ used: number; limit: number }> { return { used: await this.used(this.db, user), limit: this.limit }; }
  private async used(q: Queryable, user: string): Promise<number> {
    const [r] = await q.query(`SELECT (coalesce((SELECT sum(length(state)) FROM files WHERE owner_id = $1), 0)
      + coalesce((SELECT sum(length(a.data)) FROM assets a JOIN files f ON f.id = a.file_id WHERE f.owner_id = $1), 0)
      + coalesce((SELECT sum(length(g.data)) FROM originals g JOIN files f ON f.id = g.file_id WHERE f.owner_id = $1), 0)
      + coalesce((SELECT sum(c.size) FROM contents c JOIN files f ON f.id = c.file_id WHERE f.owner_id = $1), 0)
      + coalesce((SELECT sum(length(x.data)) FROM answer_files x JOIN files f ON f.id = x.file_id WHERE f.owner_id = $1), 0)
      + coalesce((SELECT sum(v.size) FROM versions v JOIN files f ON f.id = v.file_id WHERE f.owner_id = $1), 0))::float8 AS n`, [user]);
    return r!.n;
  }
  /** What a copy of this file takes. */
  async sizeOf(q: Queryable, file: string): Promise<number> { const [r] = await q.query(`SELECT (coalesce((SELECT sum(length(data)) FROM assets WHERE file_id = $1), 0) + coalesce((SELECT c.size FROM files f JOIN contents c ON c.id = f.content_id WHERE f.id = $1), 0))::float8 AS n`, [file]); return r!.n; }
  async room(q: Queryable, owner: string, extra: number) {
    if (await this.used(q, owner) + extra > this.limit) throw new UserError(413, 'storage_full', 'The owner’s storage is full. Delete files from the trash to make room.');
  }

  async putAsset(user: string, file: string, hash: string, data: Buffer) {
    await this.access(user, file, 'editor');
    const picture = imageType(data), type = picture ?? mediaType(data);
    if (!type) throw new UserError(415, 'not_a_picture', 'Only PNG, JPEG, GIF and WebP pictures, and MP4, WebM, MP3, M4A, WAV and Ogg sounds and videos can be added.');
    if (picture && data.length > MAX_ASSET) throw new UserError(413, 'too_large', 'This picture is too large.');
    if (!isAssetId(hash) || (await sha256Hex(data)) !== hash) throw new UserError(400, 'damaged', 'This was damaged on the way. Try again.');
    await this.db.tx(async (q) => {
      const [f] = await q.query('SELECT owner_id FROM files WHERE id = $1', [file]);
      if (!f) throw notFound();
      await this.room(q, f.owner_id, data.length);
      await q.query('INSERT INTO assets (file_id, hash, type, data) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [file, hash, type, data]);
    });
  }
  async asset(file: string, hash: string): Promise<{ type: string; data: Buffer } | null> {
    const [r] = await this.db.query('SELECT type, data FROM assets WHERE file_id = $1 AND hash = $2', [file, hash]);
    return r ? { type: r.type, data: r.data } : null;
  }
  async putOriginal(user: string, file: string, name: string, data: Buffer) {
    await this.access(user, file, 'editor');
    await this.db.tx(async (q) => {
      const [f] = await q.query('SELECT owner_id FROM files WHERE id = $1', [file]); await this.room(q, f!.owner_id, data.length);
      await q.query('INSERT INTO originals (file_id, name, data) VALUES ($1, $2, $3) ON CONFLICT (file_id) DO NOTHING', [file, clean(name), data]);
      await record(q, 'file_imported', { user, file, detail: { name } });
    });
  }
  async original(file: string): Promise<{ name: string; data: Buffer } | null> {
    const [r] = await this.db.query('SELECT name, data FROM originals WHERE file_id = $1', [file]);
    return r ? { name: r.name, data: r.data } : null;
  }

  async activity(user: string, file: string) {
    await this.access(user, file, 'viewer');
    return (await this.db.query('SELECT a.at, a.action, a.detail, u.name AS by FROM audit a LEFT JOIN users u ON u.id = a.user_id WHERE a.file_id = $1 ORDER BY a.id DESC LIMIT 100', [file])).map((r) => ({ at: r.at, action: r.action, detail: r.detail, by: r.by }));
  }
}
