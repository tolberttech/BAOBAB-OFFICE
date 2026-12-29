/** All answers as a table, for Sheets, Excel and CSV. */
import { address, emptySheet, type Cell, type Workbook } from '@baobab/sheets';
import { marks, number, words, type Data } from './answers.ts';
import type { FormContent, Question } from './model.ts';

export interface Sent { id: string; at: string; name: string | null; email: string | null; seconds: number | null; data: Data; given?: Record<string, number> }
export type Entry = string | number | null | { day: number; time?: boolean };
/** The number a spreadsheet keeps for a day written as 2027-01-05 or 2027-01-05T09:00. */
const isoSerial = (s: string): number => Date.parse(`${s.length === 10 ? `${s}T00:00` : s}:00Z`) / 86_400_000 + 25_569;
const lineWords = (q: Question, line: string, d: Data): Entry => ((d[q.id] as Record<string, string[]> | undefined)?.[line] ?? []).map((x) => q.cols?.find((c) => c.id === x)?.text ?? '?').join('; ') || null;
function one(q: Question, d: Data): Entry { const v = d[q.id]; if (v === undefined) return null; if (typeof v === 'number') return v; if (q.check === 'number') return number(v as string) ?? String(v); if (q.type === 'date' && q.what !== 'time') return { day: isoSerial(v as string), ...(q.what === 'both' ? { time: true } : {}) }; return words(q, v); }
/** The columns of the questions. `key` stays the same when a title changes. */
export const answerColumns = (questions: { q: Question; gone: boolean }[], words = { question: 'Question', deleted: 'deleted' }): { key: string; name: string; get: (d: Data) => Entry }[] => questions.flatMap(({ q, gone }) => { const name = `${q.title || words.question}${gone ? ` (${words.deleted})` : ''}`; return q.type === 'grid' ? (q.choices ?? []).map((l) => ({ key: `q${q.id}x${l.id}`, name: `${name}: ${l.text}`, get: (d: Data) => lineWords(q, l.id, d) })) : [{ key: `q${q.id}`, name, get: (d: Data) => one(q, d) }]; });
/** A moment as the clocks showed it `zone` minutes away from world time. */
export const sentAt = (at: string, zone: number): Entry => ({ day: isoSerial(new Date(+new Date(at) + zone * 60_000).toISOString().slice(0, 16)), time: true });
/** `zone` is the difference to world time in minutes, for the times of sending. */
export function answerTable(f: FormContent, questions: { q: Question; gone: boolean }[], all: Sent[], zone = 0): Entry[][] {
  const cols = answerColumns(questions);
  return [['No.', 'Sent', 'Name', 'Email', 'Seconds', ...(f.quiz ? ['Marks', 'Out of'] : []), ...cols.map((c) => c.name)], ...all.map((a, i) => { const m = f.quiz ? marks(f, a.data, a.given) : null; return [i + 1, sentAt(a.at, zone), a.name, a.email, a.seconds, ...(m ? [m.points, m.of] : []), ...cols.map((c) => c.get(a.data))]; })];
}
export function answerBook(title: string, rows: Entry[][]): Workbook {
  const s = emptySheet('Answers'), wide = rows[0]?.length ?? 1; s.rows = Math.max(s.rows, rows.length + 20); s.cols = Math.max(s.cols, wide); s.frozen = { rows: 1, cols: 0 };
  rows.forEach((r, i) => r.forEach((v, c) => { if (v === null || v === '') return; const cell: Cell = typeof v === 'object' ? { v: v.day, s: { nf: v.time ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd' } } : { v }; if (i === 0) cell.s = { b: 1, wrap: 1, v: 'middle', fill: '#e7f4ec' }; s.cells[address(i, c)] = cell; })); for (let c = 0; c < wide; c++) s.colInfo[c] = { size: c === 0 ? 44 : c === 1 ? 128 : c < 4 ? 130 : 160 }; return { meta: { title }, sheets: [s], names: {} };
}
/** For other programs. A text that such a program would take for a formula gets a mark in front. */
export function answerCsv(rows: Entry[][]): string { const cell = (v: Entry) => { if (v === null) return ''; let s = typeof v === 'object' ? new Date(Math.round((v.day - 25569) * 86400) * 1000).toISOString().slice(0, v.time ? 16 : 10).replace('T', ' ') : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r;]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }; return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`; }
