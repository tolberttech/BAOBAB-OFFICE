/** What people say about themselves in Teams, and messages that are sent later. */
import type { Db } from './db.ts';
import { notFound, UserError } from './errors.ts';
import type { Message, Teams } from './teams.ts';

export const STATES = ['free', 'busy', 'quiet', 'away'] as const;
export interface Status { state: (typeof STATES)[number]; words: string; until: string | null }
export class Statuses {
  private db: Db;
  constructor(db: Db) { this.db = db; }
  /** Those of these people who said something that still holds. */
  async of(users: string[]): Promise<Record<string, Status>> { return Object.fromEntries((await this.db.query('SELECT user_id, state, words, until FROM statuses WHERE user_id = ANY($1::uuid[]) AND (until IS NULL OR until > now())', [users])).map((r) => [r.user_id, { state: r.state, words: r.words, until: r.until && new Date(r.until).toISOString() }])); }
  /** Those of these people whose status follows their calls and their calendar. */
  async follow(users: string[]): Promise<string[]> { return (await this.db.query('SELECT id FROM users WHERE id = ANY($1::uuid[]) AND status_follows', [users])).map((r) => r.id); }
  async setFollow(user: string, on: boolean) { await this.db.query('UPDATE users SET status_follows = $2 WHERE id = $1', [user, on]); }
  async set(user: string, s: Status): Promise<Status | null> {
    if (s.state === 'free' && !s.words) { await this.db.query('DELETE FROM statuses WHERE user_id = $1', [user]); return null; }
    await this.db.query('INSERT INTO statuses (user_id, state, words, until) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id) DO UPDATE SET state = $2, words = $3, until = $4', [user, s.state, s.words, s.until]); return s;
  }
}

export interface Words { body: string; replyTo: string | null; mentions: string[]; everyone: boolean; files: { id: string; role: 'viewer' | 'editor' }[] }
export interface Plan extends Words { id: string; chat: string; at: string; problem: string | null }
const MOST = 100;
export class Planned {
  private db: Db; private teams: Teams; private busy: Promise<void> | null = null;
  constructor(db: Db, teams: Teams) { this.db = db; this.teams = teams; }
  async list(user: string): Promise<Plan[]> { return (await this.db.query('SELECT id, chat_id, data, send_at, problem FROM planned_messages WHERE user_id = $1 AND chat_id IN (SELECT c.id FROM chats_of($1) c) ORDER BY send_at, id', [user])).map((r) => ({ ...r.data, id: r.id, chat: r.chat_id, at: new Date(r.send_at).toISOString(), problem: r.problem })); }
  /** Plans a message, or changes one that waits. */
  async put(user: string, chat: string, id: string, at: Date, w: Words) {
    if (!await this.teams.inChat(user, chat)) throw notFound('This chat does not exist, or you are not in it.');
    if (+at < Date.now() - 60_000) throw new UserError(400, 'past', 'This time has passed. Choose a later one.'); if (+at > Date.now() + 366 * 86_400_000) throw new UserError(400, 'far', 'A message can be planned up to a year ahead.');
    await this.db.tx(async (q) => {
      await q.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user]); if ((await q.query('SELECT count(*)::int AS n FROM planned_messages WHERE user_id = $1 AND id <> $2', [user, id]))[0]!.n >= MOST) throw new UserError(400, 'full', 'You can plan 100 messages at a time.');
      if ((await q.query('SELECT 1 FROM messages WHERE id = $1', [id])).length) throw new UserError(409, 'sent', 'This message has been sent already.');
      const done = await q.query('INSERT INTO planned_messages (id, chat_id, user_id, data, send_at) VALUES ($1, $2, $3, $4::jsonb, $5) ON CONFLICT (id) DO UPDATE SET data = $4::jsonb, send_at = $5, problem = NULL WHERE planned_messages.user_id = $3 AND planned_messages.chat_id = $2 RETURNING id', [id, chat, user, JSON.stringify(w), at.toISOString()]); if (!done.length) throw new UserError(409, 'id_taken', 'This message could not be planned. Try again.');
    });
  }
  async drop(user: string, id: string) { await this.db.query('DELETE FROM planned_messages WHERE id = $1 AND user_id = $2', [id, user]); }
  /** Sends what is due. Two servers may try the same message: with its id it is still sent once. */
  look(sent: (m: Message | null, user: string) => Promise<unknown>, now = Date.now()): Promise<void> { return (this.busy ??= this.some(sent, now).finally(() => { this.busy = null; })); }
  private async some(sent: (m: Message | null, user: string) => Promise<unknown>, now: number) {
    for (const r of await this.db.query('SELECT p.id, p.chat_id, p.user_id, p.data, u.suspended_at FROM planned_messages p JOIN users u ON u.id = p.user_id WHERE p.problem IS NULL AND p.send_at <= $1 ORDER BY p.send_at LIMIT 200', [new Date(now).toISOString()])) {
      let m: Message | null = null; try { if (r.suspended_at) throw new UserError(403, 'suspended', 'Your access was ended before this message was due.'); m = await this.teams.post(r.user_id, r.chat_id, r.id, r.data, false); await this.db.query('DELETE FROM planned_messages WHERE id = $1', [r.id]); }
      catch (e) { if (!(e instanceof UserError)) throw e; await this.db.query('UPDATE planned_messages SET problem = $2 WHERE id = $1', [r.id, e.message]); }
      await sent(m, r.user_id);
    }
  }
  async close() { await this.busy?.catch(() => {}); }
}
