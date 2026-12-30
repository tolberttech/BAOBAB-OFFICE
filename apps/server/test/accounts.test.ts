import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadConfig } from '../src/config.ts';
import { checkTotp, currentStep, decrypt, encrypt, totp } from '../src/secrets.ts';
import { PASSWORD, start } from './helpers.ts';

const unbase32 = (s: string) => { const bits = [...s].map((c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c).toString(2).padStart(5, '0')).join(''); return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2))); };

test('one-time codes match the published standard (RFC 6238) and work once', () => {
  const secret = Buffer.from('12345678901234567890');
  assert.equal(totp(secret, 1), '287082');
  assert.equal(totp(secret, Math.floor(1111111109 / 30)), '081804');
  const now = 1111111109_000, step = currentStep(now);
  assert.equal(checkTotp(secret, '081804', 0, now), step);
  assert.equal(checkTotp(secret, '081804', step, now), null);
  assert.equal(checkTotp(secret, '081804', 0, now + 90_000), null);
});

test('encrypted secrets cannot be moved to another account', () => {
  const key = Buffer.alloc(32, 1), sealed = encrypt(key, Buffer.from('hi'), 'totp:a');
  assert.equal(decrypt(key, sealed, 'totp:a').toString(), 'hi');
  assert.throws(() => decrypt(key, sealed, 'totp:b'));
});

test('registering, signing in and out', async (t) => {
  const s = await start(t), ama = await s.person();
  assert.equal((await ama.call('GET', '/api/me')).json.user.email, ama.email);
  assert.match((await ama.call('POST', '/api/login', { email: ama.email.toUpperCase(), password: PASSWORD })).headers.get('set-cookie')!, /HttpOnly.*SameSite=Lax/);
  const old = ama.cookie;
  await ama.call('POST', '/api/logout');
  ama.cookie = old;
  assert.equal((await ama.call('GET', '/api/me')).status, 401, 'the old cookie no longer works');

  assert.equal((await ama.call('POST', '/api/register', { email: ama.email, name: 'X', password: PASSWORD })).status, 409);
  const weak = await ama.call('POST', '/api/register', { email: 'a@b.co', name: 'X', password: 'short' });
  assert.deepEqual([weak.status, weak.json.message], [400, 'Use at least 10 characters for your password.']);
  const [unknown, bad] = [await ama.call('POST', '/api/login', { email: 'nobody@example.org', password: 'x' }), await ama.call('POST', '/api/login', { email: ama.email, password: 'x' })];
  assert.deepEqual(unknown.json, bad.json, 'the answer does not say whether the account exists');
  const [row] = await s.db.query('SELECT password_hash FROM users WHERE email = $1', [ama.email]);
  assert.match(row!.password_hash, /^scrypt\$32768\$8\$3\$/);
});

test('guessing passwords is stopped', async (t) => {
  const s = await start(t), ama = await s.person();
  const tries = await Promise.all(Array.from({ length: 12 }, () => ama.call('POST', '/api/login', { email: ama.email, password: 'guess' })));
  assert.deepEqual(tries.map((r) => r.status).sort(), [...Array(10).fill(401), 429, 429]);
});

test('new accounts from one address have a limit, which the server can be told', async (t) => {
  const s = await start(t, { signUps: 2 }), ama = await s.person(); await s.person(); const third = await ama.call('POST', '/api/register', { email: 'third@example.org', name: 'Kofi', password: PASSWORD }); assert.equal(third.status, 429);
  assert.deepEqual([loadConfig({ SECRET_KEY: 'a'.repeat(64) }).signUps, loadConfig({ SECRET_KEY: 'a'.repeat(64), SIGN_UPS_PER_HOUR: '900' }).signUps], [300, 900]);
});

test('two-step sign-in, recovery codes and turning it off', async (t) => {
  const s = await start(t), ama = await s.person();
  assert.equal((await ama.call('POST', '/api/me/mfa', { password: 'wrong' })).status, 403);
  const { secret } = (await ama.call('POST', '/api/me/mfa', { password: PASSWORD })).json, key = unbase32(secret);
  // Codes change every 30 seconds. Too close to that moment, the older code used here would be too old.
  const left = 30_000 - (Date.now() % 30_000); if (left < 6000) await new Promise((done) => setTimeout(done, left + 50));
  const step = currentStep();
  const { codes } = (await ama.call('POST', '/api/me/mfa/confirm', { code: totp(key, step - 1) })).json;
  assert.equal(codes.length, 10);
  const login = (code?: string) => ama.call('POST', '/api/login', { email: ama.email, password: PASSWORD, code });
  assert.equal((await login()).json.error, 'code_required');
  assert.equal((await login(totp(key, step - 1))).json.error, 'wrong_code', 'a code cannot be used twice');
  assert.equal((await login(totp(key, step))).status, 200);
  assert.equal((await login(codes[0].toLowerCase())).status, 200);
  assert.equal((await login(codes[0])).json.error, 'wrong_code', 'a recovery code works once');
  const [row] = await s.db.query('SELECT totp_secret FROM users WHERE email = $1', [ama.email]);
  assert.ok(!row!.totp_secret.includes(key), 'the secret is stored encrypted');
  assert.equal((await ama.call('POST', '/api/me/mfa/off', { password: PASSWORD, code: codes[1] })).status, 200);
  assert.equal((await login()).status, 200);
});

test('changing a password signs out other devices', async (t) => {
  const s = await start(t), ama = await s.person(), phone = ama.cookie;
  await ama.call('POST', '/api/login', { email: ama.email, password: PASSWORD });
  const laptop = ama.cookie;
  assert.equal((await ama.call('GET', '/api/me/sessions')).json.sessions.length, 2);
  assert.equal((await ama.call('POST', '/api/me/password', { password: PASSWORD, next: 'another long one' })).status, 200);
  ama.cookie = phone; assert.equal((await ama.call('GET', '/api/me')).status, 401);
  ama.cookie = laptop; assert.equal((await ama.call('GET', '/api/me')).status, 200);
});

test('requests from other websites are refused', async (t) => {
  const s = await start(t), ama = await s.person();
  assert.equal((await ama.call('PATCH', '/api/me', { name: 'Evil' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await ama.call('PATCH', '/api/me', { name: 'Evil' }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await ama.call('PATCH', '/api/me', { name: 'Ama B' }, { origin: s.base })).status, 200);
  assert.match((await ama.call('GET', '/api/me')).headers.get('content-security-policy')!, /script-src 'self'/);
});

test('deleting an account removes its files', async (t) => {
  const s = await start(t), ama = await s.person(), file = await ama.file();
  assert.equal((await ama.call('POST', '/api/me/delete', { password: 'wrong' })).status, 403);
  assert.equal((await ama.call('POST', '/api/me/delete', { password: PASSWORD })).status, 200);
  assert.equal((await s.db.query('SELECT 1 FROM files WHERE id = $1', [file])).length, 0);
  assert.equal((await s.db.query('SELECT 1 FROM audit WHERE user_id = $1', [ama.id])).length, 0);
  assert.equal((await ama.call('POST', '/api/login', { email: ama.email, password: PASSWORD })).status, 401);
});
