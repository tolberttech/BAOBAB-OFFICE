import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookOf, emptySheet, rangeName, type Cell, type Sheet } from '@baobab/sheets';
import { Desk } from '../src/sheets/desk.ts';

const sheet = (name: string, rows: (string | number | null)[][], more: Partial<Sheet> = {}): Sheet => {
  const cells: Record<string, Cell> = {}; rows.forEach((row, r) => row.forEach((v, c) => { if (v !== null) cells[`${String.fromCharCode(65 + c)}${r + 1}`] = typeof v === 'string' && v.startsWith('=') ? { f: v.slice(1) } : { v }; }));
  return { ...emptySheet(name, name), rows: 50, cols: 10, cells, ...more };
};
const desk = (...sheets: Sheet[]) => { const said: string[] = [], d = new Desk(bookOf({ meta: { title: 'T' }, names: {}, sheets }), { say: (x) => said.push(x) }); return { d, said, at: () => rangeName(d.q), text: (a: string, s = d.s!) => { const m = /([A-Z])(\d+)/.exec(a)!; return d.book.text(s, Number(m[2]) - 1, m[1]!.charCodeAt(0) - 65); }, input: (a: string, s = d.s!) => { const m = /([A-Z])(\d+)/.exec(a)!; return d.book.input(s, Number(m[2]) - 1, m[1]!.charCodeAt(0) - 65); }, go: (a: string) => d.goTo(a), type: (x: string) => { d.begin(x); return d.finish(1, 0); } }; };
const table = () => sheet('Sheet1', [['Item', 'Price', 'Count', 'Total'], ['Rice', 20, 3, '=B2*C2'], ['Beans', 10, 5, '=B3*C3'], ['Oil', 30, 2, '=B4*C4'], ['Total', null, null, '=SUM(D2:D4)']]);

test('moving with arrows, Ctrl and arrows, Tab and Enter, hidden and merged cells', () => {
  const { d, at, go } = desk({ ...table(), merges: ['A7:C7'], rowInfo: { 8: { hidden: 1 } } });
  d.move(0, 1); assert.equal(at(), 'B1'); d.move(1, 0, { jump: true }); assert.equal(at(), 'B4'); d.move(1, 0, { jump: true }); assert.equal(at(), 'B50');
  go('A1'); d.move(1, 0, { jump: true, extend: true }); assert.equal(at(), 'A1:A5'); d.move(0, 1, { jump: true, extend: true }); assert.equal(at(), 'A1:D5');
  go('B1'); d.advance(0, 1); d.advance(0, 1); d.advance(1, 0); assert.equal(at(), 'B2', 'Enter goes back to where Tab began');
  go('B6'); d.move(1, 0); assert.equal(at(), 'A7:C7'); d.move(0, 1); assert.equal(at(), 'D7'); go('A8'); d.move(1, 0); assert.equal(at(), 'A10', 'hidden rows are passed over');
  go('A1:B2'); const seen = [0, 1, 2, 3].map(() => { d.advance(0, 1); return `${d.sel.r}${d.sel.c}`; }); assert.deepEqual(seen, ['01', '10', '11', '00']); assert.equal(at(), 'A1:B2');
  go('A50'); d.move(1, 0); assert.equal(at(), 'A51', 'a sheet has no last row until its limit');
  d.goTo('A1'); d.selectAll(); assert.equal(at(), 'A1:D5'); d.selectAll(); assert.equal(at(), `A1:J${d.s!.rows.length}`);
});

test('typing: refused entries stay open and say why', () => {
  const { d, at, go, type, text, said } = desk({ ...table(), lists: [{ range: 'E1:E9', list: 'Paid,Late' }] });
  go('B2'); assert.ok(type('25')); assert.equal(text('D2'), '75'); assert.equal(at(), 'B3');
  go('F1'); assert.equal(type('=1+*2'), false); assert.match(d.typing!.error!, /cannot stand here/); d.cancel(); assert.equal(text('F1'), '');
  go('E1'); assert.equal(type('Maybe'), false); assert.match(d.typing!.error!, /Paid, Late/); d.cancel(); assert.ok(type('paid')); assert.equal(text('E1'), 'Paid');
  go('F1:F3'); d.begin('=B2'); d.finish(0, 0, { fill: true }); assert.deepEqual(['F1', 'F2', 'F3'].map((a) => text(a)), ['25', '10', '30']);
  assert.equal(go('not a place'), false); assert.match(said.at(-1)!, /no place/); go('B2:B4'); assert.ok(go('Amounts'), 'a new name is given to the chosen cells'); go('A1'); assert.ok(go('amounts')); assert.deepEqual(d.q, { r1: 1, c1: 1, r2: 3, c2: 1 });
  d.editable = false; go('A1'); d.begin('x'); assert.equal(d.typing, null); d.clear(); assert.equal(text('A1'), 'Item');
});

test('pointing at cells while typing a formula, also on another sheet', () => {
  const { d, go, input, text } = desk(table(), sheet('My data', [[7], [8]])), other = d.book.shown[1]!;
  go('F1'); d.begin('=SUM('); assert.ok(d.canPoint); d.point({ r: 1, c: 1 }); d.point({ r: 3, c: 1 }, true); assert.equal(d.typing!.text, '=SUM(B2:B4'); d.point({ r: 0, c: 0 }); assert.equal(d.typing!.text, '=SUM(A1', 'pointing again replaces the place');
  d.write('=B2+', 4); d.show(other.id); d.point({ r: 1, c: 0 }); assert.equal(d.typing!.text, "=B2+'My data'!A2"); d.finish(); assert.equal(d.sheetId, d.book.shown[0]!.id, 'back where the formula is'); assert.equal(text('F1'), '28');
  d.begin('=B2'); d.lock(); assert.equal(d.typing!.text, '=$B$2'); d.lock(); assert.equal(d.typing!.text, '=B$2'); d.lock(); assert.equal(d.typing!.text, '=$B2'); d.lock(); assert.equal(d.typing!.text, '=B2'); d.cancel();
  go('F3'); d.begin('=1+2'); assert.equal(d.canPoint, false); d.cancel();
  go('B5'); d.total(); assert.equal(d.typing!.text, '=SUM(B2:B4)'); d.finish(); assert.equal(input('B5'), '=SUM(B2:B4)');
});

test('copying moves addresses, cutting keeps them, and both can go to another workbook', () => {
  const one = desk(table()), two = desk(sheet('Other', [[1]]));
  one.go('D2'); const c = one.d.copy()!; assert.equal(c.text, '60'); one.go('E3'); one.d.paste(c.text, c.html); assert.equal(one.input('E3'), '=C3*D3');
  one.go('H1'); one.type('=UNIQUE(B2:B4)'); one.go('H2'); const f = one.d.copy()!; one.go('J1'); one.d.paste(f.text, f.html); assert.equal(one.input('J1'), f.text, 'a filled cell without its formula is copied as a value');
  one.go('D2'); const v = one.d.copy()!; one.go('F2:F4'); one.d.paste(v.text, v.html, 'values'); assert.deepEqual(['F2', 'F3', 'F4'].map((a) => one.input(a)), ['60', '60', '60'], 'one cell fills the selection');
  one.go('B2:B4'); const x = one.d.copy(true)!; one.go('H2'); one.d.paste(x.text, x.html); assert.equal(one.input('D2'), '=H2*C2'); assert.equal(one.text('D5'), '170'); assert.equal(one.text('B2'), ''); one.d.undo(); assert.equal(one.input('D2'), '=B2*C2'); assert.equal(one.text('B2'), '20');
  one.go('A1:D5'); const all = one.d.copy()!; two.go('B2'); two.d.paste(all.text, all.html); assert.equal(two.input('E6'), '=SUM(E3:E5)'); assert.equal(two.text('E6'), '170');
  two.go('G1'); two.d.paste('a\t1,5\nb\t=1+1\r\n'); assert.deepEqual(['G1', 'G2', 'H2'].map((a) => two.text(a)), ['a', 'b', '2']);
  two.go('A9'); two.d.paste('safe', '<table data-baobab="{&quot;stamp&quot;:1,&quot;q&quot;:{&quot;r1&quot;:-5},&quot;cells&quot;:[[{&quot;v&quot;:{&quot;x&quot;:1},&quot;s&quot;:{&quot;fill&quot;:&quot;url(x)&quot;}}]]}">'); assert.equal(two.text('A9'), ''); assert.deepEqual(two.d.book.style(two.d.s!, 8, 0), {}, 'only known looks are taken from a page');
});

test('cutting to another sheet: formulas everywhere follow the cells', () => {
  const { d, input, text, go } = desk(table(), sheet('Two', [['=Sheet1!B2'], ['=SUM(Sheet1!D2:D4)']])), [one, two] = d.book.shown as [typeof d.book.shown[0], typeof d.book.shown[0]];
  go('A1:D4'); const c = d.copy(true)!; d.show(two!.id); go('C3'); d.paste(c.text, c.html);
  assert.equal(input('A1'), '=D4'); assert.equal(input('F4'), '=D4*E4'); assert.equal(input('D5', one), '=SUM(Two!F4:F6)'); assert.equal(text('D5', one), '170'); assert.equal(text('A2'), '170');
});

test('sorting keeps the heading, filters, finding and replacing', () => {
  const { d, go, text, said } = desk(sheet('Sheet1', [['Name', 'Marks'], ['Ama', 50], ['Kofi', 70], ['Zodwa', 60]]));
  go('B2'); d.sort(true); assert.deepEqual(['A1', 'A2', 'A3', 'A4'].map((a) => text(a)), ['Name', 'Kofi', 'Zodwa', 'Ama']); assert.match(said.at(-1)!, /heading/);
  d.toggleFilter(); d.book.keep(d.s!, 1, ['70', '50']); assert.deepEqual([...d.s!.filteredOut], [2]); go('B2'); d.move(1, 0); assert.equal(rangeName(d.q), 'B4'); d.toggleFilter(); assert.equal(d.s!.filteredOut.size, 0);
  const f = d.search('o'); assert.deepEqual(f.map((x) => x.r), [1, 2]); assert.equal(d.replace(f, 'o', '0'), 2); assert.equal(text('A2'), 'K0fi');
  go('B1:B4'); assert.deepEqual(d.sums(), { sum: 180, count: 4, numbers: 3 });
});

test('the selection stays with its cells when someone else inserts rows above', () => {
  const { d, go } = desk(table()); go('B4'); d.begin('99');
  d.book.insert(d.s!, 'rows', 1, 2);
  assert.equal(rangeName(d.q), 'B6'); d.finish(); assert.equal(d.book.text(d.s!, 5, 1), '99'); assert.equal(d.book.text(d.s!, 3, 1), '20');
  d.remove('rows'); assert.equal(d.book.text(d.s!, 5, 0), 'Total');
});
