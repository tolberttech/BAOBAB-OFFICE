/** Links with which people without an account ask to come into the calls of a chat. */
import { randomUUID } from 'node:crypto';
import { record } from './accounts.ts';
import type { Db } from './db.ts';
import { notFound, UserError } from './errors.ts';
import { decrypt, encrypt, hashToken, newToken } from './secrets.ts';
import type { Teams } from './teams.ts';

export interface GuestLink { token: string; expires: string; by: string }
export class Guests {
  private db: Db; private key: Buffer; private teams: Teams;
  constructor(db: Db, key: Buffer, teams: Teams) { this.db = db; this.key = key; this.teams = teams; }
  private async may(user: string, chat: string) { if (!(await this.teams.inChat(user, chat))) throw notFound('This chat does not exist, or you are not in it.'); const { no } = await this.teams.whyNoCall(user, chat); if (no) throw new UserError(403, 'no_call', no); }
  async link(user: string, chat: string): Promise<GuestLink | null> {
    await this.may(user, chat); const [r] = await this.db.query('SELECT l.*, u.name FROM call_links l JOIN users u ON u.id = l.created_by WHERE l.chat_id = $1 AND l.expires_at > now()', [chat]);
    return r && await this.teams.inChat(r.created_by, chat) ? { token: decrypt(this.key, r.token, `call:${r.id}`).toString(), expires: r.expires_at, by: r.name } : null;
  }
  /** Makes a link, or lets the one that is there work for so many days from now. One that has ended is not brought back: a new one takes its place. */
  async set(user: string, chat: string, days: number): Promise<GuestLink> {
    const old = await this.link(user, chat), id = randomUUID(), token = newToken();
    await this.db.tx(async (q) => {
      if (old) await q.query(`UPDATE call_links SET expires_at = now() + make_interval(days => $2::int) WHERE chat_id = $1`, [chat, days]);
      else { await q.query('DELETE FROM call_links WHERE chat_id = $1', [chat]); const [made] = await q.query(`INSERT INTO call_links (id, chat_id, token_hash, token, created_by, expires_at) VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6::int)) ON CONFLICT (chat_id) DO NOTHING RETURNING id`, [id, chat, hashToken(token), encrypt(this.key, Buffer.from(token), `call:${id}`), user, days]); if (made) await record(q, 'link_made', { user, detail: { chat } }); }
    });
    return (await this.link(user, chat))!;
  }
  async end(user: string, chat: string) { await this.may(user, chat); const gone = await this.db.query('DELETE FROM call_links WHERE chat_id = $1 RETURNING id', [chat]); if (gone.length) await record(this.db, 'link_removed', { user, detail: { chat } }); }
  /** What a link leads to. The one who made it must still be in the chat, and their organisation must still allow it. */
  async open(token: string): Promise<{ chat: string; by: string }> {
    const [r] = await this.db.query(`SELECT l.chat_id, l.created_by, u.name FROM call_links l JOIN users u ON u.id = l.created_by WHERE l.token_hash = $1 AND l.expires_at > now() AND outside_rule(l.created_by) = 'all' AND u.suspended_at IS NULL`, [hashToken(token)]);
    if (!r || (await this.teams.whyNoCall(r.created_by, r.chat_id)).no) throw notFound('This link does not work any more. Ask the person who sent it for a new one.'); return { chat: r.chat_id, by: r.name };
  }
}
