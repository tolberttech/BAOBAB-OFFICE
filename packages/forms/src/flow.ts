/**
 * Answers that arrive in a spreadsheet by themselves. The server is the only one who writes them, so two people with the file open cannot bring the same
 * answer twice. A row is known by the number of its answer and not by its place, because people sort, filter and add columns of their own.
 */
import { completing, makeTable, resizeTable, SheetError, type Book, type Edit, type LiveTable, type Style } from '@baobab/sheets';
import { marks } from './answers.ts';
import type { FormContent, Question } from './model.ts';
import { answerColumns, sentAt, type Entry, type Sent } from './table.ts';

export type Numbered = Sent & { /** The first answer of a form is 1. A number is never given twice. */ no: number };
/** The headings that are not questions, in the language of whoever set this up. */
export const HEADS = { no: 'No.', at: 'Sent', name: 'Name', email: 'Email', seconds: 'Seconds', points: 'Marks', of: 'Out of', question: 'Question', deleted: 'deleted' };
export type Heads = typeof HEADS;
interface Column { key: string; name: string; wide: number; get: (a: Numbered) => Entry }
const ID = (key: string) => `in${key}`, HEAD: Style = { b: 1, wrap: 1, v: 'middle' };

function columns(f: FormContent, questions: { q: Question; gone: boolean }[], heads: Heads, zone: (at: string) => number): Column[] {
  const m = (a: Numbered) => marks(f, a.data, a.given);
  return [{ key: 'no', name: heads.no, wide: 52, get: (a) => a.no }, { key: 'at', name: heads.at, wide: 128, get: (a) => sentAt(a.at, zone(a.at)) }, { key: 'name', name: heads.name, wide: 130, get: (a) => a.name }, { key: 'email', name: heads.email, wide: 130, get: (a) => a.email }, { key: 'seconds', name: heads.seconds, wide: 90, get: (a) => a.seconds },
    ...(f.quiz ? [{ key: 'points', name: heads.points, wide: 80, get: (a: Numbered) => m(a).points }, { key: 'of', name: heads.of, wide: 80, get: (a: Numbered) => m(a).of }] : []), ...answerColumns(questions, heads).map((c) => ({ key: c.key, name: c.name, wide: 160, get: (a: Numbered) => c.get(a.data) }))];
}

/** A new sheet for the answers of a form, with only its headings. Gives its id and the columns it has. */
export function startFlow(book: Book, name: string, f: FormContent, questions: { q: Question; gone: boolean }[], heads: Heads): { tab: string; known: string[] } {
  const cols = columns(f, questions, heads, () => 0).slice(0, 900), tab = book.addSheet({ name, cols: cols.map((c) => ID(c.key)) }), s = () => book.sheet(tab)!;
  book.edit(s(), cols.map((c, i) => ({ r: 0, c: i, raw: c.name, style: HEAD }))); cols.forEach((c, i) => book.resize(s(), 'cols', i, i, c.wide));
  makeTable(book, s(), { r1: 0, c1: 0, r2: 1, c2: cols.length - 1 }, { look: 'green' }); book.freeze(s(), 1, 0); book.doc.getMap('meta').set('form', tab); return { tab, known: cols.map((c) => c.key) };
}

export interface Arriving { tab: string; /** Columns made before. One that a person took out does not come back. */ known: string[]; heads: Heads; /** Minutes from world time to the clocks of whoever set this up, at a moment. */ zone: (at: string) => number; answers: Numbered[]; /** Every answer there is, when something other than a new one happened: rows of deleted ones go, and marks are brought up to date. */ all?: Numbered[] | undefined }
/** Brings answers in. Gives the columns known now, or null when the sheet is gone. What people put beside or below the answers stays as it is. */
export function flow(book: Book, f: FormContent, questions: { q: Question; gone: boolean }[], o: Arriving): string[] | null {
  if (!book.sheet(o.tab)) return null;
  const s = () => book.sheet(o.tab)!, wanted = columns(f, questions, o.heads, o.zone), known = new Set(o.known), was = book.free; book.free = true;
  const places = () => new Map(wanted.flatMap((w) => { const c = s().colAt.get(ID(w.key)); return c === undefined ? [] : [[w.key, c] as const]; }));
  /** Where the answers are now: their table, or the same cells when somebody made plain cells of it. `last` is the last row with an answer. */
  const look = (): { t: LiveTable | undefined; at: Map<string, number>; top: number; last: number; c1: number; c2: number; rows: Map<number, number> } | null => {
    const at = places(), list = [...at.values()]; if (!list.length) return null;
    const t = book.tables.find((x) => x.sheet.id === o.tab && list.some((c) => c >= x.q.c1 && c <= x.q.c2)), mine = new Set(list), used: number[] = []; for (const key of s().raw.keys()) { const p = s().place(key); if (p && mine.has(p.c) && (!t || (p.r >= t.q.r1 && p.r <= t.q.r2 - (t.totals ? 1 : 0)))) used.push(p.r); }
    const top = t ? t.q.r1 : used.reduce((a, b) => Math.min(a, b), Infinity), first = Number.isFinite(top) ? top : 0, no = at.get('no'), rows = new Map<number, number>(); if (no !== undefined) for (const r of new Set(used)) { const v = s().raw.get(s().key(r, no)); if (r > first && typeof v === 'number') rows.set(v, r); }
    return { t, at, top: first, last: used.reduce((a, b) => Math.max(a, b), first), c1: t ? t.q.c1 : Math.min(...list), c2: t ? t.q.c2 : Math.max(...list), rows };
  };
  try {
    // A question added to the form later comes behind the others.
    for (const x of wanted) if (!known.has(x.key)) {
      known.add(x.key); const now = look(); if (!now || s().cols.length >= 1000) continue; const last = Math.max(...now.at.values());
      book.insert(s(), 'cols', last + 1, 1, [ID(x.key)]); const t = now.t && book.table(now.t.id); if (t && t.q.c2 === last) resizeTable(book, t, { ...t.q, c2: last + 1 });
      book.edit(s(), [{ r: now.top, c: last + 1, raw: x.name, style: HEAD }]); book.resize(s(), 'cols', last + 1, last + 1, x.wide);
    }
    if (o.all) {
      const all = new Map(o.all.map((a) => [a.no, a])), now = look(), gone = now ? [...now.rows].filter(([n]) => !all.has(n)).map(([, r]) => r).sort((a, b) => a - b) : [];
      if (now && gone.length) {
        const out = new Set(gone), end = now.t ? now.t.q.r2 - (now.t.totals ? 1 : 0) : now.last, keep: number[] = []; for (let r = now.top + 1; r <= end; r++) if (!out.has(r)) keep.push(r);
        const beside = [...s().raw.keys()].some((key) => { const p = s().place(key); return !!p && out.has(p.r) && (p.c < now.c1 || p.c > now.c2); });
        // Whole rows go only when nothing of anybody else is in them, and a table keeps one row.
        if (beside || !keep.length) { book.arrange(s(), { r1: now.top + 1, r2: end, c1: now.c1, c2: now.c2 }, keep); const t = now.t && book.table(now.t.id), n = Math.max(1, keep.length); if (t && !t.totals && end > now.top + n) resizeTable(book, t, { ...t.q, r2: now.top + n }); }
        else for (let i = gone.length - 1; i >= 0;) { const to = gone[i]!; let from = to; while (i > 0 && gone[i - 1] === from - 1) { from--; i--; } i--; book.remove(s(), 'rows', from, to); }
      }
      const then = look(), edits: Edit[] = []; if (then) for (const w of wanted) { const c = then.at.get(w.key); if (c !== undefined && (w.key === 'points' || w.key === 'of')) for (const [n, r] of then.rows) { const a = all.get(n), v = a && w.get(a); if (typeof v === 'number' && s().raw.get(s().key(r, c)) !== v) edits.push({ r, c, raw: v }); } } if (edits.length) book.edit(s(), edits);
    }
    const now = look(), fresh = now ? o.answers.filter((a) => !now.rows.has(a.no)) : []; if (!now || !fresh.length) return [...known];
    const { t, last, c1, c2 } = now, first = last + 1, end = last + fresh.length, floor = t?.totals ? t.q.r2 : Infinity, free = (r: number) => { if (r >= floor) return false; for (let c = c1; c <= c2; c++) if (book.has(s(), r, c)) return false; return true; };
    // Empty rows below are used up first. Where something stands below, it moves down.
    let room = 0; while (room < fresh.length && first + room < s().rows.length && free(first + room)) room++;
    if (room < fresh.length) { if (first + room >= s().rows.length) book.ensure(s(), end, 0); else book.insert(s(), 'rows', first + room, fresh.length - room); }
    if (end >= s().rows.length) throw new SheetError('A sheet can have 100 000 rows.');
    const edits: Edit[] = []; fresh.forEach((a, i) => { for (const w of wanted) { const c = now.at.get(w.key), v = c === undefined ? null : w.get(a); if (c === undefined || v === null || v === '') continue; const above = last > now.top ? book.style(s(), last, c) : {}; edits.push({ r: first + i, c, ...(typeof v === 'object' ? { raw: v.day, style: { ...above, nf: above.nf ?? (v.time ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd') } } : { raw: v }) }); } });
    const table = t && book.table(t.id), q = table && { ...table.q, r2: end };
    // Formulas that a person put into the table go on in the new rows.
    const more = table && q && last > now.top ? completing(book, { t: { ...table, q: { ...table.q, r2: last } }, q }, edits) : [];
    if (table && q && table.q.r2 - (table.totals ? 1 : 0) < end) resizeTable(book, table, { ...q, r2: end + (table.totals ? 1 : 0) });
    book.edit(s(), [...edits, ...more]);
  } finally { book.free = was; } return [...known];
}
