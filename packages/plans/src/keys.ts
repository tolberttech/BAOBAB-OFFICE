/** Things kept by id with a sorting key, so that people can move and add them at the same moment. Used by plans and notebooks. */
import * as Y from 'yjs';

export type Map = Y.Map<any>; export type Entry = [string, Map];
/** A sorting key between two others, with a random end so that two people do not make the same one. */
export function between(a: string | null, b: string | null): string { if (a !== null && b !== null && a >= b) b = null; let out = ''; for (let i = 0, open = b === null; ; i++) { const lo = a !== null && i < a.length ? a.charCodeAt(i) - 97 : 0, hi = open || b === null ? 26 : i < b.length ? b.charCodeAt(i) - 97 : 0, mid = (lo + hi) >> 1; if (mid > lo) return out + String.fromCharCode(97 + mid) + String.fromCharCode(98 + Math.floor(Math.random() * 25)); out += String.fromCharCode(97 + lo); if (hi > lo) open = true; } }
export const order = (all: Entry[]) => all.sort(([a, x], [b, y]) => { const p = String(x.get('k')), q = String(y.get('k')); return p < q ? -1 : p > q ? 1 : a < b ? -1 : 1; });
export const entries = (m: Map): Entry[] => [...m.entries()].filter((x): x is Entry => x[1] instanceof Y.Map);
/** A key for what comes after place `i`. Two people can have made the same key at the same moment; those behind get new ones then. */
export function spot(list: Entry[], i: number): string {
  i = Math.min(i, list.length - 1);
  const key = (n: number): string | null => list[n]?.[1].get('k') ?? null, a = key(i); let end = i + 1; while (a !== null && end < list.length && key(end) === a) end++;
  const b = key(end), k = between(a, b); let last = k; for (let n = i + 1; n < end; n++) { last = between(last, b); list[n]![1].set('k', last); } return k;
}
export const map = (o: Record<string, unknown>, k: string): Map => { const m: Map = new Y.Map(); m.set('k', k); for (const [p, v] of Object.entries(o)) m.set(p, v); return m; };
