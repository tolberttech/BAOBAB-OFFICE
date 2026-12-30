/** Shapes, lines and pictures over the cells, when several of them are moved, sized and lined up together. */
import { rodAt, rodEnds, type Picture, type Shape } from './model.ts';

export type Thing = Shape | Picture;
export interface Place { x: number; y: number; w: number; h: number }
export type Parts = Record<string, Partial<Omit<Shape, 'id'>>>;
export type LineUp = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spread-x' | 'spread-y';
export const isPicture = (x: Thing): x is Picture => 'asset' in x;

/** The upright box around a thing, also when it is turned. The box of a picture is already the one that is seen. */
export function thingBox(x: Thing): Place {
  if (!isPicture(x) && x.way) { const [a, b] = rodEnds(x); return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; }
  if (isPicture(x) || !x.turn) return { x: x.x, y: x.y, w: x.w, h: x.h };
  const a = (x.turn * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), w = x.w * c + x.h * s, h = x.w * s + x.h * c; return { x: x.x + (x.w - w) / 2, y: x.y + (x.h - h) / 2, w, h };
}
export function aroundThings(list: Thing[]): Place {
  const b = list.map(thingBox), x = Math.min(...b.map((r) => r.x)), y = Math.min(...b.map((r) => r.y));
  return { x, y, w: Math.max(...b.map((r) => r.x + r.w)) - x, h: Math.max(...b.map((r) => r.y + r.h)) - y };
}
/** A line that hangs on something that comes along keeps hanging, also with its other end. One that is taken away from its things lets go. */
const holds = (x: Thing, along: Set<string>): Partial<Shape> => (isPicture(x) || !x.way ? {} : [x.from, x.to].some((h) => h && along.has(h.id)) ? { from: x.from, to: x.to } : { from: undefined, to: undefined });

/** Everything goes the same way, and stops together at the edge of the sheet. */
export function movedThings(list: Thing[], dx: number, dy: number, along = new Set(list.map((x) => x.id))): Parts {
  const right = Math.round(Math.max(dx, -Math.min(...list.map((x) => x.x)))), down = Math.round(Math.max(dy, -Math.min(...list.map((x) => x.y))));
  return Object.fromEntries(list.map((x) => [x.id, { x: x.x + right, y: x.y + down, ...holds(x, along) }]));
}
/** All of them larger or smaller at the same scale. The top left corner stays. */
export function sizedThings(list: Thing[], by: number): Parts {
  const o = aroundThings(list), along = new Set(list.map((x) => x.id)), least = Math.max(...list.filter((x) => isPicture(x) || !x.way).map((x) => 8 / Math.min(x.w, x.h)), 0.02), most = Math.min(...list.map((x) => 4000 / Math.max(x.w, x.h)), 50), f = Math.max(Math.min(1, least), Math.min(Math.max(1, most), by)), at = (x: number, y: number): [number, number] => [o.x + (x - o.x) * f, o.y + (y - o.y) * f];
  return Object.fromEntries(list.map((x) => {
    if (!isPicture(x) && x.way) { const [a, b] = rodEnds(x); return [x.id, { back: undefined, ...rodAt(at(...a), at(...b)), ...holds(x, along) }]; }
    const w = x.w * f, h = x.h * f, [cx, cy] = at(x.x + x.w / 2, x.y + x.h / 2); return [x.id, { x: Math.max(0, Math.round(cx - w / 2)), y: Math.max(0, Math.round(cy - h / 2)), w: Math.round(w), h: Math.round(h) }];
  }));
}
/** Lines things up with each other. Every group is one of the `units`. */
export function linedUp(units: Thing[][], how: LineUp): Parts {
  const all = aroundThings(units.flat()), across = how === 'left' || how === 'center' || how === 'right' || how === 'spread-x', [p, l] = across ? ['x', 'w'] as const : ['y', 'h'] as const, along = new Set(units.flat().map((x) => x.id)), out: Parts = {};
  // A line between them follows by itself.
  const list = units.map((u) => ({ u, b: aroundThings(u) })).filter(({ u }) => !(u.length === 1 && !isPicture(u[0]!) && u[0]!.way && [u[0]!.from, u[0]!.to].some((h) => h && along.has(h.id)))), put = ({ u, b }: (typeof list)[number], at: number) => { Object.assign(out, movedThings(u, across ? at - b.x : 0, across ? 0 : at - b.y, along)); };
  if (how === 'spread-x' || how === 'spread-y') { if (list.length < 3) return out; list.sort((a, b) => a.b[p] - b.b[p]); const gap = (all[l] - list.reduce((n, x) => n + x.b[l], 0)) / (list.length - 1); let at = all[p]; for (const x of list) { put(x, at); at += x.b[l] + gap; } return out; }
  for (const x of list) put(x, how === 'left' || how === 'top' ? all[p] : how === 'center' || how === 'middle' ? all[p] + (all[l] - x.b[l]) / 2 : all[p] + all[l] - x.b[l]);
  return out;
}
