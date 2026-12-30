/**
 * Makes a document that can be changed out of the pages of a PDF. A PDF only says where each piece of text stands, so paragraphs, headings, lists,
 * columns and tables are worked out from the places. Nothing here reads files: what a page holds is handed in, in points from its top left corner.
 */
import { DEFAULT_META, type Mark, type Meta, type Node } from './index.ts';
import { zonesText } from './edges.ts';

export interface Box { x: number; y: number; w: number; h: number }
/** A piece of text. `y` is the line it stands on. */
export interface Piece { text: string; x: number; y: number; w: number; size: number; bold?: boolean; italic?: boolean; font?: string; link?: string; rtl?: boolean }
export interface Page { w: number; h: number; pieces: Piece[]; /** Thin lines, as those around cells. */ rules: Box[]; /** Other things that are drawn. */ drawn: Box[]; pictures: (Box & { asset: string })[] }
export type Lost = 'edges';

interface Seg { pieces: Piece[]; x0: number; x1: number; y: number; size: number }
interface Row { segs: Seg[]; y: number; size: number; x0: number; x1: number }
interface Para { rows: Row[]; pieces: Piece[]; size: number; x0: number; x1: number; box: [number, number]; marker?: Marker; /** Ends with a line that fills its width, so it may go on. */ open: boolean; page: number }
type Marker = { kind: 'bullet' | '1' | 'a' | 'A' | 'i' | 'I'; n: number; close: string; x: number };
type Item = { para: Para } | { node: Node; page: number; /** Where the columns of a table stand. */ cols?: [number, number][] };

const median = (v: number[], at = 0.5) => { const s = [...v].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * at))]! : 0; };
const textOf = (p: Piece[]) => p.map((x) => x.text).join('');
const right = (b: Box) => b.x + b.w, foot = (b: Box) => b.y + b.h;

// ---- Rows ------------------------------------------------------------------------------------------------------------------

/** Pieces that stand on one line, from left to right, parted where a gap is wider than any space between words. */
function rowsOf(pieces: Piece[]): Row[] {
  const lines: { y: number; size: number; all: Piece[] }[] = [];
  for (const p of [...pieces].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (!p.text) continue;
    // Raised and lowered letters belong to the line beside them.
    const near = lines.slice(-4).filter((l) => { const off = Math.abs(l.y - p.y), big = Math.max(l.size, p.size); return off < 1 || (off < 0.42 * big && (Math.min(l.size, p.size) < 0.85 * big || off < 0.2 * l.size) && l.all.some((q) => q.text.trim() && p.x - q.x - q.w < 0.6 * big && q.x - p.x - p.w < 0.6 * big)); }).sort((a, b) => Math.abs(a.y - p.y) - Math.abs(b.y - p.y))[0];
    if (!near) { lines.push({ y: p.y, size: p.size, all: [p] }); continue; }
    near.all.push(p); if (p.size > near.size && p.text.trim()) { near.size = p.size; near.y = p.y; }
  }
  return lines.map(({ all }) => {
    const rtl = all.filter((p) => p.rtl).length > all.length / 2, list = all.sort((a, b) => a.x - b.x), segs: Seg[] = [];
    for (const p of list) {
      const s = segs.at(-1), gap = s ? p.x - s.x1 : 0, size = Math.max(p.size, 4);
      if (!p.text.trim()) { if (s && gap < size && p.w < 1.15 * size) { if (!/\s$/.test(textOf(s.pieces))) s.pieces.push({ ...p, text: ' ' }); } continue; }
      if (s && gap < 1.15 * size) { if (gap > 0.15 * size && !/\s$/.test(textOf(s.pieces)) && !/^\s/.test(p.text)) s.pieces.push({ ...p, text: ' ', w: gap, x: s.x1 }); s.pieces.push(p); s.x1 = Math.max(s.x1, p.x + p.w); } else segs.push({ pieces: [p], x0: p.x, x1: p.x + p.w, y: p.y, size: p.size });
    }
    for (const s of segs) {
      const by = new Map<number, number>(); for (const p of s.pieces) if (p.text.trim()) { const k = Math.round(p.size * 2) / 2; by.set(k, (by.get(k) ?? 0) + p.text.length); } s.size = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] ?? s.size; s.y = median(s.pieces.filter((p) => Math.abs(p.size - s.size) < 1).map((p) => p.y)) || s.y;
      if (rtl) s.pieces.reverse();
    }
    // The sign of a list and the words after it are one.
    if (segs.length > 1 && markerOf(textOf(segs[0]!.pieces).trim() + ' ', segs[0]!.x0, true) && segs[1]!.x0 - segs[0]!.x1 < 60) { const [a, b] = segs.splice(0, 2) as [Seg, Seg]; segs.unshift({ pieces: [...a.pieces, { ...a.pieces.at(-1)!, text: ' ', x: a.x1, w: b.x0 - a.x1 }, ...b.pieces], x0: a.x0, x1: b.x1, y: b.y, size: b.size }); }
    if (rtl) segs.reverse();
    return made(segs);
  }).filter((r) => r.segs.length).sort((a, b) => a.y - b.y);
}
const made = (segs: Seg[]): Row => ({ segs, y: Math.max(...segs.map((s) => s.y)), size: Math.max(...segs.map((s) => s.size)), x0: Math.min(...segs.map((s) => s.x0)), x1: Math.max(...segs.map((s) => s.x1)) });

const SIGNS = '•◦▪▫■□●○‣⁃∙➢➤✓✔\u00b7\uf0b7\uf0a7\uf0d8\uf0fc\uf076\uf02d', ROMAN = /^(?=[ivxl])(x{0,3})(ix|iv|v?i{0,3})$/;
/** The sign or number at the front of a line of a list. Dashes and the letter o only count when they stand by themselves. */
function markerOf(text: string, x: number, alone = false): Marker | undefined {
  if (SIGNS.includes(text[0] ?? ' ') && /^.\s/.test(text)) return { kind: 'bullet', n: 0, close: '', x }; if (/^[-–—*o§]\s/.test(text) && (alone ? text.trim().length === 1 : text[0] !== 'o')) return { kind: 'bullet', n: 0, close: '', x };
  const m = /^(\(?)(\d{1,3}|[A-Za-z]|[ivx]{2,5}|[IVX]{2,5})([.)])\s/.exec(text); if (!m || (m[1] && m[3] !== ')')) return undefined; const v = m[2]!, close = m[1] ? '()' : m[3]!;
  if (/\d/.test(v)) return { kind: '1', n: Number(v), close, x }; const low = v.toLowerCase(), roman = ROMAN.test(low) && (low.length > 1 || low === 'i');
  if (roman) return { kind: v === low ? 'i' : 'I', n: ({ i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12, xiii: 13, xiv: 14, xv: 15 } as Record<string, number>)[low] ?? 1, close, x };
  return { kind: v === low ? 'a' : 'A', n: low.charCodeAt(0) - 96, close, x };
}

// ---- Tables ----------------------------------------------------------------------------------------------------------------

const NEAR = 3;
interface Grid extends Box { xs: number[]; ys: number[]; /** Is there a line between column `c - 1` and `c` in this row, or above this row in this column? */ wall: (c: number, r: number) => boolean; floor: (r: number, c: number) => boolean }
const steps = (v: number[]) => { const out: number[] = []; for (const x of [...v].sort((a, b) => a - b)) if (!out.length || x - out.at(-1)! > NEAR * 1.5) out.push(x); return out; };
/** Dots, dashes and pieces in one line are one line. */
function whole(rules: Box[]): Box[] {
  const out: Box[] = [];
  for (const tall of [false, true]) {
    const at = (r: Box) => (tall ? r.x + r.w / 2 : r.y + r.h / 2), from = (r: Box) => (tall ? r.y : r.x), long = (r: Box) => (tall ? r.h : r.w), list = rules.filter((r) => (tall ? r.h > r.w : r.w >= r.h)).sort((a, b) => Math.round(at(a)) - Math.round(at(b)) || from(a) - from(b)); let last: Box | null = null;
    for (const r of list) { if (last && Math.abs(at(last) - at(r)) < 1.6 && from(r) - from(last) - long(last) < 5) { const end = Math.max(from(last) + long(last), from(r) + long(r)); if (tall) last.h = end - last.y; else last.w = end - last.x; } else { last = { ...r }; out.push(last); } }
  }
  return out.filter((r) => Math.max(r.w, r.h) > 6);
}
/** Lines that touch each other and have cells between them. */
function gridsOf(rules: Box[]): Grid[] {
  const left = whole(rules), grids: Grid[] = [];
  while (left.length) {
    const group = [left.pop()!]; for (let i = 0; i < group.length; i++) { const a = group[i]!; for (let k = left.length - 1; k >= 0; k--) { const b = left[k]!; if (a.x - NEAR < right(b) && b.x - NEAR < right(a) && a.y - NEAR < foot(b) && b.y - NEAR < foot(a)) group.push(...left.splice(k, 1)); } }
    const V = group.filter((r) => r.h > r.w), H = group.filter((r) => r.w >= r.h), xs = steps(V.map((r) => r.x + r.w / 2)), ys = steps(H.map((r) => r.y + r.h / 2)); if (xs.length < 2 || ys.length < 2 || (xs.length < 3 && ys.length < 3)) continue;
    const covers = (list: Box[], at: number, mid: number, tall: boolean) => list.some((r) => (tall ? Math.abs(r.x + r.w / 2 - at) <= NEAR * 1.5 && r.y - 1 <= mid && foot(r) + 1 >= mid : Math.abs(r.y + r.h / 2 - at) <= NEAR * 1.5 && r.x - 1 <= mid && right(r) + 1 >= mid));
    grids.push({ x: xs[0]!, y: ys[0]!, w: xs.at(-1)! - xs[0]!, h: ys.at(-1)! - ys[0]!, xs, ys, wall: (c, r) => covers(V, xs[c]!, (ys[r]! + ys[r + 1]!) / 2, true), floor: (r, c) => covers(H, ys[r]!, (xs[c]! + xs[c + 1]!) / 2, false) });
  }
  // A grid in a cell of another one is left to the larger.
  return grids.filter((g) => !grids.some((o) => o !== g && o.w * o.h > g.w * g.h && o.x - NEAR <= g.x && o.y - NEAR <= g.y && right(o) + NEAR >= right(g) && foot(o) + NEAR >= foot(g))).sort((a, b) => a.y - b.y || a.x - b.x);
}
const px = (pt: number) => Math.round((pt * 96) / 72);
const bold = (n: Node[]) => { const t = n.flatMap((p) => p.content ?? []).filter((x) => x.type === 'text' && x.text!.trim()); return t.length > 0 && t.every((x) => x.marks?.some((m) => m.type === 'bold')); };
const unbold = ({ marks = [], ...n }: Node): Node => ({ ...n, ...(marks.some((m) => m.type !== 'bold') ? { marks: marks.filter((m) => m.type !== 'bold') } : {}), ...(n.content ? { content: n.content.map(unbold) } : {}) });
/** The first row is a heading when all its words are bold and the others' are not. */
function headed(rows: Node[], borders: boolean): Node {
  const says = (r: Node) => (r.content ?? []).flatMap((c) => c.content ?? []), first = rows[0]!;
  if (rows.length > 1 && (first.content ?? []).filter((c) => bold(c.content ?? [])).length >= Math.max(1, (first.content ?? []).filter((c) => plain(c)).length) && !rows.slice(1).every((r) => bold(says(r)))) rows[0] = { ...first, content: (first.content ?? []).map((c) => ({ ...unbold(c), type: 'tableHeader' })) };
  return { type: 'table', attrs: { borders }, content: rows };
}
/** Whether a line that every page says again holds the headings of the columns under it. */
const tops = (r: Row, next: Row) => r.segs.length > 1 && next.segs.length > 1 && next.y - r.y < (r.segs.length > 2 ? 4.2 : 2.2) * r.size && r.segs.filter((s) => next.segs.some((n) => s.x0 < n.x1 + 2 && s.x1 > n.x0 - 2)).length >= Math.max(2, Math.min(r.segs.length, next.segs.length) - 1);
/** A table that goes on over the page is one, without the headings said again. False when these are two. */
function onward(up: Item | undefined, it: Item): boolean {
  if (!up || !('node' in up) || !('node' in it) || !up.cols || !it.cols || it.page <= up.page || it.page > up.page + 1 || up.node.attrs!.borders !== it.node.attrs!.borders) return false;
  // Each column of the narrower part stands under one of the other: a page may have nothing in the last ones.
  const a = up.cols, b = it.cols, [few, many] = a.length < b.length ? [a, b] : [b, a], place = few.map((c) => { const hit = many.flatMap((m, k) => (c[0] < m[1] + 2 && c[1] > m[0] - 2 ? [k] : [])); return hit.length === 1 ? hit[0]! : -1; }); if (few.length < 2 || many.length > few.length + 2 || place.includes(-1) || new Set(place).size < place.length) return false;
  const top = up.node.content![0]!, next = it.node.content![0]!, says = (r: Node) => (r.content ?? []).map((c) => plain(c).replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'), again = says(top) === says(next) && !!says(top), head = (r: Node) => r.content!.some((c) => c.type === 'tableHeader'); if (!again && head(next)) return false;
  let first = up.node.content!, rest = it.node.content!.slice(again ? 1 : 0);
  if (few.length < many.length) {
    const short = few === a ? first : rest; if (short.some((r) => r.content!.length !== few.length)) return false; const wide = (few === a ? it : up).node.content!.find((r) => r.content!.length === many.length); if (!wide) return false;
    const filled = short.map((r) => ({ ...r, content: many.map((_, k) => { const own = r.content![place.indexOf(k)]; return { type: own?.type ?? r.content![0]!.type, attrs: wide.content![k]!.attrs, content: own?.content ?? [{ type: 'paragraph' }] }; }) })); if (few === a) first = filled; else rest = filled;
  } else { /* The widths are those of the first page. */ const as = first.find((r) => r.content!.length === a.length); if (as) rest = rest.map((r) => (r.content!.length === a.length ? { ...r, content: r.content!.map((c, k) => ({ ...c, attrs: { ...c.attrs, colwidth: as.content![k]!.attrs!.colwidth } })) } : r)); }
  up.node = { ...up.node, content: [...first, ...rest] }; up.page = it.page; up.cols = many === a ? a.map((c, k) => { const o = b[place.indexOf(k)]; return o ? [Math.min(c[0], o[0]), Math.max(c[1], o[1])] : c; }) : b; return true;
}
const plain = (n: Node): string => n.text ?? (n.content ?? []).map(plain).join('');

class Maker {
  private body: number; private font: string; private pages: Page[]; private heads: number[] = []; private strong = false;
  lost = new Set<Lost>();
  constructor(pages: Page[]) {
    this.pages = pages; const size = new Map<number, number>(), font = new Map<string, number>();
    for (const p of pages) for (const x of p.pieces) { const n = x.text.trim().length, k = Math.round(x.size * 2) / 2; size.set(k, (size.get(k) ?? 0) + n); if (x.font) font.set(x.font, (font.get(x.font) ?? 0) + n); }
    const most = <T,>(m: Map<T, number>) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0]; this.body = most(size) ?? 11; this.font = most(font) ?? DEFAULT_META.font;
  }

  // ---- Paragraphs ----------------------------------------------------------------------------------------------------------

  /** Rows of one column of text become paragraphs. */
  private paras(rows: Row[], box: [number, number], page: number): Para[] {
    const out: Para[] = [], leads = rows.slice(1).flatMap((r, i) => { const d = (r.y - rows[i]!.y) / r.size; return d > 0.8 && d < 2.6 && Math.abs(r.size - rows[i]!.size) < 0.6 ? [d] : []; }), usual = Math.min(2.2, Math.max(1, median(leads, 0.25) || 1.2)), room = box[1] - box[0];
    let last: Row | null = null;
    for (const r of rows) {
      const pieces = r.segs.flatMap((s, i) => (i ? [{ ...s.pieces[0]!, text: '\t', w: 0 }, ...s.pieces] : s.pieces)), words = textOf(pieces), marker = markerOf(words, r.x0), p = out.at(-1), all = (x: Piece[]) => x.filter((y) => y.text.trim()).every((y) => y.bold), dotted = (x: Piece[]) => /[.…_]{4,}\s*\d*\s*$/.test(textOf(x));
      const first = (/^\S+/.exec(words.trim())?.[0].length ?? 1) * r.size * 0.45, joins = !!p && !!last && !marker && !dotted(p.pieces) && r.segs.length === 1 && last.segs.length === 1 && Math.abs(r.size - last.size) < 0.08 * r.size + 0.3 && (r.y - last.y) / r.size < usual * 1.3 && all(pieces) === all(p.pieces)
        && (/* In the middle of a sentence. */ (last.x1 - last.x0 > room * 0.5 && /[^.!?:;]\s*$/.test(textOf(p.pieces)) && /^\s*\p{Ll}/u.test(words)) || last.x1 - last.x0 + first + (p.marker ? Math.max(0, last.x0 - box[0]) : last.x0 - box[0] > 12 && Math.abs(last.x0 - box[0] - (box[1] - last.x1)) < 8 ? 0 : last.x0 - box[0]) > room - 1 - r.size * 0.4) && !(p.rows.length > 1 && r.x0 - last.x0 > 6 && !this.centred(r, box)) && !(p.marker && r.x0 <= p.marker.x + 1 && p.rows.length < 2 && r.x0 < box[0] + 1 && p.marker.x > box[0] + 6);
      if (joins) { glue(p!.pieces, pieces); p!.rows.push(r); p!.x1 = Math.max(p!.x1, r.x1); } else out.push({ rows: [r], pieces: [...pieces], size: r.size, x0: r.x0, x1: r.x1, box, ...(marker ? { marker } : {}), open: false, page });
      last = r; out.at(-1)!.open = r.x1 > box[1] - 3 * r.size && r.segs.length === 1;
    }
    return out;
  }
  private centred(r: Row, [a, b]: [number, number]) { const l = r.x0 - a, k = b - r.x1; return l > 8 && k > 8 && Math.abs(l - k) < Math.max(5, (b - a) * 0.015); }

  /** Columns of text beside each other: the best place for a gap that no line crosses, over a run of lines. */
  private gutter(segs: Seg[]): { from: number; to: number; at: number } | null {
    if (segs.length < 6) return null; const x0 = Math.min(...segs.map((s) => s.x0)), x1 = Math.max(...segs.map((s) => s.x1)); let best: { from: number; to: number; at: number; n: number } | null = null;
    const list = [...segs].sort((a, b) => a.y - b.y), chars = (l: Seg[]) => l.reduce((n, s) => n + textOf(s.pieces).trim().length, 0) / l.length;
    for (const at of steps(segs.map((s) => s.x1 + 4)).filter((x) => x > x0 + (x1 - x0) * 0.15 && x < x1 - (x1 - x0) * 0.15)) {
      let run: Seg[] = []; const done = () => {
        const a = run.filter((s) => s.x1 <= at), b = run.filter((s) => s.x0 >= at), wide = (l: Seg[], w: number) => median(l.map((s) => (s.x1 - s.x0) / w), 0.6) > 0.72;
        const span = (l: Seg[]) => Math.max(...l.map((s) => s.x1)) - Math.min(...l.map((s) => s.x0)), few = Math.min(a.length, b.length), alike = few > 0 && Math.max(a.length, b.length) >= 6 && Math.abs(span(a) - span(b)) < 0.08 * span(a);
        if ((few >= 3 || alike) && Math.min(...b.map((s) => s.x0)) - Math.max(...a.map((s) => s.x1)) > 7 && chars(a) > 17 && chars(b) > 17 && wide(a, span(a)) && wide(b, span(b))) { const n = run.length; if (!best || n > best.n) best = { from: run[0]!.y, to: run.at(-1)!.y, at, n }; }
        run = [];
      };
      for (const s of list) if (s.x0 < at && s.x1 > at) done(); else run.push(s); done();
    }
    return best;
  }

  /** Everything that stands in a place, in the order in which it is read. */
  private flow(rows: Row[], pictures: Page['pictures'], box: [number, number], page: number, deep = 0): Item[] {
    const g = deep < 4 ? this.gutter(rows.flatMap((r) => r.segs)) : null;
    if (g) {
      const inside = (y: number) => y >= g.from - 0.1 && y <= g.to + 0.1, part = (list: Row[], keep: (s: Seg) => boolean) => list.flatMap((r) => { const s = r.segs.filter(keep); return s.length ? [made(s)] : []; }), mid = (p: Box) => p.y + p.h / 2, top = g.from - 14, bottom = g.to + 6, before = pictures.filter((p) => mid(p) < top), after = pictures.filter((p) => mid(p) > bottom), beside = pictures.filter((p) => !before.includes(p) && !after.includes(p));
      const some = rows.filter((r) => r.segs.some((s) => inside(s.y))), L = part(some, (s) => inside(s.y) && s.x1 <= g.at), R = part(some, (s) => inside(s.y) && s.x0 >= g.at), ends = (l: Row[]): [number, number] => [Math.min(...l.map((r) => r.x0)), Math.max(...l.map((r) => r.x1))];
      return [...this.flow(part(rows, (s) => s.y < g.from - 0.1), before, box, page, deep + 1), ...this.flow(L, beside.filter((p) => p.x + p.w / 2 < g.at), ends(L), page, deep + 1), ...this.flow(R, beside.filter((p) => p.x + p.w / 2 >= g.at), ends(R), page, deep + 1), ...this.flow(part(rows, (s) => s.y > g.to + 0.1), after, box, page, deep + 1)];
    }
    const out: Item[] = [], wait = [...pictures].sort((a, b) => a.y - b.y); let text: Row[] = [];
    const flush = () => { out.push(...this.paras(text, box, page).map((para) => ({ para }))); text = []; }, show = (y: number) => { while (wait.length && wait[0]!.y < y) { flush(); out.push({ node: this.picture(wait.shift()!, box), page }); } };
    for (let i = 0; i < rows.length; i++) {
      show(rows[i]!.y - rows[i]!.size); const n = this.loose(rows, i); if (n) { flush(); out.push({ node: this.looseTable(rows.slice(i, i + n), page), page, cols: this.columnsOf(rows.slice(i, i + n)) }); i += n - 1; continue; } text.push(rows[i]!);
    }
    flush(); show(Infinity); return out;
  }
  private picture(p: Page['pictures'][number], box: [number, number]): Node { const mid = Math.abs(p.x + p.w / 2 - (box[0] + box[1]) / 2) < 8 && p.x - box[0] > 12; return { type: 'paragraph', ...(mid ? { attrs: { textAlign: 'center' } } : {}), content: [{ type: 'image', attrs: { asset: p.asset, alt: '', width: Math.max(8, px(p.w)) } }] }; }

  /** How many rows from here on are a table without lines: words above each other in columns. */
  private loose(rows: Row[], i: number): number {
    if (rows[i]!.segs.length < 2) return 0; let n = 1, many = 1;
    for (; i + n < rows.length; n++) { const r = rows[i + n]!, up = rows[i + n - 1]!; if (r.y - up.y > 4.2 * r.size) break; if (r.segs.length > 1) { many++; continue; } const next = rows[i + n + 1], held = this.columnsOf(rows.slice(i, i + n)).filter((c) => r.x0 >= c[0] - 3 && r.x1 <= c[1] + 3); if (held.length !== 1 || r.y - up.y > 1.5 * r.size || (!next || next.segs.length < 2) && held[0]![0] <= rows[i]!.x0 + 3) break; }
    const cols = this.columnsOf(rows.slice(i, i + n)); return many >= 2 && cols.length > 1 && (many >= 3 || cols.length > 2) && rows.slice(i, i + n).filter((r) => r.segs.length >= Math.min(cols.length, 2)).length >= n * 0.5 ? n : 0;
  }
  private columnsOf(rows: Row[]): [number, number][] { const out: [number, number][] = []; for (const s of rows.flatMap((r) => r.segs).sort((a, b) => a.x0 - b.x0)) { const l = out.at(-1); if (l && s.x0 < l[1] + 2) l[1] = Math.max(l[1], s.x1); else out.push([s.x0, s.x1]); } return out; }
  private looseTable(rows: Row[], page: number): Node {
    const cols = this.columnsOf(rows), lines: Row[][] = [];
    for (const r of rows) { const up = lines.at(-1); if (up && r.segs.length < cols.length && r.segs[0]!.x0 > cols[0]![1] && r.y - up.at(-1)!.y < 1.35 * r.size) up.push(r); else lines.push([r]); }
    const edge = (c: number) => (c === 0 ? cols[0]![0] : c === cols.length ? cols.at(-1)![1] : (cols[c - 1]![1] + cols[c]![0]) / 2), side = cols.map((c, k) => { const s = rows.flatMap((r) => r.segs.filter((x) => x.x0 >= c[0] - 1 && x.x1 <= c[1] + 1)), left = Math.max(...s.map((x) => x.x0)) - c[0], far = c[1] - Math.min(...s.map((x) => x.x1)); return k && s.length > 1 && left > 6 && far < 3 ? 'right' : null; });
    return headed(lines.map((l) => ({ type: 'tableRow', content: cols.map((c, k) => { const own = l.flatMap((r) => { const s = r.segs.filter((x) => x.x0 >= c[0] - 1 && x.x1 <= c[1] + 1); return s.length ? [made(s)] : []; }), content = this.cell(own, c, page); if (side[k]) for (const p of content) p.attrs = { ...p.attrs, textAlign: side[k] }; return { type: 'tableCell', attrs: { colspan: 1, rowspan: 1, colwidth: [Math.max(24, px(edge(k + 1) - edge(k)))] }, content }; }) })), false);
  }
  private cell(rows: Row[], box: [number, number], page: number, pictures: Page['pictures'] = []): Node[] { const items = rows.length || pictures.length ? this.flow(rows, pictures, box, page, 9) : [], out = this.nodes(items, true); return out.length ? out : [{ type: 'paragraph' }]; }
  private ruledTable(g: Grid, pieces: Piece[], pictures: Page['pictures'], page: number): Node {
    const C = g.xs.length - 1, R = g.ys.length - 1, taken = new Set<number>(), rows: Node[] = [];
    for (let r = 0; r < R; r++) {
      const cells: Node[] = [];
      for (let c = 0; c < C; c++) {
        if (taken.has(r * C + c)) continue; let wide = 1, tall = 1; while (c + wide < C && !taken.has(r * C + c + wide) && !g.wall(c + wide, r)) wide++;
        while (r + tall < R && Array.from({ length: wide }, (_, k) => c + k).every((k) => !g.floor(r + tall, k) && !taken.has((r + tall) * C + k)) && Array.from({ length: wide - 1 }, (_, k) => c + 1 + k).every((k) => !g.wall(k, r + tall))) tall++;
        for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) taken.add((r + y) * C + c + x);
        const b: Box = { x: g.xs[c]!, y: g.ys[r]!, w: g.xs[c + wide]! - g.xs[c]!, h: g.ys[r + tall]! - g.ys[r]! }, own = pieces.filter((p) => { const x = p.x + p.w / 2, y = p.y - p.size * 0.3; return x >= b.x && x < right(b) && y >= b.y && y < foot(b); }), lines = rowsOf(own), pad = lines.length ? Math.min(8, Math.max(1, Math.min(...lines.map((l) => l.x0)) - b.x)) : 5;
        const content = this.cell(lines, [b.x + pad, right(b) - pad], page, pictures.filter((p) => p.x + p.w / 2 >= b.x && p.x + p.w / 2 < right(b) && p.y + p.h / 2 >= b.y && p.y + p.h / 2 < foot(b)));
        cells.push({ type: 'tableCell', attrs: { colspan: wide, rowspan: tall, colwidth: Array.from({ length: wide }, (_, k) => Math.max(24, px(g.xs[c + k + 1]! - g.xs[c + k]!))) }, content });
      }
      if (cells.length) rows.push({ type: 'tableRow', content: cells });
    }
    return headed(rows, true);
  }

  // ---- What repeats at the edges --------------------------------------------------------------------------------------------

  /** Takes the header, the footer and the number off the pages, and gives them to the document. */
  private edges(rows: Row[][], meta: Partial<Meta>) {
    const pages = this.pages, N = pages.length;
    if (N < 2) { const r = rows[0]?.at(-1), m = r && r.segs.length === 1 && r.y > pages[0]!.h * 0.88 && /^1( ?\/ ?1)?$/.exec(textOf(r.segs[0]!.pieces).trim()); if (m) { const mid = (r.x0 + r.x1) / 2 / pages[0]!.w; rows[0]!.pop(); meta.pageNumbers = mid < 0.4 ? 'left' : mid > 0.6 ? 'right' : 'center'; meta.pageTotal = !!m[1]; } return; } const same = (r: Row) => textOf(r.segs.flatMap((s) => [...s.pieces, { text: '\t' } as Piece])).trim().replace(/\d+/g, '#').replace(/\s+/g, ' ');
    for (const low of [false, true]) for (let round = 0; round < 3; round++) {
      const ends = rows.map((l, i) => { const r = low ? l.at(-1) : l[0]; if (!r || (low ? r.y < pages[i]!.h * 0.88 : r.y > pages[i]!.h * 0.12)) return null; const near = low ? l.at(-2) : l[1]; return near && !low && tops(r, near) || near && Math.abs(near.y - r.y) < 1.55 * Math.max(near.size, r.size) && Math.abs(near.size - r.size) < 1 ? null : r; }), count = new Map<string, number>(); for (const r of ends) if (r) { const k = same(r); count.set(k, (count.get(k) ?? 0) + 1); }
      const keys = [...count].filter(([, n]) => n >= 2 && n >= N * (N < 4 ? 0.6 : 0.4)).map(([k]) => k); if (!keys.length) break;
      ends.forEach((r, i) => { if (r && keys.includes(same(r))) rows[i]!.splice(rows[i]!.indexOf(r), 1); }); const i = ends.findIndex((r, n) => r && keys.includes(same(r)) && n > 0), at = i < 0 ? ends.findIndex((r) => r && keys.includes(same(r))) : i, r = ends[at]!, page = pages[at]!;
      const zones: [string, string, string] = ['', '', '']; for (const s of r.segs) { const mid = (s.x0 + s.x1) / 2 / page.w, k = r.segs.length > 1 ? (mid < 0.36 ? 0 : mid > 0.64 ? 2 : 1) : Math.abs(mid - 0.5) < 0.04 ? 1 : mid < 0.5 ? 0 : 2; zones[k] = `${zones[k]} ${textOf(s.pieces)}`.trim(); }
      // Which number counts along with the pages?
      let paged: number | null = null; const others = ends.flatMap((x, n) => (x && n !== at && same(x) === same(r) ? [[n, x] as const] : [])), numbers = (x: Row) => [...textOf(x.segs.flatMap((s) => [...s.pieces, { text: ' ' } as Piece])).matchAll(/\d+/g)].map((m) => Number(m[0])), mine = numbers(r); mine.forEach((v, k) => { if (paged === null && others.length && others.every(([n, x]) => numbers(x)[k]! - v === n - at)) paged = k; });
      if (paged !== null) { let seen = -1; for (let z = 0; z < 3; z++) zones[z as 0] = zones[z]!.replace(/\d+/g, (d) => { seen++; return seen === paged ? '{page}' : Number(d) === N && seen === paged! + 1 ? '{pages}' : d; }); }
      const key = low ? 'footer' : 'header', where = zones.findIndex((z) => /^\{page\}( \/ \{pages\})?$/.test(z)); if (low && where >= 0 && !meta.pageNumbers) { meta.pageNumbers = (['left', 'center', 'right'] as const)[where]!; meta.pageTotal = zones[where]!.includes('{pages}'); zones[where as 0] = ''; }
      if (zones.some(Boolean)) { if (meta[key]) this.lost.add('edges'); else meta[key] = zonesText(zones).slice(0, 500); }
    }
  }

  // ---- The document ----------------------------------------------------------------------------------------------------------

  make(title: string): { doc: Node; meta: Partial<Meta> } {
    const meta: Partial<Meta> = {}, grids = this.pages.map((p) => gridsOf(p.rules)), within = (g: Grid, x: number, y: number) => x > g.x - 1 && x < right(g) + 1 && y > g.y - 1 && y < foot(g) + 1;
    const held = this.pages.map((p, i) => p.pieces.filter((x) => !grids[i]!.some((g) => within(g, x.x + x.w / 2, x.y - x.size * 0.3)))), rows = held.map(rowsOf); this.edges(rows, meta);
    // The place of the text: the same on all pages of a size, and never beyond the farthest words.
    const places = new Map<string, [number, number]>(), sort = (p: Page) => `${Math.round(p.w / 9)} ${Math.round(p.h / 9)}`, items: Item[] = [];
    for (const k of new Set(this.pages.map(sort))) { const is = this.pages.flatMap((p, i) => (sort(p) === k ? [i] : [])), all = is.flatMap((i) => rows[i]!), g = is.flatMap((i) => grids[i]!), a = Math.max(0, Math.min(median(all.map((r) => r.x0), 0.02) || 72, ...g.map((x) => x.x))), b = Math.max(median(all.map((r) => r.x1), 0.98), ...g.map(right), a + 100), even = this.pages[is[0]!]!.w - a; /* Lines seldom reach the edge, which is mostly as far from the paper as on the left. */ places.set(k, [a, b < even && b > even - 60 ? even : b]); }
    const [x0, x1] = places.get(sort(this.pages[0]!))!;
    this.pages.forEach((p, i) => {
      const list = grids[i]!, loose = p.pictures.filter((q) => !list.some((g) => within(g, q.x + q.w / 2, q.y + q.h / 2))); let from = -Infinity;
      for (const g of [...list, null]) {
        const to = g ? g.y : Infinity, mine = rows[i]!.filter((r) => r.y > from && r.y <= to + 2); items.push(...this.flow(mine, loose.filter((q) => q.y + q.h / 2 > from && q.y + q.h / 2 <= to), places.get(sort(p))!, i));
        if (g) { items.push({ node: this.ruledTable(g, p.pieces, p.pictures, i), page: i, cols: g.xs.slice(1).map((x, k) => [g.xs[k]! + 1, x - 1]) }); from = g.y + 2; }
      }
      // A page that ends early on purpose stays so.
      const next = rows[i + 1]?.[0], end = Math.max(0, ...rows[i]!.map((r) => r.y), ...list.map(foot), ...loose.map(foot)); if (next && end > 0 && end < p.h * 0.6 && i + 1 < this.pages.length) items.push({ node: { type: 'pageBreak' }, page: i });
    });
    // A paragraph that goes on over the page, or in the next column, is one again.
    const whole: Item[] = []; for (const it of items) { const up = whole.at(-1); if (onward(up, it)) continue; if (up && 'para' in up && 'para' in it && (up.para.page !== it.para.page || up.para.box !== it.para.box) && up.para.open && !it.para.marker && Math.abs(up.para.size - it.para.size) < 0.6 && Math.abs(it.para.rows[0]!.x0 - it.para.box[0]) < 4 && !!up.para.pieces.at(-1)!.bold === !!it.para.pieces[0]!.bold && goesOn(up.para, it.para)) { glue(up.para.pieces, it.para.pieces); up.para.rows.push(...it.para.rows); up.para.open = it.para.open; up.para.box = it.para.box; up.para.page = it.para.page; } else whole.push(it); }
    // The lines of a table of contents, with their dots, make place for one that keeps itself up to date.
    const dots = (x: Item | undefined) => !!x && 'para' in x && /[.…·_ ]{6,}\s*\d+\s*$/.test(textOf(x.para.pieces)) && /[.…]{4}/.test(textOf(x.para.pieces)); for (let i = 0; i < whole.length; i++) { let n = 0; while (dots(whole[i + n])) n++; if (n > 1) { const up = whole[i - 1], head = up && 'para' in up && up.para.rows.length === 1 && up.para.pieces.length < 6 && textOf(up.para.pieces).length < 40 ? 1 : 0; whole.splice(i - head, n + head, { node: { type: 'tableOfContents' }, page: 0 }); } }
    this.heads = steps(whole.flatMap((x) => ('para' in x && this.large(x.para) ? [x.para.size] : [])).map((s) => s * 10)).map((s) => s / 10).reverse().slice(0, 4);
    // Bold lines of the usual size are headings where there are others, or many of them.
    this.strong = this.heads.length > 0 || whole.filter((x) => 'para' in x && this.alone(x.para)).length > 3;
    const first = this.pages[0]!, side = first.w > first.h, [a, b] = side ? [first.h, first.w] : [first.w, first.h], mm = (pt: number) => Math.round(Math.min(60, Math.max(8, (pt * 25.4) / 72)) * 10) / 10, tops = this.pages.map((p, i) => Math.min(...rows[i]!.map((r) => r.y - r.size), ...grids[i]!.map((g) => g.y), ...p.pictures.map((q) => q.y), p.h * 0.25)), lows = this.pages.map((p, i) => p.h - Math.max(...rows[i]!.map((r) => r.y), ...grids[i]!.map(foot), ...p.pictures.map(foot), p.h * 0.75)), usual = (pt: number) => (pt > 100 ? 25.4 : mm(pt));
    Object.assign(meta, { title: title.slice(0, 200), pageSize: Math.abs(a - 612) + Math.abs(b - 792) < Math.abs(a - 595) + Math.abs(b - 842) ? 'Letter' : 'A4', landscape: side, marginLeft: mm(x0), marginRight: mm(Math.min(first.w - x1, Math.max(x0, 40))), marginTop: usual(median(tops, 0)), marginBottom: usual(median(lows, 0)), font: this.font, fontSize: Math.round(this.body * 2) / 2 });
    const content = this.nodes(whole, false); return { doc: { type: 'doc', content: content.length ? [...content, ...(content.at(-1)!.type === 'paragraph' ? [] : [{ type: 'paragraph' }])] : [{ type: 'paragraph' }] }, meta };
  }
  private large(p: Para) { return p.size > this.body * 1.13 && p.rows.length < 4 && textOf(p.pieces).trim().length < 220 && /[\p{L}\p{N}]/u.test(textOf(p.pieces)); }
  /** The level of a heading, or 0. Words of the usual size are one when they are bold, short and by themselves. */
  private level(p: Para): number { if (this.large(p)) { const i = this.heads.findIndex((s) => Math.abs(s - p.size) < 0.8); return Math.min(4, (i < 0 ? this.heads.length : i) + 1); } return this.strong && this.alone(p) ? Math.min(4, this.heads.length + 1) : 0; }
  private alone(p: Para): boolean { const text = textOf(p.pieces).trim(); return p.rows.length === 1 && Math.abs(p.size - this.body) < this.body * 0.13 && text.length < 80 && /\p{L}{2}/u.test(text) && !/[.,;:!?]$/.test(text) && !text.includes('\t') && p.pieces.filter((x) => x.text.trim()).every((x) => x.bold); }

  private nodes(items: Item[], inCell: boolean): Node[] {
    const out: Node[] = []; let stack: { list: Node; marker: Marker }[] = [];
    items.forEach((it, at) => {
      if ('node' in it) { stack = []; out.push(it.node); return; } const { para: p } = it, level = inCell ? 0 : this.level(p); let m = p.marker;
      if (m && (level && m.kind !== 'bullet')) m = undefined;
      // One number alone is more likely a date, a name or a heading than a list.
      if (m && m.kind !== 'bullet') { const near = (k: number) => { for (let i = at + k; items[i]; i += k) { const x = items[i]!; if (!('para' in x)) return null; if (x.para.marker && x.para.marker.kind === m!.kind && Math.abs(x.para.marker.x - m!.x) < 6 + (m!.kind === '1' ? 6 : 0)) return x.para.marker; if (Math.abs(i - at) > 30) return null; } return null; }; if (near(1)?.n !== m.n + 1 && near(-1)?.n !== m.n - 1) m = undefined; }
      if (!m) { stack = []; out.push(this.block(p, level, inCell)); return; }
      while (stack.length && stack.at(-1)!.marker.x > m.x + 5) stack.pop(); let top = stack.at(-1);
      if (top && Math.abs(top.marker.x - m.x) <= 12 && (top.marker.kind !== m.kind || (m.kind !== 'bullet' && m.n !== top.marker.n + 1)) && m.x - top.marker.x <= 5) { stack.pop(); top = stack.at(-1); }
      const item: Node = { type: 'listItem', content: [{ type: 'paragraph', content: this.inline(cutMarker(p.pieces), p, 0) }] };
      if (top && m.x - top.marker.x <= 12) { top.list.content!.push(item); top.marker = { ...m, x: top.marker.x }; return; }
      const list: Node = m.kind === 'bullet' ? { type: 'bulletList', content: [item] } : { type: 'orderedList', attrs: { start: m.n, type: m.kind === '1' ? null : m.kind, ...(m.close === '.' ? {} : { close: m.close }) }, content: [item] };
      if (top) top.list.content!.at(-1)!.content!.push(list); else out.push(list); stack.push({ list, marker: m });
    });
    return out;
  }
  private block(p: Para, level: number, inCell: boolean): Node {
    const [a, b] = p.box, rows = p.rows.filter((r) => r.x0 >= a - 2 && r.x1 <= b + 2), mid = rows.length > 0 && rows.every((r) => this.centred(r, p.box)), far = rows.length > 0 && !mid && rows.every((r) => b - r.x1 < 3 && r.x0 - a > (b - a) * (inCell ? 0.12 : 0.3)), full = p.rows.length > 2 && rows.length === p.rows.length && rows.slice(0, -1).every((r) => b - r.x1 < 1.5), attrs: Record<string, unknown> = {};
    if (level) attrs.level = level; if (mid) attrs.textAlign = 'center'; else if (far) attrs.textAlign = 'right'; else if (full) attrs.textAlign = 'justify';
    if (!mid && !far && !inCell && !level) { const rest = p.rows.slice(1).map((r) => r.x0 - a), base = rest.length ? Math.min(...rest) : 0, lead = p.rows[0]!.x0 - a, by = rest.length ? base : lead; if (by > 12 && by < (b - a) * 0.5) attrs.indent = Math.round(by); if (rest.length && Math.abs(lead - base) > 6 && Math.abs(lead - base) < 100) attrs.firstLine = Math.round(lead - base); }
    return { type: level ? 'heading' : 'paragraph', ...(Object.keys(attrs).length ? { attrs } : {}), content: this.inline(p.pieces, p, level) };
  }
  private inline(pieces: Piece[], p: Para, level: number): Node[] {
    const out: Node[] = []; let text = '', key = '', marks: Mark[] = []; const put = () => { if (text) out.push({ type: 'text', text, ...(marks.length ? { marks } : {}) }); text = ''; };
    for (const x of pieces) {
      const m: Mark[] = [], style: Record<string, string> = {}, row = p.rows.find((r) => Math.abs(r.y - x.y) < 0.45 * r.size), small = row && x.size < 0.85 * row.size, up = row ? row.y - x.y : 0;
      if (!x.text.trim()) { text += x.text === '\t' ? '\t' : /\s$/.test(text) || (!text && !out.length) ? '' : ' '; continue; }
      if (x.link) m.push({ type: 'link', attrs: { href: x.link } }); if (x.bold && !level) m.push({ type: 'bold' }); if (x.italic) m.push({ type: 'italic' });
      if (small && Math.abs(up) > 0.1 * row.size) m.push({ type: up > 0 ? 'superscript' : 'subscript' }); else if (!level && Math.abs(x.size - this.body) > 0.6) style.fontSize = `${Math.round(x.size * 2) / 2}pt`;
      if (x.font && x.font !== this.font && !level) style.fontFamily = x.font; if (Object.keys(style).length) m.push({ type: 'textStyle', attrs: style });
      const k = JSON.stringify(m); if (k !== key) { /* The space behind bold or linked words is an ordinary one. */ const gap = marks.length > 0 && / $/.test(text); if (gap) text = text.slice(0, -1); put(); if (gap && m.length) { marks = []; text = ' '; put(); } else if (gap) text = ' '; marks = m; key = k; } text += /\s$/.test(text) ? x.text.replace(/^\s+/, '') : x.text;
    }
    put(); const last = out.at(-1); if (last) { last.text = last.text!.replace(/\s+$/, ''); if (!last.text) out.pop(); } if (out[0]) { out[0].text = out[0].text!.replace(/^\s+/, ''); if (!out[0].text) out.shift(); } return out;
  }
}
/** Whether a paragraph at the end of a page or column is not over: in the middle of a sentence, or its last line is so full that the next word had no place in it. */
function goesOn(a: Para, b: Para): boolean { const end = textOf(a.pieces), next = textOf(b.pieces).trim(); if (!/[.!?:;]["”’)]?\s*$/.test(end)) return /^[\p{Ll}(“"\d]/u.test(next) || a.rows.length > 1; const r = b.rows[0]!, word = (/^\S+/.exec(next)?.[0].length ?? 1) * ((r.x1 - r.x0) / Math.max(1, textOf(r.segs.flatMap((s) => s.pieces)).trim().length)); return a.rows.length > 1 && b.rows.length > 1 && a.rows.at(-1)!.x1 + word > a.box[1] - 1; }
/** Puts the next line behind the one before. A word that was parted by a hyphen is one again. */
function glue(a: Piece[], b: Piece[]) { const end = a.at(-1)!, words = textOf(a); if (end && /\p{L}[-\u00ad\u2010]\s*$/u.test(words) && /^\s*\p{Ll}/u.test(textOf(b))) { while (a.length && !a.at(-1)!.text.trim()) a.pop(); a[a.length - 1] = { ...a.at(-1)!, text: a.at(-1)!.text.replace(/[-\u00ad\u2010]\s*$/, '') }; } else if (!/\s$/.test(words)) a.push({ ...b[0]!, text: ' ', w: 0 }); a.push(...b); }
function cutMarker(pieces: Piece[]): Piece[] { let left = /^\s*\S+\s*/.exec(textOf(pieces))?.[0].length ?? 0; return pieces.flatMap((p) => { if (!left) return [p]; const n = Math.min(left, p.text.length); left -= n; const text = p.text.slice(n); return text ? [{ ...p, text }] : []; }); }

/** Things drawn close together that are no lines of a table: charts and drawings, which can only come along as pictures. */
export function figuresOf(page: Page): Box[] {
  const grids = gridsOf(page.rules), area = page.w * page.h, inside = (b: Box, g: Box) => b.x + b.w / 2 > g.x - 2 && b.x + b.w / 2 < right(g) + 2 && b.y + b.h / 2 > g.y - 2 && b.y + b.h / 2 < foot(g) + 2;
  const left = page.drawn.filter((b) => b.w * b.h < area * 0.7 && b.x > -2 && b.y > -2 && right(b) < page.w + 2 && foot(b) < page.h + 2 && !grids.some((g) => inside(b, g))).slice(0, 5000), out: Box[] = [];
  while (left.length) {
    let box = left.pop()!, n = 1, more = true; while (more) { more = false; for (let k = left.length - 1; k >= 0; k--) { const b = left[k]!; if (b.x < right(box) + 18 && right(b) > box.x - 18 && b.y < foot(box) + 18 && foot(b) > box.y - 18) { const x = Math.min(b.x, box.x), y = Math.min(b.y, box.y); box = { x, y, w: Math.max(right(b), right(box)) - x, h: Math.max(foot(b), foot(box)) - y }; left.splice(k, 1); n++; more = true; } } }
    const near = page.pieces.filter((p) => p.text.trim() && p.x + p.w / 2 > box.x - 30 && p.x + p.w / 2 < right(box) + 30 && p.y - p.size * 0.3 > box.y - 16 && p.y - p.size * 0.3 < foot(box) + 18), within = near.filter((p) => inside({ x: p.x, y: p.y - p.size * 0.6, w: p.w, h: p.size * 0.6 }, box));
    if (n < 4 || box.w < 50 || box.h < 35 || textOf(within).length > 400) continue;
    // The names on its axes stand just outside.
    for (const p of near) if (p.w < box.w * 0.5 && p.x + p.w > box.x - 30 && p.x < right(box) + 30) { const x = Math.min(box.x, p.x - 2), y = Math.min(box.y, p.y - p.size); box = { x, y, w: Math.max(right(box), p.x + p.w + 2) - x, h: Math.max(foot(box), p.y + p.size * 0.3) - y }; }
    out.push({ x: Math.max(0, box.x - 2), y: Math.max(0, box.y - 2), w: Math.min(page.w, box.w + 4), h: Math.min(page.h, box.h + 4) });
  }
  return out;
}
/** The words that stand in a picture are part of it. */
export const outside = (page: Page, boxes: Box[]): Piece[] => page.pieces.filter((p) => !boxes.some((b) => p.x + p.w / 2 > b.x && p.x + p.w / 2 < right(b) && p.y - p.size * 0.3 > b.y && p.y - p.size * 0.3 < foot(b)));

export function reflow(pages: Page[], title: string): { doc: Node; meta: Partial<Meta>; lost: Set<Lost> } { const m = new Maker(pages); return { ...m.make(title), lost: m.lost }; }
