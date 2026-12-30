/** How lines on a slide hang on other things. The geometry itself is shared with Sheets. No drawing and no state. */
import { axesOf, dockAt, ends, lineOf, roomAround, routeOf, spotOf, wayOut, type Dock, type RouteEnd, type Point, type Side } from '@baobab/docs';
import type { Item, LineItem } from './model.ts';

export { axesOf, ends, facing, lineOf, lineShape, SIDES, turned, type Axes, type Dock, type Rect, type Side } from '@baobab/docs';
const formOf = (i: Item) => (i.kind === 'shape' && !i.path ? i.shape : 'rect');
export const sidePoint = (i: Item, side: Side, at?: number): Point => spotOf(i, formOf(i), side, at);
/** Where a line that is dropped near the edge of a thing takes hold of it. */
export const dockOn = (i: Item, p: Point, pull: number): Dock | null => dockAt(i, formOf(i), p, pull);

const ends2 = ['from', 'to'] as const;
export const holds = (i: Item | undefined): i is Exclude<Item, LineItem> => !!i && i.kind !== 'line';
/** The way of a line with corners, when the usual one would go through something. */
function wayFor(i: LineItem, at: [Point, Point], items: Item[], page?: { w: number; h: number }): Point[] | null {
  const [a, b] = ends2.map((k) => { const h = i[k], on = h && items.find((x) => x.id === h.id); return h && holds(on) ? { box: roomAround(on), dir: wayOut(on, h.side) } : null; }) as [RouteEnd | null, RouteEnd | null];
  // Words without a colour behind them are often written on the line itself.
  const others = i.around ? items.filter((x) => holds(x) && !x.fixed && x.id !== i.from?.id && x.id !== i.to?.id && !(x.kind === 'shape' && !x.fill && !x.line) && !(x.kind === 'picture' && !x.asset)).map((x) => roomAround(x)) : []; return routeOf(at[0], at[1], a, b, axesOf(i), others, page);
}
/** Lines take their place from the things they hang on, so that they can never come loose. A line whose thing is gone stays where it was. */
export function settle(items: Item[], page?: { w: number; h: number }): Item[] {
  if (!items.some((i) => i.kind === 'line' && (i.from || i.to || i.route))) return items;
  const by = new Map(items.map((i) => [i.id, i]));
  return items.map((i) => {
    if (i.kind !== 'line') return i; if (!(i.from || i.to)) { if (!i.route) return i; const { route: _, ...loose } = i; return loose; }
    const at = ends(i), out = { ...i }; let moved = false;
    ends2.forEach((k, n) => { const c = i[k], on = c && by.get(c.id); if (!c) return; if (!holds(on)) delete out[k]; else { at[n] = sidePoint(on, c.side, c.at); moved = true; } });
    if (moved) { const { rot: _r, flipH: _h, flipV: _v, route: _w, ...rest } = out, line = lineOf(at[0], at[1]), route = rest.bend === 'elbow' ? wayFor({ ...rest, ...line, rot: undefined }, at, items, page) : null; return { ...rest, x: line.x, y: line.y, w: line.w, h: line.h, ...(line.flipH ? { flipH: 1 as const } : {}), ...(line.flipV ? { flipV: 1 as const } : {}), ...(route ? { route } : {}) }; }
    delete out.route; return out;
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
export function wired(items: Item[], parts: Record<string, object>, page?: { w: number; h: number }): Record<string, object> {
  const over = loosen(items, parts), now = items.map((i) => (over[i.id] ? { ...i, ...over[i.id] } as Item : i)), out = { ...over };
  settle(now, page).forEach((i, n) => { if (i !== now[n]) out[i.id] = { ...over[i.id], x: i.x, y: i.y, w: i.w, h: i.h, rot: i.rot, flipH: i.flipH, flipV: i.flipV, ...(i.kind === 'line' ? { route: i.route } : {}) }; });
  return out;
}
