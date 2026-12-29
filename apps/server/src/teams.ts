/** Teams, channels and chats. Who may see a chat is decided in one place: the function chats_of in the database. */
import { randomUUID } from 'node:crypto';
import { record } from './accounts.ts';
import type { Db, Queryable, Row } from './db.ts';
import { forbidden, notFound, UserError } from './errors.ts';
import { clean } from './files.ts';

export type ChatKind = 'direct' | 'group' | 'channel';
export interface SentFile { /** Empty once the file was deleted. */ id: string | null; name: string; kind: string; role: 'viewer' | 'editor' | null }
/** What happened in a chat, told between the messages. */
export interface ChatEvent { did: 'made' | 'added' | 'removed' | 'left' | 'renamed' | 'called'; people?: string[]; name?: string; /** Of a call: how long, how many people were in it, and whether it began with a camera. */ seconds?: number; count?: number; video?: boolean }
/** choices[n] was chosen by votes[n]. In a secret poll nobody is named: how many chose is known at once, how often each choice was chosen only when it has ended. `mine` is given only to the person who chose. */
export interface Poll { choices: string[]; many: boolean; closed: boolean; votes: string[][]; secret?: true; people?: number; counts?: number[]; mine?: number[] }
export interface Message { id: string; chat: string; n: number; rev: number; by: string | null; name: string | null; body: string; event: ChatEvent | null; replyTo: string | null; mentions: string[]; everyone: boolean; at: string; edited: boolean; deleted: boolean; files: SentFile[]; reactions: { emoji: string; by: string[] }[]; poll: Poll | null; pinned: boolean }
export interface Person { id: string; name: string }
export interface Chat { id: string; kind: ChatKind; team: string | null; name: string; about: string; closed: boolean; main: boolean; createdBy: string | null; /** Not given for channels that are open to the whole team. */ people: Person[] | null; /** Up to where the others have read, in chats without a team. */ reads: Record<string, number>; readTo: number; unread: number; mentioned: number; muted: boolean; pinned: boolean; blocked: boolean; /** Notes to oneself. */ self: boolean; last: { n: number; name: string | null; by: string | null; body: string; files: number; event: ChatEvent | null; at: string } | null; at: string }
export interface Team { id: string; name: string; about: string; people: (Person & { role: 'owner' | 'member' })[] }

/** People somebody shares a chat, a team, a file or a calendar with, or invited, or was invited by. */
const CIRCLE = `SELECT p.id FROM chats_of($1) c, LATERAL people_of(c.id) p UNION SELECT s.user_id FROM shares s JOIN files f ON f.id = s.file_id WHERE f.owner_id = $1 UNION SELECT f.owner_id FROM shares s JOIN files f ON f.id = s.file_id WHERE s.user_id = $1
  UNION SELECT p.user_id FROM calendar_people p JOIN calendars c ON c.id = p.calendar_id WHERE c.owner_id = $1 UNION SELECT c.owner_id FROM calendar_people p JOIN calendars c ON c.id = p.calendar_id WHERE p.user_id = $1 AND c.owner_id IS NOT NULL
  UNION SELECT g.user_id FROM guests g JOIN events e ON e.id = g.event_id WHERE e.created_by = $1 UNION SELECT e.created_by FROM guests g JOIN events e ON e.id = g.event_id WHERE g.user_id = $1 AND e.created_by IS NOT NULL
  UNION SELECT c.id FROM users c JOIN users me ON me.org_id = c.org_id WHERE me.id = $1 AND c.suspended_at IS NULL`;
const PAGE = 40, SYNC = 500, MAX_PEOPLE = 500;
const MESSAGE = `SELECT m.id, m.chat_id, m.n::float8 AS n, m.rev::float8 AS rev, m.user_id, u.name, m.body, m.event, m.reply_to, m.mentions, m.everyone, m.created_at, m.edited_at, m.deleted_at, m.poll, m.pinned_at,
  CASE WHEN m.poll IS NOT NULL THEN (SELECT json_agg(json_build_object('c', v.choice, 'u', v.user_id)) FROM votes v WHERE v.message_id = m.id) END AS votes,
  (SELECT json_agg(json_build_object('id', f.file_id, 'name', f.name, 'kind', f.kind, 'role', f.role) ORDER BY f.n) FROM message_files f WHERE f.message_id = m.id) AS files,
  (SELECT json_agg(json_build_object('emoji', r.emoji, 'by', r.by) ORDER BY r.first) FROM (SELECT emoji, json_agg(user_id ORDER BY created_at) AS by, min(created_at) AS first FROM reactions WHERE message_id = m.id GROUP BY emoji) r) AS reactions
  FROM messages m LEFT JOIN users u ON u.id = m.user_id`;
const list = (v: unknown): string[] => (Array.isArray(v) ? v : String(v ?? '').replace(/[{}]/g, '').split(',').filter(Boolean));
const message = (r: Row): Message => ({ id: r.id, chat: r.chat_id, n: r.n, rev: r.rev, by: r.user_id, name: r.name, body: r.body, event: r.event, replyTo: r.reply_to, mentions: list(r.mentions), everyone: r.everyone, at: r.created_at, edited: !!r.edited_at, deleted: !!r.deleted_at, files: r.files ?? [], reactions: r.reactions ?? [], pinned: !!r.pinned_at, poll: r.poll ? pollOf(r.poll, r.votes ?? []) : null });
function pollOf(poll: Poll, votes: { c: number; u: string }[]): Poll {
  const by = poll.choices.map((_, i) => votes.flatMap((v) => (v.c === i ? [v.u] : []))); if (!poll.secret) return { ...poll, votes: by };
  return { ...poll, votes: by.map(() => []), people: new Set(votes.map((v) => v.u)).size, ...(poll.closed ? { counts: by.map((v) => v.length) } : {}) };
}
/** A message for one person: in a secret poll with what they chose themselves. */
const seen = (user: string) => (r: Row): Message => { const m = message(r); return m.poll?.secret ? { ...m, poll: { ...m.poll, mine: ((r.votes ?? []) as { c: number; u: string }[]).filter((v) => v.u === user).map((v) => v.c).sort((a, b) => a - b) } } : m; };
const gone = () => notFound('This chat does not exist, or you are not in it.');

export class Teams {
  private db: Db;
  constructor(db: Db) { this.db = db; }

  private async access(q: Queryable, user: string, chat: string): Promise<Row> {
    const [r] = await q.query('SELECT c.*, t.role AS team_role FROM chats c LEFT JOIN team_members t ON t.team_id = c.team_id AND t.user_id = $1 WHERE c.id = $2 AND c.id IN (SELECT x.id FROM chats_of($1) x)', [user, chat]);
    if (!r) throw gone(); return r;
  }
  private async team(q: Queryable, user: string, team: string, need: 'member' | 'owner' = 'member'): Promise<Row> {
    const [r] = await q.query('SELECT t.*, m.role FROM teams t JOIN team_members m ON m.team_id = t.id AND m.user_id = $1 WHERE t.id = $2', [user, team]);
    if (!r) throw notFound('This team does not exist, or you are not in it.'); if (need === 'owner' && r.role !== 'owner') throw forbidden('Only an owner of this team can do that.'); return r;
  }
  /** Everyone who sees a chat now. */
  async people(chat: string): Promise<string[]> { return (await this.db.query('SELECT id FROM people_of($1)', [chat])).map((r) => r.id); }
  async teamPeople(team: string): Promise<string[]> { return (await this.db.query('SELECT user_id FROM team_members WHERE team_id = $1', [team])).map((r) => r.user_id); }
  /** Everyone who shares a chat or a team with this person. Only they learn that somebody is here. */
  async known(user: string): Promise<string[]> { return (await this.db.query(`SELECT DISTINCT p.id FROM chats_of($1) c, LATERAL people_of(c.id) p WHERE p.id <> $1`, [user])).map((r) => r.id); }
  /** Whether one of the two people of a chat has blocked the other. */
  private async apart(q: Queryable, user: string, chat: string, kind: ChatKind) { return kind === 'direct' && (await q.query('SELECT 1 FROM blocks b JOIN chat_members m ON m.chat_id = $2 AND m.user_id IN (b.user_id, b.other_id) AND m.user_id <> $1 WHERE $1 IN (b.user_id, b.other_id)', [user, chat])).length > 0; }
  /** The reason why this person cannot call here, if there is one, and the name to show there. */
  async whyNoCall(user: string, chat: string): Promise<{ no?: string; name: string }> {
    const c = await this.access(this.db, user, chat).catch(() => null), [u] = await this.db.query('SELECT name FROM users WHERE id = $1', [user]); if (!c || !u) return { no: 'This chat does not exist, or you are not in it.', name: '' };
    return { name: u.name, ...(await this.apart(this.db, user, chat, c.kind) ? { no: 'This call is not possible, because one of you has blocked the other.' } : {}) };
  }
  /** Writes down that there was a call. */
  async called(chat: string, by: string, event: ChatEvent): Promise<Message | null> { const id = await this.db.tx(async (q) => ((await q.query('SELECT 1 FROM chats c, users u WHERE c.id = $1 AND u.id = $2', [chat, by])).length ? this.tellEvent(q, chat, by, event) : null)); return id ? message((await this.db.query(`${MESSAGE} WHERE m.id = $1`, [id]))[0]!) : null; }
  async inChat(user: string, chat: string): Promise<boolean> { return this.access(this.db, user, chat).then(() => true, () => false); }

  // ---- Lists -------------------------------------------------------------------------------------------------------------

  async overview(user: string, only?: string): Promise<Chat[]> {
    const rows = await this.db.query(`SELECT c.*, coalesce(s.read_to, 0)::float8 AS read_to, coalesce(s.muted, false) AS muted, coalesce(s.pinned, false) AS pinned,
      CASE WHEN c.kind <> 'channel' OR c.closed THEN (SELECT json_agg(json_build_object('id', u.id, 'name', u.name) ORDER BY u.name) FROM people_of(c.id) p JOIN users u ON u.id = p.id) END AS people,
      CASE WHEN c.kind <> 'channel' THEN (SELECT json_object_agg(x.user_id, x.read_to) FROM chat_state x JOIN chat_members y ON y.chat_id = x.chat_id AND y.user_id = x.user_id WHERE x.chat_id = c.id AND x.user_id <> $1) END AS reads,
      c.kind = 'direct' AND EXISTS (SELECT 1 FROM blocks b JOIN chat_members y ON y.user_id = b.other_id AND y.chat_id = c.id WHERE b.user_id = $1) AS blocked,
      (SELECT count(*) FROM messages m WHERE m.chat_id = c.id AND m.n > coalesce(s.read_to, 0) AND m.user_id IS DISTINCT FROM $1 AND m.deleted_at IS NULL AND m.event IS NULL)::int AS unread,
      (SELECT count(*) FROM messages m LEFT JOIN messages o ON o.id = m.reply_to WHERE m.chat_id = c.id AND m.n > coalesce(s.read_to, 0) AND m.user_id IS DISTINCT FROM $1 AND m.deleted_at IS NULL AND (m.everyone OR $1::uuid = ANY(m.mentions) OR o.user_id = $1))::int AS mentioned,
      l.last FROM chats c LEFT JOIN chat_state s ON s.chat_id = c.id AND s.user_id = $1
      LEFT JOIN LATERAL (SELECT json_build_object('n', m.n, 'by', m.user_id, 'name', u.name, 'body', left(m.body, 200), 'event', m.event, 'at', m.created_at, 'files', (SELECT count(*) FROM message_files f WHERE f.message_id = m.id)) AS last FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.chat_id = c.id AND m.deleted_at IS NULL ORDER BY m.n DESC LIMIT 1) l ON true
      WHERE c.id IN (SELECT x.id FROM chats_of($1) x) ${only ? 'AND c.id = $2' : ''} ORDER BY c.created_at`, only ? [user, only] : [user]);
    return rows.map((r) => ({ id: r.id, kind: r.kind, team: r.team_id, name: r.name, about: r.about, closed: r.closed, main: r.main, createdBy: r.created_by, people: r.people ?? null, reads: r.reads ?? {}, readTo: r.read_to, unread: r.unread, mentioned: r.mentioned, muted: r.muted, pinned: r.pinned, blocked: r.blocked, self: r.pair === `${user} ${user}`, last: r.last && { ...r.last, at: new Date(r.last.at).toISOString() }, at: r.created_at }));
  }
  async chat(user: string, id: string): Promise<Chat> { const [c] = await this.overview(user, id); if (!c) throw gone(); return c; }
  async teams(user: string): Promise<Team[]> {
    return (await this.db.query(`SELECT t.id, t.name, t.about, (SELECT json_agg(json_build_object('id', u.id, 'name', u.name, 'role', m.role) ORDER BY m.role DESC, u.name) FROM team_members m JOIN users u ON u.id = m.user_id WHERE m.team_id = t.id) AS people FROM teams t WHERE t.id IN (SELECT team_id FROM team_members WHERE user_id = $1) ORDER BY t.name, t.id`, [user])) as Team[];
  }
  async rev(): Promise<number> { const [r] = await this.db.query('SELECT coalesce(max(rev), 0)::float8 AS n FROM messages'); return r!.n; }
  /** Messages that are new or changed since a device last asked, or null when there are too many: the device then starts afresh. */
  async since(user: string, rev: number): Promise<Message[] | null> { const rows = await this.db.query(`${MESSAGE} WHERE m.rev > $2 AND m.chat_id IN (SELECT x.id FROM chats_of($1) x) ORDER BY m.rev LIMIT ${SYNC + 1}`, [user, rev]); return rows.length > SYNC ? null : rows.map(seen(user)); }
  /** In a channel a page is a number of posts with all their answers. In other chats it is simply the messages. */
  async messages(user: string, chat: string, before: number | null): Promise<{ messages: Message[]; more: boolean }> {
    const c = await this.access(this.db, user, chat), posts = c.kind === 'channel', rows = await this.db.query(`${MESSAGE} WHERE m.chat_id = $1 AND ($2::float8 IS NULL OR m.n < $2) ${posts ? 'AND m.reply_to IS NULL' : ''} ORDER BY m.n DESC LIMIT ${PAGE + 1}`, [chat, before]), page = rows.slice(0, PAGE);
    const answers = posts && page.length ? await this.db.query(`${MESSAGE} WHERE m.chat_id = $1 AND m.reply_to IN (SELECT p.id FROM messages p WHERE p.chat_id = $1 AND p.reply_to IS NULL AND p.n >= $2 AND ($3::float8 IS NULL OR p.n < $3)) ORDER BY m.n LIMIT 2000`, [chat, page.at(-1)!.n, before]) : [];
    return { messages: [...page.reverse(), ...answers].map(seen(user)), more: rows.length > PAGE };
  }
  async message(user: string, id: string): Promise<Message> { const [r] = await this.db.query(`${MESSAGE} WHERE m.id = $2 AND m.chat_id IN (SELECT x.id FROM chats_of($1) x)`, [user, id]); if (!r) throw notFound('This message does not exist.'); return seen(user)(r); }
  async search(user: string, text: string, chat?: string): Promise<Message[]> {
    const words = text.match(/[\p{L}\p{N}]+/gu)?.slice(0, 12); if (!words) return [];
    return (await this.db.query(`${MESSAGE} WHERE m.words @@ to_tsquery('simple', $2) AND m.deleted_at IS NULL AND m.chat_id IN (SELECT x.id FROM chats_of($1) x) AND ($3::uuid IS NULL OR m.chat_id = $3) ORDER BY m.n DESC LIMIT 50`, [user, words.map((w, i) => `'${w}'${i === words.length - 1 ? ':*' : ''}`).join(' & '), chat ?? null])).map(seen(user));
  }
  /** Where somebody spoke to this person: mentions, answers and reactions to their messages. */
  async activity(user: string): Promise<Message[]> {
    return (await this.db.query(`${MESSAGE} LEFT JOIN messages o ON o.id = m.reply_to WHERE m.chat_id IN (SELECT x.id FROM chats_of($1) x) AND m.deleted_at IS NULL AND ((m.user_id IS DISTINCT FROM $1 AND (m.everyone OR $1::uuid = ANY(m.mentions) OR o.user_id = $1)) OR (m.user_id = $1 AND EXISTS (SELECT 1 FROM reactions r WHERE r.message_id = m.id AND r.user_id <> $1))) ORDER BY m.rev DESC LIMIT 50`, [user])).map(seen(user));
  }
  async files(user: string, chat: string) {
    await this.access(this.db, user, chat);
    return (await this.db.query(`SELECT DISTINCT ON (f.file_id) f.file_id AS id, f.kind, coalesce(g.title, f.name) AS name, u.name AS by, m.created_at AS at, m.id AS message FROM message_files f JOIN messages m ON m.id = f.message_id JOIN files g ON g.id = f.file_id AND g.trashed_at IS NULL LEFT JOIN users u ON u.id = m.user_id WHERE m.chat_id = $1 ORDER BY f.file_id, m.n DESC`, [chat])).sort((a, b) => +new Date(b.at) - +new Date(a.at));
  }
  /** Finds people this person already works with by name, and anybody by their complete email address. */
  async find(user: string, text: string): Promise<(Person & { email: string })[]> {
    const q = text.trim().toLowerCase();
    return (await this.db.query(`SELECT u.id, u.name, u.email FROM users u WHERE u.id <> $1 AND (u.email = $2 OR (strpos(lower(u.name), $2) > 0 AND u.id IN (${CIRCLE}))) ORDER BY u.name LIMIT 20`, [user, q])) as (Person & { email: string })[];
  }

  // ---- Making and changing chats ---------------------------------------------------------------------------------------------

  /** People can be named by id only when this person already knows them; others by their email. */
  async resolve(q: Queryable, user: string, people: string[]): Promise<Person[]> {
    const known = new Set([user, ...(await q.query(CIRCLE, [user])).map((r) => r.id)]), out = new Map<string, Person>();
    for (const p of people.slice(0, 200)) {
      const mail = p.includes('@'), [u] = await q.query(`SELECT id, name FROM users WHERE ${mail ? 'email = $1' : 'id = $1::uuid'}`, [mail ? p.toLowerCase() : p]);
      if (!u || (!mail && !known.has(u.id))) throw new UserError(404, 'no_account', mail ? `Nobody has a Baobab account with the email ${p} yet. Ask them to register first.` : 'One of these people was not found.');
      if ((await q.query('SELECT 1 FROM blocks WHERE user_id = $1 AND other_id = $2', [u.id, user])).length) throw forbidden(`${u.name} cannot be added by you.`); out.set(u.id, u as Person);
    }
    return [...out.values()];
  }
  private async tellEvent(q: Queryable, chat: string, user: string, event: ChatEvent): Promise<string> { const id = randomUUID(); await this.order(q); await q.query(`INSERT INTO messages (id, chat_id, n, rev, user_id, event) SELECT $1, $2, x.n, x.n, $3, $4::jsonb FROM (SELECT nextval('message_rev') AS n) x`, [id, chat, user, JSON.stringify(event)]); return id; }
  /** Numbers must become visible in their order, or a device asking for news could miss one. */
  private async order(q: Queryable) { await q.query('SELECT pg_advisory_xact_lock(724005)'); }

  async create(user: string, b: { id: string; kind: ChatKind; people: string[]; name: string; team: string | null; closed: boolean }): Promise<string> {
    return this.db.tx(async (q) => {
      const [same] = await q.query('SELECT created_by FROM chats WHERE id = $1', [b.id]); if (same) { if (same.created_by !== user) throw new UserError(409, 'id_taken', 'This chat could not be made. Try again.'); return b.id; }
      const people = await this.resolve(q, user, b.people), add = async (all: string[]) => { for (const p of all) await q.query('INSERT INTO chat_members (chat_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [b.id, p]); };
      if (b.kind === 'direct') {
        if (people.length !== 1) throw new UserError(400, 'people', 'Choose one person.'); const pair = [user, people[0]!.id].sort().join(' ');
        const [made] = await q.query(`INSERT INTO chats (id, kind, pair, created_by) VALUES ($1, 'direct', $2, $3) ON CONFLICT (pair) DO NOTHING RETURNING id`, [b.id, pair, user]);
        if (!made) { const [there] = await q.query('SELECT id FROM chats WHERE pair = $1', [pair]); return there!.id; } await add([user, people[0]!.id]); return b.id;
      }
      if (b.kind === 'channel') {
        if (!b.team) throw new UserError(400, 'team', 'Choose a team.'); await this.team(q, user, b.team); if (!b.name) throw new UserError(400, 'name', 'Give the channel a name.');
        const inside = new Set((await q.query('SELECT user_id FROM team_members WHERE team_id = $1', [b.team])).map((r) => r.user_id)); if (people.some((p) => !inside.has(p.id))) throw new UserError(400, 'people', 'Only people of the team can be in its channels.');
        await q.query(`INSERT INTO chats (id, kind, team_id, name, closed, created_by) VALUES ($1, 'channel', $2, $3, $4, $5)`, [b.id, b.team, clean(b.name), b.closed, user]); if (b.closed) await add([user, ...people.map((p) => p.id)]);
      } else { if (!people.some((p) => p.id !== user)) throw new UserError(400, 'people', 'Choose at least one person.'); await q.query(`INSERT INTO chats (id, kind, name, created_by) VALUES ($1, 'group', $2, $3)`, [b.id, clean(b.name), user]); await add([user, ...people.map((p) => p.id)]); }
      await this.tellEvent(q, b.id, user, { did: 'made', ...(b.name ? { name: clean(b.name) } : {}) }); await record(q, 'chat_made', { user, detail: { kind: b.kind, name: b.name } }); return b.id;
    });
  }
  async change(user: string, chat: string, b: { name?: string; about?: string; muted?: boolean; pinned?: boolean; blocked?: boolean }) {
    await this.db.tx(async (q) => {
      const c = await this.access(q, user, chat);
      if (b.name !== undefined || b.about !== undefined) {
        if (c.kind === 'direct' || c.main) throw forbidden(c.main ? 'The first channel of a team keeps its name.' : 'A chat between two people has no name of its own.'); if (c.kind === 'channel' && c.team_role !== 'owner' && c.created_by !== user) throw forbidden('Only an owner of the team, or who made the channel, can do that.');
        if (c.kind === 'channel' && b.name === '') throw new UserError(400, 'name', 'Give the channel a name.');
        await q.query('UPDATE chats SET name = coalesce($2, name), about = coalesce($3, about) WHERE id = $1', [chat, b.name === undefined ? null : clean(b.name), b.about === undefined ? null : clean(b.about)]); if (b.name !== undefined && b.name !== c.name) await this.tellEvent(q, chat, user, { did: 'renamed', name: clean(b.name) });
      }
      if (b.muted !== undefined || b.pinned !== undefined) await q.query('INSERT INTO chat_state (user_id, chat_id, muted, pinned) VALUES ($1, $2, coalesce($3, false), coalesce($4, false)) ON CONFLICT (user_id, chat_id) DO UPDATE SET muted = coalesce($3, chat_state.muted), pinned = coalesce($4, chat_state.pinned)', [user, chat, b.muted ?? null, b.pinned ?? null]);
      if (b.blocked !== undefined) { if (c.kind !== 'direct') throw new UserError(400, 'kind', 'Only a person can be blocked.'); await q.query(b.blocked ? 'INSERT INTO blocks (user_id, other_id) SELECT $1::uuid, user_id FROM chat_members WHERE chat_id = $2 AND user_id <> $1::uuid ON CONFLICT DO NOTHING' : 'DELETE FROM blocks WHERE user_id = $1::uuid AND other_id IN (SELECT user_id FROM chat_members WHERE chat_id = $2)', [user, chat]); }
    });
  }
  async addPeople(user: string, chat: string, people: string[]) {
    await this.db.tx(async (q) => {
      const c = await this.access(q, user, chat); if (c.kind === 'direct') throw new UserError(400, 'kind', 'Start a group to talk with more people.'); if (c.kind === 'channel' && !c.closed) throw new UserError(400, 'kind', 'Everyone in the team is in this channel. Add people to the team.');
      const found = await this.resolve(q, user, people), added: string[] = []; if (c.kind === 'channel') { const inside = new Set((await q.query('SELECT user_id FROM team_members WHERE team_id = $1', [c.team_id])).map((r) => r.user_id)); if (found.some((p) => !inside.has(p.id))) throw new UserError(400, 'people', 'Only people of the team can be in its channels.'); }
      const [{ n }] = await q.query('SELECT count(*)::int AS n FROM chat_members WHERE chat_id = $1', [chat]) as [{ n: number }]; if (n + found.length > MAX_PEOPLE) throw new UserError(400, 'full', `A chat can have ${MAX_PEOPLE} people.`);
      for (const p of found) if ((await q.query('INSERT INTO chat_members (chat_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING user_id', [chat, p.id])).length) added.push(p.name); if (added.length) await this.tellEvent(q, chat, user, { did: 'added', people: added });
    });
  }
  async removePerson(user: string, chat: string, other: string) {
    await this.db.tx(async (q) => {
      const c = await this.access(q, user, chat); if (c.kind === 'direct') throw new UserError(400, 'kind', 'A chat between two people cannot be left. Mute it instead.'); if (c.kind === 'channel' && !c.closed) throw new UserError(400, 'kind', 'Leave the team to leave this channel.');
      if (other !== user && c.created_by !== user && c.team_role !== 'owner') throw forbidden('Only the person who made this chat can remove others.');
      const [p] = await q.query('DELETE FROM chat_members m USING users u WHERE m.chat_id = $1 AND m.user_id = $2 AND u.id = m.user_id RETURNING u.name', [chat, other]); if (!p) return; await this.tellEvent(q, chat, user, other === user ? { did: 'left' } : { did: 'removed', people: [p.name] });
      if (c.kind === 'group' || c.closed) await q.query('DELETE FROM chats WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM chat_members WHERE chat_id = $1)', [chat]);
    });
  }
  async removeChannel(user: string, chat: string) { const c = await this.access(this.db, user, chat); if (c.kind !== 'channel') throw new UserError(400, 'kind', 'Leave this chat instead.'); if (c.main) throw forbidden('The first channel stays as long as the team does.'); if (c.team_role !== 'owner') throw forbidden('Only an owner of this team can do that.'); await this.db.query('DELETE FROM chats WHERE id = $1', [chat]); await record(this.db, 'channel_deleted', { user, detail: { name: c.name } }); }

  // ---- Teams ---------------------------------------------------------------------------------------------------------------------

  async createTeam(user: string, id: string, name: string, about: string, people: string[], first: string) {
    await this.db.tx(async (q) => {
      const [same] = await q.query('SELECT m.role FROM teams t LEFT JOIN team_members m ON m.team_id = t.id AND m.user_id = $2 WHERE t.id = $1', [id, user]); if (same) { if (same.role !== 'owner') throw new UserError(409, 'id_taken', 'This team could not be made. Try again.'); return; }
      const all = await this.resolve(q, user, people), chat = randomUUID(); await q.query('INSERT INTO teams (id, name, about) VALUES ($1, $2, $3)', [id, clean(name), clean(about)]); await q.query(`INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'owner')`, [id, user]);
      for (const p of all) await q.query(`INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`, [id, p.id]);
      await q.query(`INSERT INTO chats (id, kind, team_id, name, main, created_by) VALUES ($1, 'channel', $2, $3, true, $4)`, [chat, id, clean(first), user]); await this.tellEvent(q, chat, user, { did: 'made', name: clean(name) }); await record(q, 'team_made', { user, detail: { name } });
    });
  }
  async changeTeam(user: string, id: string, b: { name?: string; about?: string }) { await this.team(this.db, user, id, 'owner'); await this.db.query('UPDATE teams SET name = coalesce($2, name), about = coalesce($3, about) WHERE id = $1', [id, b.name === undefined ? null : clean(b.name), b.about === undefined ? null : clean(b.about)]); }
  async addToTeam(user: string, id: string, people: string[]) {
    await this.db.tx(async (q) => {
      await this.team(q, user, id, 'owner'); const found = await this.resolve(q, user, people), added: string[] = [];
      for (const p of found) if ((await q.query(`INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING RETURNING user_id`, [id, p.id])).length) added.push(p.name);
      const [main] = await q.query('SELECT id FROM chats WHERE team_id = $1 AND main', [id]); if (added.length && main) await this.tellEvent(q, main.id, user, { did: 'added', people: added }); await record(q, 'team_people_added', { user, detail: { team: id, people: added } });
    });
  }
  async setTeamRole(user: string, id: string, other: string, role: 'owner' | 'member') { await this.db.tx(async (q) => { await this.team(q, user, id, 'owner'); await q.query('UPDATE team_members SET role = $3 WHERE team_id = $1 AND user_id = $2', [id, other, role]); await this.keepOwner(q, id); }); }
  async leaveTeam(user: string, id: string, other: string) {
    await this.db.tx(async (q) => {
      await this.team(q, user, id, other === user ? 'member' : 'owner'); const [p] = await q.query('DELETE FROM team_members m USING users u WHERE m.team_id = $1 AND m.user_id = $2 AND u.id = m.user_id RETURNING u.name', [id, other]); if (!p) return;
      await q.query('DELETE FROM chat_members WHERE user_id = $2 AND chat_id IN (SELECT id FROM chats WHERE team_id = $1)', [id, other]); if (other === user) await q.query('DELETE FROM teams WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id = $1)', [id]); else await record(q, 'team_person_removed', { user, detail: { team: id, name: p.name } });
      const [main] = await q.query('SELECT id FROM chats WHERE team_id = $1 AND main', [id]); if (main) { await this.tellEvent(q, main.id, user, other === user ? { did: 'left' } : { did: 'removed', people: [p.name] }); await this.keepOwner(q, id); }
    });
  }
  async removeTeam(user: string, id: string) { const t = await this.team(this.db, user, id, 'owner'); await this.db.query('DELETE FROM teams WHERE id = $1', [id]); await record(this.db, 'team_deleted', { user, detail: { name: t.name } }); }
  /** A team always has somebody who can look after it: the one who has been in it longest. */
  private async keepOwner(q: Queryable, id: string) { await q.query(`UPDATE team_members SET role = 'owner' WHERE team_id = $1 AND NOT EXISTS (SELECT 1 FROM team_members WHERE team_id = $1 AND role = 'owner') AND user_id = (SELECT user_id FROM team_members WHERE team_id = $1 ORDER BY created_at, user_id LIMIT 1)`, [id]); }
  /** After an account was deleted: chats and teams without anybody go, and teams without an owner get one. */
  async tidy() { await this.db.tx(async (q) => { await q.query(`DELETE FROM chats c WHERE (c.kind <> 'channel' OR c.closed) AND NOT EXISTS (SELECT 1 FROM chat_members m WHERE m.chat_id = c.id)`); await q.query('DELETE FROM teams t WHERE NOT EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id)'); for (const t of await q.query(`SELECT id FROM teams t WHERE NOT EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id AND m.role = 'owner')`)) await this.keepOwner(q, t.id); }); }

  // ---- Messages --------------------------------------------------------------------------------------------------------------------

  /** The browser chooses the id, so a message that was sent twice over a bad connection appears once. */
  async post(user: string, chat: string, id: string, b: { body: string; replyTo: string | null; mentions: string[]; everyone: boolean; files: { id: string; role: 'viewer' | 'editor' }[]; poll?: { choices: string[]; many: boolean; secret?: boolean } | null }, /** Whoever writes has read what is there. Not so when it was planned before. */ reads = true): Promise<Message> {
    await this.db.tx(async (q) => {
      const c = await this.access(q, user, chat); if (await this.apart(q, user, chat, c.kind)) throw forbidden('This message cannot be sent, because one of you has blocked the other.');
      let reply: string | null = null; if (b.replyTo) { const [r] = await q.query('SELECT id, reply_to FROM messages WHERE id = $1 AND chat_id = $2', [b.replyTo, chat]); /* In a channel everything under a post answers the post itself. */ reply = r ? (c.kind === 'channel' ? r.reply_to ?? r.id : r.id) : null; }
      const inside = new Set((await q.query('SELECT id FROM people_of($1)', [chat])).map((r) => r.id)); await this.order(q);
      const [made] = await q.query(`INSERT INTO messages (id, chat_id, n, rev, user_id, body, reply_to, mentions, everyone, poll) SELECT $1, $2, x.n, x.n, $3, $4, $5, $6::uuid[], $7, $8::jsonb FROM (SELECT nextval('message_rev') AS n) x ON CONFLICT (id) DO NOTHING RETURNING id`, [id, chat, user, clean(b.body), reply, b.mentions.filter((m) => inside.has(m)), b.everyone && c.kind !== 'direct', b.poll ? JSON.stringify({ choices: b.poll.choices.map(clean), many: b.poll.many, closed: false, ...(b.poll.secret ? { secret: true } : {}) }) : null]);
      if (!made) { const [there] = await q.query('SELECT user_id, chat_id FROM messages WHERE id = $1', [id]); if (there?.user_id !== user || there.chat_id !== chat) throw new UserError(409, 'id_taken', 'This message could not be sent. Try again.'); return; }
      for (const [n, f] of b.files.entries()) {
        // Only the owner of a file can open it to others. Anyone else sends a card that opens for those who may.
        const [x] = await q.query(`SELECT f.id, f.title, f.kind, f.owner_id FROM files f LEFT JOIN shares_of($1) s ON s.file_id = f.id LEFT JOIN folders_of($1) d ON d.id = f.folder_id WHERE f.id = $2 AND f.trashed_at IS NULL AND (f.owner_id = $1 OR s.role IS NOT NULL OR d.role IS NOT NULL)`, [user, f.id]); if (!x) throw notFound();
        await q.query('INSERT INTO message_files (message_id, n, file_id, name, kind, role) VALUES ($1, $2, $3, $4, $5, $6)', [id, n, x.id, x.title, x.kind, x.owner_id === user ? f.role : null]); if (x.owner_id === user) await record(q, 'sent_in_chat', { user, file: x.id, detail: { role: f.role } });
      }
      if (reads) await this.mark(q, user, chat);
    });
    return this.message(user, id);
  }
  private async mark(q: Queryable, user: string, chat: string, to?: number) { await q.query('INSERT INTO chat_state (user_id, chat_id, read_to) VALUES ($1, $2, least(coalesce($3::float8::bigint, 9007199254740991), (SELECT coalesce(max(n), 0) FROM messages WHERE chat_id = $2))) ON CONFLICT (user_id, chat_id) DO UPDATE SET read_to = greatest(chat_state.read_to, excluded.read_to)', [user, chat, to ?? null]); }
  async read(user: string, chat: string, to: number) { await this.access(this.db, user, chat); await this.mark(this.db, user, chat, to); }
  private async own(q: Queryable, user: string, chat: string, id: string, others: boolean): Promise<Row> {
    const c = await this.access(q, user, chat), [m] = await q.query('SELECT * FROM messages WHERE id = $1 AND chat_id = $2 AND deleted_at IS NULL AND event IS NULL FOR UPDATE', [id, chat]); if (!m) throw notFound('This message does not exist any more.');
    if (m.user_id !== user && !(others && c.team_role === 'owner')) throw forbidden('You can only change your own messages.'); return m;
  }
  async edit(user: string, chat: string, id: string, b: { body: string; mentions: string[]; everyone: boolean }): Promise<Message> {
    await this.db.tx(async (q) => { const m = await this.own(q, user, chat, id, false); if (m.poll) throw new UserError(409, 'poll', 'People have chosen by these words. Delete the poll and ask again instead.'); if (!b.body.trim() && !(await q.query('SELECT 1 FROM message_files WHERE message_id = $1', [id])).length) throw new UserError(400, 'empty', 'A message needs words. Delete it instead.'); const inside = new Set((await q.query('SELECT id FROM people_of($1)', [chat])).map((r) => r.id)); await this.order(q); await q.query(`UPDATE messages SET body = $2, mentions = $3::uuid[], everyone = $4, edited_at = now(), rev = nextval('message_rev') WHERE id = $1`, [id, clean(b.body), b.mentions.filter((m) => inside.has(m)), b.everyone]); });
    return this.message(user, id);
  }
  /** Takes the words away for everyone, and closes the files that were sent with it. Gives those files back. */
  async remove(user: string, chat: string, id: string): Promise<{ message: Message; files: string[] }> {
    const files = await this.db.tx(async (q) => { await this.own(q, user, chat, id, true); await this.order(q); const gone = await q.query('DELETE FROM message_files WHERE message_id = $1 RETURNING file_id', [id]); await q.query('DELETE FROM reactions WHERE message_id = $1', [id]); await q.query('DELETE FROM votes WHERE message_id = $1', [id]); await q.query(`UPDATE messages SET body = '', poll = NULL, pinned_at = NULL, mentions = '{}', everyone = false, deleted_at = now(), rev = nextval('message_rev') WHERE id = $1`, [id]); return gone.flatMap((r) => (r.file_id ? [r.file_id as string] : [])); });
    return { message: await this.message(user, id), files };
  }
  async react(user: string, chat: string, id: string, emoji: string, on: boolean): Promise<Message> {
    await this.db.tx(async (q) => {
      await this.access(q, user, chat); const [m] = await q.query('SELECT id FROM messages WHERE id = $1 AND chat_id = $2 AND deleted_at IS NULL AND event IS NULL FOR UPDATE', [id, chat]); if (!m) throw notFound('This message does not exist any more.');
      if (on) { const [{ n }] = await q.query('SELECT count(DISTINCT emoji)::int AS n FROM reactions WHERE message_id = $1 AND emoji <> $2', [id, emoji]) as [{ n: number }]; if (n >= 20) throw new UserError(400, 'full', 'This message has enough different reactions.'); await q.query('INSERT INTO reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, user, emoji]); } else await q.query('DELETE FROM reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3', [id, user, emoji]);
      await this.order(q); await q.query(`UPDATE messages SET rev = nextval('message_rev') WHERE id = $1`, [id]);
    });
    return this.message(user, id);
  }
  /** Any change to a message that everyone in the chat may make. */
  private async touch(user: string, chat: string, id: string, f: (q: Queryable, m: Row, c: Row) => Promise<unknown>): Promise<Message> {
    await this.db.tx(async (q) => { const c = await this.access(q, user, chat), [m] = await q.query('SELECT * FROM messages WHERE id = $1 AND chat_id = $2 AND deleted_at IS NULL AND event IS NULL FOR UPDATE', [id, chat]); if (!m) throw notFound('This message does not exist any more.'); await f(q, m, c); await this.order(q); await q.query(`UPDATE messages SET rev = nextval('message_rev') WHERE id = $1`, [id]); }); return this.message(user, id);
  }
  /** All choices of this person, in place of their earlier ones. */
  async vote(user: string, chat: string, id: string, choices: number[]) {
    return this.touch(user, chat, id, async (q, m) => { if (!m.poll) throw new UserError(400, 'no_poll', 'This message is not a poll.'); if (m.poll.closed) throw new UserError(409, 'closed', 'This poll has ended.'); const some = [...new Set(choices)]; if (some.some((c) => c >= m.poll.choices.length) || (!m.poll.many && some.length > 1)) throw new UserError(400, 'choice', 'This choice is not possible.'); await q.query('DELETE FROM votes WHERE message_id = $1 AND user_id = $2', [id, user]); for (const c of some) await q.query('INSERT INTO votes (message_id, user_id, choice) VALUES ($1, $2, $3)', [id, user, c]); });
  }
  async endPoll(user: string, chat: string, id: string, closed: boolean) { return this.touch(user, chat, id, async (q, m) => { if (!m.poll) throw new UserError(400, 'no_poll', 'This message is not a poll.'); if (m.user_id !== user) throw forbidden('Only the person who asked can end this poll.'); if (m.poll.secret && m.poll.closed && !closed) throw new UserError(409, 'closed', 'A secret poll cannot be opened again: the next choice would show who made it.'); await q.query('UPDATE messages SET poll = $2::jsonb WHERE id = $1', [id, JSON.stringify({ ...m.poll, closed })]); }); }
  async pin(user: string, chat: string, id: string, on: boolean) {
    return this.touch(user, chat, id, async (q) => { if (on && (await q.query('SELECT count(*)::int AS n FROM messages WHERE chat_id = $1 AND pinned_at IS NOT NULL AND id <> $2', [chat, id]))[0]!.n >= 50) throw new UserError(400, 'full', 'A chat can have 50 pinned messages. Take one off first.'); await q.query(`UPDATE messages SET pinned_at = ${on ? 'coalesce(pinned_at, now())' : 'NULL'} WHERE id = $1`, [id]); });
  }
  async pinned(user: string, chat: string): Promise<Message[]> { await this.access(this.db, user, chat); return (await this.db.query(`${MESSAGE} WHERE m.chat_id = $1 AND m.pinned_at IS NOT NULL ORDER BY m.pinned_at DESC`, [chat])).map(seen(user)); }
  /** The files a chat lets its people open, for closing them when somebody leaves. */
  async filesOf(chats: string[]): Promise<string[]> { return chats.length ? (await this.db.query('SELECT DISTINCT f.file_id FROM message_files f JOIN messages m ON m.id = f.message_id WHERE f.role IS NOT NULL AND f.file_id IS NOT NULL AND m.chat_id = ANY($1::uuid[])', [chats])).map((r) => r.file_id) : []; }
  async chatsOf(team: string): Promise<string[]> { return (await this.db.query('SELECT id FROM chats WHERE team_id = $1', [team])).map((r) => r.id); }
  /** Everything this person wrote or was sent, for the export of their data. */
  async export(user: string) { return (await this.db.query(`SELECT c.kind, coalesce(nullif(c.name, ''), (SELECT string_agg(u.name, ', ' ORDER BY u.name) FROM people_of(c.id) p JOIN users u ON u.id = p.id)) AS chat, t.name AS team, (SELECT json_agg(json_build_object('at', m.created_at, 'by', u.name, 'text', m.body, 'choices', m.poll -> 'choices', 'files', (SELECT json_agg(f.name) FROM message_files f WHERE f.message_id = m.id)) ORDER BY m.n) FROM messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.chat_id = c.id AND m.deleted_at IS NULL AND m.event IS NULL) AS messages FROM chats c LEFT JOIN teams t ON t.id = c.team_id WHERE c.id IN (SELECT x.id FROM chats_of($1) x) ORDER BY c.created_at`, [user])); }
  /** The chats through which a file can be opened. */
  async chatsWith(file: string) { return (await this.db.query(`SELECT c.id, c.kind, coalesce(nullif(c.name, ''), (SELECT string_agg(u.name, ', ' ORDER BY u.name) FROM people_of(c.id) p JOIN users u ON u.id = p.id)) AS name, t.name AS team, min(f.role) AS role FROM message_files f JOIN messages m ON m.id = f.message_id JOIN chats c ON c.id = m.chat_id LEFT JOIN teams t ON t.id = c.team_id WHERE f.file_id = $1 AND f.role IS NOT NULL GROUP BY c.id, t.name`, [file])); }
}
