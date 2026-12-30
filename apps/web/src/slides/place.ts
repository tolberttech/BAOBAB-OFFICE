/** The arithmetic of moving, sizing and lining up things on a slide. No drawing and no state, so that it can be tested by itself. */
import { ends, lineOf, turned, type Item, type PictureItem, type Rect } from '@baobab/slides';

export { ends, lineOf, turned, type Rect } from '@baobab/slides';
export type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export interface Guide { axis: 'x' | 'y'; at: number; from: number; to: number }
const rad = (deg: number) => (deg * Math.PI) / 180, near = (n: number) => Math.round(n * 100) / 100;

/** The upright box around a thing, also when it is turned. */
export function bounds(i: Rect & { rot?: number }): Rect {
  if (!i.rot) return { x: i.x, y: i.y, w: i.w, h: i.h };
  const c = Math.abs(Math.cos(rad(i.rot))), s = Math.abs(Math.sin(rad(i.rot))), w = i.w * c + i.h * s, h = i.w * s + i.h * c;
  return { x: i.x + (i.w - w) / 2, y: i.y + (i.h - h) / 2, w, h };
}
export function around(list: (Rect & { rot?: number })[]): Rect {
  const b = list.map(bounds), x = Math.min(...b.map((r) => r.x)), y = Math.min(...b.map((r) => r.y));
  return { x, y, w: Math.max(...b.map((r) => r.x + r.w)) - x, h: Math.max(...b.map((r) => r.y + r.h)) - y };
}
export const touches = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Moves by dx, dy, and a little further when an edge or middle then lines up with the slide or with something else on it. */
export function snapMove(box: Rect, dx: number, dy: number, others: Rect[], size: { w: number; h: number }, reach: number): { dx: number; dy: number; guides: Guide[] } {
  const all = [{ x: 0, y: 0, ...size }, ...others], guides: Guide[] = [];
  const one = (axis: 'x' | 'y', d: number) => {
    const [p, l, q, m] = axis === 'x' ? ['x', 'w', 'y', 'h'] as const : ['y', 'h', 'x', 'w'] as const, mine = [0, box[l] / 2, box[l]].map((o) => box[p] + d + o);
    let best: { move: number; at: number; o: Rect } | null = null;
    for (const o of all) for (const at of [o[p], o[p] + o[l] / 2, o[p] + o[l]]) for (const v of mine) if (Math.abs(at - v) <= reach && (!best || Math.abs(at - v) < Math.abs(best.move))) best = { move: at - v, at, o };
    // Equal space between two neighbours in the same row or column.
    if (!best) {
      const row = all.slice(1).filter((o) => o[q] < box[q] + box[m] && o[q] + o[m] > box[q]).sort((a, b) => a[p] - b[p]), from = box[p] + d;
      for (const a of row) for (const b of row) if (a[p] + a[l] <= b[p]) { const gap = b[p] - a[p] - a[l]; for (const at of [b[p] + b[l] + gap, a[p] - gap - box[l], a[p] + a[l] + (gap - box[l]) / 2]) if (Math.abs(at - from) <= reach && (!best || Math.abs(at - from) < Math.abs(best.move))) best = { move: at - from, at, o: a }; }
    }
    if (best) guides.push({ axis, at: best.at, from: Math.min(box[q], best.o[q]), to: Math.max(box[q] + box[m], best.o[q] + best.o[m]) });
    return d + (best?.move ?? 0);
  };
  return { dx: one('x', dx), dy: one('y', dy), guides };
}
/** Brings a dragged edge onto a line of something else. */
export function snapEdge(axis: 'x' | 'y', at: number, others: Rect[], size: { w: number; h: number }, reach: number): number {
  const [p, l] = axis === 'x' ? ['x', 'w'] as const : ['y', 'h'] as const; let best = at, d = reach;
  for (const o of [{ x: 0, y: 0, ...size }, ...others]) for (const v of [o[p], o[p] + o[l] / 2, o[p] + o[l]]) if (Math.abs(v - at) <= d) { d = Math.abs(v - at); best = v; }
  return best;
}

/** Drags a handle by dx, dy on the slide. The opposite side stays where it is, also when the thing is turned. */
export function resize(i: Rect & { rot?: number }, handle: Handle, dx: number, dy: number, { keep = false, middle = false, min = 4 } = {}): Rect {
  const rot = i.rot ?? 0, [mx, my] = turned(dx, dy, -rot), sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0, sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0, f = middle ? 2 : 1;
  let w = Math.max(min, i.w + sx * mx * f), h = Math.max(min, i.h + sy * my * f);
  if (keep && i.w > 0 && i.h > 0) {
    // A side handle leads by itself; at a corner the larger change leads.
    const k = !sy ? w / i.w : !sx ? h / i.h : Math.abs(w / i.w - 1) > Math.abs(h / i.h - 1) ? w / i.w : h / i.h; w = Math.max(min, i.w * k); h = Math.max(min, i.h * k);
  }
  const [ox, oy] = middle ? [0, 0] : turned((sx * (w - i.w)) / 2, (sy * (h - i.h)) / 2, rot);
  return { x: near(i.x + i.w / 2 + ox - w / 2), y: near(i.y + i.h / 2 + oy - h / 2), w: near(w), h: near(h) };
}
/** Puts things that belong to `from` into `to`, everything at the same scale. */
export function resizeAll<T extends Rect>(items: T[], from: Rect, to: Rect): Rect[] {
  const fx = from.w ? to.w / from.w : 1, fy = from.h ? to.h / from.h : 1;
  return items.map((i) => ({ x: near(to.x + (i.x - from.x) * fx), y: near(to.y + (i.y - from.y) * fy), w: near(i.w * fx), h: near(i.h * fy) }));
}

type Cut = [number, number, number, number];
/** Cuts a picture at the dragged sides. The part that is left does not move or change its size. */
export function crop(p: Pick<PictureItem, 'x' | 'y' | 'w' | 'h' | 'crop' | 'rot'>, handle: Handle, dx: number, dy: number): Rect & { crop?: Cut } {
  const [mx, my] = turned(dx, dy, -(p.rot ?? 0)), [l, t, r, b] = p.crop ?? [0, 0, 0, 0], W = p.w / (1 - l - r), H = p.h / (1 - t - b), least = 0.03, hold = (v: number, most: number) => Math.min(most, Math.max(0, v));
  const L = handle.includes('w') ? hold(l + mx / W, 1 - r - least) : l, R = handle.includes('e') ? hold(r - mx / W, 1 - l - least) : r, T = handle.includes('n') ? hold(t + my / H, 1 - b - least) : t, B = handle.includes('s') ? hold(b - my / H, 1 - t - least) : b;
  const w = W * (1 - L - R), h = H * (1 - T - B), [ox, oy] = turned((L - l - (R - r)) * W / 2, (T - t - (B - b)) * H / 2, p.rot ?? 0), out: Cut = [L, T, R, B];
  return { x: near(p.x + p.w / 2 + ox - w / 2), y: near(p.y + p.h / 2 + oy - h / 2), w: near(w), h: near(h), crop: out.some((v) => v > 0.0005) ? out.map((v) => Math.round(v * 1e4) / 1e4) as Cut : undefined };
}

/** Turns the end of a line to the nearest eighth of a circle. */
export function straight([ax, ay]: [number, number], [bx, by]: [number, number]): [number, number] { const r = Math.hypot(bx - ax, by - ay), a = Math.round(Math.atan2(by - ay, bx - ax) / (Math.PI / 4)) * (Math.PI / 4); return [near(ax + r * Math.cos(a)), near(ay + r * Math.sin(a))]; }

export type Line = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spread-x' | 'spread-y';
/** Lines things up with each other, or with the slide when there is only one. */
export function align(items: Item[], how: Line, size: { w: number; h: number }): Record<string, { x: number } | { y: number }> {
  const all = items.length > 1 ? around(items) : { x: 0, y: 0, ...size }, out: Record<string, { x: number } | { y: number }> = {}, put = (i: Item, axis: 'x' | 'y', at: number) => { const b = bounds(i); out[i.id] = axis === 'x' ? { x: near(i.x + at - b.x) } : { y: near(i.y + at - b.y) }; };
  if (how === 'spread-x' || how === 'spread-y') {
    const [p, l] = how === 'spread-x' ? ['x', 'w'] as const : ['y', 'h'] as const, list = [...items].sort((a, b) => bounds(a)[p] - bounds(b)[p]); if (list.length < 3) return out;
    const gap = (all[l] - list.reduce((n, i) => n + bounds(i)[l], 0)) / (list.length - 1); let at = all[p]; for (const i of list) { put(i, p, at); at += bounds(i)[l] + gap; }
    return out;
  }
  for (const i of items) { const b = bounds(i); if (how === 'left') put(i, 'x', all.x); else if (how === 'center') put(i, 'x', all.x + (all.w - b.w) / 2); else if (how === 'right') put(i, 'x', all.x + all.w - b.w); else if (how === 'top') put(i, 'y', all.y); else if (how === 'middle') put(i, 'y', all.y + (all.h - b.h) / 2); else put(i, 'y', all.y + all.h - b.h); }
  return out;
}

const rounded = (deg: number) => ((Math.round(deg * 100) / 100) % 360 + 360) % 360 || undefined;
/** Turns several things about the middle of them all, as if they were one. A line is turned by its ends. */
export function turnAll(items: Item[], deg: number, all = around(items)): Record<string, Partial<Item>> {
  const cx = all.x + all.w / 2, cy = all.y + all.h / 2, move = (x: number, y: number): [number, number] => { const [dx, dy] = turned(x - cx, y - cy, deg); return [cx + dx, cy + dy]; };
  return Object.fromEntries(items.map((i) => { if (i.kind === 'line') { const [a, b] = ends(i); return [i.id, { rot: undefined, ...lineOf(move(...a), move(...b)) }]; } const [x, y] = move(i.x + i.w / 2, i.y + i.h / 2); return [i.id, { x: near(x - i.w / 2), y: near(y - i.h / 2), rot: rounded((i.rot ?? 0) + deg) }]; }));
}
/** Mirrors several things as if they were one: also where they stand. */
export function mirrorAll(items: Item[], k: 'flipH' | 'flipV'): Record<string, Partial<Item>> {
  const all = around(items), over = k === 'flipH', move = ([x, y]: [number, number]): [number, number] => (over ? [2 * all.x + all.w - x, y] : [x, 2 * all.y + all.h - y]);
  return Object.fromEntries(items.map((i) => { if (i.kind === 'line') { const [a, b] = ends(i); return [i.id, { rot: undefined, ...lineOf(move(a), move(b)) }]; } const [x, y] = move([i.x + i.w / 2, i.y + i.h / 2]); return [i.id, { x: near(x - i.w / 2), y: near(y - i.h / 2), rot: rounded(-(i.rot ?? 0)), [k]: i[k] ? undefined : 1 }]; }));
}
/** Lines up groups as one thing each. */
export function alignUnits(units: Item[][], how: Line, size: { w: number; h: number }): Record<string, Partial<Item>> {
  const boxes = units.map((l) => (l.length > 1 ? { id: l[0]!.id, ...around(l) } as Item : l[0]!)), to = align(boxes, how, size);
  return Object.fromEntries(units.flatMap((l, n) => { const p = to[boxes[n]!.id] as { x?: number; y?: number } | undefined, b = boxes[n]!; return !p ? [] : l.map((i) => [i.id, p.x !== undefined ? { x: near(i.x + p.x - b.x) } : { y: near(i.y + p.y! - b.y) }] as const); }));
}
