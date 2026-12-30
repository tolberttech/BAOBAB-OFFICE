/** Word, Excel and PowerPoint files that are locked with a password: opening them, and making them. All of it happens where this code runs; the password goes nowhere. After [MS-OFFCRYPTO] and [MS-CFB]. */
import { cbc, ecb } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha1 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { all, child, parseXml } from './docx/xml.ts';

export class LockedError extends Error {}
export class WrongPassword extends LockedError { constructor() { super('This password is not right.'); } }
const DAMAGED = 'This file is locked with a password, and it is damaged.', OTHER = 'This file is locked in a way that Baobab does not know. Save it without a password in the program that made it, and try again.';

const FREE = 0xffffffff, END = 0xfffffffe, FATS = 0xfffffffd, DIFS = 0xfffffffc, MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const join = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }, le32 = (n: number) => Uint8Array.of(n, n >>> 8, n >>> 16, n >>> 24);
const same = (a: Uint8Array, b: Uint8Array) => { let d = a.length ^ b.length; for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a[i]! ^ b[i]!; return d === 0; };

/** The streams at the top of a compound file, by name. Null when it is not one, or a damaged one. Every chain is followed only as far as the file is long. */
function streams(b: Uint8Array): Map<string, Uint8Array> | null {
  if (b.length < 1536 || MAGIC.some((x, i) => b[i] !== x)) return null;
  try {
    const v = view(b), size = 1 << v.getUint16(30, true), mini = 1 << v.getUint16(32, true), most = Math.ceil(b.length / size); if (![512, 4096].includes(size) || mini !== 64) return null; const sector = (n: number) => { const at = (n + 1) * size; if (at >= b.length) throw new RangeError(); return b.subarray(at, at + size); };
    const heads: number[] = []; for (let i = 0; i < 109; i++) heads.push(v.getUint32(76 + i * 4, true)); let next = v.getUint32(68, true); for (let n = 0; next < DIFS && n < most; n++) { const s = view(sector(next)); for (let i = 0; i < size / 4 - 1; i++) heads.push(s.getUint32(i * 4, true)); next = s.getUint32(size - 4, true); }
    const fat: number[] = []; for (const h of heads) if (h < DIFS) { const s = view(sector(h)); for (let i = 0; i < size / 4; i++) fat.push(s.getUint32(i * 4, true)); }
    const chain = (at: number, links: number[], piece: (n: number) => Uint8Array, limit: number) => { const out: Uint8Array[] = []; while (at < DIFS) { if (out.length > limit) throw new RangeError(); out.push(piece(at)); at = links[at] ?? END; } return join(...out); };
    const dir = chain(v.getUint32(48, true), fat, sector, most), d = view(dir), numbers = (x: Uint8Array) => { const y = view(x); return Array.from({ length: x.length >> 2 }, (_, i) => y.getUint32(i * 4, true)); }, small = numbers(chain(v.getUint32(60, true), fat, sector, most)), pool = chain(d.getUint32(116, true), fat, sector, most), out = new Map<string, Uint8Array>();
    for (let e = 128; e + 128 <= dir.length; e += 128) {
      if (dir[e + 66] !== 2) continue; const name = new TextDecoder('utf-16le').decode(dir.subarray(e, e + Math.max(0, Math.min(64, d.getUint16(e + 64, true)) - 2))), start = d.getUint32(e + 116, true), length = d.getUint32(e + 120, true); if (out.has(name) || length > b.length) continue;
      out.set(name, (length < v.getUint32(56, true) ? chain(start, small, (n) => { if ((n + 1) * 64 > pool.length) throw new RangeError(); return pool.subarray(n * 64, n * 64 + 64); }, pool.length / 64) : chain(start, fat, sector, most)).slice(0, length));
    }
    return out;
  } catch (e) { if (e instanceof RangeError) return null; throw e; }
}
/** A compound file with the two streams of a locked Office file: what is needed to unlock it, which is short, and the locked file, which has at least 4096 bytes. */
function compound(info: Uint8Array, content: Uint8Array): Uint8Array {
  const S = 512, up = (n: number, by: number) => Math.ceil(n / by), pad = (b: Uint8Array, to: number) => join(b, new Uint8Array(up(b.length, to) * to - b.length)), small = pad(info, 64), pool = pad(small, S), big = pad(content, S);
  const body = 2 + pool.length / S + big.length / S; let fats = 1, difs = 0; for (;;) { const f = up(body + fats + difs, 128), x = up(Math.max(0, f - 109), 127); if (f === fats && x === difs) break; fats = f; difs = x; }
  // In this order: directory, the table for the short stream, the short stream, the long one, the table of all places, and where that table goes on.
  const poolAt = 2, bigAt = poolAt + pool.length / S, fatAt = bigAt + big.length / S, difAt = fatAt + fats, out = new Uint8Array((1 + body + fats + difs) * S), v = view(out), place = (n: number) => (n + 1) * S, table = (at: number, i: number, x: number) => v.setUint32(place(at) + i * 4, x, true);
  out.fill(0xff, place(fatAt), place(difAt + difs)); out.fill(0xff, place(1), place(2)); const run = (at: number, n: number, link = (i: number, x: number) => table(fatAt, i, x)) => { for (let i = 0; i < n; i++) link(at + i, i === n - 1 ? END : at + i + 1); };
  run(0, 1); run(1, 1); run(poolAt, pool.length / S); run(bigAt, big.length / S); for (let i = 0; i < fats; i++) table(fatAt, fatAt + i, FATS); for (let i = 0; i < difs; i++) table(fatAt, difAt + i, DIFS); run(0, small.length / 64, (i, x) => table(1, i, x));
  out.set(MAGIC); v.setUint16(24, 0x3e, true); v.setUint16(26, 3, true); v.setUint16(28, 0xfffe, true); v.setUint16(30, 9, true); v.setUint16(32, 6, true); v.setUint32(44, fats, true); v.setUint32(48, 0, true); v.setUint32(56, 4096, true); v.setUint32(60, 1, true); v.setUint32(64, 1, true); v.setUint32(68, difs ? difAt : END, true); v.setUint32(72, difs, true);
  for (let i = 0; i < 109; i++) v.setUint32(76 + i * 4, i < fats ? fatAt + i : FREE, true); for (let i = 109; i < fats; i++) { const x = i - 109; table(difAt + Math.floor(x / 127), x % 127, fatAt + i); } for (let i = 0; i < difs; i++) table(difAt + i, 127, i === difs - 1 ? END : difAt + i + 1);
  const entry = (n: number, name: string, kind: number, color: number, right: number, first: number, start: number, length: number) => { const at = place(0) + n * 128; for (let i = 0; i < name.length; i++) v.setUint16(at + i * 2, name.charCodeAt(i), true); v.setUint16(at + 64, name ? name.length * 2 + 2 : 0, true); out[at + 66] = kind; out[at + 67] = color; v.setUint32(at + 68, FREE, true); v.setUint32(at + 72, right, true); v.setUint32(at + 76, first, true); v.setUint32(at + 116, start, true); v.setUint32(at + 120, length, true); };
  entry(0, 'Root Entry', 5, 1, FREE, 1, poolAt, small.length); entry(1, 'EncryptionInfo', 2, 1, 2, FREE, 0, info.length); entry(2, 'EncryptedPackage', 2, 0, FREE, FREE, bigAt, content.length); entry(3, '', 0, 0, FREE, FREE, 0, 0);
  out.set(pool, place(poolAt)); out.set(big, place(bigAt)); return out;
}

type Hash = typeof sha512 | typeof sha1; const HASHES: Record<string, Hash> = { SHA1: sha1, 'SHA-1': sha1, SHA256: sha256, SHA384: sha384, SHA512: sha512 };
const letters = (s: string) => { const out = new Uint8Array(s.length * 2), v = view(out); for (let i = 0; i < s.length; i++) v.setUint16(i * 2, s.charCodeAt(i), true); return out; };
/** A hash made as long as a key has to be. */
const fit = (h: Uint8Array, n: number) => (h.length >= n ? h.slice(0, n) : join(h, new Uint8Array(n - h.length).fill(0x36)));
/** Hashing over and over makes trying out passwords slow. In between, the page may go on. */
async function spun(hash: Hash, salt: Uint8Array, password: string, times: number): Promise<Uint8Array> { let h: Uint8Array = hash(join(salt, letters(password))); const one = new Uint8Array(4 + h.length), v = view(one); for (let i = 0; i < times; i++) { v.setUint32(0, i, true); one.set(h, 4); h = hash(one); if (i % 10_000 === 9999) await new Promise((r) => setTimeout(r, 0)); } return h; }
const BLOCK = { input: [0xfe, 0xa7, 0xd2, 0x76, 0x3b, 0x4b, 0x9e, 0x79], value: [0xd7, 0xaa, 0x0f, 0x6d, 0x30, 0x61, 0x34, 0x4e], key: [0x14, 0x6e, 0x0b, 0xe7, 0xab, 0xac, 0xd0, 0xd6], macKey: [0x5f, 0xb2, 0xad, 0x01, 0x0c, 0xb9, 0xe1, 0xf6], macValue: [0xa0, 0x67, 0x7f, 0x02, 0xb2, 0x2c, 0x84, 0x33] }, PIECE = 4096, plain = { disablePadding: true };
const base = (s: string) => { try { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); } catch { throw new LockedError(DAMAGED); } }, text = (b: Uint8Array) => btoa(String.fromCharCode(...b));

/** Whether a file is an Office file locked with a password. Files of Word 97 to 2003 lock in another way and are not found. */
export const isLocked = (b: Uint8Array): boolean => { if (MAGIC.some((x, i) => b[i] !== x)) return false; const s = streams(b); return !!s?.has('EncryptionInfo') && s.has('EncryptedPackage'); };

/** The file inside. Throws `WrongPassword` when the password does not fit. */
export async function unlock(b: Uint8Array, password: string): Promise<Uint8Array> {
  const s = streams(b), info = s?.get('EncryptionInfo'), pack = s?.get('EncryptedPackage'); if (!info || !pack || info.length < 12 || pack.length < 8) throw new LockedError(DAMAGED);
  const v = view(info), major = v.getUint16(0, true), minor = v.getUint16(2, true), size = view(pack).getUint32(0, true), body = pack.subarray(8, 8 + Math.floor((pack.length - 8) / 16) * 16); if (size > body.length || view(pack).getUint32(4, true)) throw new LockedError(DAMAGED);
  try {
    if (major === 4 && minor === 4) return await agile(info, pack, body, size, password);
    if (minor === 2 && major >= 2 && major <= 4) return await standard(info, v, body, size, password);
  } catch (e) { if (e instanceof LockedError) throw e; throw new LockedError(DAMAGED); } throw new LockedError(OTHER);
}
/** The way of Office 2010 and later. */
async function agile(info: Uint8Array, pack: Uint8Array, body: Uint8Array, size: number, password: string): Promise<Uint8Array> {
  const root = parseXml(new TextDecoder().decode(info.subarray(8))), data = child(root, 'keyData')?.attrs, own = all(child(root, 'keyEncryptors'), 'keyEncryptor').map((x) => child(x, 'encryptedKey')?.attrs).find((x) => x?.spinCount), mac = child(root, 'dataIntegrity')?.attrs; if (!data || !own) throw new LockedError(OTHER);
  const how = (a: Record<string, string>) => { const hash = HASHES[a.hashAlgorithm ?? '']; if (!hash || a.cipherAlgorithm !== 'AES' || a.cipherChaining !== 'ChainingModeCBC' || a.blockSize !== '16' || !['128', '192', '256'].includes(a.keyBits ?? '')) throw new LockedError(OTHER); return { hash, bytes: Number(a.keyBits) / 8, salt: base(a.saltValue ?? '') }; }, k = how(data), p = how(own), times = Number(own.spinCount); if (!(times >= 0 && times <= 2_000_000)) throw new LockedError(OTHER);
  const h = await spun(p.hash, p.salt, password, times), get = (block: number[], value: string | undefined) => cbc(fit(p.hash(join(h, Uint8Array.from(block))), p.bytes), fit(p.salt, 16), plain).decrypt(base(value ?? '')), input = get(BLOCK.input, own.encryptedVerifierHashInput).slice(0, p.salt.length), value = get(BLOCK.value, own.encryptedVerifierHashValue).slice(0, p.hash.outputLen); if (!same(p.hash(input), value)) throw new WrongPassword();
  const key = get(BLOCK.key, own.encryptedKeyValue).slice(0, k.bytes);
  if (mac) { const seal = (block: number[], x: string | undefined) => cbc(key, fit(k.hash(join(k.salt, Uint8Array.from(block))), 16), plain).decrypt(base(x ?? '')).slice(0, k.hash.outputLen); if (!same(hmac(k.hash, seal(BLOCK.macKey, mac.encryptedHmacKey), pack), seal(BLOCK.macValue, mac.encryptedHmacValue))) throw new LockedError(DAMAGED); }
  const out = new Uint8Array(body.length); for (let at = 0, i = 0; at < body.length; at += PIECE, i++) out.set(cbc(key, fit(k.hash(join(k.salt, le32(i))), 16), plain).decrypt(body.subarray(at, at + PIECE)), at); return out.subarray(0, size);
}
/** The way of Office 2007. */
async function standard(info: Uint8Array, v: DataView, body: Uint8Array, size: number, password: string): Promise<Uint8Array> {
  const head = 12, length = v.getUint32(8, true), cipher = v.getUint32(head + 8, true), bits = v.getUint32(head + 16, true) || 128; if (![0x660e, 0x660f, 0x6610].includes(cipher) || ![128, 192, 256].includes(bits)) throw new LockedError(OTHER);
  const at = head + length, salt = info.subarray(at + 4, at + 20), h = sha1(join(await spun(sha1, salt, password, 50_000), le32(0))), half = (x: number) => { const b = new Uint8Array(64).fill(x); h.forEach((y, i) => { b[i]! ^= y; }); return sha1(b); }, key = join(half(0x36), half(0x5c)).slice(0, bits / 8), open = (x: Uint8Array) => ecb(key, plain).decrypt(x);
  if (!same(sha1(open(info.slice(at + 20, at + 36))), open(info.slice(at + 40, at + 72)).slice(0, 20))) throw new WrongPassword(); return open(body.slice()).subarray(0, size);
}

/** Locks a Word, Excel or PowerPoint file with a password, as Office 2013 and later do: AES with 256 bits and SHA-512. */
export async function lock(file: Uint8Array, password: string, random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): Promise<Uint8Array> {
  const times = 100_000, salt = random(16), own = random(16), key = random(32), input = random(16), macKey = random(64), full = (b: Uint8Array) => join(b, new Uint8Array((16 - (b.length % 16)) % 16));
  const long = full(file), pack = new Uint8Array(Math.max(4096, 8 + long.length)); view(pack).setUint32(0, file.length, true); for (let at = 0, i = 0; at < long.length; at += PIECE, i++) pack.set(cbc(key, fit(sha512(join(salt, le32(i))), 16), plain).encrypt(long.subarray(at, at + PIECE)), 8 + at);
  const h = await spun(sha512, own, password, times), put = (block: number[], x: Uint8Array) => text(cbc(fit(sha512(join(h, Uint8Array.from(block))), 32), own, plain).encrypt(full(x))), seal = (block: number[], x: Uint8Array) => text(cbc(key, fit(sha512(join(salt, Uint8Array.from(block))), 16), plain).encrypt(full(x)));
  const how = 'saltSize="16" blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512"', NS = 'http://schemas.microsoft.com/office/2006';
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<encryption xmlns="${NS}/encryption" xmlns:p="${NS}/keyEncryptor/password"><keyData ${how} saltValue="${text(salt)}"/><dataIntegrity encryptedHmacKey="${seal(BLOCK.macKey, macKey)}" encryptedHmacValue="${seal(BLOCK.macValue, hmac(sha512, macKey, pack))}"/><keyEncryptors><keyEncryptor uri="${NS}/keyEncryptor/password"><p:encryptedKey spinCount="${times}" ${how} saltValue="${text(own)}" encryptedVerifierHashInput="${put(BLOCK.input, input)}" encryptedVerifierHashValue="${put(BLOCK.value, sha512(input))}" encryptedKeyValue="${put(BLOCK.key, key)}"/></keyEncryptor></keyEncryptors></encryption>`;
  return compound(join(Uint8Array.of(4, 0, 4, 0, 0x40, 0, 0, 0), new TextEncoder().encode(xml)), pack);
}
