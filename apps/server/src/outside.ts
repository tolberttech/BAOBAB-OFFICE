/**
 * Reading an address that a person typed in. The server stands inside a network that people outside cannot see, so an address must not lead it there:
 * every name is looked up here, only addresses of the open internet are called, and the one that was checked is the one that is called.
 */
import { lookup } from 'node:dns';
import * as http from 'node:http';
import * as https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

export type Fault = 'address' | 'closed' | 'unreachable' | 'denied' | 'gone' | 'large' | 'failed';
export class Outside extends Error { readonly fault: Fault; constructor(fault: Fault) { super(fault); this.fault = fault; } }
const inner = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) inner.addSubnet(net, bits, 'ipv4');
// Of IPv6 only the part in use on the internet is open, without the ways that carry an IPv4 address inside.
const open6 = new BlockList(), shut6 = new BlockList(); open6.addSubnet('2000::', 3, 'ipv6'); for (const [net, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) shut6.addSubnet(net, bits, 'ipv6');
/** Whether an address belongs to the open internet. */
export const isPublic = (ip: string): boolean => { const kind = isIP(ip); return kind === 4 ? !inner.check(ip, 'ipv4') : kind === 6 ? open6.check(ip, 'ipv6') && !shut6.check(ip, 'ipv6') : false; };
const PORTS = new Set(['', '80', '443', '8080', '8443']), WAIT = 20_000, HOPS = 5;

/** What a person may type, as the address that is called. webcal: is how calendars write https:. */
export function addressOf(text: string): URL | null {
  let u: URL; try { u = new URL(text.trim().replace(/^webcals?:/i, 'https:')); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname || u.href.length > 2000) return null; u.hash = ''; return u;
}
export interface Got { /** Null when nothing changed since. */ data: Buffer | null; etag: string | null; modified: string | null }
/** `inside` lets it read addresses of the own network too, for an operator who wants that. */
export async function readOutside(text: string, o: { most: number; inside?: boolean; accept?: string; etag?: string | null; modified?: string | null }): Promise<Got> {
  let url = addressOf(text); if (!url) throw new Outside('address'); const end = AbortSignal.timeout(WAIT);
  for (let hop = 0; hop <= HOPS; hop++) { const r = await once(url, o, end); if (!('to' in r)) return r; const next = addressOf(new URL(r.to, url).href); if (!next || (url.protocol === 'https:' && next.protocol === 'http:')) throw new Outside('address'); url = next; }
  throw new Outside('failed');
}
function once(url: URL, o: { most: number; inside?: boolean; accept?: string; etag?: string | null; modified?: string | null }, signal: AbortSignal): Promise<Got | { to: string }> {
  const host = url.hostname.replace(/^\[|\]$/g, ''); if (!o.inside && (!PORTS.has(url.port) || (isIP(host) && !isPublic(host)))) throw new Outside('closed');
  const look: LookupFunction = (name, options, done) => lookup(name, { ...options, all: true }, (error, list) => { if (error) return done(error, ''); const fit = list.filter((x) => o.inside || isPublic(x.address)); if (!fit.length) return done(new Outside('closed'), ''); if (options.all) done(null, fit); else done(null, fit[0]!.address, fit[0]!.family); });
  return new Promise((resolve, reject) => {
    const no = (e: unknown) => reject(e instanceof Outside ? e : new Outside('unreachable'));
    const call = (url.protocol === 'https:' ? https : http).get(url, { lookup: look, signal, agent: false, headers: { 'user-agent': 'BaobabOffice', accept: o.accept ?? '*/*', 'accept-encoding': 'gzip, deflate, br', ...(o.etag ? { 'if-none-match': o.etag } : {}), ...(o.modified ? { 'if-modified-since': o.modified } : {}) } }, (r) => {
      const s = r.statusCode ?? 0, stop = (f: Fault) => { r.resume(); call.destroy(); reject(new Outside(f)); };
      if ([301, 302, 303, 307, 308].includes(s) && r.headers.location) { const to = r.headers.location; r.resume(); call.destroy(); return resolve({ to }); }
      if (s === 304) { r.resume(); return resolve({ data: null, etag: o.etag ?? null, modified: o.modified ?? null }); } if (s === 401 || s === 403 || s === 407) return stop('denied'); if (s === 404 || s === 410) return stop('gone'); if (s !== 200) return stop('failed');
      const how = r.headers['content-encoding'], unpack = how === 'gzip' || how === 'x-gzip' ? createGunzip() : how === 'br' ? createBrotliDecompress() : how === 'deflate' ? createInflate() : null, body = unpack ? r.pipe(unpack) : r, parts: Buffer[] = []; let size = 0;
      // Counted after unpacking: a small file can unpack to a very large one.
      body.on('data', (b: Buffer) => { size += b.length; if (size > o.most) { body.destroy(); stop('large'); } else parts.push(b); }); body.on('end', () => resolve({ data: Buffer.concat(parts), etag: r.headers.etag?.slice(0, 500) ?? null, modified: r.headers['last-modified']?.slice(0, 100) ?? null })); body.on('error', no); r.on('error', no); r.on('aborted', () => no(null));
    }); call.on('error', no);
  });
}
