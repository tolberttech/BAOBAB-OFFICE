/**
 * What one person is doing with a workbook: which cells are chosen, what is being typed, what was copied. It knows nothing about the
 * screen, so it can be tested without a browser. The workbook itself, shared with everyone, is in Book.
 */
import './signs.ts';
import {
  lookAt, lookRuns, movedRuns, PART_KEYS, partsOfText, type Runs, tidyText, validName, type Tidy,  address, cleanScalar, cleanStyle, colName, FormulaSyntax, inside, parseRange, placesIn, quoteSheet, rangeName, readCsv, rect, SheetError, writeTsv,
  type Book, type Edit, type Rect, type Scalar, type Shape, type SheetView, type Style, WORDS,
  addRow, dataOf, inputOut, valueText, type Group,
  allParas, type TextPara, type Thing,
} from '@baobab/sheets';
import type { Editor } from '@tiptap/core';
import { t } from '../i18n.ts';

export interface Spot { r: number; c: number }
/** The active cell, and the two opposite corners of the selection. */
export interface Sel extends Spot { a: Spot; e: Spot }
export interface Typing {
  sheet: string; r: number; c: number; text: string; caret: number; /** The end of the chosen letters, when there are some. */ end?: number;
  /** The parts of the text that look different. */
  runs?: Runs;
  /** Started by typing over the cell, so arrow keys finish instead of moving in the text. */
  quick: boolean; where: 'cell' | 'bar'; error: string | null; /** The entry a rule only warns about. The same again is kept. */ sure?: string;
  /** The address last put in by pointing at cells; pointing again replaces it. */
  pick: { from: number; to: number; sheet: string; a: Spot; e: Spot } | null;
}
type Copied = { v?: Scalar; f?: string; s?: Style; c?: Scalar } | null;
interface Clip { sheet: string; q: Rect; cut: boolean; cells: Copied[][]; text: string; html: string; stamp: string; /** To notice that the cells have moved since they were cut. */ rows: string[]; cols: string[] }
export interface Found extends Spot { sheet: string }

const MANY = 200_000, AREAS = 200;
/** The same cells without any of them twice. */
export function apart(list: Rect[]): Rect[] {
  const out: Rect[] = [];
  for (const q of list) {
    let left = [q];
    for (const o of out) left = left.flatMap((x) => (x.r1 > o.r2 || x.r2 < o.r1 || x.c1 > o.c2 || x.c2 < o.c1 ? [x] : [{ ...x, r2: o.r1 - 1 }, { ...x, r1: o.r2 + 1 }, { r1: Math.max(x.r1, o.r1), r2: Math.min(x.r2, o.r2), c1: x.c1, c2: o.c1 - 1 }, { r1: Math.max(x.r1, o.r1), r2: Math.min(x.r2, o.r2), c1: o.c2 + 1, c2: x.c2 }].filter((y) => y.r1 <= y.r2 && y.c1 <= y.c2)));
    out.push(...left);
  }
  return out;
}

export class Desk {
  readonly book: Book; sheetId: string; sel: Sel = { r: 0, c: 0, a: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
  /** Areas chosen before `sel` and still chosen, with Ctrl or Shift+F8. */
  more: Sel[] = []; /** The arrow keys look for the next area. */ adding = false;
  /** The words of a shape while somebody writes them. */ shapeWords: Editor | null = null; typing: Typing | null = null; clip: Clip | null = null; chart: string | null = null; editable: boolean;
  /** Counts up when the screen should scroll to the end of the selection, and when a text box should put its caret right. */
  reveal = 0; caret = 0; version = 0; /** Cells show their formulas instead of the results, only on this screen. */ formulas = false;
  private listeners = new Set<() => void>(); private spots = new Map<string, Sel>(); private rows: string[] = []; private cols: string[] = []; private tabFrom: number | null = null; private stop: () => void; private say: (text: string) => void;

  constructor(book: Book, { editable = true, say = () => {} }: { editable?: boolean; say?: (text: string) => void } = {}) {
    this.book = book; this.editable = editable; this.say = say; this.sheetId = book.shown[0]?.id ?? '';
    this.keepIds();
    this.stop = book.subscribe(this.follow);
  }
  destroy() { this.stop(); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  tell() { this.version++; for (const f of this.listeners) f(); }

  get s(): SheetView | undefined { return this.book.sheet(this.sheetId); }
  /** The chosen cells, grown so that no merged cell is cut. */
  get q(): Rect { return this.grown(this.sel.a, this.sel.e); }
  /** All chosen areas; the one with the active cell comes last. */
  get qs(): Rect[] { const seen = new Set<string>(); return [...this.more.map((m) => this.grown(m.a, m.e)), this.q].reverse().filter((q) => { const n = rangeName(q); return seen.has(n) ? false : seen.add(n); }).reverse(); }
  get several() { return this.more.length > 0 && this.qs.length > 1; }
  /** For what works with one area only. */
  alone(): boolean { if (!this.several) return true; this.say(t('This works with one area only. Click a cell and choose again.')); return false; }
  /** What to call it: B2:B9, D2:D9. */
  get place() { return this.qs.map(rangeName).join(', '); }
  /** The chosen rows or columns, from the first to the last, each once. */
  lines(axis: 'rows' | 'cols'): [number, number][] {
    const out: [number, number][] = []; for (const [a, b] of this.qs.map((q): [number, number] => (axis === 'rows' ? [q.r1, q.r2] : [q.c1, q.c2])).sort((x, y) => x[0] - y[0])) { const last = out.at(-1); if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b); else out.push([a, b]); }
    return out;
  }
  private grown(a: Spot, e: Spot): Rect {
    const s = this.s, q = rect(a.r, a.c, e.r, e.c);
    if (s) for (let more = true; more;) { more = false; for (const m of s.merges) if (m.r1 <= q.r2 && m.r2 >= q.r1 && m.c1 <= q.c2 && m.c2 >= q.c1 && !(inside(q, m.r1, m.c1) && inside(q, m.r2, m.c2))) { q.r1 = Math.min(q.r1, m.r1); q.c1 = Math.min(q.c1, m.c1); q.r2 = Math.max(q.r2, m.r2); q.c2 = Math.max(q.c2, m.c2); more = true; } }
    return q;
  }
  get wholeRows() { const { s } = this; return !!s && this.qs.every((q) => q.c1 === 0 && q.c2 === s.cols.length - 1); }
  get wholeCols() { const { s } = this; return !!s && this.qs.every((q) => q.r1 === 0 && q.r2 === s.rows.length - 1); }

  /** When rows or columns come and go, the selection and an open text box stay with the cells they were on. */
  private follow = () => {
    if (!this.s || this.s.hiddenSheet) {
      const next = this.book.shown[0];
      if (next) { this.sheetId = next.id; this.sel = this.spots.get(next.id) ?? this.at(0, 0); this.more = []; this.adding = false; this.keepIds(); }
    } else if (this.rows !== this.s.rows || this.cols !== this.s.cols) {
      const { s, rows, cols } = this, go = (p: Spot): Spot => ({ r: this.find(rows, s!.rowAt, p.r, s!.rows.length), c: this.find(cols, s!.colAt, p.c, s!.cols.length) });
      const all = (x: Sel): Sel => { const e = go(x.e); if (x.a.r === 0 && x.e.r === rows.length - 1) e.r = s!.rows.length - 1; if (x.a.c === 0 && x.e.c === cols.length - 1) e.c = s!.cols.length - 1; return { ...go(x), a: go(x.a), e }; };
      this.sel = all(this.sel); this.more = this.more.map(all);
      if (this.typing?.sheet === this.sheetId) this.typing = { ...this.typing, ...go(this.typing) };
      this.keepIds();
    }
    if (this.typing && !this.book.sheet(this.typing.sheet)) this.typing = null;
    if (this.clip && !this.stillThere(this.clip)) this.clip = this.clip.cut ? null : this.clip;
    this.tell();
  };
  /** The copied cells, when they are still where they were. */
  get marked(): Clip | null { return this.clip && this.stillThere(this.clip) ? this.clip : null; }
  private stillThere(c: Clip) { const s = this.book.sheet(c.sheet); return !!s && s.rows === c.rows && s.cols === c.cols; }
  private find(list: string[], at: Map<string, number>, i: number, n: number): number { for (let k = i; k < list.length; k++) { const p = at.get(list[k]!); if (p !== undefined) return p; } return Math.max(0, Math.min(i, n - 1)); }
  private keepIds() { this.rows = this.s?.rows ?? []; this.cols = this.s?.cols ?? []; }

  /** Does something that may be refused, and says why in words when it is. */
  run(work: () => void): boolean {
    if (!this.editable) return false;
    try { work(); return true; } catch (e) { if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; this.say(t(e.message)); return false; }
  }

  // ---- Choosing cells ---------------------------------------------------------------------------------------------------------

  private at(r: number, c: number): Sel { return { r, c, a: { r, c }, e: { r, c } }; }
  private put(sel: Sel, reveal = true, keep = false) { if (!keep) { this.more = []; this.adding = false; } this.sel = sel; this.chart = null; this.more1 = false; if (reveal) this.reveal++; this.tell(); }
  show(id: string) {
    if (id === this.sheetId || !this.book.sheet(id)) return;
    if (this.typing && !this.canPoint) { if (!this.finish()) return; }
    this.spots.set(this.sheetId, this.sel); this.sheetId = id; this.chart = null; this.more1 = false; this.tabFrom = null; this.more = []; this.adding = false; this.keepIds();
    const kept = this.spots.get(id), s = this.s!;
    this.sel = kept && Math.max(kept.r, kept.a.r, kept.e.r) < s.rows.length && Math.max(kept.c, kept.a.c, kept.e.c) < s.cols.length ? kept : this.at(0, 0);
    this.reveal++; this.tell();
  }
  select(r: number, c: number) { const m = this.s && this.book.mergeAt(this.s, r, c); this.tabFrom = null; this.put(this.at(m?.r1 ?? r, m?.c1 ?? c)); }
  extend(r: number, c: number) { this.put({ ...this.sel, e: { r, c } }, true, true); }
  /** Ctrl and a click: one more area. A single cell that was chosen already is let go again. */
  add(r: number, c: number, axis: 'rows' | 'cols' | null = null) {
    const s = this.s!, m = axis ? undefined : this.book.mergeAt(s, r, c), now = this.at(m?.r1 ?? r, m?.c1 ?? c), one = m ?? rect(r, c, r, c); this.tabFrom = null;
    const all = [...this.more, this.sel], had = axis ? -1 : all.findIndex((x) => rangeName(this.grown(x.a, x.e)) === rangeName(one));
    if (had >= 0) { if (all.length === 1) return; all.splice(had, 1); this.more = all.slice(0, -1); this.put(all.at(-1)!, false, true); return; }
    if (all.length >= AREAS) { this.say(t('At most {n} areas can be chosen at once.', { n: AREAS })); return; }
    this.more = all; this.put(axis === 'rows' ? { r, c: 0, a: { r, c: 0 }, e: { r, c: s.cols.length - 1 } } : axis === 'cols' ? { r: 0, c, a: { r: 0, c }, e: { r: s.rows.length - 1, c } } : now, !axis, true);
  }
  /** Shift+F8: keeps what is chosen, and the arrow keys go on to choose more. Again when that is done, for another area. */
  keep() { if (this.more.length + 1 >= AREAS) return; this.more = [...this.more, this.sel]; this.adding = true; this.sel = this.at(this.sel.r, this.sel.c); this.tell(); }
  /** Back to the active cell alone. */
  let() { this.select(this.sel.r, this.sel.c); }
  selectRange(q: Rect) { this.put({ r: q.r1, c: q.c1, a: { r: q.r1, c: q.c1 }, e: { r: q.r2, c: q.c2 } }); }
  selectRows(from: number, to: number, more = false) { const n = this.s!.cols.length - 1; this.put({ r: from, c: 0, a: { r: from, c: 0 }, e: { r: to, c: n } }, false, more); }
  selectCols(from: number, to: number, more = false) { const n = this.s!.rows.length - 1; this.put({ r: 0, c: from, a: { r: 0, c: from }, e: { r: n, c: to } }, false, more); }
  /** First the filled block around the cell, then everything. */
  selectAll(all = false) {
    const s = this.s!, block = this.book.region(s, this.sel.r, this.sel.c), { q } = this, same = rangeName(q) === rangeName(block);
    const next = all || same || (block.r1 === block.r2 && block.c1 === block.c2) ? { r1: 0, c1: 0, r2: s.rows.length - 1, c2: s.cols.length - 1 } : block;
    this.put({ r: this.sel.r, c: this.sel.c, a: { r: next.r1, c: next.c1 }, e: { r: next.r2, c: next.c2 } }, false);
  }
  /** Typed into the name box: a place such as B12, A1:C9 or Sheet2!B3. */
  goTo(text: string, make = true): boolean {
    // What was being typed is kept, as when another cell is clicked.
    if (this.typing && !this.finish()) return false;
    // Several places at once: A1:B9, D1:D9.
    if (/^[^,]+(,[^,]+)+$/.test(text) && !/['!]/.test(text)) {
      const s = this.s, parts = text.replaceAll('$', '').split(',').map((x) => parseRange(x.trim())); if (!s || parts.length > AREAS || parts.some((q) => !q || q.r2 >= s.rows.length || q.c2 >= s.cols.length)) { this.say(t('There is no place called “{name}”.', { name: text })); return false; }
      const sels = parts.map((q): Sel => ({ r: q!.r1, c: q!.c1, a: { r: q!.r1, c: q!.c1 }, e: { r: q!.r2, c: q!.c2 } })); this.more = sels.slice(0, -1); this.put(sels.at(-1)!, true, true); return true;
    }
    const named = this.book.namesOf().find((n) => n.name.toLowerCase() === text.toLowerCase());
    if (named?.at) { this.show(named.at.sheet.id); this.selectRange(named.at.q); return true; }
    const table = !named?.at && this.book.tables.find((x) => x.name.toLowerCase() === text.toLowerCase()); if (table) { this.show(table.sheet.id); this.selectRange({ ...table.q, r1: table.q.r1 + 1, r2: dataOf(table).r2 }); return true; }
    // A new name typed here is given to the chosen cells, as in Excel.
    if (make && !named && this.editable && this.s && validName(text)) { if (!this.alone()) return false; const place = `${quoteSheet(this.s.name)}!${rangeName(this.q)}`; if (this.run(() => this.book.setName(text, place, this.s!))) { this.say(t('{place} is now called “{name}”. You can use the name in formulas.', { place: rangeName(this.q), name: text })); return true; } return false; }
    const cut = text.lastIndexOf('!'), name = text.slice(0, Math.max(0, cut)).replace(/^'|'$/g, '').replaceAll("''", "'"), id = cut > 0 ? this.book.places.sheetByName(name) : this.sheetId, s = this.book.sheet(id), raw = text.slice(cut + 1).trim().replaceAll('$', '');
    const col = /^([A-Za-z]{1,3}):([A-Za-z]{1,3})$/.exec(raw), row = /^(\d+):(\d+)$/.exec(raw);
    const q = s && (col ? parseRange(`${col[1]}1:${col[2]}${s.rows.length}`) : row ? parseRange(`A${row[1]}:${colName(s.cols.length - 1)}${row[2]}`) : parseRange(raw));
    if (s && q && this.editable) this.book.ensure(s, q.r2, q.c2);
    if (!s || !q || q.r2 >= s.rows.length || q.c2 >= s.cols.length) { this.say(t('There is no place called “{name}”.', { name: text })); return false; }
    this.show(s.id); this.selectRange(q); return true;
  }

  private next(axis: 'r' | 'c', from: number, by: number): number {
    const edges = axis === 'r' ? this.s!.tops : this.s!.lefts, n = edges.length - 1;
    for (let i = from + by; i >= 0 && i < n; i += by) if (edges[i + 1]! > edges[i]!) return i;
    return from;
  }
  /** Where Ctrl and an arrow lead: the edge of the filled block, or the next filled cell. */
  private leap(p: Spot, dr: number, dc: number): Spot {
    const s = this.s!, full = (r: number, c: number) => this.book.has(s, r, c), step = (x: Spot): Spot => ({ r: dr ? this.next('r', x.r, dr) : x.r, c: dc ? this.next('c', x.c, dc) : x.c }), same = (a: Spot, b: Spot) => a.r === b.r && a.c === b.c;
    let now = p, then = step(p);
    if (same(now, then)) return p;
    const inBlock = full(p.r, p.c) && full(then.r, then.c), beyond = (x: Spot) => (dr > 0 ? x.r > s.used.r : dc > 0 ? x.c > s.used.c : false);
    if (!inBlock && beyond(then)) return { r: dr ? s.rows.length - 1 : p.r, c: dc ? s.cols.length - 1 : p.c };
    for (;;) { const filled = full(then.r, then.c); if (inBlock ? !filled : filled) return inBlock ? now : then; now = then; then = step(now); if (same(now, then)) return now; if (!inBlock && beyond(then)) return { r: dr ? s.rows.length - 1 : p.r, c: dc ? s.cols.length - 1 : p.c }; }
  }
  move(dr: number, dc: number, { extend = false, jump = false } = {}) {
    const s = this.s; if (!s) return;
    const step = (p: Spot): Spot => { if (jump) return this.leap(p, dr, dc); const m = this.book.mergeAt(s, p.r, p.c); return { r: dr ? this.next('r', m ? (dr > 0 ? m.r2 : m.r1) : p.r, dr) : p.r, c: dc ? this.next('c', m ? (dc > 0 ? m.c2 : m.c1) : p.c, dc) : p.c }; };
    if (extend) { const e = step(this.sel.e); this.extend(e.r, e.c); return; }
    let p = step(this.sel);
    // At the end of the sheet there is always one more row or column.
    if (!jump && this.editable && (dr > 0 ? p.r === this.sel.r : dc > 0 && p.c === this.sel.c)) { this.book.ensure(s, dr > 0 ? s.rows.length : 0, dc > 0 ? s.cols.length : 0); p = step(this.sel); }
    if (this.adding) { this.tabFrom = null; const m = this.book.mergeAt(s, p.r, p.c); this.put(this.at(m?.r1 ?? p.r, m?.c1 ?? p.c), true, true); } else this.select(p.r, p.c);
  }
  /** Enter and Tab: inside a selection they go round it; otherwise Enter returns to the column where Tab began. */
  advance(dr: number, dc: number) {
    const s = this.s; if (!s) return;
    const { q, sel } = this, m = this.book.mergeAt(s, sel.r, sel.c), one = q.r1 === q.r2 && q.c1 === q.c2 || (m && rangeName(m) === rangeName(q));
    if (one && !this.several) {
      // Tab in the last cell of a table begins a new row, unless the last one is still empty.
      const x = dc > 0 && this.editable && !s.protect ? this.book.tableAt(s, sel.r, sel.c) : undefined, last = x && dataOf(x);
      if (x && last && sel.r === last.r2 && sel.c === last.c2 && Array.from({ length: last.c2 - last.c1 + 1 }, (_, i) => s.raw.get(s.key(sel.r, last.c1 + i))).some((v) => v !== undefined && typeof v !== 'object')) { if (this.run(() => addRow(this.book, x))) { this.select(sel.r + 1, last.c1); this.tabFrom = null; return; } }
      const home = this.tabFrom, was = sel.c;
      if (dr && home !== null) { this.select(this.next('r', sel.r, dr), home); return; }
      this.move(dr, dc);
      if (dc) this.tabFrom = home ?? was;
      return;
    }
    // From the end of one area to the beginning of the next.
    const by = dr || dc, end = by > 0 ? (m?.r2 ?? sel.r) === q.r2 && (m?.c2 ?? sel.c) === q.c2 : sel.r === q.r1 && sel.c === q.c1;
    if (this.several && end) { const all = [...this.more, sel], to = by > 0 ? all[0]! : all.at(-2)!, g = this.grown(to.a, to.e), z = by > 0 ? { r: g.r1, c: g.c1 } : { r: g.r2, c: g.c2 }, x = this.book.mergeAt(s, z.r, z.c); this.more = by > 0 ? all.slice(1) : [all.at(-1)!, ...all.slice(0, -2)]; this.sel = { ...to, r: x?.r1 ?? z.r, c: x?.c1 ?? z.c }; this.reveal++; this.tell(); return; }
    let { r, c } = sel;
    const seen = (i: number, j: number) => s.tops[i + 1]! > s.tops[i]! && s.lefts[j + 1]! > s.lefts[j]! && !((x) => x && (x.r1 !== i || x.c1 !== j))(this.book.mergeAt(s, i, j));
    for (let n = Math.min(MANY, (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1)); n > 0; n--) {
      if (dc) { c += dc; if (c > q.c2) { c = q.c1; r++; } else if (c < q.c1) { c = q.c2; r--; } if (r > q.r2) r = q.r1; else if (r < q.r1) r = q.r2; } else { r += dr; if (r > q.r2) { r = q.r1; c++; } else if (r < q.r1) { r = q.r2; c--; } if (c > q.c2) c = q.c1; else if (c < q.c1) c = q.c2; }
      if (seen(r, c)) break;
    }
    this.sel = { ...sel, r, c }; this.reveal++; this.tell();
  }

  /** Shapes, lines and pictures that are chosen together with `chart`. */
  private also: string[] = [];
  /** Every click chooses one more, as with Shift. */
  private more1 = false;
  get choosing() { return this.more1 && this.chart !== null; }
  choose(on: boolean) { this.more1 = on; this.tell(); }
  pickChart(id: string | null) { this.chart = id; this.also = []; this.more1 = false; this.tell(); }
  /** The shapes, lines and pictures that are chosen. */
  get things(): Thing[] { const s = this.s; if (!this.chart || !s) return []; const ids = [this.chart, ...this.also]; return this.book.thingsOf(s).filter((x) => ids.includes(x.id)); }
  holds(id: string) { return this.chart !== null && (this.chart === id || this.also.includes(id)); }
  private mates(x: Thing): Thing[] { return x.group ? this.book.thingsOf(this.s!).filter((y) => y.group === x.group) : [x]; }
  /** One part for each group and each single thing that is chosen. */
  get units(): Thing[][] { const out = new Map<string, Thing[]>(); for (const x of this.things) { const k = x.group && this.mates(x).every((y) => this.holds(y.id)) ? x.group : x.id; out.set(k, [...(out.get(k) ?? []), x]); } return [...out.values()]; }
  get isGroup() { const u = this.units; return u.length === 1 && u[0]!.length > 1; }
  pickThings(ids: string[]) { this.chart = ids.at(-1) ?? null; this.also = ids.slice(0, -1); if (!ids.length) this.more1 = false; this.tell(); }
  /** A click chooses the whole group, and another one the thing in it. With Shift or Ctrl it comes along or goes. */
  pressThing(id: string, add = false) {
    const all = this.s ? this.book.thingsOf(this.s) : [], x = all.find((y) => y.id === id), now = this.things; if (!x) { this.pickChart(id); return; } const mates = this.mates(x).map((y) => y.id), ids = now.map((y) => y.id);
    if (add) this.pickThings(ids.includes(id) ? ids.filter((y) => !mates.includes(y)) : [...ids, ...mates.filter((y) => !ids.includes(y))]);
    else if (x.group && now.some((y) => y.group === x.group) && (this.isGroup || now.length === 1)) this.pickChart(id); else this.pickThings(mates);
  }
  join() { const s = this.s; if (s && this.units.length > 1) this.run(() => this.book.joinThings(s, this.things.map((x) => x.id))); this.more1 = false; this.tell(); }
  free() { const s = this.s; if (s && this.things.some((x) => x.group)) this.run(() => this.book.freeThings(s, this.things.map((x) => x.id))); this.tell(); }

  // ---- Typing -------------------------------------------------------------------------------------------------------------------

  begin(text?: string, where: 'cell' | 'bar' = 'cell') {
    const s = this.s; if (!s || !this.editable || this.typing) return;
    if (this.book.locked(s, this.sel.r, this.sel.c)) { this.run(() => this.book.allow(s)); return; }
    const { r, c } = this.sel, value = text ?? this.book.inputSaid(s, r, c);
    this.typing = { sheet: s.id, r, c, text: value, caret: value.length, quick: text !== undefined, where, error: null, pick: null, ...(text === undefined && this.runsOf(s, r, c, value) ? { runs: this.runsOf(s, r, c, value) } : {}) };
    this.caret++; this.reveal++; this.tell();
  }
  write(text: string, caret = text.length, where = this.typing?.where ?? 'cell') { if (!this.typing) return; this.typing = { ...this.typing, runs: movedRuns({ ...this.under, runs: this.typing.runs }, this.typing.text, text), text, caret, end: undefined, where, error: null, pick: null }; this.tell(); }
  /** The look of the cell somebody types in, without that of its parts. */
  private get under(): Style { const y = this.typing, s = y && this.book.sheet(y.sheet); if (!y || !s) return {}; const { runs: _r, ...st } = this.book.style(s, y.r, y.c); return st; }
  private runsOf(s: SheetView, r: number, c: number, text: string): Runs | undefined { const st = this.book.style(s, r, c); return st.runs && this.book.typed(s, r, c) === text ? movedRuns(st, text, text) : undefined; }
  /** Puts words at the cursor, in the place of what is chosen or of the letters before it. */
  spoken(text: string, instead = 0) { const y = this.typing; if (!y) return; const from = y.caret - instead; this.write(y.text.slice(0, from) + text + y.text.slice(y.end ?? y.caret), from + text.length); this.caret++; this.tell(); }
  /** The letters chosen while typing words, whose look can be changed by itself. */
  get letters(): { from: number; to: number; look: Style & { up?: 1 | -1 } } | null { const x = this.form; if (x) return { from: 0, to: 0, look: this.formLook(x) }; const y = this.typing; return y && y.end !== undefined && y.end > y.caret && !y.text.startsWith('=') && y.end - y.caret <= y.text.length ? { from: y.caret, to: y.end, look: lookAt({ ...this.under, runs: y.runs }, y.text, y.caret, y.end) } : null; }
  /** What is being typed, cut into the parts that look different. */
  get typedParts() { const y = this.typing; return y?.runs ? partsOfText({ runs: y.runs }, y.text) : null; }
  /** The chosen shape, unless it is a line. What the toolbar does is for its words then. */
  get form(): Shape | null { const x = this.chart && this.s ? this.book.shapesOf(this.s).find((y) => y.id === this.chart) : null; return x && !x.way ? x : null; }
  private ownLook(x: Shape): Style { return { b: x.b, i: x.i, color: x.color ?? WORDS.color, size: x.size ?? WORDS.size, font: x.font ?? WORDS.font }; }
  private get openWords() { const e = this.shapeWords; return e && !e.isDestroyed ? e : null; }
  /** How the line with the cursor is, or the first line with words of the chosen shape. */
  get formPara(): TextPara | null {
    const x = this.form, e = this.openWords; if (!x || (x.cell && !e)) return null; if (e) { const { list, level, align } = e.getAttributes('paragraph'); return { list: list ?? undefined, level: level ?? undefined, align: align ?? undefined } as TextPara; }
    return new Map(x.paras).get(Math.max(0, x.text.split('\n').findIndex(Boolean))) ?? {};
  }
  /** Lists and steps in are for the lines the cursor is in, or for all lines of the chosen shape. */
  para(part: { [K in keyof TextPara]?: TextPara[K] | undefined }) {
    const x = this.form, e = this.openWords; if (!x) return; if (e) { e.chain().focus().updateAttributes('paragraph', Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v ?? null]))).run(); this.tell(); return; }
    this.run(() => this.book.updateShape(x.id, { paras: allParas(x.paras, x.text, (p) => ({ ...p, ...part }) as TextPara) })); this.tell();
  }
  private formLook(x: Shape): Style & { up?: 1 | -1 } {
    const own = this.ownLook(x), rest: Style & { up?: 1 | -1 } = { h: (this.formPara?.align as Style['h']) ?? x.align ?? 'left', v: x.v === 'middle' ? 'middle' : x.v === 'bottom' ? 'bottom' : 'top', fill: x.fill }, e = this.shapeWords;
    if (e && !e.isDestroyed) { const a = e.getAttributes('look'), has = (k: string) => (e.isActive(k) ? 1 : undefined); return { ...rest, ...(e.isActive('raised') ? { up: e.getAttributes('raised').up } : {}), b: has('bold'), i: has('italic'), u: has('underline'), s: has('strike'), color: a.color ?? own.color, size: a.size ?? own.size, font: a.font ?? own.font }; }
    const { runs: _r, ...look } = lookAt({ ...own, runs: x.runs }, x.text, 0, x.text.length); return { ...look, ...rest };
  }
  /** What the toolbar says for a cell, said to a shape. While its words are written, looks are for the chosen ones, or for what comes next. */
  private formatForm(x: Shape, part: Record<string, unknown>) {
    const e = this.shapeWords, { b, i, u, s, up, color, size, font, h, v, fill, ...other } = part as Style & { up?: 1 | -1 } & Record<string, unknown>, set: Partial<Omit<Shape, 'id'>> = {}; if (Object.keys(other).length) this.say(t('This is for cells. Click a cell first.'));
    if (e && !e.isDestroyed) { const c = e.chain().focus(); if ('up' in part) { if (up) c.setMark('raised', { up }); else c.unsetMark('raised'); } for (const [k, name] of [['b', 'bold'], ['i', 'italic'], ['u', 'underline'], ['s', 'strike']] as const) if (k in part) { if (part[k]) c.setMark(name); else c.unsetMark(name); } if ('color' in part || 'size' in part || 'font' in part) c.setMark('look', Object.fromEntries(['color', 'size', 'font'].filter((k) => k in part).map((k) => [k, part[k] ?? null]))); c.run(); }
    else { if ('b' in part) set.b = b ? 1 : undefined; if ('i' in part) set.i = i ? 1 : undefined; if ('color' in part) set.color = color; if ('size' in part) set.size = size; if ('font' in part) set.font = font; if ('u' in part || 's' in part || 'up' in part) set.runs = x.cell ? undefined : lookRuns({ ...this.ownLook(x), runs: x.runs }, x.text, 0, x.text.length, { ...('u' in part ? { u: u ? 1 : 0 } : {}), ...('s' in part ? { s: s ? 1 : 0 } : {}), ...('up' in part ? { up } : {}) }); }
    if ('h' in part && this.openWords) this.para({ align: h === 'center' || h === 'right' ? h : x.align ? 'left' : undefined }); else if ('h' in part) set.align = h === 'center' || h === 'right' ? h : undefined; if ('v' in part) set.v = v === 'middle' || v === 'bottom' ? v : undefined; if ('fill' in part) set.fill = fill; if (Object.keys(set).length) this.run(() => this.book.updateShape(x.id, set)); this.tell();
  }
  private formatLetters(part: Record<string, unknown>): boolean {
    const x = this.form, many = this.things.length > 1 ? this.things.filter((o): o is Shape => 'shape' in o && !o.way) : []; if (many.length) { for (const o of many) this.formatForm(o, part); return true; } if (x) { this.formatForm(x, part); return true; }
    const l = this.letters, y = this.typing; if (!l || !y || !Object.keys(part).every((k) => (PART_KEYS as readonly string[]).includes(k))) return false;
    this.typing = { ...y, quick: false, runs: lookRuns({ ...this.under, runs: y.runs }, y.text, l.from, l.to, part) }; this.caret++; this.tell(); return true;
  }
  /** Above or below the line. That is only for letters, not for whole cells. */
  raise(up: 1 | -1) { if (!this.formatLetters({ up: this.letters?.look.up === up ? undefined : up })) this.say(t('Open the cell with a double click, choose the letters, and try again.')); }
  moveCaret(caret: number, end = caret) { const y = this.typing; if (y && (caret !== y.caret || end !== (y.end ?? y.caret))) { this.typing = { ...y, caret, end: end > caret ? end : undefined, pick: y.pick && caret === y.pick.to ? y.pick : null }; this.tell(); } }
  settle() { if (this.typing?.quick) { this.typing = { ...this.typing, quick: false }; this.tell(); } }
  cancel() { const y = this.typing; if (!y) return; this.typing = null; if (this.sheetId !== y.sheet) this.show(y.sheet); this.tell(); }
  /** Stores what was typed. When it cannot be read, the text box stays open and says why. */
  finish(dr = 0, dc = 0, { fill = false } = {}): boolean {
    const y = this.typing; if (!y) return true;
    const s = this.book.sheet(y.sheet)!, before = this.book.inputSaid(s, y.r, y.c), text = this.book.asKept(s, y.r, y.c, y.text);
    try {
      const { q } = this;
      if (fill && this.sheetId === y.sheet && inside(q, y.r, y.c)) this.typeAll(s, apart(this.qs), y, text);
      else if (y.text === before && JSON.stringify(y.runs) !== JSON.stringify(this.runsOf(s, y.r, y.c, y.text))) this.book.type(s, y.r, y.c, text, { runs: y.runs, text: y.text });
      else if (y.text !== before) {
        const list = text && !text.startsWith('=') ? this.book.listAt(s, y.r, y.c) : null, match = list?.find((x) => x.toLowerCase() === text.trim().toLowerCase()), rule = this.book.entryAt(s, y.r, y.c);
        const no = list && match === undefined ? { message: rule?.message ? rule.message : t('Choose one of: {list}', { list: list.slice(0, 12).join(', ') + (list.length > 12 ? ', …' : '') }), soft: !!rule?.soft } : this.book.refuses(s, y.r, y.c, text);
        if (no && !(no.soft && y.sure === y.text)) { this.typing = { ...y, quick: false, error: no.soft ? `${t(no.message)} ${t('Press Enter again to keep it.')}` : t(no.message), pick: null, ...(no.soft ? { sure: y.text } : {}) }; this.caret++; this.tell(); return false; }
        this.book.type(s, y.r, y.c, match ?? text, { runs: y.runs, text: y.text });
      }
    } catch (e) {
      if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e;
      this.typing = { ...y, quick: false, error: t(e.message), pick: null }; this.caret++; this.tell(); return false;
    }
    this.typing = null;
    if (this.sheetId !== y.sheet) this.show(y.sheet);
    if (!fill && (dr || dc)) this.advance(dr, dc); else this.tell();
    return true;
  }
  /** Ctrl+Enter: the same entry in every chosen cell. */
  private typeAll(s: SheetView, qs: Rect[], y: Spot, text: string) {
    if (qs.reduce((n, q) => n + (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1), 0) > MANY) throw new SheetError('Choose fewer cells: at most 200 000 can be filled at once.');
    for (const q of qs) this.book.allow(s, q);
    this.book.change(() => {
      const what = this.book.plainRaw(s, this.book.read(s, y.r, y.c, text).raw);
      this.book.type(s, y.r, y.c, text);
      const style = this.book.style(s, y.r, y.c), edits: Edit[] = [];
      for (const q of qs) for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) if (r !== y.r || c !== y.c) edits.push({ r, c, raw: this.book.moved(s, what, r - y.r, c - y.c), ...(style.nf ? { style: { ...this.book.style(s, r, c), nf: style.nf } } : {}) });
      this.book.edit(s, edits);
    });
  }
  /** True while a click on a cell should put its address in the formula instead of leaving it. */
  get canPoint(): boolean { const y = this.typing; return !!y && y.text.startsWith('=') && (!!y.pick || /[=(,;\\+\-*/^&<>:]\s*$/.test(y.text.slice(0, y.caret))); }
  point(p: Spot, extend = false) {
    const y = this.typing, s = this.s; if (!y || !s) return;
    const a = extend && y.pick?.sheet === s.id ? y.pick.a : p, q = this.grown(a, p), m = a === p ? this.book.mergeAt(s, p.r, p.c) : undefined;
    this.putPlace(m ? address(m.r1, m.c1) : rangeName(q), a, p);
  }
  pointLines(axis: 'rows' | 'cols', from: number, to: number) { const [a, b] = [Math.min(from, to), Math.max(from, to)]; this.putPlace(axis === 'rows' ? `${a + 1}:${b + 1}` : `${colName(a)}:${colName(b)}`, axis === 'rows' ? { r: a, c: 0 } : { r: 0, c: a }, axis === 'rows' ? { r: b, c: 0 } : { r: 0, c: b }); }
  private putPlace(name: string, a: Spot, e: Spot) {
    const y = this.typing!, s = this.s!, from = y.pick?.from ?? y.caret, to = y.pick?.to ?? y.caret, text = `${s.id === y.sheet ? '' : `${quoteSheet(s.name)}!`}${name}`;
    this.typing = { ...y, text: y.text.slice(0, from) + text + y.text.slice(to), caret: from + text.length, error: null, pick: { from, to: from + text.length, sheet: s.id, a, e } };
    this.caret++; this.tell();
  }
  /** An arrow key while a formula waits for an address. */
  pointBy(dr: number, dc: number, extend: boolean) {
    const y = this.typing!, from = y.pick?.sheet === this.sheetId ? y.pick.e : { r: y.r, c: y.c };
    this.point({ r: dr ? this.next('r', from.r, dr) : from.r, c: dc ? this.next('c', from.c, dc) : from.c }, extend); this.reveal++; this.tell();
  }
  /** F4: A1, $A$1, A$1, $A1. */
  lock() {
    const y = this.typing; if (!y?.text.startsWith('=')) return;
    const p = placesIn(y.text.slice(1)).find((x) => y.caret - 1 >= x.from && y.caret - 1 <= x.to); if (!p) return;
    const old = y.text.slice(p.from + 1, p.to + 1), cut = old.lastIndexOf('!') + 1, form = /^(\$?)[A-Za-z]+(\$?)\d/.exec(old.slice(cut)), n = !form ? 0 : form[1] && form[2] ? 2 : form[2] ? 3 : form[1] ? 0 : 1;
    const next = old.slice(0, cut) + old.slice(cut).replace(/(\$?)([A-Za-z]{1,3})(\$?)(\d+)/g, (_m, _a, col: string, _b, row: string) => `${n === 1 || n === 3 ? '$' : ''}${col}${n === 1 || n === 2 ? '$' : ''}${row}`);
    this.typing = { ...y, text: y.text.slice(0, p.from + 1) + next + y.text.slice(p.to + 1), caret: p.from + 1 + next.length, pick: null }; this.caret++; this.tell();
  }

  // ---- Changing the chosen cells ---------------------------------------------------------------------------------------------------

  format(part: Partial<Record<keyof Style, Style[keyof Style] | undefined>>) { if (this.formatLetters(part)) return; this.each((q) => this.book.format(this.s!, q, part)); }
  /** The same in every chosen area, or in none when one of them is locked. */
  each(work: (q: Rect) => void): boolean { const s = this.s!, { qs } = this; return this.run(() => { if (qs.length > 1) for (const q of qs) this.book.allow(s, q); this.book.change(() => { for (const q of qs) work(q); }); }); }
  eachLine(axis: 'rows' | 'cols', work: (from: number, to: number) => void): boolean { const list = this.lines(axis).reverse(); return this.run(() => this.book.change(() => { for (const [a, b] of list) work(a, b); })); }
  clear(what: 'content' | 'look' | 'all' = 'content') {
    const s = this.s!;
    this.each((q) => {
      if (what !== 'look') this.book.clear(s, q);
      if (what !== 'content') this.book.format(s, q, { b: undefined, i: undefined, u: undefined, s: undefined, font: undefined, size: undefined, color: undefined, fill: undefined, h: undefined, v: undefined, wrap: undefined, indent: undefined, nf: undefined, bt: undefined, br: undefined, bb: undefined, bl: undefined, runs: undefined });
    });
  }
  /** Alt+= : adds up the numbers above, or to the left, or the chosen block. */
  total(name = 'SUM') {
    if (!this.alone()) return;
    const s = this.s!, { q, sel } = this, number = (r: number, c: number) => r >= 0 && c >= 0 && typeof this.book.value(s, r, c) === 'number';
    if (q.r1 !== q.r2 || q.c1 !== q.c2) {
      const u = this.book.trim(s, q), wide = u.r1 === u.r2;
      this.run(() => this.book.change(() => {
        if (wide) this.book.type(s, u.r1, u.c2 + 1, `=${name}(${rangeName(u)})`);
        else for (let c = u.c1; c <= u.c2; c++) { const free = !this.book.has(s, u.r2, c), last = free ? u.r2 - 1 : u.r2; if (last >= u.r1) this.book.type(s, last + 1, c, `=${name}(${rangeName(rect(u.r1, c, last, c))})`); }
      }));
      return;
    }
    let from: Rect | null = null;
    if (number(sel.r - 1, sel.c)) { let r = sel.r - 1; while (number(r - 1, sel.c)) r--; from = rect(r, sel.c, sel.r - 1, sel.c); } else if (number(sel.r, sel.c - 1)) { let c = sel.c - 1; while (number(sel.r, c - 1)) c--; from = rect(sel.r, c, sel.r, sel.c - 1); }
    this.begin(`=${name}(${from ? rangeName(from) : ''})`);
    if (this.typing) { this.typing = { ...this.typing, caret: this.typing.text.length - 1, pick: from ? { from: name.length + 2, to: this.typing.text.length - 1, sheet: s.id, a: { r: from.r1, c: from.c1 }, e: { r: from.r2, c: from.c2 } } : null }; this.caret++; this.tell(); }
  }
  /** Ctrl+D and Ctrl+R: the first row or column of the selection repeats over the rest; with one cell, the neighbour does. */
  fill(axis: 'down' | 'right') {
    if (!this.alone()) return;
    const s = this.s!, { q } = this, down = axis === 'down', one = down ? q.r1 === q.r2 : q.c1 === q.c2;
    if (one && (down ? q.r1 : q.c1) === 0) return;
    const src = down ? { ...q, r1: q.r1 - (one ? 1 : 0), r2: q.r1 - (one ? 1 : 0) } : { ...q, c1: q.c1 - (one ? 1 : 0), c2: q.c1 - (one ? 1 : 0) };
    this.run(() => { const e: Edit[] = [], end = down ? { ...q, r2: Math.min(q.r2, Math.max(s.used.r, q.r1)) } : q; for (let r = down && !one ? q.r1 + 1 : q.r1; r <= end.r2; r++) for (let c = !down && !one ? q.c1 + 1 : q.c1; c <= end.c2; c++) { const from = down ? { r: src.r1, c } : { r, c: src.c1 }; e.push({ r, c, raw: this.book.moved(s, this.book.typed(s, from.r, from.c), r - from.r, c - from.c), style: this.book.style(s, from.r, from.c) }); } this.book.edit(s, e); });
  }
  fillTo(to: Rect) { const { q } = this; if (this.run(() => this.book.fill(this.s!, q, to))) this.selectRange(to); }
  insert(axis: 'rows' | 'cols', after = false) {
    const { q } = this, [from, to] = axis === 'rows' ? [q.r1, q.r2] : [q.c1, q.c2], n = to - from + 1, at = after ? to + 1 : from, s = this.s!;
    if (this.several) { this.eachLine(axis, (a, b) => this.book.insert(s, axis, after ? b + 1 : a, b - a + 1)); return; }
    if (!this.run(() => this.book.insert(s, axis, at, n))) return;
    if (axis === 'rows') this.selectRange({ ...q, r1: at, r2: at + n - 1, ...(this.wholeRows ? {} : { c1: q.c1, c2: q.c2 }) }); else this.selectRange({ ...q, c1: at, c2: at + n - 1 });
  }
  remove(axis: 'rows' | 'cols') { const { q } = this; if (this.eachLine(axis, (a, b) => this.book.remove(this.s!, axis, a, b))) { const s = this.s!; this.select(Math.min(q.r1, s.rows.length - 1), Math.min(q.c1, s.cols.length - 1)); } }
  /** The table around the chosen cell, or the chosen part of one, and whether its first row is a heading. */
  table(): { q: Rect; header: boolean } {
    const s = this.s!, { sel } = this; let { q } = this;
    const own = this.book.tableAt(s, sel.r, sel.c); if (own) return { q: { ...own.q, r2: dataOf(own).r2 }, header: true };
    if (s.filter && inside(s.filter.q, sel.r, sel.c)) q = s.filter.q; else if (q.r1 === q.r2) q = this.book.region(s, sel.r, sel.c); else q = this.book.trim(s, q);
    // The first row stays on top when it is text above numbers or dates, or looks different from the row below.
    const header = q.r2 > q.r1 && (s.filter?.q.r1 === q.r1 || Array.from({ length: q.c2 - q.c1 + 1 }, (_, i) => q.c1 + i).some((c) => (typeof this.book.value(s, q.r1, c) === 'string' && typeof this.book.value(s, q.r1 + 1, c) === 'number') || (!!this.book.style(s, q.r1, c).b && !this.book.style(s, q.r1 + 1, c).b)));
    return { q, header };
  }
  sort(down: boolean) {
    const s = this.s!, { sel } = this, { q, header } = this.table();
    if (this.run(() => this.book.sort(s, q, [{ c: sel.c, down }], header))) this.say(header ? t('Sorted. The first row stayed on top as a heading.') : t('Sorted.'));
  }
  toggleFilter() { if (!this.s!.filter && !this.alone()) return; const s = this.s!, { q, sel } = this; this.run(() => { if (s.filter) this.book.setFilter(s, null); else { const own = this.book.tableAt(s, sel.r, sel.c), a = own ? { ...own.q, r2: dataOf(own).r2 } : q.r1 === q.r2 ? this.book.region(s, sel.r, sel.c) : this.book.trim(s, q); if (a.r1 === a.r2) throw new SheetError('Choose a table with a heading row first.'); this.book.setFilter(s, a); } }); }
  /** Alt+Shift+arrows and the menus: the chosen rows or columns become a group, or leave one. */
  group(by: 1 | -1, axis: 'rows' | 'cols' = this.wholeCols ? 'cols' : 'rows') { const s = this.s!; this.eachLine(axis, (a, b) => this.book.group(s, axis, a, b, by)); }
  private get ownFolds() { return !this.editable || !!this.s?.protect; }
  fold(axis: 'rows' | 'cols', g: Group) { this.book.fold(this.s!, axis, [g], !g.shut, this.ownFolds); }
  foldTo(axis: 'rows' | 'cols', level: number) { this.book.foldTo(this.s!, axis, level, this.ownFolds); }
  freeze() { const s = this.s!, { r, c } = this.sel, on = s.frozen.rows > 0 || s.frozen.cols > 0; if (!on && !r && !c) { this.say(t('Choose the first cell that should move. Everything above and left of it will stay.')); return; } if (!on && (r > 50 || c > 20)) { this.say(t('At most 50 rows and 20 columns can stay in view.')); return; } this.run(() => this.book.freeze(s, on ? 0 : r, on ? 0 : c)); }
  /** Follows a link: to a place in this spreadsheet, or to a page in a new tab. */
  openLink(link: string) { if (link.startsWith('#')) this.goTo(link.slice(1), false); else open(link, '_blank', 'noopener,noreferrer'); }
  tidy(how: Tidy) { this.run(() => { const n = this.book.change(() => apart(this.qs).reduce((sum, q) => sum + tidyText(this.book, this.s!, q, how), 0)); this.say(n === 1 ? t('1 cell was changed.') : t('{n} cells were changed.', { n })); }); }
  /** Scrolls back to the chosen cell. */
  back() { this.reveal++; this.tell(); }
  showFormulas(on = !this.formulas) { this.formulas = on; this.say(on ? t('Cells show their formulas now. The places a chosen formula uses are marked.') : t('Cells show their results again.')); this.tell(); }
  /** Writes what stands above: the formula as it is, or its result. */
  fromAbove(result: boolean) { const s = this.s!, { r, c } = this.sel; if (!r) return; const v = this.book.value(s, r - 1, c); this.begin(result ? (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? inputOut(valueText(v), typeof v === 'number') : '') : this.book.inputSaid(s, r - 1, c)); this.settle(); }
  hide(axis: 'rows' | 'cols') { const s = this.s!; this.eachLine(axis, (a, b) => this.book.hide(s, axis, a, b, true)); }
  undo() { if (this.editable) { this.book.undo.undo(); this.reveal++; this.tell(); } }
  redo() { if (this.editable) { this.book.undo.redo(); this.reveal++; this.tell(); } }

  // ---- Copy and paste ------------------------------------------------------------------------------------------------------------------

  /** Returns what to put on the clipboard: plain text for any program, and a table that keeps looks and formulas for Baobab. */
  copy(cut = false): { text: string; html: string } | null {
    const s = this.s; if (!s) return null; if (this.several) return this.copySeveral(s, cut);
    const q = this.book.trim(s, this.q); if ((q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1) > MANY) { this.say(t('Choose fewer cells: at most 200 000 can be copied at once.')); return null; }
    return this.pack(s, q, [q], cut);
  }
  /** Areas side by side, or one above the other, become one block. Formulas become their results, because their places would no longer be right. */
  private copySeveral(s: SheetView, cut: boolean) {
    if (cut) { this.alone(); return null; }
    const qs = this.qs, same = (k: 'r' | 'c') => qs.every((q) => q[`${k}1`] === qs[0]![`${k}1`] && q[`${k}2`] === qs[0]![`${k}2`]), rows = same('r'), list = qs.sort((a, b) => a.r1 - b.r1 || a.c1 - b.c1), clash = list.some((q, i) => i && (rows ? q.c1 <= list[i - 1]!.c2 : q.r1 <= list[i - 1]!.r2));
    if ((!rows && !same('c')) || clash) { this.say(t('Areas can be copied together when they have the same rows or the same columns.')); return null; }
    const u = { r1: Math.min(...qs.map((q) => q.r1)), r2: Math.max(...qs.map((q) => q.r2)), c1: Math.min(...qs.map((q) => q.c1)), c2: Math.max(...qs.map((q) => q.c2)) }, end = this.book.trim(s, u), used = list.map((q) => ({ ...q, r2: Math.min(q.r2, Math.max(q.r1, end.r2)), c2: Math.min(q.c2, Math.max(q.c1, end.c2)) }));
    if (used.reduce((n, q) => n + (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1), 0) > MANY) { this.say(t('Choose fewer cells: at most 200 000 can be copied at once.')); return null; }
    return this.pack(s, u, used, false);
  }
  private pack(s: SheetView, q: Rect, parts: Rect[], cut: boolean): { text: string; html: string } {
    const lines = [...new Set(parts.flatMap((p) => Array.from({ length: p.r2 - p.r1 + 1 }, (_, i) => p.r1 + i)))], across = [...new Set(parts.flatMap((p) => Array.from({ length: p.c2 - p.c1 + 1 }, (_, i) => p.c1 + i)))], flat = parts.length > 1;
    const cells: Copied[][] = [], text: string[][] = [], esc = (x: string) => x.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`); let html = '';
    for (const r of lines) {
      if (s.tops[r + 1] === s.tops[r]) continue;
      const line: Copied[] = [], words: string[] = []; html += '<tr>';
      for (const c of across) {
        const from = this.book.filledFrom(s, r, c), what = flat || (from && !inside(q, from.r, from.c)) ? cleanScalar(this.book.value(s, r, c)) ?? null : this.book.typed(s, r, c), st = this.book.style(s, r, c), v = this.book.value(s, r, c), shown = this.book.said(s, r, c).text;
        line.push(what === null && !Object.keys(st).length ? null : { ...(what !== null && typeof what === 'object' ? { f: what.f, ...(cleanScalar(v) !== undefined ? { c: v as Scalar } : {}) } : what !== null ? { v: what } : {}), ...(Object.keys(st).length ? { s: st } : {}) }); words.push(shown);
        html += `<td style="${st.b ? 'font-weight:bold;' : ''}${st.i ? 'font-style:italic;' : ''}${st.color ? `color:${st.color};` : ''}${st.fill ? `background:${st.fill};` : ''}${st.h ? `text-align:${st.h};` : ''}">${partsOfText(st, shown)?.map(({ text: x, look: l }) => `<span style="${l.b !== undefined ? `font-weight:${l.b ? 'bold' : 'normal'};` : ''}${l.i !== undefined ? `font-style:${l.i ? 'italic' : 'normal'};` : ''}${l.u || l.s ? `text-decoration:${l.u ? 'underline ' : ''}${l.s ? 'line-through' : ''};` : ''}${l.color ? `color:${l.color};` : ''}${l.size ? `font-size:${l.size}pt;` : ''}${l.up ? `vertical-align:${l.up > 0 ? 'super' : 'sub'};` : ''}">${esc(x)}</span>`).join('') ?? esc(shown)}</td>`;
      }
      html += '</tr>'; cells.push(line); text.push(words);
    }
    const stamp = crypto.randomUUID(), pack = cells.length * across.length <= 20_000 ? JSON.stringify({ stamp, q, cells }) : JSON.stringify({ stamp });
    const clip: Clip = { sheet: s.id, q, cut: cut && this.editable, cells, text: writeTsv(text), html: `<table data-baobab="${esc(pack)}">${html}</table>`, stamp, rows: flat ? [] : s.rows, cols: s.cols };
    this.clip = clip; this.tell();
    return { text: clip.text, html: clip.html };
  }
  /** `html` is what the clipboard holds as a table, when it does. */
  paste(text: string, html = '', only: 'all' | 'values' | 'look' = 'all') {
    if (!this.editable || !this.s || !this.alone()) return;
    const pack = readPack(html), own = this.clip && (pack ? pack.stamp === this.clip.stamp : text.replace(/\r\n/g, '\n') === this.clip.text) ? this.clip : null;
    this.run(() => {
      if (own?.cut && only === 'all') { const from = this.book.sheet(own.sheet); if (from) { const { r, c } = { r: this.q.r1, c: this.q.c1 }; this.book.move(from, own.q, this.s!, r, c); this.clip = null; this.selectRange(rect(r, c, r + own.q.r2 - own.q.r1, c + own.q.c2 - own.q.c1)); return; } }
      const cells = own?.cells ?? pack?.cells, at = own?.q ?? pack?.q;
      if (cells && at) this.putCells(cells, { r: at.r1, c: at.c1 }, only); else if (text) this.putText(text, only);
    });
  }
  private target(rows: number, cols: number): Rect {
    const { q } = this, s = this.s!, h = q.r2 - q.r1 + 1, w = q.c2 - q.c1 + 1, u = this.wholeCols || this.wholeRows;
    // A larger selection is filled with copies when they fit in it a whole number of times.
    const to = !u && h % rows === 0 && w % cols === 0 ? q : rect(q.r1, q.c1, q.r1 + rows - 1, q.c1 + cols - 1);
    this.book.ensure(s, to.r2, to.c2);
    if (to.r2 >= s.rows.length || to.c2 >= s.cols.length) throw new SheetError('There is not enough room on the sheet.');
    if (s.merges.some((m) => (m.r1 < to.r1 || m.r2 > to.r2 || m.c1 < to.c1 || m.c2 > to.c2) && m.r1 <= to.r2 && m.r2 >= to.r1 && m.c1 <= to.c2 && m.c2 >= to.c1)) throw new SheetError('Separate the merged cells here before pasting.');
    if ((to.r2 - to.r1 + 1) * (to.c2 - to.c1 + 1) > MANY) throw new SheetError('Choose fewer cells: at most 200 000 can be filled at once.');
    return to;
  }
  private putCells(cells: Copied[][], from: Spot, only: 'all' | 'values' | 'look') {
    const s = this.s!, rows = cells.length, cols = Math.max(1, ...cells.map((x) => x.length)); if (!rows) return;
    const to = this.target(rows, cols), edits: Edit[] = [];
    this.book.change(() => {
      for (let r = to.r1; r <= to.r2; r++) for (let c = to.c1; c <= to.c2; c++) {
        const i = (r - to.r1) % rows, j = (c - to.c1) % cols, x = cells[i]![j] ?? null, e: Edit = { r, c };
        if (only !== 'look') { try { e.raw = !x ? null : x.f !== undefined && only === 'all' ? this.book.moved(s, { f: x.f }, r - from.r - i, c - from.c - j) : (x.f !== undefined ? x.c : x.v) ?? null; } catch (error) { if (!(error instanceof FormulaSyntax)) throw error; e.raw = x?.c ?? null; } }
        if (only !== 'values') e.style = x?.s ?? null;
        edits.push(e);
      }
      this.book.edit(s, edits, true);
    });
    this.selectRange(to);
  }
  private putText(text: string, only: 'all' | 'values' | 'look') {
    if (only === 'look') return;
    const s = this.s!, lines = readCsv(text, '\t'), rows = lines.length, cols = Math.max(1, ...lines.map((x) => x.length)); if (!rows) return;
    const to = this.target(rows, cols), edits: Edit[] = [];
    this.book.change(() => {
      for (let r = to.r1; r <= to.r2; r++) for (let c = to.c1; c <= to.c2; c++) {
        const x = lines[(r - to.r1) % rows]![(c - to.c1) % cols] ?? '';
        let raw, nf: string | undefined; try { ({ raw, nf } = this.book.read(s, r, c, this.book.asKept(s, r, c, x))); } catch (e) { if (!(e instanceof FormulaSyntax)) throw e; raw = x; }
        edits.push({ r, c, raw, ...(nf ? { style: { ...this.book.style(s, r, c), nf } } : {}) });
      }
      this.book.edit(s, edits, true);
    });
    this.selectRange(to);
  }

  // ---- Finding --------------------------------------------------------------------------------------------------------------------------

  search(words: string): Found[] {
    const w = words.toLowerCase(), out: Found[] = []; if (!w) return out;
    for (const s of this.book.shown) {
      const here: Found[] = [];
      for (const key of s.raw.keys()) { const p = s.place(key); if (p && (this.book.said(s, p.r, p.c).text.toLowerCase().includes(w) || this.book.inputSaid(s, p.r, p.c).toLowerCase().includes(w))) here.push({ ...p, sheet: s.id }); if (here.length > 10_000) break; }
      out.push(...here.sort((a, b) => a.r - b.r || a.c - b.c));
    }
    return out;
  }
  /** Changes words in typed text, numbers and formulas. Returns how many cells changed. */
  replace(places: Found[], words: string, by: string): number {
    let n = 0; const pattern = new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    this.run(() => this.book.change(() => { for (const p of places) { const s = this.book.sheet(p.sheet); if (!s) continue; const old = this.book.inputSaid(s, p.r, p.c), next = old.replace(pattern, () => by); if (next === old) continue; this.book.type(s, p.r, p.c, this.book.asKept(s, p.r, p.c, next)); n++; } }));
    return n;
  }

  /** Sum, average and count of the chosen cells. */
  sums(): { sum: number; count: number; numbers: number; nf?: string } | null {
    const s = this.s; if (!s) return null;
    const qs = this.qs.length > 1 ? apart(this.qs.map((q) => this.book.trim(s, q))) : [this.book.trim(s, this.q)]; let sum = 0, count = 0, numbers = 0, nf: string | undefined;
    if (qs.reduce((n, q) => n + (q.r2 - q.r1 + 1) * (q.c2 - q.c1 + 1), 0) > MANY) return null;
    for (const q of qs) for (let r = q.r1; r <= q.r2; r++) { if (s.tops[r + 1] === s.tops[r]) continue; for (let c = q.c1; c <= q.c2; c++) { if (!this.book.has(s, r, c)) continue; const v = this.book.value(s, r, c); if (v === null || v === '') continue; count++; if (typeof v === 'number') { sum += v; numbers++; nf ??= this.book.style(s, r, c).nf; } } }
    return { sum, count, numbers, ...(nf ? { nf } : {}) };
  }
}

/** What another Baobab window put on the clipboard. It may come from any page, so everything in it is checked. */
export function readPack(html: string): { stamp: string; q?: Rect; cells?: Copied[][] } | null {
  const m = /<table data-baobab="([^"]*)"/.exec(html); if (!m) return null;
  try {
    const o = JSON.parse(m[1]!.replace(/&#(\d+);/g, (_x, n: string) => String.fromCharCode(Number(n))).replace(/&(quot|amp|lt|gt);/g, (_x, n: string) => ({ quot: '"', amp: '&', lt: '<', gt: '>' } as Record<string, string>)[n]!)) as { stamp?: unknown; q?: Record<string, unknown>; cells?: unknown };
    const n = (k: string) => { const v = o.q?.[k]; return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 100_000 ? v : 0; };
    if (!Array.isArray(o.cells)) return { stamp: String(o.stamp) };
    const cells = o.cells.slice(0, 20_000).map((row): Copied[] => (Array.isArray(row) ? row.slice(0, 1000).map((x: Record<string, unknown> | null) => { if (!x || typeof x !== 'object') return null; const v = cleanScalar(x.v), c = cleanScalar(x.c); return { ...(v !== undefined ? { v } : {}), ...(typeof x.f === 'string' && x.f.length <= 32_767 ? { f: x.f } : {}), ...(c !== undefined ? { c } : {}), ...(x.s ? { s: cleanStyle(x.s) } : {}) }; }) : []));
    return { stamp: String(o.stamp), q: rect(n('r1'), n('c1'), n('r2'), n('c2')), cells };
  } catch { return null; }
}
