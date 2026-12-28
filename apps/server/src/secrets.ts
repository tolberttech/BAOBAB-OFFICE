/** Passwords, tokens and one-time codes, using only Node's own cryptography. */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// OWASP's scrypt setting for about 32 MB of memory per attempt.
const COST = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
// Hashing is heavy on purpose, so only a few run at once; a flood of sign-ins queues up instead of exhausting memory.
let running = 0;
const waiting: (() => void)[] = [];
async function derive(password: string, salt: Buffer, cost: { N: number; r: number; p: number }): Promise<Buffer> {
  if (running >= 4) await new Promise<void>((go) => waiting.push(go)); else running++;
  try {
    return await new Promise((resolve, reject) => scrypt(password.normalize('NFKC'), salt, 32, { ...cost, maxmem: COST.maxmem }, (e, key) => (e ? reject(e) : resolve(key))));
  } finally { const next = waiting.shift(); if (next) next(); else running--; }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${COST.N}$${COST.r}$${COST.p}$${salt.toString('base64')}$${(await derive(password, salt, COST)).toString('base64')}`;
}
const NOBODY = await hashPassword(randomBytes(16).toString('hex'));
/** Takes the same time when there is no such account, so that timing does not reveal who has one. */
export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  const [, N, r, p, salt, hash] = (stored ?? NOBODY).split('$');
  const key = await derive(password, Buffer.from(salt!, 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  return timingSafeEqual(key, Buffer.from(hash!, 'base64')) && stored !== undefined;
}

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest();

export function encrypt(key: Buffer, plain: Buffer, context: string): Buffer {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(context));
  return Buffer.concat([iv, c.update(plain), c.final(), c.getAuthTag()]);
}
export function decrypt(key: Buffer, sealed: Buffer, context: string): Buffer {
  const d = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12)).setAAD(Buffer.from(context)).setAuthTag(sealed.subarray(-16));
  return Buffer.concat([d.update(sealed.subarray(12, -16)), d.final()]);
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32(bytes: Buffer): string {
  let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i < bits.length; i += 5) out += BASE32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}

export function totp(secret: Buffer, step: number): string {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', secret).update(counter).digest(), at = mac[19]! & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const currentStep = (now = Date.now()) => Math.floor(now / 30_000);
/** Returns the time step a code belongs to, or null. Steps up to `last` are refused, so a code works once. */
export function checkTotp(secret: Buffer, code: string, last: number, now = Date.now()): number | null {
  for (const step of [currentStep(now), currentStep(now) - 1, currentStep(now) + 1]) if (step > last && timingSafeEqual(Buffer.from(totp(secret, step)), Buffer.from(code.padEnd(6).slice(0, 6)))) return step;
  return null;
}
export const newRecoveryCode = () => { const s = base32(randomBytes(10)); return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}`; };
export const hashRecoveryCode = (code: string) => hashToken(code.toUpperCase().replace(/[^A-Z2-7]/g, ''));
