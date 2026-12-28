/** Help with lists and numbers: links, small charts, removing duplicates, splitting text, tidying it, and finding the input that gives a result. */
import type { Book, Edit, SheetView } from './book.ts';
import { SheetError } from './book.ts';
import { parse, type Ast } from './formula.ts';
import { isFormula } from './calc.ts';
import { MAX_COLS, type Rect, type Scalar } from './model.ts';
import { isError, readInput } from './values.ts';

// ---- Links ---------------------------------------------------------------------------------------------------------------------

/** An address that is safe to open: a web page, an email address, a telephone number, or a place in this spreadsheet as `#Sheet1!A1`. */
export function safeLink(text: string): string | null {
  const x = text.trim(); if (!x || x.length > 2000 || /[\u0000-\u0020]/.test(x.startsWith('#') ? '' : x)) return null;
  if (/^(?:https?:\/\/[^/]|mailto:[^@]+@|tel:\+?\d)/i.test(x) || /^#./.test(x)) return x;
  if (/^[^\s@:/]+@[^\s@:/]+\.[^\s@:/.]+$/.test(x)) return `mailto:${x}`;
  return /^www\.[^\s/]+\.[^\s/]+/i.test(x) ? `https://${x}` : null;
}
const asts = new Map<string, Ast | null>();
function astOf(f: string): Ast | null { if (!asts.has(f)) { if (asts.size > 5000) asts.clear(); let a: Ast | null = null; try { a = parse(f); } catch { /* not readable */ } asts.set(f, a); } return asts.get(f)!; }
/** Where a cell leads: HYPERLINK, or an address typed as it is. */
export function linkAt(book: Book, s: SheetView, r: number, c: number): string | null {
  const raw = s.raw.get(s.key(r, c));
  if (typeof raw === 'string') return /^(?:https?:\/\/|www\.|mailto:)|@/i.test(raw) ? safeLink(raw) : null;
  if (!isFormula(raw) || !/^HYPERLINK\(/i.test(raw.f)) return null;
  const a = astOf(raw.f), first = a?.t === 'call' ? a.args[0] : undefined; if (!first) return null;
  const v = book.calc.once(first, s, { r, c }); return typeof v === 'string' ? safeLink(v) : null;
}
export const linkFormula = (address: string, text: string) => { const q = (x: string) => `"${x.replaceAll('"', '""')}"`, n = readInput(text).v; return `=HYPERLINK(${q(address)},${typeof n === 'number' && String(n) === text.trim() ? text.trim() : q(text)})`; };

// ---- Small charts in a cell ----------------------------------------------------------------------------------------------------

export const SPARKS = ['line', 'column', 'winloss'] as const;
export interface Spark { kind: (typeof SPARKS)[number]; points: (number | null)[]; color: string }
export function sparkAt(book: Book, s: SheetView, r: number, c: number): Spark | null {
  const raw = s.raw.get(s.key(r, c)); if (!isFormula(raw) || !/^SPARKLINE\(/i.test(raw.f) || isError(book.value(s, r, c))) return null;
  const a = astOf(raw.f); if (a?.t !== 'call' || !a.args[0]) return null;
  const grid = book.calc.table(a.args[0], s, { r, c }), word = (x: Ast | undefined) => { const v = x && book.calc.once(x, s, { r, c }); return typeof v === 'string' ? v.toLowerCase() : ''; };
  if (!grid) return null;
  const points: (number | null)[] = []; for (let i = 0; i < grid.rows && points.length < 500; i++) for (let j = 0; j < grid.cols && points.length < 500; j++) { const v = grid.at(i, j); points.push(typeof v === 'number' ? v : null); }
  const kind = word(a.args[1]), color = word(a.args[2]);
  return { kind: SPARKS.find((k) => k === kind) ?? 'line', points, color: /^#[0-9a-f]{6}$/.test(color) ? color : '#1b63d1' };
}

// ---- Lists -----------------------------------------------------------------------------------------------------------------------

/** Keeps the first of the rows that are the same in the columns given, and moves the rest up. Returns how many rows went. */
export function removeDuplicates(book: Book, s: SheetView, q: Rect, cols: number[], header: boolean): number {
  if (!cols.length) throw new SheetError('Choose at least one column to compare.');
  const t = { ...q, r1: header ? q.r1 + 1 : q.r1, r2: Math.min(q.r2, s.used.r) }, seen = new Set<string>(), keep: number[] = [];
  for (let r = t.r1; r <= t.r2; r++) {
    const k = JSON.stringify(cols.map((c) => { const v = book.value(s, r, c); return isError(v) ? v.code : typeof v === 'string' ? v.trim().toLowerCase() : v; }));
    if (!seen.has(k)) { seen.add(k); keep.push(r); }
  }
  const gone = t.r2 - t.r1 + 1 - keep.length; if (gone > 0) book.arrange(s, t, keep); return Math.max(0, gone);
}
/** The parts of a text. Marks inside "quotes" do not divide it. */
export function partsOf(text: string, by: string, together = false): string[] {
  if (!by) return [text];
  const out: string[] = []; let word = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"' && (quoted || !word.trim())) { if (!quoted) word = ''; if (quoted && text[i + 1] === '"') { word += '"'; i++; } else quoted = !quoted; } else if (!quoted && text.startsWith(by, i)) { out.push(word); word = ''; i += by.length - 1; } else word += text[i];
  }
  out.push(word); const list = out.map((x) => x.trim()); return together ? list.filter((x, i) => x || (i === 0 && list.length === 1)) : list;
}
/** Divides the texts of one column over the columns beside it. Returns what is in the way, without changing anything, unless `over` is set. */
export function splitText(book: Book, s: SheetView, q: Rect, by: string, { together = false, over = false } = {}): { wide: number; full: number } {
  const c = q.c1, rows: { r: number; parts: string[] }[] = []; let wide = 1, full = 0;
  for (let r = q.r1; r <= Math.min(q.r2, s.used.r); r++) { const v = book.value(s, r, c); if (typeof v !== 'string' || !v || book.filledFrom(s, r, c)) continue; const parts = partsOf(v, by, together).slice(0, 100); if (parts.length > 1) { rows.push({ r, parts }); wide = Math.max(wide, parts.length); } }
  if (c + wide > MAX_COLS) throw new SheetError('There are too many parts for this sheet.');
  for (const { r, parts } of rows) for (let i = 1; i < parts.length; i++) if (book.has(s, r, c + i)) full++;
  if (!rows.length || (full && !over)) return { wide, full };
  if (s.merges.some((m) => m.r1 <= q.r2 && m.r2 >= q.r1 && m.c1 < c + wide && m.c2 >= c)) throw new SheetError('Separate the merged cells first.');
  book.ensure(s, 0, c + wide - 1);
  const edits: Edit[] = []; for (const { r, parts } of rows) parts.forEach((x, i) => { const { v, nf } = readInput(x), st = book.style(s, r, c + i), plain = /^=|^0\d/.test(x) ? x : v; edits.push({ r, c: c + i, raw: plain === '' ? null : plain as Scalar, ...(nf && !st.nf ? { style: { ...st, nf } } : {}) }); });
  book.edit(s, edits); return { wide, full };
}
export type Tidy = 'spaces' | 'upper' | 'lower' | 'names';
/** Tidies typed text. Formulas and numbers are left alone. Returns how many cells changed. */
export function tidyText(book: Book, s: SheetView, q: Rect, how: Tidy): number {
  const t = book.trim(s, q), edits: Edit[] = [], fix = (x: string) => (how === 'spaces' ? x.replace(/[^\S\n]+/g, ' ').trim() : how === 'upper' ? x.toLocaleUpperCase() : how === 'lower' ? x.toLocaleLowerCase() : x.toLocaleLowerCase().replace(/(^|[^\p{L}\p{M}'’])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase()));
  for (let r = t.r1; r <= t.r2; r++) for (let c = t.c1; c <= t.c2; c++) { const raw = s.raw.get(s.key(r, c)); if (typeof raw !== 'string') continue; const next = fix(raw); if (next !== raw) edits.push({ r, c, raw: next || null }); }
  if (edits.length) book.edit(s, edits); return edits.length;
}

// ---- Finding an input ----------------------------------------------------------------------------------------------------------

/** The number to put in one cell so that a formula in another gives `want`, or null when none was found. Changes nothing. */
export function goalSeek(book: Book, s: SheetView, target: { r: number; c: number }, want: number, by: { r: number; c: number }): number | null {
  if (!book.isFormula(s, target.r, target.c)) throw new SheetError('The cell with the result must hold a formula.');
  if (book.isFormula(s, by.r, by.c) || book.filledFrom(s, by.r, by.c)) throw new SheetError('The cell to change must hold a number, not a formula.');
  const was = book.value(s, by.r, by.c); if (was !== null && typeof was !== 'number') throw new SheetError('The cell to change must hold a number.');
  const f = (x: number): number => { const v = book.trial(s, by.r, by.c, x, () => book.value(s, target.r, target.c)); return typeof v === 'number' ? v - want : NaN; };
  const start = was ?? 0, close = Math.max(1e-9, Math.abs(want) * 1e-11), good = (y: number) => Math.abs(y) <= close, neat = (x: number) => { for (let d = 1; d < 15; d++) { const n = Number(x.toPrecision(d)); if (good(f(n))) return n; } return x; };
  const y0 = f(start); if (good(y0)) return start;
  // First two points around the answer are looked for, further and further away; then the gap between them is closed.
  const step = Math.max(Math.abs(start) * 0.01, 0.01), tried: [number, number][] = Number.isNaN(y0) ? [] : [[start, y0]]; let low: [number, number] | null = null, high: [number, number] | null = null;
  for (let i = 0; i < 90 && !low; i++) for (const x of [start + step * 1.6 ** i, start - step * 1.6 ** i]) {
    const y = f(x); if (good(y)) return neat(x); if (Number.isNaN(y) || !Number.isFinite(y)) continue;
    const near = tried.filter((p) => p[1] > 0 !== y > 0).sort((a, b) => Math.abs(a[0] - x) - Math.abs(b[0] - x))[0]; if (near) { low = near; high = [x, y]; break; } tried.push([x, y]);
  }
  if (!low || !high) return null;
  for (let i = 0; i < 200; i++) {
    const flat: number = (low[0] * high[1] - high[0] * low[1]) / (high[1] - low[1]), a = Math.min(low[0], high[0]), b = Math.max(low[0], high[0]), x: number = i % 3 === 2 || !(flat > a && flat < b) ? (a + b) / 2 : flat, y = f(x);
    if (good(y)) return neat(x); if (Number.isNaN(y)) return null;
    if (y > 0 === low[1] > 0) low = [x, y]; else high = [x, y];
    // The nearest a computer can write. A jump over the wish, as with ROUND, is not an answer.
    if (Math.abs(low[0] - high[0]) <= Math.abs(x) * 4e-16) { const best = Math.abs(low[1]) < Math.abs(high[1]) ? low : high; return Math.abs(best[1]) <= Math.max(1e-6, Math.abs(want) * 1e-7) ? best[0] : null; }
  }
  return null;
}
