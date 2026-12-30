/**
 * The best result within limits, as Excel's Solver finds it. Where the formulas go in straight lines the answer is exact; where they
 * do not, it is looked for from several starting points, and nobody can promise that there is no better one.
 */
import type { Book, SheetView } from './book.ts';
import { SheetError } from './book.ts';
import { lines, wholeLines, type Lines, type Op, type Row } from './linear.ts';
import type { Rect } from './model.ts';

export type LimitKind = 'atMost' | 'atLeast' | 'equal' | 'whole' | 'yesno';
export interface Limit { q: Rect; kind: LimitKind; /** A number, one cell for all, or as many cells. */ to?: number | Rect }
export interface Wish { target: { r: number; c: number }; aim: 'most' | 'least' | 'exact'; want?: number; change: Rect[]; limits: Limit[]; /** No number below nothing. */ positive: boolean }
export interface BestCell { r: number; c: number; was: number; now: number }
export type Best = { state: 'ok'; cells: BestCell[]; was: number | null; now: number; /** Proven, and not only the best that was found. */ sure: boolean; /** The limits that hold the result back, by their number. */ full: number[] } | { state: 'none'; /** Certain: there is none. */ sure: boolean } | { state: 'endless' };
export const MOST_CHANGED = 100, MOST_LIMITS = 500;

interface Point { x: number[]; y: number; g: number[]; /** By how much the limits are broken. */ off: number }
interface Problem { n: number; low: number[]; high: number[]; whole: boolean[]; ops: Op[]; /** What is to be small, and how far each limit is from being reached. */ at(x: number[]): Point; start: number[]; rest(): Promise<boolean> }
const NEAR = 1e-7;
const better = (a: Point, b: Point | null) => !b || (a.off <= NEAR && b.off <= NEAR ? a.y < b.y : a.off < b.off - 1e-12 || (a.off <= b.off + 1e-12 && a.y < b.y));

const cellsOf = (q: Rect) => { const out: { r: number; c: number }[] = []; for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) out.push({ r, c }); return out; };
const size = (q: Rect) => (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1);

/** Finds the numbers for the cells to change. The sheet itself stays as it is. `rest` lets the screen breathe and says whether to go on. */
export async function findBest(book: Book, s: SheetView, wish: Wish, { rest = async () => true, time = 8000 }: { rest?: () => Promise<boolean>; time?: number } = {}): Promise<Best> {
  const { target } = wish; if (!book.isFormula(s, target.r, target.c)) throw new SheetError('The cell with the result must hold a formula.');
  if (wish.change.reduce((n, q) => n + size(q), 0) > MOST_CHANGED) throw new SheetError('At most 100 cells can be changed.'); if (wish.limits.reduce((n, l) => n + size(l.q), 0) > MOST_LIMITS) throw new SheetError('At most 500 cells can have a limit.');
  const cells = wish.change.flatMap(cellsOf).filter((p, i, all) => all.findIndex((x) => x.r === p.r && x.c === p.c) === i), n = cells.length, spot = new Map(cells.map((p, i) => [`${p.r}:${p.c}`, i])); if (!n) throw new SheetError('Choose the cells that may change.');
  const was = cells.map((p) => { if (book.isFormula(s, p.r, p.c) || book.filledFrom(s, p.r, p.c)) throw new SheetError('The cells to change must hold numbers, not formulas.'); const v = book.value(s, p.r, p.c); if (v !== null && typeof v !== 'number') throw new SheetError('The cells to change must hold numbers.'); return v ?? 0; });
  const low = cells.map(() => (wish.positive ? 0 : -Infinity)), high = cells.map(() => Infinity), whole = cells.map(() => false), checks: { read: () => number; op: Op; of: number }[] = [];
  const num = (r: number, c: number) => { const v = book.value(s, r, c); return typeof v === 'number' ? v : v === null ? 0 : NaN; };
  wish.limits.forEach((l, k) => {
    const list = cellsOf(l.q); if (typeof l.to === 'object' && size(l.to) > 1 && size(l.to) !== list.length) throw new SheetError('A limit needs one number, one cell, or as many cells as it is for.');
    const other = typeof l.to === 'object' ? cellsOf(l.to) : [];
    list.forEach((p, j) => {
      const i = spot.get(`${p.r}:${p.c}`);
      if (l.kind === 'whole' || l.kind === 'yesno') { if (i === undefined) throw new SheetError('Only cells that change can be whole numbers, or yes or no.'); whole[i] = true; if (l.kind === 'yesno') { low[i] = Math.max(0, low[i]!); high[i] = Math.min(1, high[i]!); } return; }
      if (typeof l.to === 'number' && i !== undefined) { if (l.kind !== 'atLeast') high[i] = Math.min(high[i]!, l.to); if (l.kind !== 'atMost') low[i] = low[i] === 0 && l.to < 0 ? l.to : Math.max(low[i]!, l.to); return; }
      const to = other[other.length > 1 ? j : 0], { to: fixed } = l; checks.push({ of: k, op: l.kind === 'atMost' ? '<' : l.kind === 'atLeast' ? '>' : '=', read: () => num(p.r, p.c) - (to ? num(to.r, to.c) : typeof fixed === 'number' ? fixed : 0) });
    });
  });
  const { want = 0 } = wish, exact = wish.aim === 'exact', way = wish.aim === 'most' ? -1 : 1; if (exact) checks.push({ of: -1, op: '=', read: () => num(target.r, target.c) - want });
  const ops = checks.map((x) => x.op), read = (x: number[]) => book.trials(s, cells.map((p, i) => ({ ...p, raw: x[i]! })), () => ({ t: num(target.r, target.c), g: checks.map((k) => k.read()) }));
  const first = read(was), scale = first.g.map((v, i) => (exact && i === ops.length - 1 ? Math.max(1, Math.abs(want)) : Number.isFinite(v) ? Math.max(1, Math.abs(v)) : 1));
  const point = (x: number[]): Point => { const { t, g } = read(x), h = g.map((v, i) => v / scale[i]!); let off = 0; h.forEach((v, i) => { const o = ops[i] === '<' ? v : ops[i] === '>' ? -v : Math.abs(v); off = Number.isNaN(v) ? Infinity : Math.max(off, o); }); if (!exact && !Number.isFinite(t)) off = Infinity; return { x, y: exact ? 0 : way * t, g: h, off }; };
  const ends = Date.now() + time; let last = Date.now(); const breathe = async () => { const t = Date.now(); if (t > ends) return false; if (t - last < 40) return true; const go = await rest(); last = Date.now(); return go; };
  const done = (p: Point, sure: boolean): Best => {
    const x = neat(p, point, whole), end = point(x), t = read(x).t, full = new Set<number>(); end.g.forEach((v, i) => { if (checks[i]!.of >= 0 && Math.abs(v) <= NEAR) full.add(checks[i]!.of); });
    wish.limits.forEach((l, k) => { if (typeof l.to === 'number' && (l.kind === 'atMost' || l.kind === 'atLeast')) for (const c of cellsOf(l.q)) { const i = spot.get(`${c.r}:${c.c}`); if (i !== undefined && Math.abs(x[i]! - l.to) <= NEAR * Math.max(1, Math.abs(l.to))) full.add(k); } });
    return { state: 'ok', cells: cells.map((c, i) => ({ ...c, was: was[i]!, now: x[i]! })), was: Number.isFinite(first.t) ? first.t : null, now: t, sure, full: [...full].sort((a, b) => a - b) };
  };
  const problem: Problem = { n, low, high, whole, ops, at: point, start: was, rest: breathe };
  if (low.some((l, i) => l > high[i]!)) return { state: 'none', sure: true };
  const straight = asLines(problem);
  if (straight) {
    if (straight.c.every((v) => !v) && !exact) throw new SheetError('The result does not depend on the cells that may change.');
    const out = await wholeLines(straight, breathe); if (out.state === 'none') return { state: 'none', sure: true }; if (out.state === 'endless') return out;
    // Formulas such as IF or MAX can look straight from one side. Only what the sheet itself says counts.
    if (out.state === 'ok') { const p = point(out.x), said = straight.at0 + out.y; if (p.off <= 1e-6 && (exact || Math.abs(p.y - said) <= 1e-6 * Math.max(1, Math.abs(said)))) return done(p, out.sure); }
  }
  const found = await search(problem); if (!found) return { state: 'none', sure: false }; if (found === 'endless') return { state: 'endless' };
  if (found.off > 1e-6) return { state: 'none', sure: false };
  return done(found, false);
}

/** Reads the formulas as straight lines, or null when they bend anywhere it looked. */
function asLines(p: Problem): (Lines & { at0: number }) | null {
  const { n } = p, zero = p.at(new Array<number>(n).fill(0)); if (!Number.isFinite(zero.y) || zero.g.some((v) => !Number.isFinite(v))) return null;
  const slope = (a: number, b: number, h: number) => { const v = (a - b) / h; return Math.abs(v) < 1e-13 * Math.max(1, Math.abs(b)) ? 0 : Number(v.toPrecision(13)); }, c: number[] = [], rows: Row[] = zero.g.map((g, i) => ({ a: [], op: p.ops[i]!, b: -g }));
  for (let j = 0; j < n; j++) { const x = new Array<number>(n).fill(0); x[j] = 64; const y = p.at(x); if (!Number.isFinite(y.y) || y.g.some((v) => !Number.isFinite(v))) return null; c.push(slope(y.y, zero.y, 64)); y.g.forEach((v, i) => rows[i]!.a.push(slope(v, zero.g[i]!, 64))); }
  const tests = [p.start, ...[1, 7, 1000, 123_456].map((k, t) => p.low.map((l, i) => { const r = lucky(t * 131 + i), a = l > -Infinity ? l : -k, b = Math.min(p.high[i]!, Math.max(a, 0) + k); return a + (b - a) * r; }))];
  for (const x of tests) { const y = p.at(x), ok = (v: number, w: number, big: number) => Math.abs(v - w) <= 1e-8 * Math.max(1, Math.abs(v), big), sum = (a: number[]) => a.reduce((t, v, i) => t + v * x[i]!, 0), most = (a: number[]) => a.reduce((t, v, i) => Math.max(t, Math.abs(v * x[i]!)), 0); if (!ok(y.y, zero.y + sum(c), most(c)) || y.g.some((v, i) => !ok(v, zero.g[i]! + sum(rows[i]!.a), most(rows[i]!.a)))) return null; }
  return { c, rows, low: p.low, high: p.high, whole: p.whole, at0: zero.y };
}
/** Numbers between 0 and 1 that look like chance but are the same every time, so that the same question has the same answer. */
const lucky = (k: number) => { let h = Math.imul(k + 1, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** The same with as few digits as do no harm: 12 and not 11.99999998. */
function neat(p: Point, at: (x: number[]) => Point, whole: boolean[]): number[] {
  const fits = (x: number[]) => { const y = at(x); return y.off <= Math.max(1e-12, Math.min(p.off, 1e-6)) && y.y <= p.y + 1e-7 * Math.max(1e-3, Math.abs(p.y)); }, cut = (v: number, d: number) => { const w = Number(v.toPrecision(d)); return Math.abs(w) < 1e-9 ? 0 : w; };
  for (let d = 2; d < 12; d++) { const x = p.x.map((v, i) => (whole[i] ? Math.round(v) : cut(v, d))); if (fits(x)) return x; }
  return p.x.map((v, i) => (whole[i] ? Math.round(v) : v));
}

// ---- Where the lines bend -----------------------------------------------------------------------------------------------------------

async function search(p: Problem): Promise<Point | 'endless' | null> {
  let best: Point | null = null, dull = 0; const { n } = p, any = p.whole.some(Boolean), hold = (x: number[], low = p.low, high = p.high) => x.map((v, i) => Math.min(high[i]!, Math.max(low[i]!, v)));
  const reach = Math.max(1, ...p.start.map(Math.abs), ...[...p.low, ...p.high].filter(Number.isFinite).map(Math.abs)), starts = [p.start, p.start.map(() => 1), p.start.map((_, i) => (p.high[i]! < Infinity && p.low[i]! > -Infinity ? (p.low[i]! + p.high[i]!) / 2 : reach / 2))];
  for (let k = 0; k < 40 && dull < 10; k++) {
    if (k && !await p.rest()) break;
    const from = hold(starts[k] ?? p.start.map((_, i) => { const a = p.low[i]! > -Infinity ? p.low[i]! : -reach * 2, b = p.high[i]! < Infinity ? p.high[i]! : Math.max(a, 0) + reach * 2; return a + (b - a) * lucky(k * 977 + i); }));
    let now = await smooth(p, from, p.low, p.high); now = await steps(p, now); if (now.x.some((v) => Math.abs(v) > 1e11) || (now.off <= NEAR && now.y < -1e15)) return 'endless';
    if (any) { now = await tries(p, now); if (!p.whole.every(Boolean)) { const low = p.low.map((v, i) => (p.whole[i] ? now.x[i]! : v)), high = p.high.map((v, i) => (p.whole[i] ? now.x[i]! : v)); const again = await smooth(p, now.x, low, high); if (better(again, now)) now = again; } }
    // The same again from ten starts is taken for the answer.
    if (better(now, best) && (!best || best.off > NEAR || now.y < best.y - 1e-7 * Math.max(1, Math.abs(best.y)))) { best = now; dull = 0; } else { if (better(now, best)) best = now; dull++; }
    if (n > 30 && dull > 3) break;
  }
  return best;
}
/** Goes downhill, with broken limits counted as a rise that grows. */
async function smooth(p: Problem, from: number[], low: number[], high: number[]): Promise<Point> {
  const { n } = p, hold = (x: number[]) => x.map((v, i) => Math.min(high[i]!, Math.max(low[i]!, v))), m = p.ops.length, push = new Array<number>(m).fill(0); let heavy = 100, x = hold(from), here = p.at(x), best = here, unit = 1;
  const cost = (q: Point) => { if (!Number.isFinite(q.off) || !Number.isFinite(q.y)) return Infinity; let t = unit && q.y / unit; for (let i = 0; i < m; i++) { const g = p.ops[i] === '>' ? -q.g[i]! : q.g[i]!, w = g + push[i]! / heavy; t += (heavy / 2) * (p.ops[i] === '=' ? w * w : w > 0 ? w * w : 0); } return t; };
  // Before anything else to a place that keeps to the limits, or the search could run off to where nothing is made at all.
  for (let outer = m && here.off > NEAR ? -1 : 0; outer < (m ? 12 : 2); outer++) {
    unit = outer < 0 ? 0 : outer === 0 ? Math.max(1e-6, Number.isFinite(here.y) ? Math.abs(here.y) : 1) : unit;
    let f = cost(here), H: number[][] | null = null, g0: number[] | null = null, d: number[] = [], stuck = 0;
    for (let inner = 0; inner < 80; inner++) {
      if (!await p.rest()) return best;
      const grad = x.map((v, i) => { if (low[i] === high[i]) return 0; const h = 6e-6 * Math.max(1e-2, Math.abs(v)), up = Math.min(high[i]!, v + h), down = Math.max(low[i]!, v - h), at = (w: number) => { const y = [...x]; y[i] = w; return cost(p.at(y)); }, a = at(up), b = at(down); return Number.isFinite(a) && Number.isFinite(b) && up > down ? (a - b) / (up - down) : 0; });
      const free = grad.map((g, i) => !((x[i]! <= low[i]! && g > 0) || (x[i]! >= high[i]! && g < 0)));
      if (H && g0) { const y = grad.map((g, i) => g - g0![i]!), sy = y.reduce((t, v, i) => t + v * d[i]!, 0); if (sy > 1e-14) { const Hy = H.map((r) => r.reduce((t, v, i) => t + v * y[i]!, 0)), k = (1 + y.reduce((t, v, i) => t + v * Hy[i]!, 0) / sy) / sy; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i]![j]! += k * d[i]! * d[j]! - (Hy[i]! * d[j]! + d[i]! * Hy[j]!) / sy; } else H = null; }
      if (!H) { const w = grad.map((g) => Math.abs(g)).reduce((a, b) => Math.max(a, b), 0) || 1, wide = Math.max(1, ...x.map(Math.abs)) * 0.1; H = x.map((_, i) => x.map((_v, j) => (i === j ? wide / w : 0))); }
      let way = H.map((r, i) => (free[i] ? -r.reduce((t, v, j) => t + (free[j] ? v * grad[j]! : 0), 0) : 0)), down = way.reduce((t, v, i) => t + v * grad[i]!, 0); if (down >= 0) { way = grad.map((g, i) => (free[i] ? -g : 0)); down = -grad.reduce((t, g, i) => t + (free[i] ? g * g : 0), 0); H = null; } if (down > -1e-18) break;
      let t = 1, next: Point | null = null, fn = f; for (let k = 0; k < 45; k++, t /= 2) { const y = hold(x.map((v, i) => v + t * way[i]!)), q = p.at(y), c = cost(q); if (c < f + 1e-4 * t * down) { next = q; fn = c; break; } }
      if (!next) { if (stuck++ || !H) break; H = null; g0 = null; continue; } stuck = 0; d = next.x.map((v, i) => v - x[i]!); g0 = grad; const gain = f - fn; x = next.x; here = next; f = fn; if (better(here, best)) best = here; if (gain < 1e-13 * Math.max(1, Math.abs(f)) || x.some((v) => Math.abs(v) > 1e12)) break;
    }
    if (better(here, best)) best = here; if (!m || x.some((v) => Math.abs(v) > 1e12)) break; if (outer < 0) continue;
    for (let i = 0; i < m; i++) { const g = p.ops[i] === '>' ? -here.g[i]! : here.g[i]!; push[i] = p.ops[i] === '=' ? push[i]! + heavy * g : Math.max(0, push[i]! + heavy * g); } if (here.off <= 1e-10 && outer > 2) break; heavy = Math.min(1e7, heavy * 4);
  }
  return best;
}
/** Takes the formulas as straight lines close by, goes to the best place there, and looks again. Good at corners and at bends such as MAX. */
async function steps(p: Problem, from: Point): Promise<Point> {
  const { n } = p; let here = from, wide = Math.max(1, ...from.x.map(Math.abs)) * 0.25; if (!Number.isFinite(from.off)) return from;
  for (let k = 0; k < 40 && wide > 1e-9 * Math.max(1, ...here.x.map(Math.abs)); k++) {
    if (!await p.rest()) break; const c: number[] = [], rows: Row[] = here.g.map((g, i) => ({ a: [], op: p.ops[i]!, b: -g }));
    for (let i = 0; i < n; i++) { const h = Math.max(1e-7, Math.min(wide / 4, 1e-4 * Math.max(1, Math.abs(here.x[i]!)))), x = [...here.x], back = x[i]! + h > p.high[i]!; x[i]! += back ? -h : h; const q = p.at(x), s = back ? -h : h, ok = Number.isFinite(q.off); c.push(ok ? (q.y - here.y) / s : 0); q.g.forEach((v, j) => rows[j]!.a.push(ok ? (v - here.g[j]!) / s : 0)); }
    const d = lines({ c, rows, whole: [], low: here.x.map((v, i) => Math.max(-wide, p.low[i]! - v)), high: here.x.map((v, i) => Math.min(wide, p.high[i]! - v)) }); if (typeof d === 'string') { wide /= 4; continue; }
    const q = p.at(here.x.map((v, i) => Math.min(p.high[i]!, Math.max(p.low[i]!, v + d[i]!)))), gain = here.off > NEAR ? here.off - q.off : here.y - q.y;
    if (better(q, here) && gain > 0) { if (gain < 1e-12 * Math.max(1, Math.abs(here.y))) { here = q; break; } here = q; wide *= 1.5; } else wide /= 3;
  }
  return here;
}
/** Whole numbers: one up or down, a few at once, or one up and another down, as long as that helps. */
async function tries(p: Problem, from: Point): Promise<Point> {
  const list = p.whole.flatMap((w, i) => (w ? [i] : [])); let here = p.at(from.x.map((v, i) => (p.whole[i] ? Math.min(Math.floor(p.high[i]!), Math.max(Math.ceil(p.low[i]!), Math.round(v))) : v)));
  const go = (parts: [number, number][]) => { const x = [...here.x]; for (const [i, d] of parts) { x[i]! += d; if (x[i]! < p.low[i]! || x[i]! > p.high[i]!) return false; } const q = p.at(x); if (!better(q, here)) return false; here = q; return true; };
  for (let moved = true, turn = 0; moved && turn < 500; turn++) {
    moved = false; if (!await p.rest()) return here;
    for (const i of list) for (const d of [1, -1, 2, -2, 5, -5, 10, -10, 50, -50, 100, -100]) while (go([[i, d]])) moved = true;
    if (!moved) for (const i of list) { if (!await p.rest()) return here; for (const j of list) if (i !== j) for (const [a, b] of [[1, -1], [1, -2], [2, -1], [1, 1], [-1, -1]] as const) if (go([[i, a], [j, b]])) moved = true; }
  }
  return here;
}
