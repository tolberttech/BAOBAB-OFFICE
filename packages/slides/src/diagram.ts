/**
 * Diagrams that draw themselves from a list: one point on each line, and what belongs under a point set in with a tab.
 * What is kept is the list and the form. The shapes are worked out each time, so they always fit the words, the size and the theme.
 */
import type { Color, DiagramItem, LineItem, Para, ShapeItem, ShapeName } from './model.ts';

export const DIAGRAMS = ['boxes', 'steps', 'chevrons', 'timeline', 'stairs', 'cycle', 'hub', 'tree', 'pyramid', 'funnel', 'venn', 'matrix'] as const;
export type DiagramForm = (typeof DIAGRAMS)[number];
export const MAX_POINTS = 60;
export interface Point { text: string; level: number; under: Point[] }

/** The list as it is typed: tabs, or two spaces, set a line under the one before it. */
export function pointsOf(words: string): Point[] {
  const top: Point[] = [], path: Point[] = [];
  for (const line of words.split('\n').filter((l) => l.trim()).slice(0, MAX_POINTS)) {
    const [lead] = /^[\t ]*/.exec(line)!, want = lead.replace(/ {2}/g, '\t').replaceAll(' ', '').length, level = Math.min(want, path.length), p: Point = { text: line.trim().replace(/^[-•*] +/, ''), level, under: [] };
    (level ? path[level - 1]!.under : top).push(p); path.length = level; path.push(p);
  }
  return top;
}
/** Words of a list or a text box as the list of a diagram. */
export const wordsOf = (text: Para[]): string => text.map((p) => `${'\t'.repeat(p.level ?? 0)}${p.runs.map((r) => r.text).join('').replace(/\s+/g, ' ').trim()}`).filter((l) => l.trim()).join('\n').slice(0, 10_000);

type Part = ShapeItem | LineItem;
interface Room { w: number; h: number; p: Point; /** Only its own words, not those under it. */ alone?: boolean }
const PX = 4 / 3, SMALL = 0.72, all = (p: Point): Point[] => p.under.flatMap((u) => [u, ...all(u)]);
/** How many lines a text needs. Letters are taken to be a little more than half as wide as they are high; a word that does not fit in a line counts as too much. */
function lines(text: string, size: number, w: number): number {
  const room = w / (size * PX * 0.55); let n = 1, at = 0;
  for (const word of text.split(' ')) { const l = [...word].length; if (l > room) return Infinity; if (at && at + 1 + l > room) { n++; at = l; } else at += (at ? 1 : 0) + l; }
  return n;
}
const small = (size: number) => Math.max(8, Math.round(size * SMALL));
/** The largest size at which the words of every box fit, so that equal things look equal. */
function sizeOf(rooms: Room[], most: number): number {
  const fits = (s: number) => rooms.every(({ w, h, p, alone }) => (lines(p.text, s, w) * s + (alone ? 0 : all(p).reduce((t, u) => t + lines(u.text, small(s), w) * small(s), 0))) * PX * 1.22 <= h);
  let s = most; while (s > 8 && !fits(s)) s--; return s;
}

/** The shapes of a diagram, measured from its own corner. */
export function partsOf(d: Pick<DiagramItem, 'id' | 'form' | 'words' | 'w' | 'h' | 'tint' | 'mixed' | 'soft'>): Part[] {
  const { w: W, h: H } = d, out: Part[] = [], points = pointsOf(d.words), n = points.length; if (!n || W < 1 || H < 1) return [];
  const tint = d.tint ?? 'a1', colorAt = (k: number): Color => (d.mixed ? (`a${(k % 6) + 1}` as Color) : tint), id = () => `${d.id}-${out.length}`;
  const para = (p: Point, size: number, alone?: boolean, align: Para['align'] = 'center'): Para[] => [{ align, runs: [{ text: p.text, b: 1 }] }, ...(alone ? [] : all(p).map((u): Para => ({ align, runs: [{ text: u.text, size: small(size) }] })))];
  type Box = { x: number; y: number; w: number; h: number };
  /** Nothing sticks out, also when the place is tiny. */
  const keep = ({ x, y, w, h }: Box): Box => { const a = Math.max(0, Math.min(W, x)), b = Math.max(0, Math.min(H, y)); return { x: a, y: b, w: Math.max(0, Math.min(w, W - a)), h: Math.max(0, Math.min(h, H - b)) }; };
  const shape = (kind: ShapeName, box: Box, k: number, words: Para[], size: number, more: Partial<ShapeItem> = {}) => { out.push({ kind: 'shape', id: id(), shape: kind, ...keep(box), text: words, size, v: 'middle', pad: [6, 4], ...(d.soft ? { fill: 'lt2' as Color, line: colorAt(k), lineW: 2 } : { fill: colorAt(k) }), ...more }); };
  const words = (box: Box, text: Para[], size: number, v: ShapeItem['v'] = 'middle') => { out.push({ kind: 'shape', id: id(), shape: 'rect', ...keep(box), text, size, v, pad: [2, 2] }); };
  const line = (x1: number, y1: number, x2: number, y2: number, k: number, more: Partial<LineItem> = {}) => { out.push({ kind: 'line', id: id(), ...keep({ x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }), ...(x2 < x1 ? { flipH: 1 as const } : {}), ...(y2 < y1 ? { flipV: 1 as const } : {}), line: colorAt(k), lineW: 2.5, ...more }); };
  const inside = (b: Box, p: Point, fx = 1, fy = 1): Room => ({ w: b.w * fx - 14, h: b.h * fy - 10, p });
  /** The space between boxes, which never takes up more than a third of the place. */
  const narrow = (most: number) => Math.min(most, W / (n * 3), H / (n * 3));
  /** Equal boxes in rows, as near to a good shape as the place allows. */
  const cells = (count: number, most: number, good = 1.7): Box[] => {
    const gap = narrow(most); let cols = 1, best = Infinity; for (let c = 1; c <= count; c++) { const r = Math.ceil(count / c), off = Math.abs(Math.log((W - gap * (c - 1)) / c / ((H - gap * (r - 1)) / r) / good)) + (r * c - count) * 0.12; if (off < best) { best = off; cols = c; } }
    const rows = Math.ceil(count / cols), w = (W - gap * (cols - 1)) / cols, h = (H - gap * (rows - 1)) / rows;
    return Array.from({ length: count }, (_, i) => { const r = Math.floor(i / cols), here = r === rows - 1 ? count - r * cols : cols; return { x: (W - here * w - (here - 1) * gap) / 2 + (i % cols) * (w + gap), y: r * (h + gap), w, h }; });
  };
  const fill = (boxes: Box[], kind: ShapeName, most = 28) => { const size = sizeOf(boxes.map((b, i) => inside(b, points[i]!)), most); boxes.forEach((b, i) => shape(kind, b, i, para(points[i]!, size), size)); };

  switch (d.form) {
    case 'boxes': fill(cells(n, 16), 'round'); break;
    case 'matrix': fill(cells(n, 6, n === 4 ? W / H : 1.4), 'rect'); break;
    case 'steps': {
      const across = W / n >= 110 || W / n >= H / n * 1.6, long = across ? W : H, gap = Math.min(48, long / n * 0.28), size1 = (long - gap * (n - 1)) / n, thick = across ? Math.min(H, Math.max(size1 * 0.62, H * 0.4)) : W, at = across ? (H - thick) / 2 : 0;
      const boxes = points.map((_, i): Box => (across ? { x: i * (size1 + gap), y: at, w: size1, h: thick } : { x: 0, y: i * (size1 + gap), w: W, h: size1 })); fill(boxes, 'round');
      for (let i = 1; i < n; i++) { const g = gap * 0.7, o = gap * 0.15, b = boxes[i]!, t = Math.min(26, thick * 0.4); shape(across ? 'arrowRight' : 'arrowDown', across ? { x: b.x - gap + o, y: at + (thick - t) / 2, w: g, h: t } : { x: (W - t) / 2, y: b.y - gap + o, w: t, h: g }, i, [], 8, { fill: colorAt(i), line: undefined, clear: 45 }); }
      break;
    }
    case 'chevrons': {
      const more = points.some((p) => p.under.length), h = Math.min(H * (more ? 0.45 : 1), W / n * 0.62), w = W / (n - (n - 1) * 0.12), y = more ? 0 : (H - h) / 2, tip = Math.min(w * 0.22, h * 0.45), size = sizeOf(points.map((p) => ({ w: w - 2 * tip - 8, h: h - 8, p, alone: true })), 26), at = Math.round((1 - tip / w) * 10_000);
      const step = w * 0.88, under = more ? sizeOf(points.map((p) => ({ w: step - 14, h: H - h - 14, p: { ...p, text: '' } })), 24) : 8;
      points.forEach((p, i) => { shape(i ? 'chevron' : 'pentagonArrow', { x: i * step, y, w, h }, i, para(p, size, true), size, { path: `M0 0L${at} 0L10000 5000L${at} 10000L0 10000${i ? `L${10_000 - at} 5000` : ''}Z`, pad: [Math.round(tip), 4] }); if (p.under.length) words({ x: i * step + 4, y: h + 8, w: step - 8, h: H - h - 8 }, para(p, under).slice(1), under, 'top'); });
      break;
    }
    case 'timeline': {
      const mid = H / 2, one = W / n, r = Math.min(13, one * 0.2), w = Math.min(W, n > 2 ? one * 1.7 : one) - 10, h = mid - r - 14, size = sizeOf(points.map((p) => ({ w: w - 8, h: h - 6, p })), 24);
      line(0, mid, W, mid, 0, { lineW: 5, end: 1 });
      points.forEach((p, i) => { const x = one * (i + 0.5), up = i % 2 === 0; shape('ellipse', { x: x - r, y: mid - r, w: 2 * r, h: 2 * r }, i, [], 8); words({ x: Math.max(0, Math.min(W - w, x - w / 2)), y: up ? 0 : mid + r + 14, w, h }, para(p, size), size, up ? 'bottom' : 'top'); });
      break;
    }
    case 'stairs': { const gap = narrow(6), w = (W - gap * (n - 1)) / n, boxes = points.map((_, i): Box => { const h = n === 1 ? H : H * (0.36 + (0.64 * i) / (n - 1)); return { x: i * (w + gap), y: H - h, w, h }; }), size = sizeOf(boxes.map((b, i) => inside(b, points[i]!)), 26); boxes.forEach((b, i) => shape('rect', b, i, para(points[i]!, size), size, { v: 'top', pad: [6, 8] })); break; }
    case 'cycle': case 'hub': {
      const round = d.form === 'hub' ? points.slice(1) : points, m = round.length, w = Math.min(W * (m > 6 ? 0.22 : 0.29), H * 0.62), h = Math.min(H * (m > 6 ? 0.17 : 0.24), w * 0.62), rx = (W - w) / 2, ry = (H - h) / 2;
      const spot = (i: number) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, m); return [W / 2 + rx * Math.cos(a), H / 2 + ry * Math.sin(a)] as const; }, size = sizeOf(round.map((p) => inside({ x: 0, y: 0, w, h }, p)), 22);
      /** From the edge of one box towards the middle of another. */
      const edge = (x: number, y: number, tx: number, ty: number, bw: number, bh: number, away: number): [number, number] => { const dx = tx - x, dy = ty - y, l = Math.hypot(dx, dy) || 1, k = Math.min(1 / Math.max(Math.abs(dx) / (bw / 2), Math.abs(dy) / (bh / 2), 1e-9) + away / l, 0.48); return [x + dx * k, y + dy * k]; };
      if (d.form === 'hub') {
        const cw = Math.min(W * 0.3, H * 0.44), ch = Math.min(H * 0.34, cw), big = sizeOf([{ w: cw * 0.7, h: ch * 0.7, p: points[0]! }], 26);
        round.forEach((_, i) => { const [x, y] = spot(i), a = edge(W / 2, H / 2, x, y, cw * 0.9, ch * 0.9, 0), b = edge(x, y, W / 2, H / 2, w, h, 0); line(...a, ...b, i + 1); });
        shape('ellipse', { x: (W - cw) / 2, y: (H - ch) / 2, w: cw, h: ch }, 0, para(points[0]!, big), big);
      } else if (m > 1) round.forEach((_, i) => { const [x, y] = spot(i), [tx, ty] = spot((i + 1) % m); line(...edge(x, y, tx, ty, w, h, 8), ...edge(tx, ty, x, y, w, h, 8), i, { end: 1, lineW: 3 }); });
      round.forEach((p, i) => { const [x, y] = m === 1 && d.form === 'cycle' ? [W / 2, H / 2] : spot(i); shape('round', { x: x - w / 2, y: y - h / 2, w, h }, d.form === 'hub' ? i + 1 : i, para(p, size), size); });
      break;
    }
    case 'tree': {
      const leaves = (p: Point): number => p.under.reduce((s, u) => s + leaves(u), 0) || 1, deep = (p: Point): number => 1 + Math.max(0, ...p.under.map(deep)), rows = Math.max(...points.map(deep)), wide = points.reduce((s, p) => s + leaves(p), 0);
      const one = W / wide, gap = Math.min(22, one * 0.12), w = Math.min(one - gap, 260), h = Math.min(H / (rows + (rows - 1) * 0.55), w * 0.7), down = rows > 1 ? (H - h) / (rows - 1) : 0, boxes: { p: Point; b: Box; k: number; up: Box | null }[] = [];
      const put = (p: Point, left: number, row: number, up: Box | null, k: number) => { const b = { x: (left + leaves(p) / 2) * one - w / 2, y: rows > 1 ? row * down : (H - h) / 2, w, h }; boxes.push({ p, b, k, up }); let at = left; p.under.forEach((u) => { put(u, at, row + 1, b, d.mixed && row === 0 ? p.under.indexOf(u) + 1 : k); at += leaves(u); }); };
      let at = 0; points.forEach((p, i) => { put(p, at, 0, null, i); at += leaves(p); }); const size = sizeOf(boxes.map(({ p, b }) => ({ ...inside(b, p), alone: true })), 24);
      for (const { b, up, k } of boxes) if (up) { const x1 = up.x + w / 2, y1 = up.y + h, x2 = b.x + w / 2; if (Math.abs(x1 - x2) < 0.5) line(x1, y1, x1, b.y, k, { lineW: 2 }); else line(x1, y1, x2, b.y, k, { lineW: 2, bend: 'elbow', axes: 'vv' }); }
      for (const { p, b, k } of boxes) shape('round', b, k, para(p, size, true), size);
      break;
    }
    case 'pyramid': case 'funnel': {
      const wide = Math.min(W, H * 1.7), gap = narrow(5), top = d.form === 'pyramid' && n > 1 ? 1.5 : 1, unit = (H - gap * (n - 1)) / (n - 1 + top), widths = (y: number) => { const f = y / H; return d.form === 'pyramid' ? wide * f : wide * (1 - 0.7 * f); };
      const layers = points.map((_, i) => { const h = i ? unit : unit * top, y = i ? unit * top + gap + (i - 1) * (unit + gap) : 0, a = widths(y), b = widths(y + h), w = Math.max(a, b), cut = (w - Math.min(a, b)) / 2 / w * 10_000; return { box: { x: (W - w) / 2, y, w, h }, a, b, path: d.form === 'pyramid' ? `M${Math.round(cut)} 0L${Math.round(10_000 - cut)} 0L10000 10000L0 10000Z` : `M0 0L10000 0L${Math.round(10_000 - cut)} 10000L${Math.round(cut)} 10000Z` }; });
      // The tip has little room. Its words may be smaller than the others, so that these stay easy to read.
      const tip = d.form === 'pyramid' && n > 1 ? 1 : 0, first = tip ? sizeOf([{ w: widths(layers[0]!.box.h * 0.55) - 4, h: layers[0]!.box.h * 0.45, p: points[0]! }], 26) : 26, size = sizeOf(layers.map(({ box: { y, h } }, i) => ({ w: Math.min(widths(y + h * 0.15), widths(y + h * 0.85)) - 6, h: h * 0.8, p: points[i]! })).slice(tip), 26); layers.forEach(({ box, path }, i) => shape('rect', box, i, para(points[i]!, i ? size : Math.min(size, first)), i ? size : Math.min(size, first), { path, ...(d.form === 'pyramid' && !i ? { v: 'bottom' as const } : {}), pad: [4, 3] }));
      break;
    }
    case 'venn': {
      const m = Math.min(n, 6), r = m === 1 ? Math.min(W, H) / 2 : m === 2 ? Math.min(W / 3.2, H / 2) : Math.min(W, H) / 3.5, far = m === 1 ? 0 : m === 2 ? r * 0.62 : Math.min(W, H) / 2 - r, turn = m === 2 ? Math.PI : -Math.PI / 2, spots = Array.from({ length: m }, (_, i) => { const a = turn + (2 * Math.PI * i) / m; return [Math.cos(a), Math.sin(a)] as const; });
      spots.forEach(([x, y], i) => shape('ellipse', { x: W / 2 + x * far - r, y: H / 2 + y * far - r, w: 2 * r, h: 2 * r }, i, [], 8, { clear: 45 })); const w = r * (m > 3 ? 0.95 : 1.15), h = r * (m > 3 ? 0.6 : 0.85), out1 = m === 1 ? 0 : m === 2 ? far + r * 0.38 : far + r * (m > 3 ? 0.42 : 0.3), size = sizeOf(points.slice(0, m).map((p) => ({ w: w - 6, h: h - 4, p })), 24);
      spots.forEach(([x, y], i) => words({ x: W / 2 + x * out1 - w / 2, y: H / 2 + y * out1 - h / 2, w, h }, para(points[i]!, size), size)); break;
    }
  }
  return out;
}
/** The same shapes at their place on the slide, for files and for setting them free. */
export const placed = (d: DiagramItem): Part[] => partsOf(d).map((p) => ({ ...p, x: p.x + d.x, y: p.y + d.y }));
