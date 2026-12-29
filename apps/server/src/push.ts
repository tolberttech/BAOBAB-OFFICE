/** Letters to a closed browser, by the open standards RFC 8291 (sealing), RFC 8188 (packing) and RFC 8292 (who sends). Only the device can read them; the maker of the browser, who carries them, cannot. */
import { createCipheriv, createECDH, createHash, createPrivateKey, hkdfSync, randomBytes, sign, type ECDH, type KeyObject } from 'node:crypto';

const CURVE = 'prime256v1', mix = (secret: Uint8Array, salt: Uint8Array, info: Uint8Array | string, length: number) => Buffer.from(hkdfSync('sha256', secret, salt, info, length));
export function seal(text: string, theirs: Buffer, auth: Buffer, salt = randomBytes(16), own?: ECDH): Buffer {
  if (!own) { own = createECDH(CURVE); own.generateKeys(); }
  const mine = own.getPublicKey(), secret = mix(own.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), theirs, mine]), 32), size = Buffer.alloc(5); size.writeUInt32BE(4096); size[4] = mine.length;
  const c = createCipheriv('aes-128-gcm', mix(secret, salt, 'Content-Encoding: aes128gcm\0', 16), mix(secret, salt, 'Content-Encoding: nonce\0', 12));
  return Buffer.concat([salt, size, mine, c.update(text), c.update(Buffer.from([2])), c.final(), c.getAuthTag()]);
}
/** Whether letters can be sealed for this key. */
export const sound = (key: Buffer, auth: Buffer) => { try { return key.length === 65 && key[0] === 4 && auth.length === 16 && !!seal('x', key, auth); } catch { return false; } };

/** Who this server is to the makers of browsers. The key comes from the secret of the server, so that it stays the same without being kept anywhere. */
export class Sender {
  readonly key: string; private private: KeyObject; private from: string; private passes = new Map<string, { text: string; until: number }>();
  constructor(secret: Buffer, from: string) {
    const e = createECDH(CURVE); for (let n = 0; ; n++) { try { e.setPrivateKey(mix(secret, Buffer.alloc(0), `baobab notices ${n}`, 32)); break; } catch { /* one in 2^32 numbers is not a key */ } }
    const p = e.getPublicKey(), b = (x: Buffer) => x.toString('base64url'); this.key = b(p); this.from = from;
    this.private = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b(p.subarray(1, 33)), y: b(p.subarray(33)), d: b(e.getPrivateKey()) } });
  }
  private pass(origin: string): string {
    const now = Date.now(), had = this.passes.get(origin); if (had && had.until > now) return had.text; const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const text = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: this.from })}`, whole = `${text}.${sign('sha256', Buffer.from(text), { key: this.private, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    this.passes.set(origin, { text: whole, until: now + 10 * 3600_000 }); return whole;
  }
  /** Hands over one letter. `gone`: the device does not take any more. */
  async send(to: { endpoint: string; seal: Buffer; auth: Buffer }, text: string, o: { ttl: number; urgent: boolean; topic?: string }): Promise<'sent' | 'gone' | 'failed'> {
    const go = () => fetch(to.endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000), body: new Uint8Array(seal(text, to.seal, to.auth)), headers: { Authorization: `vapid t=${this.pass(new URL(to.endpoint).origin)}, k=${this.key}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(o.ttl), Urgency: o.urgent ? 'high' : 'normal', ...(o.topic ? { Topic: createHash('sha256').update(o.topic).digest('base64url').slice(0, 32) } : {}) } });
    for (let n = 0; n < 2; n++) {
      const r = await go().catch(() => null); if (r) void r.body?.cancel().catch(() => {});
      if (r?.ok) return 'sent'; if (r?.status === 404 || r?.status === 410) return 'gone'; if (r && r.status < 500 && r.status !== 429) return 'failed';
      if (!n) await new Promise((f) => setTimeout(f, 3000).unref());
    }
    return 'failed';
  }
}
