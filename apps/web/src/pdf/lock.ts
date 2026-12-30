/** PDF files with a password: opening them so that they can be changed, locking them again just as they were, and locking others. After ISO 32000-2, 7.6. Everything happens on the device. */
import { cbc, ecb } from '@noble/ciphers/aes.js';
import { md5 } from '@noble/hashes/legacy.js';
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js';
import { PDFArray, PDFBool, PDFContext, PDFDict, PDFDocument, PDFHeader, PDFHexString, PDFName, PDFNumber, PDFObjectCopier, PDFObjectStreamParser, PDFParser, PDFRawStream, PDFRef, PDFString, type PDFObject } from 'pdf-lib';

type Way = 'none' | 'rc4' | 'aes' | 'aes256';
/** What is needed to lock a file as it was: the key all parts are locked with, and the entry that lets the passwords find it. */
export interface PdfLock { key: Uint8Array; dict: PDFDict; id: Uint8Array; streams: Way; strings: Way; meta: boolean }
export class WrongPdfPassword extends Error {}
const PAD = Uint8Array.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a'.match(/../g)!, (x) => parseInt(x, 16)), N = (s: string) => PDFName.of(s), plain = { disablePadding: true }, nothing = new Uint8Array(16);
const join = (...p: Uint8Array[]) => { const out = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of p) { out.set(x, at); at += x.length; } return out; }, same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]), hex = (b: Uint8Array) => PDFHexString.of(Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')), random = (n: number) => crypto.getRandomValues(new Uint8Array(n)), low = (n: number, bytes: number) => Uint8Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255);
function rc4(key: Uint8Array, b: Uint8Array): Uint8Array { const s = Uint8Array.from({ length: 256 }, (_, i) => i); for (let i = 0, j = 0; i < 256; i++) { j = (j + s[i]! + key[i % key.length]!) & 255; [s[i], s[j]] = [s[j]!, s[i]!]; } const out = new Uint8Array(b.length); for (let n = 0, i = 0, j = 0; n < b.length; n++) { i = (i + 1) & 255; j = (j + s[i]!) & 255; [s[i], s[j]] = [s[j]!, s[i]!]; out[n] = b[n]! ^ s[(s[i]! + s[j]!) & 255]!; } return out; }

/** Each part has a key of its own, except in the newest form. */
const keyFor = (key: Uint8Array, way: Way, ref: PDFRef) => (way === 'aes256' ? key : md5(join(key, low(ref.objectNumber, 3), low(ref.generationNumber, 2), way === 'aes' ? Uint8Array.of(0x73, 0x41, 0x6c, 0x54) : new Uint8Array())).slice(0, Math.min(16, key.length + 5)));
function opened(key: Uint8Array, way: Way, ref: PDFRef, b: Uint8Array): Uint8Array { if (way === 'none' || !b.length) return b; const k = keyFor(key, way, ref); if (way === 'rc4') return rc4(k, b); const n = Math.floor(b.length / 16) * 16; if (n < 32) return new Uint8Array(); const out = cbc(k, b.slice(0, 16), plain).decrypt(b.slice(16, n)), pad = out.at(-1)!; return pad > 0 && pad <= 16 ? out.slice(0, -pad) : out; }
function closed(key: Uint8Array, way: Way, ref: PDFRef, b: Uint8Array): Uint8Array { if (way === 'none') return b; const k = keyFor(key, way, ref); if (way === 'rc4') return rc4(k, b); const iv = random(16); return join(iv, cbc(k, iv).encrypt(b)); }

/** Changes every string and stream in an object. The seal of a signature is never locked. */
function through(o: PDFObject, ref: PDFRef, { key, strings, streams, meta }: PdfLock, how: typeof opened): PDFObject {
  if (o instanceof PDFString || o instanceof PDFHexString) return strings === 'none' ? o : hex(how(key, strings, ref, o.asBytes())); const lock = { key, strings, streams, meta } as PdfLock;
  if (o instanceof PDFArray) { for (let i = 0; i < o.size(); i++) o.set(i, through(o.get(i), ref, lock, how)); return o; }
  if (o instanceof PDFDict) { const sig = o.get(N('ByteRange')) !== undefined; for (const [k, v] of o.entries()) if (!(sig && k === N('Contents'))) o.set(k, through(v, ref, lock, how)); return o; }
  if (o instanceof PDFRawStream) {
    const kind = o.dict.get(N('Type')); if (kind === N('XRef')) return o; const long = o.dict.get(N('Length')); let b = o.contents; if (how === opened && long instanceof PDFNumber && long.asNumber() < b.length) b = b.slice(0, long.asNumber());
    through(o.dict, ref, lock, how); const f = o.dict.lookup(N('Filter')), own = f === N('Crypt') || (f instanceof PDFArray && f.size() > 0 && f.lookup(0) === N('Crypt')); return PDFRawStream.of(o.dict, own || (kind === N('Metadata') && !meta) ? b : how(key, streams, ref, b));
  }
  return o;
}

// The reader of pdf-lib, told what to do with parts that are locked. It works object by object, so the parts within locked parts are found too.
type Inside = { context: PDFContext; bytes: Uint8Array; parseIndirectObjectHeader(): PDFRef; skipWhitespaceAndComments(): void; parseObject(): PDFObject; matchKeyword(k: number[]): boolean; shouldWaitForTick(): boolean };
const ENDOBJ = [...'endobj'].map((c) => c.charCodeAt(0));
async function read(bytes: Uint8Array, lock: PdfLock | null, skip: PDFRef | null): Promise<PDFContext> {
  const p = PDFParser.forBytesWithOptions(bytes, 500), me = p as unknown as Inside, usual = (p as unknown as { parseIndirectObject(): Promise<PDFRef> }), before = usual.parseIndirectObject;
  usual.parseIndirectObject = async function () {
    const at = (p as unknown as { bytes: { offset(): number; moveTo(n: number): void } }).bytes, start = at.offset(), ref = me.parseIndirectObjectHeader(); me.skipWhitespaceAndComments(); let o = me.parseObject(); const kind = o instanceof PDFRawStream ? o.dict.get(N('Type')) : undefined;
    if (kind === N('XRef')) { at.moveTo(start); return before.call(p); }
    me.skipWhitespaceAndComments(); me.matchKeyword(ENDOBJ); if (lock && ref !== skip) o = through(o, ref, lock, opened);
    if (kind === N('ObjStm')) { if (lock) await PDFObjectStreamParser.forStream(o as PDFRawStream, () => me.shouldWaitForTick()).parseIntoContext(); } else me.context.assign(ref, o); return ref;
  };
  return p.parseDocument();
}

const bytesOf = (o: PDFObject | undefined): Uint8Array => (o instanceof PDFString || o instanceof PDFHexString ? o.asBytes() : new Uint8Array()), number = (d: PDFDict, k: string, usual = 0) => { const v = d.lookup(N(k)); return v instanceof PDFNumber ? v.asNumber() : usual; };
/** The slow hash of the newest form (revision 6), or the simple one of the form before it. */
function slow(password: Uint8Array, salt: Uint8Array, user: Uint8Array, revision: number): Uint8Array {
  let k: Uint8Array = sha256(join(password, salt, user)); if (revision < 6) return k;
  for (let i = 0, last = 0; i < 64 || last > i - 32; i++) { const one = join(password, k, user), all = new Uint8Array(one.length * 64); for (let n = 0; n < 64; n++) all.set(one, n * one.length); const e = cbc(k.slice(0, 16), k.slice(16, 32), plain).encrypt(all); let sum = 0; for (let n = 0; n < 16; n++) sum += e[n]!; k = [sha256, sha384, sha512][sum % 3]!(e); last = e.at(-1)!; }
  return k.slice(0, 32);
}
const newer = (password: string) => new TextEncoder().encode(password.normalize('NFKC')).slice(0, 127);
/** The key of the file, and whether the password was the one of the owner. Null when it does not fit. */
function keyOf(d: PDFDict, id: Uint8Array, password: string, bits: number, meta: boolean): { key: Uint8Array; owner: boolean } | null {
  const R = number(d, 'R'), O = bytesOf(d.lookup(N('O'))), U = bytesOf(d.lookup(N('U'))), P = number(d, 'P');
  if (R >= 5) {
    const p = newer(password), u = U.slice(0, 48), get = (from: Uint8Array, name: string, extra: Uint8Array) => cbc(slow(p, from.slice(40, 48), extra, R), nothing, plain).decrypt(bytesOf(d.lookup(N(name))).slice(0, 32)), none = new Uint8Array();
    if (same(slow(p, O.slice(32, 40), u, R), O.slice(0, 32))) return { key: get(O, 'OE', u), owner: true }; if (same(slow(p, U.slice(32, 40), none, R), U.slice(0, 32))) return { key: get(U, 'UE', none), owner: false }; return null;
  }
  const n = R === 2 ? 5 : bits / 8, many = (h: Uint8Array) => { if (R >= 3) for (let i = 0; i < 50; i++) h = md5(h.slice(0, n)); return h.slice(0, n); }, xor = (k: Uint8Array, i: number) => k.map((x) => x ^ i);
  const user = (p: Uint8Array) => { const key = many(md5(join(p, O.slice(0, 32), low(P, 4), id, R >= 4 && !meta ? new Uint8Array(4).fill(255) : new Uint8Array()))); let u = R === 2 ? rc4(key, PAD) : md5(join(PAD, id)); if (R >= 3) for (let i = 0; i < 20; i++) u = rc4(xor(key, i), u); return same(u.slice(0, R === 2 ? 32 : 16), U.slice(0, R === 2 ? 32 : 16)) ? key : null; };
  // Older files write passwords in a small alphabet, but some programs used another one.
  for (const p of [Uint8Array.from(password, (c) => Math.min(255, c.charCodeAt(0))), new TextEncoder().encode(password)]) { const full = join(p, PAD).slice(0, 32), k = many(md5(full)); let o: Uint8Array = O.slice(0, 32); for (let i = R === 2 ? 0 : 19; i >= 0; i--) o = rc4(xor(k, i), o); const master = user(o); if (master) return { key: master, owner: true }; const key = user(full); if (key) return { key, owner: false }; }
  return null;
}
/** Whether something in the file says that it is locked. */
export function looksLocked(b: Uint8Array): boolean { const word = [...'/Encrypt'].map((c) => c.charCodeAt(0)); for (let i = b.indexOf(47); i >= 0; i = b.indexOf(47, i + 1)) if (word.every((c, k) => b[i + k] === c) && !(b[i + 8]! >= 65 && b[i + 8]! <= 122)) return true; return false; }

/** Opens a locked file: the same without a lock, what is needed to lock it again, and whether this password allows changes. Null when the file is not locked. */
export async function unlockPdf(bytes: Uint8Array, password: string): Promise<{ bytes: Uint8Array; lock: PdfLock; /** All rights, so the lock may be taken off. */ owner: boolean; /** May be changed. */ may: boolean } | null> {
  const first = await read(bytes, null, null), e = first.trailerInfo.Encrypt; if (!e) return null; const d = first.lookup(e, PDFDict), ids = first.trailerInfo.ID ? first.lookup(first.trailerInfo.ID) : undefined, id = ids instanceof PDFArray && ids.size() ? bytesOf(ids.lookup(0)) : new Uint8Array(), V = number(d, 'V'), meta = d.lookup(N('EncryptMetadata')) !== PDFBool.False; if (d.lookup(N('Filter')) !== N('Standard') || ![1, 2, 4, 5].includes(V)) throw new Error('This PDF is locked in a way that Baobab does not know.');
  const cf = d.lookup(N('CF')), way = (k: string): Way => { if (V < 4) return 'rc4'; const name = d.lookup(N(k)), f = cf instanceof PDFDict && name instanceof PDFName ? cf.lookup(name) : undefined, m = f instanceof PDFDict ? f.lookup(N('CFM')) : undefined; return m === N('AESV3') ? 'aes256' : m === N('AESV2') ? 'aes' : m === N('V2') ? 'rc4' : 'none'; };
  const got = keyOf(d, id, password, V === 4 ? 128 : V === 1 ? 40 : number(d, 'Length', 40), meta); if (!got) throw new WrongPdfPassword('This password is not right.'); const lock: PdfLock = { key: got.key, dict: d, id, streams: way('StmF'), strings: way('StrF'), meta };
  const context = await read(bytes, lock, e instanceof PDFRef ? e : null); if (e instanceof PDFRef) context.delete(e); context.trailerInfo.Encrypt = undefined; const doc = await PDFDocument.load(await new Whole(context).bytes(), { updateMetadata: false });
  const rights = number(d, 'P') | 0, all = 0b1111_0011_1100; return { bytes: await doc.save({ updateFieldAppearances: false, addDefaultPage: false }), lock, owner: got.owner || (rights & all) === all, may: got.owner || (rights & 8) !== 0 };
}
/** Writes what was read, without a table of places first, so that nothing is lost on the way. */
class Whole { context: PDFContext; constructor(c: PDFContext) { this.context = c; } bytes() { const make = PDFDocument as unknown as { new (c: PDFContext, ignore: boolean, update: boolean): PDFDocument }; return new make(this.context, true, false).save({ updateFieldAppearances: false, addDefaultPage: false, useObjectStreams: false }); } }

async function closeAll(doc: PDFDocument, lock: PdfLock): Promise<Uint8Array> {
  const c = doc.context; for (const [ref, o] of c.enumerateIndirectObjects()) c.assign(ref, through(o, ref, lock, closed)); c.trailerInfo.Encrypt = c.register(PDFObjectCopier.for(lock.dict.context, c).copy(lock.dict)); const id = PDFArray.withContext(c); id.push(hex(lock.id)); id.push(hex(random(16))); c.trailerInfo.ID = id;
  return doc.save({ updateFieldAppearances: false, addDefaultPage: false, useObjectStreams: false });
}
const load = (bytes: Uint8Array) => PDFDocument.load(bytes, { updateMetadata: false });
/** Locks a changed file with the lock it had, so all its passwords and its rights stay. */
export const lockAgain = async (bytes: Uint8Array, lock: PdfLock) => closeAll(await load(bytes), lock);
/** Locks a file with a password: AES with 256 bits, as PDF 2.0 says. Who knows it may do everything. */
export async function lockPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  if (looksLocked(bytes) && (await read(bytes, null, null)).trailerInfo.Encrypt) throw new Error('This PDF already has a password.');
  const doc = await load(bytes), c = doc.context, p = newer(password), key = random(32), none = new Uint8Array(), make = (extra: Uint8Array) => { const check = random(8), salt = random(8); return { long: join(slow(p, check, extra, 6), check, salt), key: cbc(slow(p, salt, extra, 6), nothing, plain).encrypt(key) }; }, U = make(none), O = make(U.long), rights = -4;
  const perms = ecb(key, plain).encrypt(join(low(rights, 4), new Uint8Array(4).fill(255), Uint8Array.from('Tadb', (x) => x.charCodeAt(0)), random(4)));
  const dict = c.obj({ Filter: 'Standard', V: 5, R: 6, Length: 256, P: rights, CF: { StdCF: { CFM: 'AESV3', AuthEvent: 'DocOpen', Length: 32 } }, StmF: 'StdCF', StrF: 'StdCF', EncryptMetadata: true }) as unknown as PDFDict; for (const [k, v] of [['U', U.long], ['UE', U.key], ['O', O.long], ['OE', O.key], ['Perms', perms]] as const) dict.set(N(k), hex(v));
  c.header = PDFHeader.forVersion(1, 7); doc.catalog.set(N('Extensions'), c.obj({ ADBE: { BaseVersion: '1.7', ExtensionLevel: 8 } })); return closeAll(doc, { key, dict, id: random(16), streams: 'aes256', strings: 'aes256', meta: true });
}
