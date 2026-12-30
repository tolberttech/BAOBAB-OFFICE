import { randomBytes, randomUUID } from 'node:crypto';
import type { Db, Queryable, Row } from './db.ts';
import { UserError } from './errors.ts';
import type { Limiter } from './limits.ts';
import { base32, checkPassword, checkTotp, decrypt, encrypt, hashPassword, hashRecoveryCode, hashToken, newRecoveryCode, newToken } from './secrets.ts';

export interface User { id: string; email: string; name: string; mfa: boolean; createdAt: string; org: { id: string; name: string; role: 'owner' | 'admin' | 'member'; /** The account was made for the organisation. */ managed: boolean } | null; /** What must be done before anything else. */ needs: 'password' | 'mfa' | null }
export interface Session { id: string; user: User }
export interface Client { ip: string; agent: string }

const SESSION_DAYS = 30;
const toUser = (r: Row): User => ({ id: r.id, email: r.email, name: r.name, mfa: r.totp_enabled, createdAt: new Date(r.created_at).toISOString(), org: r.org_id ? { id: r.org_id, name: r.org_name, role: r.org_role, managed: r.managed } : null, needs: r.must_change ? 'password' : r.org_mfa && !r.totp_enabled ? 'mfa' : null });
const WHO = "SELECT u.*, o.name AS org_name, (o.rules->>'mfa')::boolean AS org_mfa FROM users u LEFT JOIN orgs o ON o.id = u.org_id";
const wrong = () => new UserError(401, 'wrong_login', 'The email or password is not right.');

export async function record(q: Queryable, action: string, who: { user?: string | null; file?: string; ip?: string; detail?: Record<string, unknown> }) {
  await q.query('INSERT INTO audit (user_id, file_id, action, detail, ip, org_id, actor) SELECT $1::uuid, $2::uuid, $3, $4::jsonb, $5, u.org_id, CASE WHEN u.org_id IS NOT NULL THEN u.name END FROM (SELECT 1) one LEFT JOIN users u ON u.id = $1::uuid', [who.user ?? null, who.file ?? null, action, JSON.stringify(who.detail ?? {}), who.ip ?? '']);
}

export class Accounts {
  private db: Db; private key: Buffer; private limiter: Limiter; private signUps: number;
  constructor(db: Db, key: Buffer, limiter: Limiter, signUps = 300) { this.signUps = signUps; this.db = db; this.key = key; this.limiter = limiter; }

  async register(input: { email: string; name: string; password: string }, client: Client, also?: (q: Queryable, user: string) => Promise<void>): Promise<{ token: string; user: User }> {
    // A whole school can share one address, and may join in one lesson.
    this.limiter.hit(`register:${client.ip}`, this.signUps, 3600);
    const hash = await hashPassword(input.password), email = input.email.toLowerCase();
    return this.db.tx(async (q) => {
      const [row] = await q.query('INSERT INTO users (id, email, name, password_hash) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING RETURNING *', [randomUUID(), email, input.name, hash]);
      if (!row) throw new UserError(409, 'email_taken', 'There is already an account with this email. Sign in instead.');
      await record(q, 'registered', { user: row.id, ip: client.ip });
      if (also) await also(q, row.id); return { token: await this.start(q, row.id, client), user: toUser((await q.query(`${WHO} WHERE u.id = $1`, [row.id]))[0]!) };
    });
  }

  async login(input: { email: string; password: string; code?: string }, client: Client): Promise<{ token: string; user: User }> {
    const email = input.email.toLowerCase(), key = `login:${email}:${client.ip}`;
    this.limiter.hit(`login:${client.ip}`, 200, 900);
    this.limiter.hit(`login:${email}`, 50, 900);
    this.limiter.hit(key, 10, 900);
    const [row] = await this.db.query(`${WHO} WHERE u.email = $1`, [email]);
    if (!(await checkPassword(input.password, row?.password_hash))) {
      if (row) await record(this.db, 'login_failed', { user: row.id, ip: client.ip });
      throw wrong();
    }
    if (row!.suspended_at) throw new UserError(403, 'suspended', 'Your organisation has locked this account. Ask one of its administrators.');
    if (row!.totp_enabled) {
      if (!input.code) throw new UserError(401, 'code_required', 'Enter the 6-digit code from your authenticator app.');
      if (!(await this.checkCode(row!, input.code))) {
        await record(this.db, 'login_failed', { user: row!.id, ip: client.ip, detail: { step: 'code' } });
        throw new UserError(401, 'wrong_code', 'That code is not right, or it was already used. Wait for the next one.');
      }
    }
    this.limiter.clear(key);
    return this.db.tx(async (q) => {
      await record(q, 'signed_in', { user: row!.id, ip: client.ip });
      return { token: await this.start(q, row!.id, client), user: toUser(row!) };
    });
  }

  private async start(q: Queryable, userId: string, client: Client): Promise<string> {
    const token = newToken();
    await q.query('DELETE FROM sessions WHERE expires_at < now()');
    await q.query(`INSERT INTO sessions (id, token_hash, user_id, expires_at, agent, ip) VALUES ($1, $2, $3, now() + interval '${SESSION_DAYS} days', $4, $5)`, [randomUUID(), hashToken(token), userId, client.agent.slice(0, 300), client.ip]);
    return token;
  }

  async session(token: string | undefined): Promise<Session | null> {
    if (!token || token.length > 100) return null;
    const [r] = await this.db.query(`SELECT s.id AS session_id, s.seen_at < now() - interval '10 minutes' AS stale, u.*, o.name AS org_name, (o.rules->>'mfa')::boolean AS org_mfa FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN orgs o ON o.id = u.org_id WHERE u.suspended_at IS NULL AND s.token_hash = $1 AND s.expires_at > now()`, [hashToken(token)]);
    if (!r) return null;
    if (r.stale) await this.db.query(`UPDATE sessions SET seen_at = now(), expires_at = now() + interval '${SESSION_DAYS} days' WHERE id = $1`, [r.session_id]);
    return { id: r.session_id, user: toUser(r) };
  }

  async sessions(userId: string) {
    return (await this.db.query('SELECT id, created_at, seen_at, agent, ip FROM sessions WHERE user_id = $1 AND expires_at > now() ORDER BY seen_at DESC', [userId])).map((r) => ({ id: r.id, createdAt: r.created_at, seenAt: r.seen_at, agent: r.agent, ip: r.ip }));
  }
  async endSession(userId: string, id: string) { await this.db.query('DELETE FROM sessions WHERE user_id = $1 AND id = $2', [userId, id]); }

  /** Asks again for the password (and code) before something that cannot be undone or that weakens the account. */
  async confirm(userId: string, password: string, code?: string): Promise<Row> {
    this.limiter.hit(`confirm:${userId}`, 10, 900);
    const [row] = await this.db.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (!(await checkPassword(password, row?.password_hash))) throw new UserError(403, 'wrong_password', 'The password is not right.');
    if (row!.totp_enabled) {
      if (!code) throw new UserError(403, 'code_required', 'Enter the 6-digit code from your authenticator app.');
      if (!(await this.checkCode(row!, code))) throw new UserError(403, 'wrong_code', 'That code is not right, or it was already used. Wait for the next one.');
    }
    this.limiter.clear(`confirm:${userId}`);
    return row!;
  }

  private async checkCode(row: Row, code: string): Promise<boolean> {
    const digits = code.replace(/\s/g, '');
    if (/^\d{6}$/.test(digits)) {
      const step = checkTotp(this.secret(row), digits, Number(row.totp_last_step));
      if (step === null) return false;
      // The condition makes two simultaneous uses of one code fail.
      return (await this.db.query('UPDATE users SET totp_last_step = $2 WHERE id = $1 AND totp_last_step < $2 RETURNING id', [row.id, step])).length === 1;
    }
    return (await this.db.query('DELETE FROM recovery_codes WHERE user_id = $1 AND hash = $2 RETURNING user_id', [row.id, hashRecoveryCode(code)])).length === 1;
  }
  private secret = (row: Row) => decrypt(this.key, row.totp_secret, `totp:${row.id}`);

  async changePassword(user: User, session: string, input: { password: string; next: string; code?: string }, client: Client) {
    await this.confirm(user.id, input.password, input.code); if (user.needs === 'password' && input.next === input.password) throw new UserError(400, 'same', 'Choose another password than the one you were given.');
    await this.setPassword(user.id, input.next, session);
    await record(this.db, 'password_changed', { user: user.id, ip: client.ip });
  }
  /** Changing a password signs out every other device. */
  async setPassword(userId: string, password: string, keepSession?: string) {
    const hash = await hashPassword(password);
    await this.db.tx(async (q) => {
      await q.query('UPDATE users SET password_hash = $2, must_change = false WHERE id = $1', [userId, hash]);
      await q.query('DELETE FROM sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2', [userId, keepSession ?? null]);
    });
  }
  async rename(userId: string, name: string) { await this.db.query('UPDATE users SET name = $2 WHERE id = $1', [userId, name]); }

  async startMfa(user: User, password: string): Promise<{ secret: string; url: string }> {
    if (user.mfa) throw new UserError(409, 'already_on', 'Two-step sign-in is already on.');
    await this.confirm(user.id, password);
    const secret = randomBytes(20);
    await this.db.query('UPDATE users SET totp_secret = $2, totp_last_step = 0 WHERE id = $1 AND NOT totp_enabled', [user.id, encrypt(this.key, secret, `totp:${user.id}`)]);
    const text = base32(secret);
    return { secret: text, url: `otpauth://totp/${encodeURIComponent(`Baobab Office:${user.email}`)}?secret=${text}&issuer=${encodeURIComponent('Baobab Office')}` };
  }
  async finishMfa(user: User, code: string, client: Client): Promise<string[]> {
    this.limiter.hit(`mfa:${user.id}`, 10, 900);
    const [row] = await this.db.query('SELECT * FROM users WHERE id = $1 AND NOT totp_enabled AND totp_secret IS NOT NULL', [user.id]);
    if (!row) throw new UserError(409, 'not_started', 'Start setting up two-step sign-in again.');
    if (!/^\d{6}$/.test(code.replace(/\s/g, '')) || !(await this.checkCode(row, code))) throw new UserError(400, 'wrong_code', 'That code is not right. Check that the time on your phone is correct, and try the next code.');
    const codes = Array.from({ length: 10 }, newRecoveryCode);
    await this.db.tx(async (q) => {
      await q.query('UPDATE users SET totp_enabled = true WHERE id = $1', [user.id]);
      await q.query('DELETE FROM recovery_codes WHERE user_id = $1', [user.id]);
      for (const c of codes) await q.query('INSERT INTO recovery_codes (user_id, hash) VALUES ($1, $2)', [user.id, hashRecoveryCode(c)]);
      await record(q, 'mfa_on', { user: user.id, ip: client.ip });
    });
    return codes;
  }
  async stopMfa(user: User, input: { password: string; code?: string }, client: Client) {
    if ((await this.db.query("SELECT 1 FROM orgs WHERE id = $1 AND (rules->>'mfa')::boolean", [user.org?.id ?? null])).length) throw new UserError(409, 'org_rule', 'Your organisation needs two-step sign-in for everyone.');
    await this.confirm(user.id, input.password, input.code);
    await this.clearMfa(user.id);
    await record(this.db, 'mfa_off', { user: user.id, ip: client.ip });
  }
  async clearMfa(userId: string) {
    await this.db.tx(async (q) => {
      await q.query('UPDATE users SET totp_enabled = false, totp_secret = NULL, totp_last_step = 0 WHERE id = $1', [userId]);
      await q.query('DELETE FROM recovery_codes WHERE user_id = $1', [userId]);
    });
  }

  async activity(userId: string) {
    return (await this.db.query('SELECT a.at, a.action, a.detail, a.ip, f.title FROM audit a LEFT JOIN files f ON f.id = a.file_id AND f.owner_id = a.user_id WHERE a.user_id = $1 ORDER BY a.id DESC LIMIT 100', [userId]))
      .map((r) => ({ at: r.at, action: r.action, detail: r.detail, ip: r.ip, title: r.title }));
  }
  async find(email: string): Promise<User | null> { const [r] = await this.db.query(`${WHO} WHERE u.email = $1`, [email.toLowerCase()]); return r ? toUser(r) : null; }
}
