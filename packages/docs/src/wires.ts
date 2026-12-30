/** Lines between things: where they start and end, which way they go, and how they are drawn. Used by slides and sheets. No drawing and no state. */
import { shapeOutline, type ShapeName } from './shapes.ts';

export interface Rect { x: number; y: number; w: number; h: number }
export interface Placed extends Rect { rot?: number; flipH?: 1; flipV?: 1 }
export type Point = [number, number];
const rad = (deg: number) => (deg * Math.PI) / 180, near = (n: number) => Math.round(n * 100) / 100;
export const turned = (x: number, y: number, deg: number): Point => { const a = rad(deg), c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };

/** The two ends of a line, the start first. */
export function ends(i: Placed): [Point, Point] {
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
function middles(i: Rect, s: ShapeName): [Point, Point, Point, Point] {
  const least = Math.min(i.w, i.h), dx = least / 2 / (i.w || 1), dy = least / 2 / (i.h || 1), usual: [Point, Point, Point, Point] = [[0.5, 0], [0, 0.5], [0.5, 1], [1, 0.5]];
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
/** The outline as corners, in parts of the width and height, so that a place on it stays the same when the thing gets another size. */
function outlineOf(i: Rect, shape: ShapeName): Point[] {
  const w = i.w || 1, h = i.h || 1, round = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n: number): Point[] => Array.from({ length: n + 1 }, (_, k) => { const a = rad(from + ((to - from) * k) / n); return [(cx + rx * Math.cos(a)) / w, (cy + ry * Math.sin(a)) / h]; });
  if (shape === 'ellipse') return round(w / 2, h / 2, w / 2, h / 2, -180, 180, 180).slice(0, -1);
  if (shape === 'round') { const r = Math.min(w, h) * 0.16667; return [...round(r, r, r, r, 180, 270, 12), ...round(w - r, r, r, r, 270, 360, 12), ...round(w - r, h - r, r, r, 0, 90, 12), ...round(r, h - r, r, r, 90, 180, 12)]; }
  return [...shapeOutline(shape, w, h).matchAll(/([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]) / w, Number(m[2]) / h]);
}
const steps = (p: Point[]) => p.map((a, n) => { const b = p[(n + 1) % p.length]!; return { a, b, long: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
function along(p: Point[], at: number): Point {
  const l = steps(p); let left = at * l.reduce((n, s) => n + s.long, 0);
  for (const { a, b, long } of l) { if (left <= long && long) return [a[0] + ((b[0] - a[0]) * left) / long, a[1] + ((b[1] - a[1]) * left) / long]; left -= long; } return p[0]!;
}
/** Where a line takes hold of a thing: `at` is missing in the middle of a side. */
export interface Dock { side: Side; at?: number; point: Point; far: number }
/** The place on the outline that is nearest to a point. The middles of the sides and the corners pull a little. */
export function dockAt(i: Placed, shape: ShapeName, [px, py]: Point, pull: number): Dock | null {
  const far = (q: Point) => Math.hypot(q[0] - px, q[1] - py), mid = SIDES.map((side) => { const point = spotOf(i, shape, side); return { side, point, far: far(point) }; }).sort((a, b) => a.far - b.far)[0]!; if (mid.far <= pull * 0.7) return mid;
  const [lx, ly] = turned(px - i.x - i.w / 2, py - i.y - i.h / 2, -(i.rot ?? 0)), x = lx * (i.flipH ? -1 : 1) + i.w / 2, y = ly * (i.flipV ? -1 : 1) + i.h / 2, l = steps(outlineOf(i, shape)), all = l.reduce((n, s) => n + s.long, 0), area = l.reduce((n, { a, b }) => n + a[0] * b[1] - b[0] * a[1], 0), few = l.length < 40;
  let best: { d: number; at: number; side: Side } | null = null, gone = 0;
  for (const { a, b, long } of l) {
    const ax = a[0] * i.w, ay = a[1] * i.h, bx = b[0] * i.w - ax, by = b[1] * i.h - ay, L = Math.hypot(bx, by); if (!L) { gone += long; continue; } let t = Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by) / (L * L)));
    if (few) for (const c of [0, 1]) if (Math.hypot(ax + c * bx - x, ay + c * by - y) <= pull * 0.5) t = c;
    // Which way is out: a line with corners leaves that way.
    const d = Math.hypot(ax + t * bx - x, ay + t * by - y), nx = area > 0 ? by : -by, ny = area > 0 ? -bx : bx; if (!best || d < best.d - 0.001) best = { d, at: (gone + t * long) / all, side: Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 3 : 1) : ny > 0 ? 2 : 0 }; gone += long;
  }
  if (!best || best.d > pull) return null; const at = Math.round((best.at % 1) * 100_000) / 100_000, point = spotOf(i, shape, best.side, at); return { side: best.side, at, point, far: far(point) };
}
export const cleanAt = (v: unknown): number | undefined => (typeof v === 'number' && v >= 0 && v <= 1 ? Math.round(v * 100_000) / 100_000 : undefined);
export function spotOf(i: Placed, shape: ShapeName, side: Side, /** A place of its own instead of the middle of the side: how far around the outline, from 0 to 1. */ at?: number): Point {
  const [fx, fy] = at === undefined ? middles(i, shape)[side] : along(outlineOf(i, shape), at), [x, y] = turned((fx - 0.5) * i.w * (i.flipH ? -1 : 1), (fy - 0.5) * i.h * (i.flipV ? -1 : 1), i.rot ?? 0);
  return [near(i.x + i.w / 2 + x), near(i.y + i.h / 2 + y)];
}
/** The sides of two things that look at each other. */
export function facing(a: Rect, b: Rect): [Side, Side] {
  const dx = b.x + b.w / 2 - a.x - a.w / 2, dy = b.y + b.h / 2 - a.y - a.h / 2;
  return Math.abs(dx) - (a.w + b.w) / 2 >= Math.abs(dy) - (a.h + b.h) / 2 ? (dx < 0 ? [1, 3] : [3, 1]) : dy < 0 ? [0, 2] : [2, 0];
}

/** Whether a line with corners leaves its start, and reaches its end, sideways (h) or upright (v). */
export type Axes = 'hh' | 'vv' | 'hv' | 'vh';
/** What decides how a line looks: `bend` is missing when it is straight. */
export interface Wire { w: number; h: number; bend?: 'elbow' | 'curve'; axes?: Axes; from?: { side: Side }; to?: { side: Side }; start?: 1; end?: 1; /** The corners of a way around something, in its own box (see route.ts). They may lie outside it. */ route?: Point[] }
export function axesOf(i: Wire): Axes {
  const way = (s: Side | undefined) => (s === undefined ? undefined : s % 2 ? 'h' : 'v'), a = way(i.from?.side), b = way(i.to?.side);
  return a || b ? `${a ?? b!}${b ?? a!}` as Axes : i.axes ?? (i.w >= i.h ? 'hh' : 'vv');
}
/** A line in its own box, from the top left to the bottom right: its path without the parts under the tips, and which way the tips look. */
export function lineShape(i: Wire, tip: number): { d: string; start: [Point, Point]; end: [Point, Point]; reach: string } {
  const { w, h } = i, L = Math.hypot(w, h) || 1, axes = i.bend && w > 0.5 && h > 0.5 ? axesOf(i) : null, way = (c: string | undefined): Point => (!axes ? [w / L, h / L] : c === 'h' ? [1, 0] : [0, 1]), a = way(axes?.[0]), b = way(axes?.[1]);
  if (i.bend === 'elbow' && i.route?.length) {
    const pts: Point[] = [[0, 0], ...i.route, [w, h]], unit = (p: Point, q: Point): [Point, number] => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [[(q[0] - p[0]) / l, (q[1] - p[1]) / l], l]; }, [u, long] = unit(pts[0]!, pts[1]!), [v, last] = unit(pts.at(-2)!, pts.at(-1)!), path = (l: Point[]) => l.map((p, n) => `${n ? 'L' : 'M'}${p.map(near).join(' ')}`).join('');
    const s = i.start ? Math.min(tip * 0.8, long) : 0, e = i.end ? Math.min(tip * 0.8, last) : 0; return { d: path([[u[0] * s, u[1] * s], ...i.route, [w - v[0] * e, h - v[1] * e]]), reach: path(pts), start: [[0, 0], [-u[0], -u[1]]], end: [[w, h], v] };
  }
  const cut = (on: 1 | undefined) => (on ? tip * 0.8 : 0), p: Point = [a[0] * cut(i.start), a[1] * cut(i.start)], q: Point = [w - b[0] * cut(i.end), h - b[1] * cut(i.end)], n = (...v: number[]) => v.map(near).join(' ');
  let mid = '';
  if (axes && i.bend === 'elbow') mid = axes === 'hh' ? `L${n(w / 2, 0)}L${n(w / 2, h)}` : axes === 'vv' ? `L${n(0, h / 2)}L${n(w, h / 2)}` : axes === 'hv' ? `L${n(w, 0)}` : `L${n(0, h)}`;
  const curve = axes && i.bend === 'curve' ? `C${axes === 'hh' ? n(w / 2, 0, w / 2, h) : axes === 'vv' ? n(0, h / 2, w, h / 2) : axes === 'hv' ? n(w * 0.6, 0, w, h * 0.4) : n(0, h * 0.6, w * 0.4, h)} ` : 'L';
  return { d: `M${n(...p)}${mid}${curve}${n(...q)}`, reach: `M0 0${mid}${curve}${n(w, h)}`, start: [[0, 0], [-a[0], -a[1]]], end: [[w, h], b] };
}

/** The numbers Office gives to the middles of the sides (top, left, bottom, right) of a shape. */
const SPOTS: Partial<Record<ShapeName, number[]>> = { ellipse: [0, 2, 4, 6], triangle: [0, 1, 3, 5], rightTriangle: [0, 1, 3, 5], hexagon: [4, 3, 2, 0], star: [0, 1, 2, 4] };
export const spotNumber = (shape: ShapeName, side: Side) => SPOTS[shape]?.[side] ?? side;
export const spotSide = (shape: ShapeName, n: number) => SIDES.find((s) => spotNumber(shape, s) === n);
/** A line as Office keeps it. Office only knows lines with corners that start sideways; one that starts upright is such a line turned by a quarter. */
export function connectorOf(i: Wire, [ax, ay]: Point, [bx, by]: Point, held: boolean): { box: Placed; preset: string; /** Where its corners are, when not in the middle. */ adjust: string } {
  if (i.bend === 'elbow' && i.route?.length && i.route.length <= 4) {
    // The way is told by parts of the width and height, so neither may be nothing.
    const w = Math.max(0.1, Math.abs(bx - ax)), h = Math.max(0.1, Math.abs(by - ay)), up = Math.abs(i.route[0]![0]) < 0.01 && Math.abs(i.route[0]![1]) >= 0.01, mx = (ax + bx) / 2, my = (ay + by) / 2, flat = { x: mx - w / 2, y: my - h / 2, w, h, flipH: bx < ax ? 1 as const : undefined, flipV: by < ay ? 1 as const : undefined };
    const adjust = i.route.slice(0, -1).map((p, n) => { const y = (n % 2 === 0) === up; return `<a:gd name="adj${n + 1}" fmla="val ${Math.round((y ? p[1] / h : p[0] / w) * 100_000)}"/>`; }).join('');
    return { box: up ? { x: mx - h / 2, y: my - w / 2, w: h, h: w, rot: 90, flipH: by < ay ? 1 : undefined, flipV: bx >= ax ? 1 : undefined } : flat, preset: `bentConnector${i.route.length + 1}`, adjust };
  }
  const axes = i.bend && axesOf(i), box = axes && axes[0] === 'v' ? { x: (ax + bx) / 2 - Math.abs(by - ay) / 2, y: (ay + by) / 2 - Math.abs(bx - ax) / 2, w: Math.abs(by - ay), h: Math.abs(bx - ax), rot: 90, flipH: by < ay ? 1 as const : undefined, flipV: bx > ax ? 1 as const : undefined } : lineOf([ax, ay], [bx, by]);
  return { box, adjust: '', preset: axes ? `${i.bend === 'curve' ? 'curved' : 'bent'}Connector${axes[0] === axes[1] ? 3 : 2}` : held ? 'straightConnector1' : 'line' };
}
/** What the name of a line from Office says. `simpler` when it has more corners than Baobab draws. */
export function bendOf(preset: string, turn: number): { bend: 'elbow' | 'curve'; axes: Axes; simpler: boolean } | null {
  const m = /^(bent|curved)Connector(\d)/.exec(preset), up = Math.round(turn / 90) % 2 !== 0, n = Number(m?.[2]);
  return m && { bend: m[1] === 'bent' ? 'elbow' : 'curve', axes: n % 2 ? (up ? 'vv' : 'hh') : up ? 'vh' : 'hv', simpler: n > 3 };
}
/** For paper: a line with corners as a drawn path, and the box around all of it. LibreOffice loses the way of one that hangs on nothing. `null` for a straight one. */
export function drawnLine(i: Wire & Placed): { box: Rect; path: string } | null {
  if (!i.bend || (!i.route?.length && (i.w <= 0.5 || i.h <= 0.5))) return null; const all: Point[] = [];
  const parts = [...lineShape(i, 0).reach.matchAll(/([MLC])([^MLC]+)/g)].map(([, c, v]) => { const n = v!.trim().split(/\s+/).map(Number), pts = n.flatMap((x, k): Point[] => (k % 2 ? [] : [[i.flipH ? i.x + i.w - x : i.x + x, i.flipV ? i.y + i.h - n[k + 1]! : i.y + n[k + 1]!]])); all.push(...pts); return { tag: { M: 'moveTo', L: 'lnTo', C: 'cubicBezTo' }[c as 'M'], pts }; });
  const [x, y] = [0, 1].map((k) => Math.min(...all.map((p) => p[k]!))) as Point, w = Math.max(1, ...all.map((p) => p[0] - x)), h = Math.max(1, ...all.map((p) => p[1] - y)), e = (v: number) => Math.round(v * 9525);
  return { box: { x, y, w, h }, path: `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="${e(w)}" h="${e(h)}" fill="none">${parts.map(({ tag, pts }) => `<a:${tag}>${pts.map((p) => `<a:pt x="${e(p[0] - x)}" y="${e(p[1] - y)}"/>`).join('')}</a:${tag}>`).join('')}</a:path></a:pathLst></a:custGeom>` };
}
