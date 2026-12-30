/** Finds a way for a line with corners: out of the things it hangs on at the side where it hangs, and around what stands in between. No drawing and no state. */
import { SIDES, turned, type Axes, type Placed, type Point, type Rect, type Side } from './wires.ts';

/** One end of a line: the thing it hangs on, and which way it leaves that. */
export interface RouteEnd { box: Rect; dir: Point }
const OUT: Record<Side, Point> = { 0: [0, -1], 1: [-1, 0], 2: [0, 1], 3: [1, 0] };
/** The room that a turned thing takes. */
export function roomAround(i: Placed): Rect { if (!i.rot) return { x: i.x, y: i.y, w: i.w, h: i.h }; const a = turned(i.w / 2, i.h / 2, i.rot), b = turned(i.w / 2, -i.h / 2, i.rot), w = Math.max(Math.abs(a[0]), Math.abs(b[0])), h = Math.max(Math.abs(a[1]), Math.abs(b[1])); return { x: i.x + i.w / 2 - w, y: i.y + i.h / 2 - h, w: 2 * w, h: 2 * h }; }
/** Which way a side looks when its thing is mirrored and turned. */
export function wayOut(i: Placed, side: Side): Point { const [x, y] = OUT[SIDES[side]!], [a, b] = turned(x * (i.flipH ? -1 : 1), y * (i.flipV ? -1 : 1), i.rot ?? 0); return Math.abs(a) >= Math.abs(b) ? [Math.sign(a), 0] : [0, Math.sign(b)]; }
export const within = ([x, y]: Point, r: Rect, by = 0) => x > r.x - by && x < r.x + r.w + by && y > r.y - by && y < r.y + r.h + by;
/** Whether an upright or level piece of a line goes through a thing that is `by` larger on each side. */
const through = (a: Point, b: Point, r: Rect, by: number) => Math.max(a[0], b[0]) > r.x - by && Math.min(a[0], b[0]) < r.x + r.w + by && Math.max(a[1], b[1]) > r.y - by && Math.min(a[1], b[1]) < r.y + r.h + by;
/** How far it is from a place on a thing to the edge of its room. */
const exit = ([x, y]: Point, { box: r, dir: [dx, dy] }: RouteEnd) => Math.max(0, dx > 0 ? r.x + r.w - x : dx < 0 ? x - r.x : dy > 0 ? r.y + r.h - y : y - r.y);
const step = (p: Point, d: Point, by: number): Point => [p[0] + d[0] * by, p[1] + d[1] * by];

/** The usual way with one or two corners. */
function usualWay(p: Point, q: Point, axes: Axes): Point[] {
  if (Math.abs(p[0] - q[0]) <= 0.5 || Math.abs(p[1] - q[1]) <= 0.5) return [p, q]; const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
  return axes === 'hh' ? [p, [mx, p[1]], [mx, q[1]], q] : axes === 'vv' ? [p, [p[0], my], [q[0], my], q] : axes === 'hv' ? [p, [q[0], p[1]], q] : [p, [p[0], q[1]], q];
}
function free(way: Point[], a: RouteEnd | null, b: RouteEnd | null, others: Rect[]): boolean {
  const pts = [...way];
  for (const [end, back] of [[a, false], [b, true]] as const) {
    if (!end) continue; if (back) pts.reverse(); const [p, n] = pts as [Point, Point], d = exit(p, end), long = (n[0] - p[0]) * end.dir[0] + (n[1] - p[1]) * end.dir[1], aside = Math.abs((n[0] - p[0]) * end.dir[1]) + Math.abs((n[1] - p[1]) * end.dir[0]);
    // It has to leave on its own side, and may not turn before it is out.
    if (long < d + 0.5 || aside > 0.6) return false; pts[0] = step(p, end.dir, d); if (back) pts.reverse();
  }
  const rooms = [...(a ? [a.box] : []), ...(b ? [b.box] : []), ...others]; return pts.every((p, n) => n === 0 || !rooms.some((r) => through(pts[n - 1]!, p, r, -1)));
}
/** The shortest way with few corners that keeps `m` away from everything. */
function search(p: Point, q: Point, a: RouteEnd | null, b: RouteEnd | null, others: Rect[], m: number, page?: { w: number; h: number }): Point[] | null {
  const s = a ? step(p, a.dir, exit(p, a) + m) : p, t = b ? step(q, b.dir, exit(q, b) + m) : q, rooms = [...(a ? [a.box] : []), ...(b ? [b.box] : []), ...others], near = m - 0.5, seen = (v: number, k: 0 | 1) => v > 1 && (!page || v < (k ? page.h : page.w) - 1); if (page && [s, t].some((r) => !seen(r[0], 0) || !seen(r[1], 1))) return null; if (rooms.some((r) => within(s, r, near) || within(t, r, near))) return null;
  const mid: Point = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], lines = (k: 0 | 1) => [...new Set([s[k], t[k], ...[mid[k], ...rooms.flatMap((r) => (k ? [r.y - m, r.y + r.h + m] : [r.x - m, r.x + r.w + m]))].filter((v) => seen(v, k))])].sort((x, y) => x - y), xs = lines(0), ys = lines(1), W = xs.length, H = ys.length;
  // Every crossing of these lines, once reached level (0) and once upright (1).
  const cost = new Float64Array(W * H * 2).fill(Infinity), from = new Int32Array(W * H * 2).fill(-1), at = (n: number): Point => [xs[(n >> 1) % W]!, ys[Math.floor((n >> 1) / W)]!], heap: [number, number][] = [];
  const push = (c: number, n: number) => { let i = heap.push([c, n]) - 1; while (i) { const up = (i - 1) >> 1; if (heap[up]![0] <= c) break; heap[i] = heap[up]!; i = up; } heap[i] = [c, n]; };
  const pop = () => { const top = heap[0]!, last = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let k = 2 * i + 1; if (k >= heap.length) break; if (k + 1 < heap.length && heap[k + 1]![0] < heap[k]![0]) k++; if (heap[k]![0] >= last[0]) break; heap[i] = heap[k]!; i = k; } heap[i] = last; } return top; };
  const first = (ys.indexOf(s[1]) * W + xs.indexOf(s[0])) * 2, goal = (ys.indexOf(t[1]) * W + xs.indexOf(t[0])) * 2; for (const k of a ? [a.dir[0] ? 0 : 1] : [0, 1]) { cost[first + k] = 0; push(0, first + k); }
  const CORNER = 60, end = (n: number) => n >> 1 === goal >> 1 && (!b || (b.dir[0] ? 0 : 1) === (n & 1)); let found = -1;
  while (heap.length) {
    const [c, n] = pop(); if (c > cost[n]!) continue; if (end(n)) { found = n; break; } const here = at(n), i = (n >> 1) % W, j = Math.floor((n >> 1) / W), to = (next: number, by: number) => { if (c + by < cost[next]! - 1e-9) { cost[next] = c + by; from[next] = n; push(c + by, next); } };
    // A corner in the middle looks best, so the others cost a little more.
    to(n ^ 1, CORNER + 0.02 * Math.abs(n & 1 ? here[1] - mid[1] : here[0] - mid[0]));
    for (const d of [-1, 1]) { const x = n & 1 ? i : i + d, y = n & 1 ? j + d : j; if (x < 0 || y < 0 || x >= W || y >= H) continue; const next = (y * W + x) * 2 + (n & 1), there = at(next); if (!rooms.some((r) => through(here, there, r, near))) to(next, Math.abs(there[0] - here[0]) + Math.abs(there[1] - here[1])); }
  }
  if (found < 0) return null; const way: Point[] = [q]; for (let n = found; n >= 0; n = from[n]!) way.push(at(n)); way.push(p); way.reverse();
  const out: Point[] = []; for (const x of way) { const l = out.at(-1), k = out.at(-2); if (l && Math.abs(l[0] - x[0]) < 0.01 && Math.abs(l[1] - x[1]) < 0.01) continue; if (l && k && ((Math.abs(k[0] - l[0]) < 0.01 && Math.abs(l[0] - x[0]) < 0.01) || (Math.abs(k[1] - l[1]) < 0.01 && Math.abs(l[1] - x[1]) < 0.01))) out.pop(); out.push(x); }
  return out;
}
const known = new Map<string, Point[] | null>();
/** The corners of a line, seen from its start in the direction of its end, or `null` when the usual way is free. `axes` is how it would usually go. */
export function routeOf(p: Point, q: Point, a: RouteEnd | null, b: RouteEnd | null, axes: Axes, others: Rect[] = [], /** It stays on this when it can. */ page?: { w: number; h: number }): Point[] | null {
  const key = JSON.stringify([p, q, a, b, axes, others, page]), had = known.get(key); if (had !== undefined) return had;
  const clear = others.filter((r) => !within(p, r) && !within(q, r)).slice(0, 40); let out: Point[] | null = null;
  if (!free(usualWay(p, q, axes), a, b, clear)) for (const [set, m, on] of [[clear, 16, page], [clear, 7, page], [clear, 3, page], ...(page ? [[clear, 16]] : []), [[], 16], [[], 7], [[], 3]] as [Rect[], number, typeof page][]) { const way = search(p, q, a, b, set, m, on); if (way) { const sx = q[0] < p[0] ? -1 : 1, sy = q[1] < p[1] ? -1 : 1; out = way.length > 2 ? way.slice(1, -1).map(([x, y]): Point => [Math.round((x - p[0]) * sx * 100) / 100, Math.round((y - p[1]) * sy * 100) / 100]) : null; break; } }
  if (known.size > 2000) known.clear(); known.set(key, out); return out;
}
