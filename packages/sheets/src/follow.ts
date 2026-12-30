/** Where a number comes from: the cells a formula reads, those that read a cell, its steps one after the other, and likely mistakes. */
import type { Book, SheetView } from './book.ts';
import { isFormula } from './calc.ts';
import { decode, placesIn, refText, storeTable, visit, type Ast, type Ref } from './formula.ts';
import { isGrid, type Grid } from './functions.ts';
import { colName, parseRange, type Rect } from './model.ts';
import { isDateFormat, isError, readInput, show, valueText, type Value } from './values.ts';

type At = { r: number; c: number };
export interface Source { sheet: SheetView; q: Rect; /** As the formula writes it. */ text: string }

// ---- A formula in pieces ----------------------------------------------------------------------------------------------------------

const STRENGTH: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
const stored = (x: Ref) => refText(x.sheet, x.row, x.col, x.absRow, x.absCol);
const CUT = 40;
/** A value as it would stand in a formula. */
function literal(v: Value, nf?: string): string {
  if (v === null) return '""'; if (isError(v)) return v.code; if (typeof v === 'string') return `"${(v.length > CUT ? `${v.slice(0, CUT)}…` : v).replaceAll('"', '""')}"`; if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (nf && isDateFormat(nf) && v >= 0) { const day = Math.floor(v), time = v % 1; return [day ? show(day, 'yyyy-mm-dd').text : '', time || !day ? show(v, 'hh:mm').text : ''].filter(Boolean).join(' '); }
  return valueText(Number(v.toPrecision(12)));
}
/** Several values as they would stand in a formula, the first few of them. */
const several = (g: Grid): string => { const rows: string[] = []; let n = 0, all = true; for (let r = 0; r < g.rows; r++) { if (n >= 6) { all = false; break; } const row: string[] = []; for (let c = 0; c < g.cols; c++) { if (n >= 6) { all = false; break; } n++; row.push(literal(g.at(r, c))); } rows.push(row.join(',')); } return `{${rows.join(';')}${all ? '' : ';…'}}`; };
/** A piece of a formula in words. `as` may put something else in the place of a part. */
function wordsOf(book: Book, s: SheetView, x: Ast, as: (x: Ast) => string | null = () => null): string {
  const put = (y: Ast): string => as(y) ?? wordsOf(book, s, y, as), read = (t: string) => decode(t, book.places, s.id);
  switch (x.t) {
    case 'value': return x.v === null ? '' : literal(x.v);
    case 'error': return x.code;
    case 'ref': return read(stored(x.ref)); case 'spill': return `${read(stored(x.ref))}#`; case 'range': return read(`${stored(x.a)}:${stored(x.b)}`);
    case 'table': return read(storeTable(x));
    case 'name': return book.namesOf().find((n) => n.name.toUpperCase() === x.name)?.name ?? x.name.toLowerCase();
    case 'array': return `{${x.rows.map((r) => r.map(put).join(',')).join(';')}}`;
    case 'call': { const [first, ...rest] = x.args; return x.name === 'LAMBDA()' ? `${put(first!)}(${rest.map(put).join(',')})` : `${x.name}(${x.args.map(put).join(',')})`; }
    case 'unary': { const a = x.a.t === 'op' ? `(${put(x.a)})` : put(x.a); return x.op === '%' ? `${a}%` : x.op + a; }
    case 'op': { const mine = STRENGTH[x.op]!, side = (y: Ast, right: boolean) => { const w = put(y); return as(y) === null && y.t === 'op' && (STRENGTH[y.op]! < mine || (right && STRENGTH[y.op]! === mine)) ? `(${w})` : w.startsWith('-') && right && as(y) !== null ? `(${w})` : w; }; return `${side(x.a, false)}${x.op}${side(x.b, true)}`; }
  }
}

// ---- Cells before and after ---------------------------------------------------------------------------------------------------------

const astOf = (s: SheetView, r: number, c: number) => s.formulas.get(s.key(r, c))?.ast ?? null;
/** The places a formula reads, each once, in the order they stand in it. */
export function readsOf(book: Book, s: SheetView, r: number, c: number): Source[] {
  const ast = astOf(s, r, c), out: Source[] = [], known = new Set<string>(); if (!ast) return out;
  for (const x of visit(ast)) {
    if (!(['ref', 'range', 'spill', 'table', 'name'].includes(x.t) || (x.t === 'call' && (x.name === 'INDIRECT' || x.name === 'OFFSET')))) continue;
    const on = book.calc.table(x, s, { r, c })?.on, sheet = on && book.sheet(on.sheet); if (!sheet) continue;
    const { q } = on, id = `${sheet.id} ${q.r1} ${q.c1} ${q.r2} ${q.c2}`; if (!known.has(id)) { known.add(id); out.push({ sheet, q, text: wordsOf(book, s, x) }); }
  }
  return out;
}
/** The formulas that read a cell, or what it fills, by sheet and from the top. Those that work out an address while they run are not known. */
export function readersOf(book: Book, s: SheetView, r: number, c: number): (At & { sheet: SheetView })[] {
  const q = book.fills(s, r, c) ?? book.mergeAt(s, r, c) ?? { r1: r, c1: c, r2: r, c2: c };
  return book.calc.readers(s, q).flatMap((f) => { const p = f.sheet.place(f.key); return p && !(f.sheet === s && p.r === r && p.c === c) ? [{ ...p, sheet: f.sheet as SheetView }] : []; }).sort((a, b) => book.order.indexOf(a.sheet) - book.order.indexOf(b.sheet) || a.r - b.r || a.c - b.c);
}
/** What people call a place: the words above it and to its left. */
export function headingOf(book: Book, s: SheetView, q: Rect): string {
  const words = (r: number, c: number) => { const v = book.value(s, r, c); return typeof v === 'string' && v.trim() && !isFormula(s.raw.get(s.key(r, c))) ? v.trim().slice(0, 60) : ''; };
  let left = '', above = '';
  if (q.r1 === q.r2) for (let c = q.c1 - 1; c >= 0 && c >= q.c1 - 12 && !left; c--) left = words(q.r1, c);
  if (q.c1 === q.c2) for (let r = q.r1 - 1; r >= 0 && r >= q.r1 - 500 && !above; r--) { if (left && !book.has(s, r, q.c1)) break; above = words(r, q.c1); }
  return [left, above].filter(Boolean).join(' · ');
}

// ---- Step by step -------------------------------------------------------------------------------------------------------------------

export interface WorkStep { /** The part of the formula. */ text: string; /** The same with the values in it, when that says more. */ worked: string; /** What it gives. */ gives: string; wrong: boolean }
/** Functions that need to know where something stands, not only what it says. */
const PLACE = new Set(['ROW', 'COLUMN', 'ROWS', 'COLUMNS', 'OFFSET', 'INDEX', 'ISFORMULA', 'FORMULATEXT', 'CELL', 'SUBTOTAL', 'AGGREGATE', 'GETPIVOTDATA', 'SHEET', 'PIVOT']);
/** Functions with names of their own inside, which mean nothing outside. */
const WHOLE = new Set(['LET', 'LAMBDA', 'LAMBDA()', 'MAP', 'REDUCE', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'GROUPBY', 'PIVOTBY', 'WHATIF']);
const MOST_STEPS = 80;
/** How a formula is worked out, from the inside to the outside. Ways that IF and its like do not take are left out. */
export function workedOut(book: Book, s: SheetView, r: number, c: number): WorkStep[] {
  const ast = astOf(s, r, c), out: WorkStep[] = [], at = { r, c }; if (!ast) return out;
  const value = (x: Ast): Value | Grid => { const g = book.calc.table(x, s, at); return g && g.rows * g.cols > 1 ? g : book.calc.once(x, s, at); }, plain = (x: Ast): boolean => x.t === 'value' || x.t === 'error' || x.t === 'array' || (x.t === 'unary' && x.op !== '@' && plain(x.a));
  /** Works out a part, notes how, and says what to write in its place. Null leaves it as it is. */
  const work = (x: Ast, by = ''): string | null => {
    if (plain(x) || x.t === 'range' || x.t === 'table' || x.t === 'spill') return null;
    if (x.t === 'ref' || x.t === 'name') {
      if (PLACE.has(by)) return null; const v = value(x); if (isGrid(v)) return null;
      const on = book.calc.table(x, s, at)?.on, sheet = on && book.sheet(on.sheet); if (v === null && /^[-+*/^%]$/.test(by)) return '0'; return literal(v, sheet ? book.style(sheet, on.q.r1, on.q.c1).nf : undefined);
    }
    const now = new Map<Ast, string>(), look = (y: Ast | undefined, from: string) => { if (!y) return; const w = work(y, from); if (w !== null) now.set(y, w); };
    if (x.t === 'unary') look(x.a, x.op); else if (x.t === 'op') { look(x.a, x.op); look(x.b, x.op); }
    else if (x.t === 'call' && !WHOLE.has(x.name)) {
      const truth = (y: Ast | undefined) => { const v = y ? value(y) : null; return isGrid(v) || isError(v) ? null : v === true || (typeof v === 'number' && v !== 0); };
      if (x.name === 'IF') { look(x.args[0], 'IF'); const yes = truth(x.args[0]); if (yes !== null) look(x.args[yes ? 1 : 2], 'IF'); }
      else if (x.name === 'IFS') { for (let i = 0; i < x.args.length; i += 2) { look(x.args[i], 'IFS'); const yes = truth(x.args[i]); if (yes === null) break; if (yes) { look(x.args[i + 1], 'IFS'); break; } } }
      else if (x.name === 'IFERROR' || x.name === 'IFNA') { look(x.args[0], x.name); const v = value(x.args[0]!); if (isError(v) && (x.name === 'IFERROR' || v.code === '#N/A')) look(x.args[1], x.name); }
      else if (x.name === 'CHOOSE') { look(x.args[0], x.name); const v = value(x.args[0]!); if (typeof v === 'number') look(x.args[Math.trunc(v)], x.name); }
      else for (const y of x.args) look(y, x.name);
    }
    const v = value(x), text = wordsOf(book, s, x), worked = wordsOf(book, s, x, (y) => now.get(y) ?? null), gives = isGrid(v) ? several(v) : literal(v);
    if (out.length < MOST_STEPS) out.push({ text, worked: worked === text || worked === gives ? '' : worked, gives, wrong: isError(v) });
    return gives;
  };
  const only = work(ast); if (!out.length) out.push({ text: wordsOf(book, s, ast), worked: '', gives: only ?? literal(book.value(s, r, c)), wrong: isError(book.value(s, r, c)) });
  return out;
}

// ---- Likely mistakes ----------------------------------------------------------------------------------------------------------------

export type TroubleKind = 'error' | 'odd' | 'typed' | 'text' | 'short';
export interface Trouble extends At { sheet: SheetView; kind: TroubleKind; /** The neighbour whose formula it would get. */ like?: At; /** The place a sum should cover. */ q?: Rect; /** The formula, longer. */ longer?: string }
export const MOST_TROUBLES = 200;
const ADDS = new Set(['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'COUNTA', 'MEDIAN', 'PRODUCT', 'SUBTOTAL']);
/** A formula as seen from its own cell, so that copies of one formula read the same. */
const seenFrom = (s: SheetView, f: string, r: number, c: number, sheets: Book) => f.replace(/⟦(?!#)(?:([^!⟧]*)!)?(\$?)([^:⟧$]*):(\$?)([^⟧$]*)⟧/g, (_m, on: string | undefined, fr: string, row: string, fc: string, col: string) => {
  const t = on === undefined ? s : sheets.sheet(on), y = row && t ? t.rowAt.get(row) ?? -1 : -2, x = col && t ? t.colAt.get(col) ?? -1 : -2; return `⟦${on ?? ''}!${y < 0 ? y : fr ? `$${y}` : `(${y - r})`}:${x < 0 ? x : fc ? `$${x}` : `(${x - c})`}⟧`;
});
/** Looks through all sheets for what often is a mistake. Errors that only come from another cell are not told twice. */
export function troublesOf(book: Book): Trouble[] {
  const out: Trouble[] = [];
  for (const s of book.order) {
    const signs = new Map<string, string>(), sign = (r: number, c: number): string => { if (r < 0 || c < 0 || r >= s.rows.length || c >= s.cols.length) return ''; const k = s.key(r, c), raw = s.raw.get(k); if (!isFormula(raw)) return ''; let x = signs.get(k); if (x === undefined) signs.set(k, x = seenFrom(s, raw.f, r, c, book)); return x; };
    const number = (r: number, c: number) => r >= 0 && c >= 0 && r < s.rows.length && c < s.cols.length && typeof s.raw.get(s.key(r, c)) === 'number', cells = [...s.raw.keys()].flatMap((k) => { const p = s.place(k); return p ? [p] : []; }).sort((a, b) => a.r - b.r || a.c - b.c);
    for (const { r, c } of cells) {
      if (out.length >= MOST_TROUBLES) return out;
      const raw = s.raw.get(s.key(r, c)), put = (kind: TroubleKind, more: Partial<Trouble> = {}) => out.push({ sheet: s, r, c, kind, ...more });
      if (typeof raw === 'string') {
        const x = raw.trim(); if (/^[-+]?\d[\d\s.,]*%?$/.test(x) && !/^[-+]?0\d/.test(x) && x.replace(/\D/g, '').length < 12 && typeof readInput(x).v === 'number' && !isDateFormat(readInput(x).nf ?? '') && (number(r - 1, c) || number(r + 1, c))) put('text'); continue;
      }
      if (typeof raw !== 'number' && !isFormula(raw)) continue;
      const mine = sign(r, c), up = sign(r - 1, c), left = sign(r, c - 1);
      if (isFormula(raw)) {
        if (isError(book.value(s, r, c))) { if (!readsOf(book, s, r, c).some((x) => hasError(book, x))) put('error'); continue; }
        if (up && up !== mine && up === sign(r + 1, c) && mine !== left && mine !== sign(r, c + 1)) { put('odd', { like: { r: r - 1, c } }); continue; }
        if (left && left !== mine && left === sign(r, c + 1) && mine !== up && mine !== sign(r + 1, c)) { put('odd', { like: { r, c: c - 1 } }); continue; }
        const more = tooShort(s, r, c, number); if (more) put('short', { q: more.q, longer: longer(book, s, r, c, more.was, more.q) });
      } else if (up && up === sign(r + 1, c)) put('typed', { like: { r: r - 1, c } });
      else if (left && left === sign(r, c + 1) && !number(r - 1, c) && !number(r + 1, c)) put('typed', { like: { r, c: c - 1 } });
    }
  }
  return out;
}
function hasError(book: Book, x: Source): boolean { const q = book.trim(x.sheet, x.q); let left = 20_000; for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) { if (!left--) return false; if (isError(book.value(x.sheet, r, c))) return true; } return false; }
/** A sum that ends before the last numbers right above it, or to its left. */
function tooShort(s: SheetView, r: number, c: number, number: (r: number, c: number) => boolean): { was: Rect; q: Rect } | null {
  for (const x of visit(astOf(s, r, c) ?? { t: 'value', v: null })) if (x.t === 'call' && ADDS.has(x.name)) for (const a of x.args) {
    if (a.t !== 'range' || a.a.sheet !== undefined || !a.a.row || !a.a.col) continue; const p = s.place(`${a.a.row}:${a.a.col}`), e = s.place(`${a.b.row}:${a.b.col}`); if (!p || !e) continue;
    const was = { r1: p.r, c1: p.c, r2: e.r, c2: e.c };
    if (p.c === c && e.c === c && e.r > p.r && e.r < r - 1 && number(e.r, c)) { let end = e.r; while (end + 1 < r && number(end + 1, c)) end++; if (end > e.r && end === r - 1) return { was, q: { ...was, r2: end } }; }
    if (p.r === r && e.r === r && e.c > p.c && e.c < c - 1 && number(r, e.c)) { let end = e.c; while (end + 1 < c && number(r, end + 1)) end++; if (end > e.c && end === c - 1) return { was, q: { ...was, c2: end } }; }
  }
  return null;
}
function longer(book: Book, s: SheetView, r: number, c: number, was: Rect, q: Rect): string {
  const text = book.input(s, r, c).slice(1), p = placesIn(text).find((x) => { const y = x.sheet === undefined ? parseRange(x.text) : null; return y && y.r1 === was.r1 && y.r2 === was.r2 && y.c1 === was.c1 && y.c2 === was.c2; }); if (!p) return '';
  const part = text.slice(p.from, p.to), more = q.r2 > was.r2 ? part.replace(/\d+$/, String(q.r2 + 1)) : part.replace(/:(\$?)[A-Za-z]+/, (_m, d: string) => `:${d}${colName(q.c2)}`); return `=${text.slice(0, p.from)}${more}${text.slice(p.to)}`;
}
export const canMend = (x: Trouble) => x.kind === 'text' || !!x.like || !!x.longer;
/** Puts right what was found: the formula of the neighbours, a real number, or a longer sum. */
export function mend(book: Book, x: Trouble) {
  const { sheet: s, r, c } = x;
  if (x.like) book.edit(s, [{ r, c, raw: book.moved(s, book.typed(s, x.like.r, x.like.c), r - x.like.r, c - x.like.c) }]);
  else if (x.longer) book.edit(s, [{ r, c, raw: book.formula(s, x.longer.slice(1), { r, c }) }]);
  else if (x.kind === 'text') { const { v, nf } = readInput(String(book.typed(s, r, c)).trim()), st = book.style(s, r, c), { nf: old, ...rest } = st; book.edit(s, [{ r, c, raw: v, style: { ...rest, ...(nf ? { nf } : old && old !== '@' ? { nf: old } : {}) } }]); }
}
