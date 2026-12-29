/** Calendars that follow an address on the internet, such as holidays, school terms or matches. Read again every few hours; nobody can change them here. */
import { createHash } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import type { Read } from '@baobab/calendar/ics';
import type { Calendars } from './calendar.ts';
import type { Db } from './db.ts';
import { UserError } from './errors.ts';
import { Outside, readOutside, type Fault } from './outside.ts';
import { decrypt, encrypt } from './secrets.ts';

export type SourceFault = Fault | 'not_calendar';
const MOST = 5 * 1024 * 1024, HOUR = 3_600_000, EVERY = 6 * HOUR, FOLLOWED = 20, AT_ONCE = 4;
export const FAULTS: Record<SourceFault, string> = {
  address: 'This is not an address of a calendar. It begins with https:// or webcal://.', closed: 'This address leads into a private network. Only addresses on the internet can be followed.', unreachable: 'Nothing answers at this address. Check it, or try again later.', denied: 'This address asks for a password. Look for a public or secret address of the calendar.',
  gone: 'There is no calendar at this address.', large: 'This calendar is too large. It can have 5 MB.', failed: 'The other server could not give the calendar. Try again later.', not_calendar: 'There is no calendar at this address, but something else, perhaps a web page. Look for an address that ends in .ics.',
};
/** The same entry gets the same number every time, so that it stays the same event here. */
export function idOf(uid: string, calendar: string): string { const h = createHash('sha256').update(`${calendar} ${uid}`).digest(); h[6] = (h[6]! & 15) | 128; h[8] = (h[8]! & 63) | 128; const s = h.toString('hex'); return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`; }
/** In a thread of its own with little time and memory: the file comes from strangers. */
const read = (text: string, zone: string): Promise<Read | null> => new Promise((resolve) => {
  const w = new Worker(new URL('./ics-thread.ts', import.meta.url), { workerData: { text, zone }, resourceLimits: { maxOldGenerationSizeMb: 256 }, execArgv: ['--disable-warning=ExperimentalWarning'], env: {} }), timer = setTimeout(() => { void w.terminate(); resolve(null); }, 20_000), end = (r: Read | null) => { clearTimeout(timer); resolve(r); };
  w.once('message', end); w.once('error', () => end(null)); w.once('exit', () => end(null));
});

export class Follow {
  private db: Db; private calendars: Calendars; private key: Buffer; private inside: boolean; private busy: Promise<void> | null = null; private closing = false;
  constructor(db: Db, calendars: Calendars, key: Buffer, inside: boolean) { this.db = db; this.calendars = calendars; this.key = key; this.inside = inside; }

  private async get(address: string, zone: string, tag: string | null = null, modified: string | null = null): Promise<{ read: Read | null; tag: string | null; modified: string | null }> {
    const r = await readOutside(address, { most: MOST, inside: this.inside, accept: 'text/calendar, text/plain;q=0.5, */*;q=0.1', etag: tag, modified }); if (!r.data) return { read: null, tag: r.etag, modified: r.modified };
    const got = await read(r.data.toString('utf8'), zone); if (!got) throw new NotCalendar(); return { read: got, tag: r.etag, modified: r.modified };
  }
  /** The first reading happens at once, so that a wrong address is told to the person who typed it. */
  async start(user: string, id: string, b: { address: string; name: string; color: string; zone: string }): Promise<void> {
    // An ordinary calendar must never become one that follows, for its events would go.
    const [there] = await this.db.query('SELECT owner_id, source IS NOT NULL AS follows FROM calendars WHERE id = $1', [id]); if (there) { if (there.owner_id === user && there.follows) return; throw new UserError(409, 'id_taken', 'This calendar could not be made. Try again.'); }
    if ((await this.db.query('SELECT count(*)::int AS n FROM calendars WHERE owner_id = $1 AND source IS NOT NULL', [user]))[0]!.n >= FOLLOWED) throw new UserError(400, 'full', 'You can follow 20 calendars.');
    let got; try { got = await this.get(b.address, b.zone); } catch (e) { throw new UserError(422, 'source', FAULTS[faultOf(e)]); }
    const name = b.name || got.read!.name.trim().slice(0, 80) || new URL(b.address.trim().replace(/^webcals?:/i, 'https:')).hostname; await this.calendars.create(user, id, name, b.color, null);
    await this.db.query('UPDATE calendars SET source = $2, source_zone = $3 WHERE id = $1', [id, encrypt(this.key, Buffer.from(b.address.trim()), `source:${id}`), b.zone]); await this.keep(id, got);
  }
  private async keep(id: string, got: { read: Read | null; tag: string | null; modified: string | null }): Promise<boolean> {
    const changed = got.read ? await this.calendars.replace(id, got.read.events.map(({ uid, ...f }) => ({ ...f, id: idOf(uid, id), remind: [], chat: null }))) : false;
    // Not all at the same minute, and kinder to the other server.
    await this.db.query("UPDATE calendars SET source_tag = $2, source_modified = $3, source_read_at = now(), source_next_at = now() + $4 * interval '1 millisecond', source_trouble = NULL, source_fails = 0 WHERE id = $1", [id, got.tag, got.modified, Math.round(EVERY * (0.85 + Math.random() * 0.3))]); return changed;
  }
  /** Reads one again. Gives whether anything is different now. */
  async refresh(id: string): Promise<boolean> {
    const [c] = await this.db.query('SELECT source, source_zone, source_tag, source_modified, source_trouble, source_fails FROM calendars WHERE id = $1 AND source IS NOT NULL', [id]); if (!c) return false;
    try { return await this.keep(id, await this.get(decrypt(this.key, c.source, `source:${id}`).toString(), c.source_zone, c.source_tag, c.source_modified)) || !!c.source_trouble; } catch (e) {
      const fault = faultOf(e); await this.db.query("UPDATE calendars SET source_trouble = $2, source_fails = source_fails + 1, source_next_at = now() + $3 * interval '1 millisecond' WHERE id = $1", [id, fault, Math.min(48 * HOUR, HOUR * 2 ** Math.min(6, c.source_fails))]); return c.source_trouble !== fault;
    }
  }
  async address(user: string, id: string): Promise<string> { const c = await this.calendars.owned(user, id); if (!c.source) throw new UserError(400, 'own', 'This calendar follows no address.'); return decrypt(this.key, c.source, `source:${id}`).toString(); }
  /** Reads what is due. A calendar is taken out of the line first, so two server processes do not both read it. */
  sweep(tell: (calendar: string) => Promise<void>): Promise<void> {
    return this.busy ??= (async () => { const one = async () => { while (!this.closing) { const [c] = await this.db.query("UPDATE calendars SET source_next_at = now() + interval '10 minutes' WHERE id = (SELECT id FROM calendars WHERE source IS NOT NULL AND source_next_at <= now() ORDER BY source_next_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id"); if (!c) return; if (await this.refresh(c.id)) await tell(c.id); } }; await Promise.all(Array.from({ length: AT_ONCE }, one)); })().finally(() => { this.busy = null; });
  }
  async close() { this.closing = true; await this.busy?.catch(() => {}); }
}
class NotCalendar extends Error {}
const faultOf = (e: unknown): SourceFault => { if (e instanceof Outside) return e.fault; if (e instanceof NotCalendar) return 'not_calendar'; throw e; };

