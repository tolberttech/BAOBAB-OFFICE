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

test('several areas at once: choosing, formatting, clearing, adding up, going round and copying', () => {
  const { d, at, go, text, input, said } = desk(table()), areas = () => d.qs.map(rangeName).join(' '), s = () => d.s!;
  go('A2:A3'); d.add(1, 3); d.extend(2, 3); assert.equal(areas(), 'A2:A3 D2:D3'); assert.equal(at(), 'D2:D3'); assert.equal(d.sums()!.count, 4);
  d.format({ b: 1 }); assert.deepEqual([[1, 0], [2, 0], [1, 3], [2, 3], [1, 1]].map(([r, c]) => !!d.book.style(s(), r!, c!).b), [true, true, true, true, false]); d.undo(); assert.equal(d.book.style(s(), 1, 0).b, undefined, 'one step back for all of it');
  // Enter goes from the end of one area to the next, and backwards.
  const round = (by: 1 | -1) => Array.from({ length: 5 }, () => { d.advance(by, 0); return `${'ABCDEF'[d.sel.c]}${d.sel.r + 1}`; }).join(' '); assert.equal(round(1), 'D3 A2 A3 D2 D3'); assert.equal(round(-1), 'D2 A3 A2 D3 D2'); assert.equal(areas().split(' ').sort().join(' '), 'A2:A3 D2:D3');
  // What was chosen twice counts once. A cell that is clicked again is let go.
  go('B2:B4'); d.add(2, 1); d.extend(3, 2); const twice = d.sums()!; go('B2:B4'); const b = d.sums()!.sum; go('C3:C4'); assert.equal(twice.sum, b + d.sums()!.sum); go('A1'); d.add(4, 4); d.add(4, 4); assert.equal(areas(), 'A1');
  // Side by side it is one block, with results instead of formulas. Otherwise it says why not.
  go('A2:A4'); d.add(1, 3); d.extend(3, 3); const c = d.copy()!; assert.equal(c.text.split('\n').length, 3); go('F2'); d.paste(c.text, c.html); assert.equal(text('G2'), text('D2')); assert.equal(input('G2'), text('D2')); assert.equal(at(), 'F2:G4');
  go('A2'); d.add(4, 3); assert.equal(d.copy(), null); assert.match(said.at(-1)!, /same rows or the same columns/); d.total(); assert.match(said.at(-1)!, /one area only/); d.paste('x'); assert.equal(text('A2') === 'x', false);
  // Named in the box, filled at once, and the arrows choose more after Shift+F8.
  assert.ok(go('F9, H9:H10')); assert.equal(areas(), 'F9 H9:H10'); d.begin('7'); d.finish(0, 0, { fill: true }); assert.deepEqual(['F9', 'H9', 'H10', 'G9'].map((a) => text(a)), ['7', '7', '7', '']); d.clear(); assert.equal(text('F9') + text('H10'), '');
  go('A1'); d.keep(); d.move(0, 1); d.move(0, 1); d.move(1, 0, { extend: true }); assert.equal(areas(), 'A1 C1:C2'); d.keep(); d.move(1, 0); assert.equal(areas(), 'A1 C1:C2 C2'); d.let(); assert.equal(areas(), 'C2'); d.move(0, 1); assert.equal(areas(), 'D2');
});
test('several rows and columns are inserted, hidden and deleted together, and stay chosen when others come and go', () => {
  const { d, go, text } = desk(sheet('N', Array.from({ length: 8 }, (_, i) => [i + 1, `r${i + 1}`]))), first = () => Array.from({ length: 8 }, (_, i) => text(`A${i + 1}`)).join(' ');
  d.selectRows(1, 1); d.add(3, 0, 'rows'); d.selectRows(3, 4, true); d.add(1, 0, 'rows'); assert.deepEqual(d.lines('rows'), [[1, 1], [3, 4]]); assert.ok(d.wholeRows); d.remove('rows'); assert.equal(first(), '1 3 6 7 8   '); d.undo(); assert.equal(first(), '1 2 3 4 5 6 7 8');
  go('A2'); d.add(4, 0); d.insert('rows'); assert.equal(first(), '1  2 3 4  5 6'); assert.equal(d.qs.map(rangeName).join(' '), 'A3 A7'); d.undo(); go('A1'); d.add(1, 0); d.eachLine('rows', (a, b) => d.book.hide(d.s!, 'rows', a, b, true)); assert.equal(d.s!.tops[2], 0);
});
