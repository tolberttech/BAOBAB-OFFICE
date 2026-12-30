/** The tables of a document as a spreadsheet: each on its own sheet, with numbers, dates and amounts that can be calculated with. */
import type { Node } from '@baobab/docs';
import { address, DEFAULT_COLS, DEFAULT_ROWS, emptySheet, MAX_CELLS, MAX_COLS, MAX_ROWS, validSheetName, type Cell, type Sheet, type Style, type Workbook } from './model.ts';
import { CURRENCIES, dayFirst, isDateFormat, readInput } from './values.ts';
import { inputIn } from './writing.ts';

const blocks = (n: Node): Node[] => (['paragraph', 'heading'].includes(n.type) ? [n] : (n.content ?? []).flatMap(blocks)), said = (n: Node): string => n.text ?? (n.type === 'hardBreak' ? '\n' : (n.content ?? []).map(said).join('')), words = (n: Node) => said(n).replace(/[ \t\u00a0]+/g, ' ').trim();
const heavy = (n: Node): boolean => { const t = blocks(n).flatMap((b) => b.content ?? []).filter((x) => x.text?.trim()); return t.length > 0 && t.every((x) => x.marks?.some((m) => m.type === 'bold')); };
const DATE = /^(\d{1,2})([-/.])(\d{1,2})\2(?:\d{4}|\d{2})$/;
/** How the numbers of a table are written. One that can be read in one way only tells it for all others. */
export function habits(texts: string[]): { comma: boolean; first: boolean } {
  const dates = texts.map((x) => DATE.exec(x)).filter((m) => m !== null), bare = texts.filter((x) => !DATE.test(x)).map((x) => x.replace(/^[^\d(-]*|[^\d)]*$/g, ''));
  return { comma: bare.some((x) => /^[(-]?[\d. \u00a0\u202f]*\d,(?:\d{1,2}|\d{4,})\)?$/.test(x)) && !bare.some((x) => /^[(-]?[\d,]*\.\d{1,2}\)?$/.test(x)), first: dates.some((m) => +m[1]! > 12) || (!dates.some((m) => +m[3]! > 12) && dayFirst) };
}
export function read(text: string, { comma, first }: ReturnType<typeof habits>): { v: string | number | boolean; nf?: string } {
  const s = text.trim().replace(/[\u2212\u2013](?=\s?[^\s\p{L}]*\d)/gu, '-'); if (text.startsWith("'") || !/\d/.test(s)) return { v: readInput(text).v }; if (text.trim().includes('\n')) return { v: text };
  // More digits than a number can hold, as in long account numbers.
  if (s.replace(/\D/g, '').length > 15) return { v: text, nf: '@' };
  // Amounts with the code of a currency, such as NGN 1,500.
  const coded = /^([A-Z]{3})\s?([(-]?[\d.,].*)$/.exec(s) ?? /^([(-]?[\d.,].*\d\)?)\s?([A-Z]{3})$/.exec(s); if (coded) { const front = /^[A-Z]/.test(coded[1]!), code = front ? coded[1]! : coded[2]!, sum = CURRENCIES.some((c) => c.code === code) ? read(front ? coded[2]! : coded[1]!, { comma, first }) : null; if (sum && typeof sum.v === 'number' && !/[^#,.0]/.test(sum.nf ?? '')) { const n = sum.nf ?? (Number.isInteger(sum.v) ? '#,##0' : '#,##0.00'), whole = front ? `"${code} "${n}` : `${n} "${code}"`; return { v: sum.v, nf: `${whole};-${whole}` }; } return { v: text }; }
  // Accountants put brackets around what is owed, some programs the minus behind it.
  const owed = /^\((.*\d.*)\)$/.exec(s) ?? /^([^-]*\d[^-]*)-$/.exec(s), plain = owed ? owed[1]!.trim() : s, got = readInput(comma ? inputIn(plain, { comma, lang: 'en' }) : plain, first); if (typeof got.v !== 'number') return { v: text };
  if (owed) return isDateFormat(got.nf) || got.v < 0 ? { v: text } : { v: -got.v, nf: got.nf };
  // Phone numbers and codes such as 007 lose their meaning as numbers.
  return /^[+0]\d/.test(s) && !isDateFormat(got.nf) ? { v: text, nf: '@' } : { v: got.v, nf: got.nf };
}

function sheetOf(table: Node, name: string, id: string): Sheet {
  const out: Sheet = { ...emptySheet(name, id), cells: {} }, full = new Set<string>(), rows = table.content ?? [], how = habits(rows.flatMap((r) => (r.content ?? []).map(words))); let cols = 0;
  rows.forEach((row, r) => { let c = 0; for (const cell of row.content ?? []) {
    while (full.has(`${r} ${c}`)) c++; const wide = Number(cell.attrs?.colspan) || 1, tall = Number(cell.attrs?.rowspan) || 1, widths = cell.attrs?.colwidth as number[] | null | undefined;
    for (let y = 0; y < tall; y++) for (let x = 0; x < wide; x++) full.add(`${r + y} ${c + x}`); for (let x = 0; x < wide; x++) if (widths?.[x] && !out.colInfo[c + x]) out.colInfo[c + x] = { size: Math.round(Math.min(480, widths[x]! + 8)) };
    const parts = blocks(cell), text = parts.map(words).filter(Boolean).join('\n'), { v, nf = typeof v === 'number' && /\d[.,]\d\d\)?-?$/.test(text) ? '#,##0.00' : undefined } = read(text, how), h = parts[0]?.attrs?.textAlign, head = cell.type === 'tableHeader', s: Style = { ...(head || heavy(cell) ? { b: 1 as const } : {}), ...(nf ? { nf } : {}), ...(h === 'center' || h === 'right' && typeof v !== 'number' ? { h } : {}), ...(text.length > 40 || text.includes('\n') ? { wrap: 1 as const, v: 'top' as const } : {}) };
    if (text) { const made: Cell = { v, ...(Object.keys(s).length ? { s } : {}) }; out.cells[address(r, c)] = made; } if (wide > 1 || tall > 1) out.merges.push(`${address(r, c)}:${address(r + tall - 1, c + wide - 1)}`); c += wide; cols = Math.max(cols, c);
  } });
  if (rows.length > 3 && rows[0]!.content?.some((x) => x.type === 'tableHeader') && !rows[0]!.content.some((x) => Number(x.attrs?.rowspan) > 1)) out.frozen = { rows: 1, cols: 0 };
  out.rows = Math.max(DEFAULT_ROWS, rows.length); out.cols = Math.max(DEFAULT_COLS, cols); return out;
}

/** `word` is what a sheet is called when nothing stands over its table, such as "Table". Null when there is no table. */
export function tablesWorkbook(doc: Node, title: string, word = 'Table'): Workbook | null {
  const sheets: Sheet[] = [], names = new Set<string>(); let over = '', head = '', count = 0, cells = 0;
  const walk = (list: Node[]) => { for (const n of list) {
    if (n.type === 'table') {
      count++; if (head) over = head; const short = over.replace(/[\\/?*[\]:\u0000-\u001f\u27e6\u27e7]/g, ' ').replace(/\s+/g, ' ').replace(/^['\s]+|['\s.]+$/g, ''), wish = over.length < 60 && validSheetName(short.slice(0, 31).trim()) ? short.slice(0, 31).trim() : `${word} ${count}`; let name = wish; for (let k = 2; names.has(name.toLowerCase()); k++) name = `${wish.slice(0, 27)} ${k}`; names.add(name.toLowerCase());
      const s = sheetOf(n, name, `s${count}`); cells += Object.keys(s.cells).length; if (s.rows > MAX_ROWS || s.cols > MAX_COLS || cells > MAX_CELLS) throw new Error('This file is too large. A spreadsheet can hold 100 000 rows, 1000 columns and 300 000 filled cells.'); sheets.push(s); over = head = '';
    } else if (n.type === 'paragraph' || n.type === 'heading') { const w = words(n); if (w) { if (n.type === 'heading') head = w; over = /[.!?;]$/.test(w) ? '' : w; } } else if (n.type !== 'pageBreak') { over = ''; walk(n.content ?? []); }
  } };
  walk(doc.content ?? []); return sheets.length ? { meta: { title: title.slice(0, 200) }, names: {}, sheets } : null;
}
