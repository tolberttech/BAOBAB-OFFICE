/** Text tables: CSV files and what other programs put on the clipboard. */
import { DEFAULT_COLS, DEFAULT_ROWS, emptySheet, address, MAX_CELLS, MAX_COLS, MAX_ROWS, type Cell, type Workbook } from './model.ts';
import { readInput } from './values.ts';
import { inputIn } from './writing.ts';

/** Splits text into rows and cells. Quoted cells may hold separators and line breaks. */
export function readCsv(text: string, separator?: string): string[][] {
  text = text.replace(/^\ufeff/, '');
  const line = text.slice(0, 20_000).split(/\r?\n/).slice(0, 10).join('\n').replace(/"[^"]*"/g, ''), sep = separator ?? [',', ';', '\t', '|'].map((c) => [c, line.split(c).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const rows: string[][] = [[]]; let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === sep) { rows.at(-1)!.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; rows.at(-1)!.push(cell); cell = ''; rows.push([]); } else cell += ch;
  }
  if (cell !== '' || rows.at(-1)!.length) rows.at(-1)!.push(cell); else rows.pop();
  return rows;
}
const write = (rows: string[][], sep: string, end: string) => rows.map((r) => r.map((c) => (c.includes(sep) || /["\r\n]/.test(c) ? `"${c.replaceAll('"', '""')}"` : c)).join(sep)).join(end);
export const writeCsv = (rows: string[][], separator = ',') => `\ufeff${write(rows, separator, '\r\n')}\r\n`;
export const writeTsv = (rows: string[][]) => write(rows, '\t', '\n');

/** Text that starts with "=" stays text: a file from somewhere else should not bring formulas along unseen. */
export function csvWorkbook(text: string, title: string): Workbook {
  const rows = readCsv(text), cols = rows.reduce((n, r) => Math.max(n, r.length), 0), cells: Record<string, Cell> = {};
  if (rows.length > MAX_ROWS || cols > MAX_COLS || rows.reduce((n, r) => n + r.length, 0) > MAX_CELLS) throw new Error('This file is too large. A spreadsheet can hold 100 000 rows, 1000 columns and 300 000 filled cells.');
  // Where a comma stands in numbers, a semicolon stands between cells. The file itself tells.
  const all = rows.flat(), comma = all.some((x) => /^-?[\d \u00a0\u202f]*\d,(?:\d{1,2}|\d{4,})$/.test(x.trim())) && !all.some((x) => /^-?[\d,]*\.\d+$/.test(x.trim())), read = (x: string) => readInput(comma ? inputIn(x, { comma, lang: 'en' }) : x);
  rows.forEach((row, r) => row.forEach((x, c) => {
    if (x === '') return;
    // Phone numbers and codes such as 007 lose their meaning as numbers.
    if (/^[+0]\d/.test(x.trim()) && !/^0\d?[/.:-]/.test(x.trim())) { cells[address(r, c)] = { v: x, s: { nf: '@' } }; return; }
    const { v, nf } = read(x); cells[address(r, c)] = { v, ...(nf ? { s: { nf } } : {}) };
  }));
  return { meta: { title }, names: {}, sheets: [{ ...emptySheet('Sheet1'), rows: Math.max(DEFAULT_ROWS, rows.length), cols: Math.max(DEFAULT_COLS, cols), cells }] };
}
