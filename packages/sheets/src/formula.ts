/**
 * Reading formulas. Stored formulas name cells by the permanent ids of their row and column, written ⟦sheet!row:column⟧,
 * so a formula still points to the same cell after rows are inserted, deleted or merged from someone who was offline.
 * People see and type ordinary addresses such as B7; encode() and decode() turn one into the other.
 */
import { address, colIndex, colName, MAX_COLS, MAX_ROWS, quoteSheet, type Scalar } from './model.ts';
import { ERROR_CODES, type ErrorCode } from './values.ts';

export interface Ref { sheet?: string; row: string; col: string; absRow: boolean; absCol: boolean }
export type Ast =
  | { t: 'value'; v: Scalar | null } | { t: 'error'; code: ErrorCode }
  | { t: 'ref'; ref: Ref } | { t: 'spill'; ref: Ref } | { t: 'range'; a: Ref; b: Ref }
  | { t: 'name'; name: string }
  | { t: 'table'; id: string; part: TablePart; from: string; to: string }
  | { t: 'array'; rows: Ast[][] }
  | { t: 'call'; name: string; args: Ast[] }
  | { t: 'unary'; op: '-' | '+' | '%' | '@'; a: Ast } | { t: 'op'; op: string; a: Ast; b: Ast };

export class FormulaSyntax extends Error {}

// ---- Tables in formulas: Sales, Sales[Amount], Sales[@Amount], Sales[[#Totals],[Amount]:[Tax]] ------------------------------------
/** `top` is the heading with the data, `bottom` the data with the totals, and `row` the row the formula is in. */
export type TablePart = 'data' | 'all' | 'head' | 'totals' | 'row' | 'top' | 'bottom';
const PART_WORDS: Record<TablePart, string[]> = { data: ['#Data'], all: ['#All'], head: ['#Headers'], totals: ['#Totals'], row: ['#This Row'], top: ['#Headers', '#Data'], bottom: ['#Data', '#Totals'] };
export interface TableNames { id: string; name: string; cols: { id: string; name: string }[] }
/** Where a group in square brackets ends. An apostrophe takes away the meaning of the sign after it. */
function closing(s: string, i: number): number { let depth = 0; for (; i < s.length; i++) { if (s[i] === "'") i++; else if (s[i] === '[') depth++; else if (s[i] === ']' && !--depth) return i + 1; } return -1; }
function readTable(s: string): { name: string; part: TablePart; cols: string[] } {
  const cut = s.indexOf('['), name = s.slice(0, cut), bad = () => new FormulaSyntax(`“${s}” is not a part of a table.`), plain = (x: string) => x.replace(/'(.)/gs, '$1');
  let body = s.slice(cut + 1, -1).trim(), part: TablePart | '' = ''; const words: string[] = [], cols: string[] = [];
  if (body.startsWith('@')) { part = 'row'; body = body.slice(1).trim(); }
  if (body && !body.startsWith('[')) { if (body.startsWith('#')) words.push(body); else cols.push(plain(body)); } else for (let i = 0; i < body.length;) {
    if (/[\s,;:]/.test(body[i]!)) { i++; continue; }
    const end = body[i] === '[' ? closing(body, i) : -1; if (end < 0) throw bad(); const x = body.slice(i + 1, end - 1).trim(); if (x.startsWith('#')) words.push(x); else cols.push(plain(x)); i = end;
  }
  if (words.length) { const k = words.map((w) => w.toLowerCase()).sort().join(); part = (Object.entries(PART_WORDS).find(([, w]) => w.map((y) => y.toLowerCase()).sort().join() === k)?.[0] ?? '') as TablePart; if (!part) throw bad(); }
  if (cols.length > 2) throw bad();
  return { name, part: part || 'data', cols };
}
/** `file` writes it the way Excel's files do, which have no @. */
export function tableText(name: string, part: TablePart, cols: string[], file = false): string {
  const safe = (x: string) => x.replace(/[[\]#'@]/g, "'$&"), span = cols.map((x) => `[${safe(x)}]`).join(':');
  if (part === 'data') return !cols.length ? (file ? `${name}[]` : name) : `${name}[${cols.length > 1 ? span : safe(cols[0]!)}]`;
  if (part === 'row' && !file) return `${name}[@${cols.length === 1 && /^[\p{L}\p{N}_]+$/u.test(cols[0]!) ? cols[0] : span}]`;
  const words = PART_WORDS[part]; return cols.length || words.length > 1 ? `${name}[${[...words.map((w) => `[${w}]`), ...(span ? [span] : [])].join(',')}]` : `${name}[${words[0]}]`;
}
/** Turns the parts of tables in a typed formula into the form of Excel's files, or back. */
export const tablesAs = (source: string, file: boolean): string => tokens(source).map((x) => { if (x.k !== 'table') return x.s; const { name, part, cols } = readTable(x.s); return tableText(name, part, cols, file); }).join('');
const STORED = /^⟦#([^!⟧]*)!(\w+):([^~⟧]*)~([^⟧]*)⟧$/;
export function storedTable(s: string): { id: string; part: TablePart; from: string; to: string } | null { const m = STORED.exec(s); return m ? { id: m[1]!, part: m[2] as TablePart, from: m[3]!, to: m[4]! } : null; }
export const storeTable = (x: { id: string; part: TablePart; from: string; to: string }) => `⟦#${x.id}!${x.part}:${x.from}~${x.to}⟧`;

type Token = { k: 'num' | 'text' | 'name' | 'call' | 'op' | 'error' | 'space' | 'ref' | 'a1' | 'cols' | 'rows' | 'table'; s: string; sheet?: string; at: number };
const A1 = /^\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6}(?![\p{L}\p{N}_.(!])/u, COLS = /^\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}(?![\p{L}\p{N}_.(!$])/u, ROWS = /^\$?[1-9]\d{0,6}:\$?[1-9]\d{0,6}(?![\p{L}\p{N}_.])/u;
const SHEET = /^(?:'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_.]*))!/u;

/** Cuts a formula into pieces. Every character lands in exactly one piece, so joining them gives the formula back. */
export function tokens(source: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < source.length) {
    const rest = source.slice(i), at = i;
    let m: RegExpExecArray | null;
    const add = (k: Token['k'], s: string, sheet?: string) => { out.push({ k, s, at, ...(sheet !== undefined ? { sheet } : {}) }); i += s.length; };
    if ((m = /^\s+/.exec(rest))) add('space', m[0]);
    else if ((m = /^"(?:[^"]|"")*"/.exec(rest))) add('text', m[0]);
    else if ((m = /^⟦[^⟧]*⟧/.exec(rest))) add(rest[1] === '#' ? 'table' : 'ref', m[0]);
    else if ((m = /^(?:[\p{L}_\\][\p{L}\p{N}_.]*)?\[/u.exec(rest))) { const end = closing(rest, m[0].length - 1); if (end < 0) throw new FormulaSyntax('“]” is missing at the end.'); add('table', rest.slice(0, end)); }
    // A1# is everything the formula in A1 fills.
    else if (rest[0] === '#' && (out.at(-1)?.k === 'a1' || out.at(-1)?.k === 'ref')) add('op', '#');
    else if (rest[0] === '#') { const code = ERROR_CODES.find((e) => rest.toUpperCase().startsWith(e)); if (!code) throw new FormulaSyntax('Unknown error value.'); add('error', rest.slice(0, code.length)); }
    else if ((m = SHEET.exec(rest))) {
      const name = m[1] !== undefined ? m[1].replaceAll("''", "'") : m[2]!, after = rest.slice(m[0].length);
      const place = COLS.exec(after) ?? ROWS.exec(after) ?? A1.exec(after);
      if (place) add(COLS.test(after) ? 'cols' : ROWS.test(after) ? 'rows' : 'a1', m[0] + place[0], name);
      else if (/^#REF!/i.test(after)) add('error', `${m[0]}#REF!`);
      else throw new FormulaSyntax('A place such as A1 has to follow the name of a sheet.');
    }
    else if ((m = COLS.exec(rest))) add('cols', m[0]);
    else if ((m = ROWS.exec(rest))) add('rows', m[0]);
    else if ((m = A1.exec(rest))) add('a1', m[0]);
    else if ((m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(rest))) add('num', m[0]);
    else if ((m = /^(?:_xlfn\.|_xlws\.)*([\p{L}_\\][\p{L}\p{N}_.]*)(?=\s*\()/u.exec(rest))) add('call', m[0]);
    else if ((m = /^[\p{L}_\\][\p{L}\p{N}_.]*/u.exec(rest))) add('name', m[0]);
    else if ((m = /^(?:<=|>=|<>|[-+*/^&=<>%(),;:{}@])/.exec(rest))) add('op', m[0]);
    else throw new FormulaSyntax(`“${rest[0]}” cannot be used here.`);
  }
  return out;
}

/** The sheets as they are now, for turning addresses into ids and back. */
export interface Places {
  sheetByName(name: string): string | undefined;
  sheetName(id: string): string | undefined;
  rowId(sheet: string, r: number): string | undefined; colId(sheet: string, c: number): string | undefined;
  rowAt(sheet: string, id: string): number; colAt(sheet: string, id: string): number;
  /** A table by its name, by its id, or by a cell in it. */
  table?(by: { name?: string; id?: string; at?: { sheet: string; r: number; c: number } }): TableNames | undefined;
}
export const refText = (sheet: string | undefined, row: string, col: string, absRow: boolean, absCol: boolean) => `⟦${sheet !== undefined ? `${sheet}!` : ''}${row && absRow ? '$' : ''}${row}:${col && absCol ? '$' : ''}${col}⟧`;
export function parseRef(s: string): Ref {
  const m = /^⟦(?:([^!⟧]*)!)?(\$?)([^:⟧$]*):(\$?)([^⟧$]*)⟧$/.exec(s);
  if (!m) throw new FormulaSyntax('Damaged address.');
  return { ...(m[1] !== undefined ? { sheet: m[1] } : {}), row: m[3]!, col: m[5]!, absRow: !!m[2], absCol: !!m[4] };
}

/** From B7 to permanent ids. `home` is the sheet the formula is on. A place outside the sheet becomes #REF!. */
export function encode(source: string, places: Places, home: string, at?: { r: number; c: number }): string {
  let out = '', previous: string | undefined, braces = 0;
  for (const x of tokens(source)) {
    if (x.k === 'op') { if (x.s === '{') braces++; else if (x.s === '}') braces--; }
    // Some countries write ; between arguments. One form is kept, so that files are the same everywhere.
    if (x.s === ';' && !braces) { out += ','; previous = undefined; continue; }
    if (x.k === 'table' && !x.s.startsWith('⟦')) {
      const { name, part, cols } = readTable(x.s), of = places.table?.(name ? { name } : at ? { at: { sheet: home, ...at } } : {}); if (!of) throw new FormulaSyntax(name ? `There is no table called ${name}.` : 'This cell is not in a table. Write the name of the table first.');
      const ids = cols.map((c) => { const f = of.cols.find((y) => y.name.toLowerCase() === c.replace(/\s+/g, ' ').trim().toLowerCase()); if (!f) throw new FormulaSyntax(`The table ${of.name} has no column called ${c}.`); return f.id; });
      out += storeTable({ id: of.id, part, from: ids[0] ?? '', to: ids[1] ?? ids[0] ?? '' }); previous = undefined; continue;
    }
    if (x.k === 'name') { const of = places.table?.({ name: x.s }); if (of) { out += storeTable({ id: of.id, part: 'data', from: '', to: '' }); previous = undefined; continue; } }
    if (x.k !== 'a1' && x.k !== 'cols' && x.k !== 'rows') { out += x.s; if (x.k !== 'space' && x.s !== ':') previous = undefined; continue; }
    const sheet = x.sheet === undefined ? undefined : places.sheetByName(x.sheet), on = sheet ?? previous ?? home;
    if (x.sheet !== undefined && !sheet) { out += '#REF!'; continue; }
    const place = x.sheet === undefined ? x.s : x.s.slice(x.s.lastIndexOf('!') + 1);
    if (x.k === 'a1') {
      const m = /^(\$?)([A-Za-z]+)(\$?)(\d+)$/.exec(place)!, row = places.rowId(on, Number(m[4]) - 1), col = places.colId(on, colIndex(m[2]!));
      out += row && col ? refText(sheet, row, col, !!m[3], !!m[1]) : '#REF!';
      previous = on;
    } else {
      const [a, b] = place.split(':') as [string, string], bare = (s: string) => s.replace('$', '');
      const id = (s: string) => (x.k === 'cols' ? places.colId(on, colIndex(bare(s))) : places.rowId(on, Number(bare(s)) - 1)), one = id(a), two = id(b), make = (n: string, s: string, sh?: string) => (x.k === 'cols' ? refText(sh, '', n, false, s.startsWith('$')) : refText(sh, n, '', s.startsWith('$'), false));
      out += one && two ? `${make(one, a, sheet)}:${make(two, b)}` : '#REF!';
    }
  }
  return out;
}
/** From permanent ids back to B7. A row or column that is gone reads #REF!. */
export function decode(stored: string, places: Places, home: string): string {
  let out = '', previous: string | undefined, broken = false;
  const list = tokens(stored);
  for (const [n, x] of list.entries()) {
    const inTable = x.k === 'table' ? storedTable(x.s) : null;
    if (inTable) { const of = places.table?.({ id: inTable.id }), ids = !inTable.from ? [] : inTable.from === inTable.to ? [inTable.from] : [inTable.from, inTable.to], cols = ids.map((id) => of?.cols.find((c) => c.id === id)?.name); out += !of || cols.includes(undefined) ? '#REF!' : tableText(of.name, inTable.part, cols as string[]); previous = undefined; broken = false; continue; }
    if (x.k !== 'ref') { if (broken && x.s === ':') continue; out += x.s; if (x.k !== 'space' && x.s !== ':') { previous = undefined; broken = false; } continue; }
    const ref = parseRef(x.s), on = ref.sheet ?? previous ?? home, r = ref.row ? places.rowAt(on, ref.row) : 0, c = ref.col ? places.colAt(on, ref.col) : 0, name = ref.sheet === undefined ? '' : places.sheetName(ref.sheet);
    if (broken) { broken = false; previous = undefined; continue; }
    if (r < 0 || c < 0 || name === undefined) {
      if (list[n - 1]?.s === ':' && list[n - 2]?.k === 'ref') { const first = out.lastIndexOf(lastPlace); out = `${out.slice(0, first)}#REF!`; } else { out += '#REF!'; broken = list[n + 1]?.s === ':' && list[n + 2]?.k === 'ref'; }
      previous = undefined; continue;
    }
    lastPlace = `${ref.sheet === undefined ? '' : `${quoteSheet(name)}!`}${ref.col ? `${ref.absCol ? '$' : ''}${colName(c)}` : ''}${ref.row ? `${ref.absRow ? '$' : ''}${r + 1}` : ''}`;
    out += lastPlace; previous = on;
  }
  return out;
}
let lastPlace = '';

/** Moves the addresses of a typed formula, as copying it to another cell does. Those with $ stay. */
export function shift(source: string, dr: number, dc: number): string {
  return tokens(source).map((x) => {
    if (x.k !== 'a1' && x.k !== 'cols' && x.k !== 'rows') return x.s;
    const cut = x.sheet === undefined ? 0 : x.s.lastIndexOf('!') + 1;
    const col = (s: string) => { if (s.startsWith('$')) return s; const c = colIndex(s) + dc; return c < 0 || c >= 16_384 ? null : colName(c); }, row = (s: string) => { if (s.startsWith('$')) return s; const r = Number(s) + dr; return r < 1 || r > 1_048_576 ? null : String(r); };
    const m = /^(\$?[A-Za-z]+)(\$?\d+)$/.exec(x.s.slice(cut)), pair = x.s.slice(cut).split(':');
    const parts = m ? [col(m[1]!), row(m[2]!)] : pair.map(x.k === 'cols' ? col : row);
    return parts.includes(null) ? '#REF!' : x.s.slice(0, cut) + parts.join(m ? '' : ':');
  }).join('');
}

/** Every range in a typed formula and where it stands in the text, for colouring them on the sheet while typing. */
export function placesIn(source: string): { text: string; from: number; to: number; sheet?: string }[] {
  let list: Token[];
  try { list = tokens(source); } catch { return []; }
  const out: { text: string; from: number; to: number; sheet?: string }[] = [];
  for (let i = 0; i < list.length; i++) {
    const x = list[i]!;
    if (x.k !== 'a1') continue;
    const cut = x.sheet === undefined ? 0 : x.s.lastIndexOf('!') + 1, last = list[i + 1]?.s === ':' && list[i + 2]?.k === 'a1' ? list[i + 2]! : x;
    out.push({ text: `${x.s.slice(cut)}${last === x ? '' : `:${last.s}`}`.replaceAll('$', ''), from: x.at, to: last.at + last.s.length, ...(x.sheet !== undefined ? { sheet: x.sheet } : {}) });
    if (last !== x) i += 2;
  }
  return out;
}

const POWER: Record<string, number> = { '=': 1, '<>': 1, '<': 1, '>': 1, '<=': 1, '>=': 1, '&': 2, '+': 3, '-': 3, '*': 4, '/': 4, '^': 5 };
const MAX_DEPTH = 100;
/** The name in the tree for a LAMBDA that is used where it is written. Nobody can type it. */
export const USED = 'LAMBDA()';

/** Builds the tree of a stored formula. A minus sign binds tighter than ^, as in Excel: -2^2 is 4. */
export function parse(stored: string): Ast {
  const list = tokens(stored).filter((x) => x.k !== 'space');
  let i = 0, depth = 0;
  const peek = () => list[i]?.s, take = (s: string) => { if (list[i]?.s !== s) throw new FormulaSyntax(list[i] ? `“${s}” was expected before “${list[i]!.s}”.` : `“${s}” is missing at the end.`); i++; };
  const expression = (least: number): Ast => {
    if (++depth > MAX_DEPTH) throw new FormulaSyntax('This formula is nested too deeply.');
    let a = prefix();
    for (;;) {
      const op = list[i]?.k === 'op' ? POWER[list[i]!.s] : undefined;
      if (!op || op < least) break;
      const s = list[i++]!.s;
      a = { t: 'op', op: s, a, b: expression(op + 1) };
    }
    depth--;
    return a;
  };
  const prefix = (): Ast => {
    const x = list[i];
    if (x?.k === 'op' && (x.s === '-' || x.s === '+' || x.s === '@')) { i++; if (++depth > MAX_DEPTH) throw new FormulaSyntax('This formula is nested too deeply.'); const a = prefix(); depth--; return { t: 'unary', op: x.s, a }; }
    let a = atom();
    while (peek() === '%') { i++; a = { t: 'unary', op: '%', a }; }
    return a;
  };
  const atom = (): Ast => {
    const x = list[i++];
    if (!x) throw new FormulaSyntax('The formula is not finished.');
    switch (x.k) {
      case 'num': return { t: 'value', v: Number(x.s) };
      case 'text': return { t: 'value', v: x.s.slice(1, -1).replaceAll('""', '"') };
      case 'error': return { t: 'error', code: ERROR_CODES.find((e) => x.s.toUpperCase().endsWith(e))! };
      case 'ref': {
        const a = parseRef(x.s);
        if (peek() === ':') { i++; const y = list[i++]; if (y?.k === 'error') return { t: 'error', code: '#REF!' }; if (y?.k !== 'ref') throw new FormulaSyntax('A range needs a place on both sides of “:”.'); return { t: 'range', a, b: parseRef(y.s) }; }
        if (peek() === '#') { i++; return { t: 'spill', ref: a }; }
        return { t: 'ref', ref: a };
      }
      case 'table': { const y = storedTable(x.s); if (!y) throw new FormulaSyntax(`“${x.s}” cannot stand here.`); return { t: 'table', ...y }; }
      case 'call': {
        const name = x.s.replace(/^(?:_xlfn\.|_xlws\.)+/i, '').toUpperCase(), args: Ast[] = [];
        take('(');
        if (peek() === ')') { i++; return { t: 'call', name, args }; }
        for (;;) {
          if (peek() === ',' || peek() === ';' || peek() === ')') args.push({ t: 'value', v: null }); else args.push(expression(1));
          if (peek() === ',' || peek() === ';') { i++; continue; }
          take(')'); let made: Ast = { t: 'call', name, args };
          // LAMBDA(x,x+1)(5) uses the function where it is written.
          while (name === 'LAMBDA' && peek() === '(') { i++; const given: Ast[] = []; while (peek() !== ')') { given.push(peek() === ',' || peek() === ';' ? { t: 'value', v: null } : expression(1)); if (peek() === ',' || peek() === ';') i++; else if (peek() !== ')') take(')'); } i++; made = { t: 'call', name: USED, args: [made, ...given] }; }
          return made;
        }
      }
      case 'name': if (/^(true|false)$/i.test(x.s)) return { t: 'value', v: x.s.toLowerCase() === 'true' }; return { t: 'name', name: x.s.toUpperCase() };
      case 'op':
        if (x.s === '(') { const a = expression(1); take(')'); return a; }
        if (x.s === '{') {
          const rows: Ast[][] = [[]];
          for (;;) {
            const v = prefix();
            const plain = v.t === 'unary' && v.a.t === 'value' && typeof v.a.v === 'number' ? { t: 'value' as const, v: v.op === '-' ? -v.a.v : v.a.v } : v;
            if (plain.t !== 'value' && plain.t !== 'error') throw new FormulaSyntax('Only plain values can stand between { and }.');
            rows.at(-1)!.push(plain);
            if (peek() === ',') i++; else if (peek() === ';') { i++; rows.push([]); } else { take('}'); break; }
          }
          if (rows.some((r) => r.length !== rows[0]!.length)) throw new FormulaSyntax('The rows between { and } have different lengths.');
          return { t: 'array', rows };
        }
        throw new FormulaSyntax(`“${x.s}” cannot stand here.`);
      default: throw new FormulaSyntax(`“${x.s}” cannot stand here.`);
    }
  };
  const tree = expression(1);
  if (list[i]) throw new FormulaSyntax(`“${list[i]!.s}” was not expected.`);
  return tree;
}

export function* visit(a: Ast): Generator<Ast> {
  yield a;
  if (a.t === 'call') for (const x of a.args) yield* visit(x);
  else if (a.t === 'unary') yield* visit(a.a);
  else if (a.t === 'op') { yield* visit(a.a); yield* visit(a.b); }
}
/** Addresses as they are, for reading formulas that are not on a live sheet. */
export const plainPlaces = (names: string[] = [], tables: { name: string; cols: string[] }[] = []): Places => ({
  table: (by) => { const x = tables.find((y) => y.name.toLowerCase() === (by.name ?? by.id ?? '').toLowerCase()); return x && { id: `${tables.indexOf(x)}`, name: x.name, cols: x.cols.map((c, i) => ({ id: `${i}`, name: c })) }; },
  sheetByName: (n) => { const i = names.findIndex((x) => x.toLowerCase() === n.toLowerCase()); return i < 0 ? undefined : String(i); }, sheetName: (id) => names[Number(id)],
  rowId: (_s, r) => (r < MAX_ROWS * 11 ? String(r) : undefined), colId: (_s, c) => (c < MAX_COLS * 17 ? String(c) : undefined), rowAt: (_s, id) => Number(id), colAt: (_s, id) => Number(id),
});
export { address };
