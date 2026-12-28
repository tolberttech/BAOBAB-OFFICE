import { UserError } from './errors.ts';

/** Counts attempts in memory. With several server processes each keeps its own count. */
export class Limiter {
  private counts = new Map<string, { n: number; until: number }>();
  private timer = setInterval(() => { const now = Date.now(); for (const [k, v] of this.counts) if (v.until < now) this.counts.delete(k); }, 60_000).unref();

  hit(key: string, max: number, seconds: number): void {
    const now = Date.now(), entry = this.counts.get(key);
    if (!entry || entry.until < now) { this.counts.set(key, { n: 1, until: now + seconds * 1000 }); return; }
    if (++entry.n > max) throw new UserError(429, 'too_many', `Too many attempts. Try again in ${Math.max(1, Math.ceil((entry.until - now) / 60_000))} minutes.`);
  }
  clear(key: string) { this.counts.delete(key); }
  close() { clearInterval(this.timer); }
}
