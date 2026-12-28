/** Lines: where they start and end, which way they go, and how they hang on other things. No drawing and no state. */
import type { Item, LineItem } from './model.ts';

export interface Rect { x: number; y: number; w: number; h: number }
type Point = [number, number];
const rad = (deg: number) => (deg * Math.PI) / 180, near = (n: number) => Math.round(n * 100) / 100;
export const turned = (x: number, y: number, deg: number): Point => { const a = rad(deg), c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };

/** The two ends of a line, the start first. */
export function ends(i: Rect & { rot?: number; flipH?: 1; flipV?: 1 }): [Point, Point] {
  const cx = i.x + i.w / 2, cy = i.y + i.h / 2, hx = (i.flipH ? -1 : 1) * i.w / 2, hy = (i.flipV ? -1 : 1) * i.h / 2, [x, y] = turned(hx, hy, i.rot ?? 0);
  return [[cx - x, cy - y], [cx + x, cy + y]];
}
export function lineOf([ax, ay]: Point, [bx, by]: Point): Rect & { flipH?: 1; flipV?: 1; rot?: undefined } {
  return { x: near(Math.min(ax, bx)), y: near(Math.min(ay, by)), w: near(Math.abs(bx - ax)), h: near(Math.abs(by - ay)), flipH: bx < ax ? 1 : undefined, flipV: by < ay ? 1 : undefined, rot: undefined };
}

/** The sides a line can hang on: 0 top, 1 left, 2 bottom, 3 right. */
export type Side = 0 | 1 | 2 | 3;
export const SIDES: Side[] = [0, 1, 2, 3];
/** Where the middle of each side is, as parts of the width and height. The same places as in PowerPoint, on the outline itself. */
function middles(i: Item): [Point, Point, Point, Point] {
  const s = i.kind === 'shape' && !i.path ? i.shape : 'rect', least = Math.min(i.w, i.h), dx = least / 2 / (i.w || 1), dy = least / 2 / (i.h || 1), usual: [Point, Point, Point, Point] = [[0.5, 0], [0, 0.5], [0.5, 1], [1, 0.5]];
  switch (s) {
    case 'triangle': return [[0.5, 0], [0.25, 0.5], [0.5, 1], [0.75, 0.5]];
    case 'rightTriangle': return [[0, 0], [0, 0.5], [0.5, 1], [0.5, 0.5]];
    case 'parallelogram': return [[0.5, 0], [dx / 4, 0.5], [0.5, 1], [1 - dx / 4, 0.5]];
    case 'pentagonArrow': return [[(1 - dx) / 2, 0], [0, 0.5], [(1 - dx) / 2, 1], [1, 0.5]];
    case 'chevron': return [[(1 - dx) / 2, 0], [dx, 0.5], [(1 - dx) / 2, 1], [1, 0.5]];
    case 'arrowRight': return [[1 - dx, 0], [0, 0.5], [1 - dx, 1], [1, 0.5]];
    case 'arrowLeft': return [[dx, 0], [0, 0.5], [dx, 1], [1, 0.5]];
    case 'arrowUp': return [[0.5, 0], [0, dy], [0.5, 1], [1, dy]];
    case 'arrowDown': return [[0.5, 0], [0, 1 - dy], [0.5, 1], [1, 1 - dy]];
    case 'arrowBoth': return [[0.5, 0.25], [0, 0.5], [0.5, 0.75], [1, 0.5]];
    case 'star': return [[0.5, 0], [0, 0.382], [0.5, 0.774], [1, 0.382]];
    default: return usual;
  }
}
export function sidePoint(i: Item, side: Side): Point {
  const [fx, fy] = middles(i)[side], [x, y] = turned((fx - 0.5) * i.w * (i.flipH ? -1 : 1), (fy - 0.5) * i.h * (i.flipV ? -1 : 1), i.rot ?? 0);
  return [near(i.x + i.w / 2 + x), near(i.y + i.h / 2 + y)];
}
/** The sides of two things that look at each other. */
export function facing(a: Item, b: Item): [Side, Side] {
  const dx = b.x + b.w / 2 - a.x - a.w / 2, dy = b.y + b.h / 2 - a.y - a.h / 2;
  return Math.abs(dx) - (a.w + b.w) / 2 >= Math.abs(dy) - (a.h + b.h) / 2 ? (dx < 0 ? [1, 3] : [3, 1]) : dy < 0 ? [0, 2] : [2, 0];
}

const ends2 = ['from', 'to'] as const;
export const holds = (i: Item | undefined): i is Exclude<Item, LineItem> => !!i && i.kind !== 'line';
/** Lines take their place from the things they hang on, so that they can never come loose. A line whose thing is gone stays where it was. */
export function settle(items: Item[]): Item[] {
  if (!items.some((i) => i.kind === 'line' && (i.from || i.to))) return items;
  const by = new Map(items.map((i) => [i.id, i]));
  return items.map((i) => {
    if (i.kind !== 'line' || !(i.from || i.to)) return i;
    const at = ends(i), out = { ...i }; let moved = false;
    ends2.forEach((k, n) => { const c = i[k], on = c && by.get(c.id); if (!c) return; if (!holds(on)) delete out[k]; else { at[n] = sidePoint(on, c.side); moved = true; } });
    if (moved) { const { rot: _r, flipH: _h, flipV: _v, ...rest } = out, line = lineOf(at[0], at[1]); return { ...rest, x: line.x, y: line.y, w: line.w, h: line.h, ...(line.flipH ? { flipH: 1 as const } : {}), ...(line.flipV ? { flipV: 1 as const } : {}) }; }
    return out;
  });
}
const PLACE = ['x', 'y', 'w', 'h', 'rot', 'flipH', 'flipV'];
/** A line that is dragged away by itself lets go. One that is dragged together with what it hangs on stays with that. */
export function loosen(items: Item[], parts: Record<string, object>): Record<string, object> {
  const out = { ...parts };
  for (const i of items) {
    const p = out[i.id]; if (!p || i.kind !== 'line' || !(i.from || i.to) || 'from' in p || 'to' in p || !PLACE.some((k) => k in p)) continue;
    if (ends2.some((k) => i[k] && parts[i[k].id])) out[i.id] = Object.fromEntries(Object.entries(p).filter(([k]) => !PLACE.includes(k))); else out[i.id] = { ...p, from: undefined, to: undefined };
  }
  return out;
}
/** What changes on a slide while something is dragged, with the lines that follow. */
export function wired(items: Item[], parts: Record<string, object>): Record<string, object> {
  const over = loosen(items, parts), now = items.map((i) => (over[i.id] ? { ...i, ...over[i.id] } as Item : i)), out = { ...over };
  settle(now).forEach((i, n) => { if (i !== now[n]) out[i.id] = { ...over[i.id], x: i.x, y: i.y, w: i.w, h: i.h, rot: i.rot, flipH: i.flipH, flipV: i.flipV }; });
  return out;
}

/** Whether a line with corners leaves its start, and reaches its end, sideways (h) or upright (v). */
export type Axes = 'hh' | 'vv' | 'hv' | 'vh';
export function axesOf(i: LineItem): Axes {
  const way = (s: Side | undefined) => (s === undefined ? undefined : s % 2 ? 'h' : 'v'), a = way(i.from?.side), b = way(i.to?.side);
  return a || b ? `${a ?? b!}${b ?? a!}` as Axes : i.axes ?? (i.w >= i.h ? 'hh' : 'vv');
}
/** A line in its own box, from the top left to the bottom right: its path without the parts under the tips, and which way the tips look. */
export function lineShape(i: LineItem, tip: number): { d: string; start: [Point, Point]; end: [Point, Point]; reach: string } {
  const { w, h } = i, L = Math.hypot(w, h) || 1, axes = i.bend && w > 0.5 && h > 0.5 ? axesOf(i) : null, way = (c: string | undefined): Point => (!axes ? [w / L, h / L] : c === 'h' ? [1, 0] : [0, 1]), a = way(axes?.[0]), b = way(axes?.[1]);
  const cut = (on: 1 | undefined) => (on ? tip * 0.8 : 0), p: Point = [a[0] * cut(i.start), a[1] * cut(i.start)], q: Point = [w - b[0] * cut(i.end), h - b[1] * cut(i.end)], n = (...v: number[]) => v.map(near).join(' ');
  let mid = '';
  if (axes && i.bend === 'elbow') mid = axes === 'hh' ? `L${n(w / 2, 0)}L${n(w / 2, h)}` : axes === 'vv' ? `L${n(0, h / 2)}L${n(w, h / 2)}` : axes === 'hv' ? `L${n(w, 0)}` : `L${n(0, h)}`;
  const curve = axes && i.bend === 'curve' ? `C${axes === 'hh' ? n(w / 2, 0, w / 2, h) : axes === 'vv' ? n(0, h / 2, w, h / 2) : axes === 'hv' ? n(w * 0.6, 0, w, h * 0.4) : n(0, h * 0.6, w * 0.4, h)} ` : 'L';
  return { d: `M${n(...p)}${mid}${curve}${n(...q)}`, reach: `M0 0${mid}${curve}${n(w, h)}`, start: [[0, 0], [-a[0], -a[1]]], end: [[w, h], b] };
}
