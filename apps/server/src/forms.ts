/** The address where a form is answered, who may answer and when, and the answers. The questions themselves are the file. */
import { createHmac, randomBytes } from 'node:crypto';
import { asFile, check, filesIn, fitsKind, marks, wantsFiles, openForm, readForm, remember, rightOf, type Data, type FormContent, type Marks, type Question, type SentFile } from '@baobab/forms';
import { record, type User } from './accounts.ts';
import { type Db, type Queryable, type Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';
import type { Files } from './files.ts';
import type { Live } from './live.ts';
import { decrypt, encrypt, hashToken } from './secrets.ts';

export interface FormSettings { open: boolean; signed: boolean; once: boolean; named: boolean; opens: string | null; closes: string | null; most: number | null; notify: boolean; /** Where it may be shown inside another website: nowhere, everywhere (empty) or only on these. */ frames: string[] | null }
export interface Answer { id: string; n: number; at: string; name: string | null; email: string | null; seconds: number | null; data: Data; given: Record<string, number> }
/** What somebody finds at the address: the form, or why it cannot be answered. */
export type Door = { state: 'open'; id: string; form: FormContent; signed: boolean; named: boolean; once: boolean; name: string | null } | { state: 'closed' | 'early' | 'full' | 'account' | 'members' | 'done'; title: string; color: string; opens?: string };
/** Files that were chosen but never sent with an answer are thrown away after a week. */
const MOST_WAITING = 40, WAITING = "interval '7 days'";
const MAX_ANSWERS = 50_000, MAX_BYTES = 100 * 1024 * 1024, PAGE = 1000, gone = () => notFound('This form does not exist any more, or its address was changed. Ask the person who sent it.');
const settings = (r: Row): FormSettings => ({ open: r.open, signed: r.signed, once: r.once, named: r.named, opens: r.opens_at && new Date(r.opens_at).toISOString(), closes: r.closes_at && new Date(r.closes_at).toISOString(), most: r.most, notify: r.notify, frames: r.frames });
const answer = (r: Row): Answer => ({ id: r.id, n: Number(r.n), at: new Date(r.at).toISOString(), name: r.name, email: r.email, seconds: r.seconds, data: r.data, given: r.given });
const ANSWER = 'SELECT a.id, a.n, a.at, u.name, u.email, a.seconds, a.data, a.given FROM form_answers a LEFT JOIN users u ON u.id = a.user_id WHERE a.file_id = $1';

export class Forms {
  private db: Db; private files: Files; private live: Live; private key: Buffer;
  constructor(db: Db, files: Files, live: Live, key: Buffer) { this.db = db; this.files = files; this.live = live; this.key = key; }
  private async own(user: string, file: string, need: 'viewer' | 'editor' = 'editor') { const f = await this.files.access(user, file, need); if (f.kind !== 'form') throw new UserError(400, 'wrong_kind', 'This file is not a form.'); return f; }
  private who = (file: string, user: string) => createHmac('sha256', this.key).update(`form:${file}:${user}`).digest();

  /** The settings and the address, for those who may change the form. */
  async settings(user: string, file: string): Promise<{ settings: FormSettings; token: string; answers: number } | null> {
    await this.own(user, file); const [r] = await this.db.query('SELECT *, (SELECT count(*)::int FROM form_answers WHERE file_id = $1) AS answers FROM forms WHERE file_id = $1', [file]); return r ? { settings: settings(r), token: decrypt(this.key, r.token, `form:${file}`).toString(), answers: r.answers } : null;
  }
  async set(user: string, file: string, s: Partial<FormSettings> & { fresh?: boolean | undefined }) {
    const f = await this.own(user, file), asks = !!s.frames && wantsFiles(readForm(await this.live.current(f.id))); await this.db.tx(async (q) => {
      const make = () => { const token = randomBytes(16).toString('base64url'); return [encrypt(this.key, Buffer.from(token), `form:${file}`), hashToken(token)]; }; await q.query('INSERT INTO forms (file_id, token, token_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [file, ...make()]); const [r] = await q.query('SELECT * FROM forms WHERE file_id = $1 FOR UPDATE', [file]), n = { ...settings(r!), ...s };
      if (n.once) n.signed = true; if (s.frames) { const [o] = await q.query('SELECT outside_rule(owner_id) AS rule FROM files WHERE id = $1', [file]); if (n.signed || asks || o!.rule !== 'all') throw new UserError(409, 'frames_account', 'A form can only be shown inside other websites when everyone who has the address can answer.'); } if (n.signed) n.frames = null; if (n.opens && n.closes && n.opens >= n.closes) throw new UserError(400, 'order', 'The form must close after it opens.');
      await q.query('UPDATE forms SET open = $2, signed = $3, once = $4, named = $5, opens_at = $6, closes_at = $7, most = $8, notify = $9, frames = $10 WHERE file_id = $1', [file, n.open, n.signed, n.once, n.named, n.opens, n.closes, n.most, n.notify, n.frames]); if (s.fresh) await q.query('UPDATE forms SET token = $2, token_hash = $3 WHERE file_id = $1', [file, ...make()]);
      if (n.open !== r!.open) await record(q, n.open ? 'form_opened' : 'form_closed', { user, file });
    }); return this.settings(user, file);
  }

  // ---- Answering ---------------------------------------------------------------------------------------------------
  private async at(q: Queryable, token: string, lock = false): Promise<Row> { const [r] = await q.query(`SELECT o.*, f.title, f.owner_id, outside_rule(f.owner_id) AS outside FROM forms o JOIN files f ON f.id = o.file_id WHERE o.token_hash = $1 AND f.trashed_at IS NULL${lock ? ' FOR UPDATE OF o' : ''}`, [hashToken(token)]); if (!r) throw gone(); return r; }
  private async shut(q: Queryable, r: Row, user: User | null, files = false): Promise<'closed' | 'early' | 'full' | 'account' | 'members' | 'done' | null> {
    const now = Date.now(); if (!r.open || (r.closes_at && +new Date(r.closes_at) <= now)) return 'closed'; if (r.opens_at && +new Date(r.opens_at) > now) return 'early'; if ((r.signed || files || r.outside !== 'all') && !user) return 'account'; if (r.outside === 'none' && !(await q.query('SELECT may_meet($1, $2) AS ok', [r.owner_id, user!.id]))[0]!.ok) return 'members';
    if (r.once) { const [had] = await q.query('SELECT 1 FROM form_answers WHERE file_id = $1 AND who = $2', [r.file_id, this.who(r.file_id, user!.id)]); if (had) return 'done'; }
    const [{ n } = { n: 0 }] = await q.query('SELECT count(*)::int AS n FROM form_answers WHERE file_id = $1', [r.file_id]); return n >= Math.min(r.most ?? MAX_ANSWERS, MAX_ANSWERS) || Number(r.bytes) > MAX_BYTES ? 'full' : null;
  }
  async door(token: string, user: User | null): Promise<Door> {
    const r = await this.at(this.db, token), form = readForm(await this.live.current(r.file_id)), signed = r.signed || wantsFiles(form), state = await this.shut(this.db, r, user, signed); if (state) return { state, title: form.meta.title, color: form.color, ...(state === 'early' ? { opens: new Date(r.opens_at).toISOString() } : {}) };
    return { state: 'open', id: r.file_id, form: openForm(form), signed, named: signed && r.named, once: r.once, name: signed ? user!.name : null };
  }
  /** The websites that may show the form inside a page of theirs, in the words of `frame-ancestors`. Never one that asks for an account: nobody should sign in inside a page of somebody else. */
  async framing(token: string): Promise<string | null> {
    const r = await this.at(this.db, token).catch(() => null); if (!r?.frames || r.signed || r.outside !== 'all' || wantsFiles(readForm(await this.live.current(r.file_id)))) return null;
    return r.frames.length ? (r.frames as string[]).flatMap((x) => [x, x.replace('://', '://www.')]).join(' ') : '*';
  }
  async picture(token: string, hash: string) { const r = await this.at(this.db, token), f = readForm(await this.live.current(r.file_id)); if (!r.open || ![f, ...f.questions].some((x) => x.picture?.hash === hash)) throw gone(); const a = await this.files.asset(r.file_id, hash); if (!a) throw gone(); return a; }
  /** Takes a file while the form is still being filled in. It counts against the storage of the owner. */
  async take(token: string, user: User, f: { id: string; question: string; name: string; data: Buffer }): Promise<SentFile> {
    const at = await this.at(this.db, token), form = readForm(await this.live.current(at.file_id)), state = await this.shut(this.db, at, user, true), q0 = form.questions.find((q) => q.id === f.question && q.type === 'file'), name = f.name.replace(/[\0-\x1f/\\]/g, ' ').trim().slice(-200) || 'file';
    if (state) throw new UserError(409, `form_${state}`, 'This form takes no more answers.'); if (!q0) throw new UserError(409, 'form_wrong', 'The form has changed. Load it again.'); if (!fitsKind(q0, name)) throw new UserError(422, 'wrong_kind', 'This kind of file is not asked for here.'); if (!f.data.length) throw new UserError(422, 'empty', 'This file is empty.');
    await this.db.tx(async (q) => {
      await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]); const [{ n } = { n: 0 }] = await q.query('SELECT count(*)::int AS n FROM answer_files WHERE user_id = $1', [user.id]); if (n >= MOST_WAITING) throw new UserError(429, 'too_many', 'You have chosen many files without sending them. Send your answers first.');
      await this.files.room(q, at.owner_id, f.data.length); await q.query('INSERT INTO answer_files (id, file_id, question, user_id, name, data) VALUES ($1, $2, $3, $4, $5, $6)', [f.id, at.file_id, f.question, user.id, name, f.data]);
    }); return { id: f.id, size: f.data.length, name };
  }
  async untake(user: string, id: string) { await this.db.query('DELETE FROM answer_files WHERE id = $1 AND user_id = $2', [id, user]); }
  async sweep() { await this.db.query(`DELETE FROM answer_files WHERE answer_id IS NULL AND made_at < now() - ${WAITING}`); }
  /** The files of an answer that is being sent, by the names and sizes the server knows. */
  private async chosen(q: Queryable, file: string, user: User | null, form: FormContent, data: Data): Promise<string[]> {
    const all: string[] = []; for (const x of form.questions) if (x.type === 'file' && data[x.id]) {
      const ids = filesIn(data[x.id]).map((f) => f.id), rows = user ? await q.query('SELECT id, name, length(data) AS size FROM answer_files WHERE id = ANY($1::uuid[]) AND file_id = $2 AND question = $3 AND user_id = $4 FOR UPDATE', [ids, file, x.id, user.id]) : [], by = new Map(rows.map((r) => [r.id as string, r]));
      if (by.size !== ids.length) throw new UserError(422, 'file_missing', 'A file you chose is not there any more. Take it away and choose it again.'); data[x.id] = ids.map((id) => asFile(by.get(id) as SentFile & Row)); all.push(...ids);
    } return all;
  }
  /** Keeps one answer. Sending it again, as a device does that did not hear back, keeps one and says the same. */
  async send(token: string, user: User | null, b: { id: string; seconds: number | null; data: unknown }): Promise<{ file: string; title: string; owner: string; notify: boolean; fresh: boolean; thanks: string; marks: Marks | null; right: Question[] | null; again: boolean }> {
    const form = readForm(await this.live.current((await this.at(this.db, token)).file_id)); return this.db.tx(async (q) => {
      const r = await this.at(q, token, true), after = (data: Data, fresh: boolean) => { const show = form.quiz && form.reveal; return { file: r.file_id, title: form.meta.title, owner: r.owner_id, notify: r.notify, fresh, thanks: form.thanks, marks: show ? marks(form, data) : null, right: show ? form.questions.filter(rightOf) : null, again: !r.once }; };
      const [had] = await q.query('SELECT data, file_id FROM form_answers WHERE id = $1', [b.id]); if (had) { if (had.file_id !== r.file_id) throw new UserError(409, 'id_taken', 'These answers could not be sent. Load the form again.'); return after(had.data, false); }
      const signed = r.signed || wantsFiles(form), state = await this.shut(q, r, user, signed); if (state) throw new UserError(state === 'account' ? 401 : 409, `form_${state}`, { closed: 'This form takes no more answers.', early: 'This form is not open yet.', full: 'This form has all the answers it can take.', account: 'Sign in to answer this form.', members: 'Only people of the organisation can answer this form.', done: 'You have answered this form already.' }[state]);
      const { data, problems } = check(form, b.data), wrong = Object.keys(problems).length; if (wrong) throw new UserError(422, 'form_wrong', wrong === 1 ? 'One answer needs another look. The form may have changed since you opened it.' : `${wrong} answers need another look. The form may have changed since you opened it.`); if (!Object.keys(data).length) throw new UserError(422, 'form_empty', 'Answer at least one question.');
      const sent = await this.chosen(q, r.file_id, user, form, data), text = JSON.stringify(data).replaceAll('\\u0000', ''); if (text.length > 100_000) throw new UserError(413, 'too_large', 'These answers are too long.');
      await q.query('WITH f AS (UPDATE forms SET numbered = numbered + 1 WHERE file_id = $2 RETURNING numbered) INSERT INTO form_answers (id, file_id, user_id, who, seconds, data, no) SELECT $1::uuid, $2::uuid, $3::uuid, $4::bytea, $5::int, $6::jsonb, numbered FROM f', [b.id, r.file_id, signed && r.named ? user!.id : null, r.once ? this.who(r.file_id, user!.id) : null, b.seconds, text]);
      if (sent.length) await q.query('UPDATE answer_files SET answer_id = $2, user_id = NULL WHERE id = ANY($1::uuid[])', [sent, b.id]);
      const asked = JSON.stringify(remember(r.asked, form, data)); await q.query('UPDATE forms SET bytes = bytes + $2, asked = $3 WHERE file_id = $1', [r.file_id, text.length, asked.replaceAll('\\u0000', '')]); return after(data, true);
    });
  }

  // ---- Reading the answers -----------------------------------------------------------------------------------------
  async answers(user: string, file: string, since: number): Promise<{ asked: Question[]; answers: Answer[]; more: boolean; count: number }> {
    await this.own(user, file); const [f] = await this.db.query('SELECT asked, (SELECT count(*)::int FROM form_answers WHERE file_id = $1) AS n FROM forms WHERE file_id = $1', [file]); if (!f) return { asked: [], answers: [], more: false, count: 0 };
    const rows = await this.db.query(`${ANSWER} AND a.n > $2 ORDER BY a.n LIMIT ${PAGE + 1}`, [file, since]); return { asked: f.asked, answers: rows.slice(0, PAGE).map(answer), more: rows.length > PAGE, count: f.n };
  }
  async all(file: string): Promise<{ asked: Question[]; answers: Answer[] }> { const [f] = await this.db.query('SELECT asked FROM forms WHERE file_id = $1', [file]); return { asked: f?.asked ?? [], answers: f ? (await this.db.query(`${ANSWER} ORDER BY a.n`, [file])).map(answer) : [] }; }
  /** A file that came with an answer. */
  async file(user: string, file: string, id: string): Promise<{ name: string; data: Buffer }> { await this.own(user, file); const [f] = await this.db.query('SELECT name, data FROM answer_files WHERE id = $1 AND file_id = $2 AND answer_id IS NOT NULL', [id, file]); if (!f) throw notFound('This file is not there any more.'); return { name: f.name, data: f.data }; }
  /** All of them, one after the other, named so that everyone's lie together. */
  async *sentFiles(file: string): AsyncGenerator<{ name: string; data: Buffer }> {
    for (const r of await this.db.query('SELECT x.id, x.name, a.no, u.name AS who FROM answer_files x JOIN form_answers a ON a.id = x.answer_id LEFT JOIN users u ON u.id = a.user_id WHERE x.file_id = $1 ORDER BY a.n, x.made_at', [file])) { const [f] = await this.db.query('SELECT data FROM answer_files WHERE id = $1', [r.id]); if (f) yield { name: `${String(r.no).padStart(3, '0')}${r.who ? ` ${r.who}` : ''} - ${r.name}`.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' '), data: f.data }; }
  }
  async grade(user: string, file: string, id: string, given: Record<string, number | null>) {
    await this.own(user, file); await this.db.tx(async (q) => { const [r] = await q.query('SELECT given FROM form_answers WHERE id = $1 AND file_id = $2 FOR UPDATE', [id, file]); if (!r) throw notFound('This answer was deleted.'); const next = { ...r.given }; for (const [k, v] of Object.entries(given)) if (v === null) delete next[k]; else next[k] = v; await q.query('UPDATE form_answers SET given = $2 WHERE id = $1', [id, JSON.stringify(next)]); });
  }
  /** Without a list: all of them. */
  async remove(user: string, file: string, ids: string[] | null) {
    const f = await this.own(user, file); if (ids === null && f.role !== 'owner') throw forbidden('Only the owner of this form can delete all answers.');
    await this.db.tx(async (q) => { const rows = ids ? await q.query('DELETE FROM form_answers WHERE file_id = $1 AND id = ANY($2) RETURNING 1', [file, ids]) : await q.query('DELETE FROM form_answers WHERE file_id = $1 RETURNING 1', [file]); await q.query('UPDATE forms SET bytes = (SELECT coalesce(sum(octet_length(data::text)), 0) FROM form_answers WHERE file_id = $1) WHERE file_id = $1', [file]); await record(q, 'answers_deleted', { user, file, detail: { count: rows.length } }); });
  }
  /** Everyone who may see the answers: they hear about new ones. */
  async readers(file: string): Promise<string[]> { const rows = await this.db.query("SELECT f.owner_id AS id FROM files f WHERE f.id = $1 UNION SELECT s.user_id FROM shares s WHERE s.file_id = $1 AND s.role = 'editor' UNION SELECT p.id FROM message_files x JOIN messages m ON m.id = x.message_id JOIN LATERAL people_of(m.chat_id) p ON true WHERE x.file_id = $1 AND x.role = 'editor' UNION SELECT f.owner_id FROM files x JOIN folder_path(x.folder_id) p ON true JOIN folders f ON f.id = p.id WHERE x.id = $1 UNION SELECT s.user_id FROM files x JOIN folder_path(x.folder_id) p ON true JOIN folder_shares s ON s.folder_id = p.id AND s.role = 'editor' WHERE x.id = $1 UNION SELECT m.user_id FROM group_shares s JOIN group_people m ON m.group_id = s.group_id WHERE s.role = 'editor' AND (s.file_id = $1 OR s.folder_id IN (SELECT p.id FROM files x, LATERAL folder_path(x.folder_id) p WHERE x.id = $1))", [file]); return rows.map((r) => r.id); }
  /** What a person answered in forms of others, for the copy of all their data. */
  async mine(user: string) { return this.db.query('SELECT f.title AS form, a.at, a.data, o.asked FROM form_answers a JOIN forms o ON o.file_id = a.file_id JOIN files f ON f.id = a.file_id WHERE a.user_id = $1 ORDER BY a.at', [user]); }
}
