import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import * as Y from 'yjs';
import { Book, mainArea, parseRange, putTogether, type Together } from '../src/index.ts';
import { exportXlsx } from '../src/xlsx/index.ts';

type Cell = string | number | null;
/** A book with a sheet for each list of rows, which begin at A1. */
function make(...sheets: [string, Cell[][]][]) {
  const book = new Book(new Y.Doc(), {}); if (!book.order.length) book.addSheet();
  const views = sheets.map(([name, rows]) => { const id = book.addSheet({ name, cols: [] }), s = book.sheet(id)!; book.edit(s, rows.flatMap((x, r) => x.flatMap((raw, c) => (raw === null ? [] : [{ r, c, raw: typeof raw === 'string' && raw.startsWith('=') ? book.formula(s, raw.slice(1), { r, c }) : raw }])))); return book.sheet(id)!; });
  const run = (how: Together, areas?: string[]) => { const id = putTogether(book, views.map((s, i) => ({ s, q: areas ? parseRange(areas[i]!)! : mainArea(book, s)! })), how, { sheet: 'Together', from: 'From' }), t = book.sheet(id)!; return { t, table: Array.from({ length: t.used.r + 1 }, (_, r) => Array.from({ length: t.used.c + 1 }, (_, c) => book.value(t, r, c))) }; };
  return { book, views, run };
}
const JAN: [string, Cell[][]] = ['Jan', [['Item', 'Sold', 'Money'], ['Rice', 5, 50], ['Beans', 2, 30]]], FEB: [string, Cell[][]] = ["Feb '26", [['Item', 'Money', 'Note', 'Sold'], ['beans', 45, 'late', 3], ['Yam', -8, 'returned', 1], ['Rice', null, 'none', 4]]];

test('sheets are added up by their headings, in whatever order, and the sums follow', () => {
  const { book, views, run } = make(JAN, FEB), { t, table } = run('sum'); assert.deepEqual(table, [['Item', 'Sold', 'Money'], ['Rice', 9, 50], ['Beans', 5, 75], ['Yam', 1, -8]]);
  book.edit(views[0]!, [{ r: 1, c: 1, raw: 100 }]); assert.equal(book.value(t, 1, 1), 104); book.sort(views[1]!, parseRange('A1:D4')!, [{ c: 1, down: true }], true); assert.deepEqual([book.value(t, 1, 1), book.value(t, 2, 2), book.value(t, 3, 2)], [104, 75, -8]);
});
test('average, count, highest and lowest leave empty cells out', () => {
  assert.deepEqual(make(JAN, FEB).run('average').table.slice(1), [['Rice', 4.5, 50], ['Beans', 2.5, 37.5], ['Yam', 1, -8]]); assert.deepEqual(make(JAN, FEB).run('count').table.slice(1), [['Rice', 2, 1], ['Beans', 2, 2], ['Yam', 1, 1]]);
  assert.deepEqual(make(JAN, FEB).run('min').table.slice(1), [['Rice', 4, 50], ['Beans', 2, 30], ['Yam', 1, -8]]); const m = make(['A', [['x', 'n'], ['a', -5]]], ['B', [['x', 'n'], ['a', null], ['b', -3]]]); assert.deepEqual(m.run('max').table.slice(1), [['a', -5], ['b', -3]]);
});
test('names that look like conditions, extra spaces and equal headings are all kept', () => {
  const { table } = make(['A', [['x', 'n', 'n'], ['>5', 1, 10], ['a*', 2, 20], ['ab', 3, 30], ['two  words', 4, 40]]], ['B', [['x', 'n', 'n'], ['>5', 1, 10], ['a*', 2, 20], ['two words', 4, 40], [2026, 9, 90]]]).run('sum'); assert.deepEqual(table, [['x', 'n', 'n'], ['>5', 2, 20], ['a*', 4, 40], ['ab', 3, 30], ['two  words', 8, 80], [2026, 9, 90]]);
});
test('one long list says where each row came from', () => {
  const { book, run } = make(JAN, FEB), before = book.order.length, { table } = run('list'); assert.deepEqual(table, [['From', 'Item', 'Sold', 'Money', 'Note'], ['Jan', 'Rice', 5, 50, null], ['Jan', 'Beans', 2, 30, null], ["Feb '26", 'beans', 3, 45, 'late'], ["Feb '26", 'Yam', 1, -8, 'returned'], ["Feb '26", 'Rice', 4, null, 'none']]);
  book.undo.undo(); assert.equal(book.order.length, before, 'one step back takes the sheet away');
  book.asOne(() => { const id = run('sum').t.id; book.resize(book.sheet(id)!, 'cols', 0, 0, 200); }); book.undo.undo(); assert.equal(book.order.length, before, 'also when more is done in the same step');
});
test('the list of a sheet is found without its title, and what cannot be done is refused', () => {
  const { book, views, run } = make(['A', [['Sales of the year'], ['Item', 'Sold'], ['Rice', 5]]], ['B', [['Item', 'Colour'], ['Rice', 'white']]]); assert.deepEqual(mainArea(book, views[0]!), parseRange('A2:B3'));
  assert.throws(() => putTogether(book, [{ s: views[0]!, q: parseRange('A2:B3')! }], 'sum', { sheet: 'x', from: 'y' }), /at least two/); assert.throws(() => run('sum', ['A2:B2', 'A1:B2']), /row of headings/); const none = make(['A', [['Item', 'Colour'], ['Rice', 'white']]], ['B', [['Item', 'Colour'], ['Yam', 'brown']]]); assert.throws(() => none.run('sum'), /no numbers/);
});
test('LibreOffice works the formulas out to the same numbers', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'together-')); try {
    const hows = ['sum', 'average', 'count', 'max', 'min'] as const, wish = hows.map((how) => { const { book, run } = make(JAN, FEB), { t, table } = run(how); for (const x of [...book.order]) if (x !== t) book.moveSheet(x, 1); while (book.order[0] !== t) book.moveSheet(t, -1);
      // Without the results, so that they have to be worked out.
      const parts = unzipSync(exportXlsx(book)); let cut = 0; for (const n of Object.keys(parts)) if (/worksheets\/sheet\d+\.xml$/.test(n)) parts[n] = strToU8(strFromU8(parts[n]!).replace(/(<\/f>)<v>[^<]*<\/v>/g, (_, f: string) => { cut++; return f; })); assert.ok(cut >= 5); writeFileSync(join(dir, `${how}.xlsx`), zipSync(parts)); return table.slice(1).map((r) => r.slice(1).map((v) => (v === null ? '' : String(v)))); });
    execFileSync('/usr/bin/soffice', [`-env:UserInstallation=file://${dir}/p`, '--headless', '--convert-to', 'csv', '--outdir', dir, ...hows.map((x) => join(dir, `${x}.xlsx`))], { stdio: 'ignore', timeout: 90_000 });
    hows.forEach((how, i) => assert.deepEqual(readFileSync(join(dir, `${how}.csv`), 'utf8').trim().split('\n').slice(1).map((l) => l.trim().split(',').slice(1)), wish[i], how));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
