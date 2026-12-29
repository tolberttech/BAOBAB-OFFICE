/**
 * Answers of a form that arrive in a spreadsheet by themselves. The server writes them, one batch at a time for each spreadsheet, so nobody has to have
 * it open and no answer comes twice. When something is in the way it is remembered with the link, and tried again with the next answer.
 */
import { randomUUID } from 'node:crypto';
import { readForm } from '@baobab/forms';
import type { Heads, Numbered } from '@baobab/forms/flow';
import * as Y from 'yjs';
import { record } from './accounts.ts';
import type { Db, Row } from './db.ts';
import { notFound, UserError } from './errors.ts';
import type { Files } from './files.ts';
import type { Live } from './live.ts';
import type { SheetWorker } from './sheets.ts';

export type Trouble = 'access' | 'gone' | 'room' | 'error';
/** `file` and `form` are null for people who may not open them. */
export interface Flow { id: string; file: string | null; form: string | null; title: string | null; tab: string; by: string | null; trouble: Trouble | null }
const AT_ONCE = 5000, WAIT = 700, HELD = 3000, MOST = 5;
const ANSWERS = 'SELECT a.id, a.no, a.at, u.name, u.email, a.seconds, a.data, a.given FROM form_answers a LEFT JOIN users u ON u.id = a.user_id WHERE a.file_id = $1';
const numbered = (r: Row): Numbered => ({ id: r.id, no: r.no, at: new Date(r.at).toISOString(), name: r.name, email: r.email, seconds: r.seconds, data: r.data, given: r.given });

export class Flows {
  private db: Db; private files: Files; private live: Live; private sheets: SheetWorker; private waiting = new Map<string, NodeJS.Timeout>(); private running = new Map<string, Promise<void>>(); private again = new Set<string>(); private closing = false;
  constructor(db: Db, files: Files, live: Live, sheets: SheetWorker) { this.db = db; this.files = files; this.live = live; this.sheets = sheets; }

  /** Makes a spreadsheet that is kept up to date with the answers of a form. */
  async start(user: string, form: string, o: { file: string; title: string; name: string; heads: Heads; zone: string }): Promise<void> {
    await this.files.access(user, form, 'editor'); const [f] = await this.db.query('SELECT asked, (SELECT count(*)::int FROM flows WHERE form_id = $1) AS n FROM forms WHERE file_id = $1', [form]); if (!f) throw new UserError(409, 'no_form', 'Open the form for answers first.');
    if ((await this.db.query('SELECT 1 FROM flows WHERE form_id = $1 AND file_id = $2', [form, o.file])).length) return; if (f.n >= MOST) throw new UserError(409, 'too_many', 'A form can keep five spreadsheets up to date. Stop one of them first.');
    // The sheet is made before the file, so that a failure leaves nothing behind.
    const made = await this.sheets.flow(new Y.Doc(), { start: { title: o.title, name: o.name }, form: readForm(await this.live.current(form)), asked: f.asked, tab: '', known: [], heads: o.heads, zone: o.zone, answers: [] }); if ('trouble' in made) throw new UserError(500, 'export_failed', 'The spreadsheet could not be made. Try again.');
    await this.files.create(user, o.file, o.title, 'spreadsheet'); await this.live.work(o.file, user, async (doc) => { if (doc.getMap('sheets').size) throw new UserError(409, 'id_taken', 'This file could not be created. Try again.'); return made.update; });
    const id = randomUUID(); await this.db.query('INSERT INTO flows (id, form_id, file_id, tab, known, heads, zone, made_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)', [id, form, o.file, made.tab, JSON.stringify(made.known), JSON.stringify(o.heads), o.zone, user]); await record(this.db, 'flow_started', { user, file: form, detail: { name: o.title } }); await this.run(id);
  }
  /** The spreadsheets a form keeps up to date, for those who may see its answers. */
  async of(user: string, form: string): Promise<Flow[]> { await this.files.access(user, form, 'editor'); return Promise.all((await this.db.query('SELECT w.id, w.form_id, w.file_id, w.tab, w.trouble, u.name FROM flows w LEFT JOIN users u ON u.id = w.made_by WHERE w.form_id = $1 ORDER BY w.created_at', [form])).map(async (r) => { const f = await this.files.access(user, r.file_id, 'viewer').catch(() => null); return { id: r.id, form, file: f && !f.trashedAt ? r.file_id : null, title: f?.title ?? null, tab: r.tab, by: r.name, trouble: r.trouble }; })); }
  /** The forms whose answers arrive in a spreadsheet. */
  async into(user: string, file: string): Promise<Flow[]> { await this.files.access(user, file, 'viewer'); return Promise.all((await this.db.query('SELECT w.id, w.form_id, w.tab, w.trouble, u.name FROM flows w LEFT JOIN users u ON u.id = w.made_by WHERE w.file_id = $1 ORDER BY w.created_at', [file])).map(async (r) => { const f = await this.files.access(user, r.form_id, 'editor').catch(() => null); return { id: r.id, form: f ? r.form_id : null, file, title: f?.title ?? null, tab: r.tab, by: r.name, trouble: r.trouble }; })); }
  private async one(id: string): Promise<Row> { const [r] = await this.db.query('SELECT * FROM flows WHERE id = $1', [id]); if (!r) throw notFound('This spreadsheet is no longer kept up to date.'); return r; }
  /** Whoever may change either side can end it. What has arrived stays. */
  async stop(user: string, id: string) { const r = await this.one(id); await this.files.access(user, r.file_id, 'editor').catch(() => this.files.access(user, r.form_id, 'editor')).catch(() => { throw notFound('This spreadsheet is no longer kept up to date.'); }); await this.db.query('DELETE FROM flows WHERE id = $1', [id]); await record(this.db, 'flow_stopped', { user, file: r.form_id }); }
  /** Goes on with the rights of the person who asks, who needs both. */
  async resume(user: string, id: string): Promise<Trouble | null> { const r = await this.one(id); await this.files.access(user, r.file_id, 'editor'); await this.files.access(user, r.form_id, 'editor'); await this.db.query('UPDATE flows SET made_by = $2, trouble = NULL WHERE id = $1', [id, user]); await this.run(id); return (await this.one(id)).trouble; }

  /** Something happened in a form. With `changed` it was not only a new answer. Soon after, everything that happened is brought over together. */
  async poke(form: string, changed = false) {
    const rows = await this.db.query('UPDATE flows SET poked_at = now(), stale = stale + $2 WHERE form_id = $1 RETURNING id', [form, changed ? 1 : 0]); for (const { id } of rows) this.soon(id, WAIT);
  }
  private soon(id: string, ms: number) { if (!this.closing && !this.waiting.has(id)) this.waiting.set(id, setTimeout(() => { this.waiting.delete(id); void this.run(id); }, ms)); }
  /** Brings over what was left when a server stopped or something failed. What happened just now is still in the hands of the process that heard of it. */
  async sweep() { for (const { id } of await this.db.query("SELECT w.id FROM flows w JOIN forms f ON f.file_id = w.form_id WHERE (w.last < f.numbered OR w.stale > 0) AND w.trouble IS DISTINCT FROM 'gone' AND w.poked_at < now() - interval '1 minute'")) await this.run(id); }
  private run(id: string): Promise<void> {
    const now = this.running.get(id); if (now) { this.again.add(id); return now; }
    const work = (async () => { do { this.again.delete(id); while (!this.closing && await this.bring(id)); } while (this.again.has(id) && !this.closing); })().catch((e) => console.error('Answers could not be brought into a spreadsheet:', (e as Error).message)).finally(() => this.running.delete(id)); this.running.set(id, work); return work;
  }
  /** One batch. Gives true when there is more. */
  private async bring(id: string): Promise<boolean> {
    // Several processes can serve one database. Only one at a time brings answers over, or they would come twice.
    if (!(await this.db.query("UPDATE flows SET held_until = now() + interval '5 minutes' WHERE id = $1 AND (held_until IS NULL OR held_until < now()) RETURNING 1", [id])).length) { if ((await this.db.query('SELECT 1 FROM flows WHERE id = $1', [id])).length) this.soon(id, HELD); return false; }
    try { return await this.batch(id); } finally { await this.db.query('UPDATE flows SET held_until = NULL WHERE id = $1', [id]); }
  }
  private async batch(id: string): Promise<boolean> {
    const [w] = await this.db.query('SELECT w.*, f.asked, f.numbered FROM flows w JOIN forms f ON f.file_id = w.form_id WHERE w.id = $1', [id]); if (!w) return false; const trouble = (t: Trouble) => this.db.query('UPDATE flows SET trouble = $2 WHERE id = $1', [id, t]).then(() => false);
    if (w.last >= w.numbered && !w.stale) return false;
    // Looked at every time: a person who lost one of the two files must not go on carrying answers from one to the other.
    try { if (!w.made_by) return trouble('access'); await this.files.access(w.made_by, w.form_id, 'editor'); await this.files.access(w.made_by, w.file_id, 'editor'); } catch (e) { if (!((e as { status?: number }).status! < 500)) throw e; return trouble('access'); }
    const answers = (await this.db.query(`${ANSWERS} AND a.no > $2 ORDER BY a.no LIMIT ${AT_ONCE}`, [w.form_id, w.last])).map(numbered), all = w.stale ? (await this.db.query(`${ANSWERS} ORDER BY a.no`, [w.form_id])).map(numbered) : undefined, form = readForm(await this.live.current(w.form_id));
    let known: string[] = w.known, wrong: Trouble | null = null;
    try {
      await this.live.work(w.file_id, w.made_by, async (doc) => { if (!doc.getMap('sheets').has(w.tab)) { wrong = 'gone'; return null; } const r = await this.sheets.flow(doc, { form, asked: w.asked, tab: w.tab, known, heads: w.heads, zone: w.zone, answers, ...(all ? { all } : {}) }); if ('trouble' in r) { wrong = r.trouble; return null; } known = r.known; return r.update; });
    } catch (e) { console.error('Answers could not be brought into a spreadsheet:', (e as Error).message); wrong = 'error'; }
    if (wrong) return trouble(wrong); const full = answers.length === AT_ONCE;
    await this.db.query('UPDATE flows SET last = $2, known = $3, stale = greatest(stale - $4, 0), trouble = NULL WHERE id = $1', [id, full ? answers.at(-1)!.no : Math.max(w.numbered, answers.at(-1)?.no ?? 0), JSON.stringify(known), w.stale]); return full;
  }
  async close() { this.closing = true; for (const t of this.waiting.values()) clearTimeout(t); this.waiting.clear(); await Promise.all(this.running.values()); }
}
