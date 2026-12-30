/** Tables of a document as sheets, and what their words mean. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Node } from '@baobab/docs';
import { csvWorkbook, tablesWorkbook } from '../src/index.ts';

const p = (text: string): Node => ({ type: 'paragraph', ...(text ? { content: [{ type: 'text', text }] } : {}) }), h = (text: string): Node => ({ ...p(text), type: 'heading', attrs: { level: 2 } }), cell = (text: string, attrs = {}, type = 'tableCell'): Node => ({ type, attrs: { colspan: 1, rowspan: 1, ...attrs }, content: text.split('\n').map(p) }), table = (...rows: Node[][]): Node => ({ type: 'table', attrs: { borders: true }, content: rows.map((content) => ({ type: 'tableRow', content })) }), one = (...texts: string[]) => { const s = tablesWorkbook({ type: 'doc', content: [table(...texts.map((x) => [cell(x)]))] }, 'x')!.sheets[0]!; return texts.map((_, i) => s.cells[`A${i + 1}`]); };

test('each table has its sheet, named after the words over it, with joined cells in their place', () => {
  const w = tablesWorkbook({ type: 'doc', content: [h('Prices: 2026'), p('They hold until May.'), table([cell('Item', { colspan: 2 }, 'tableHeader'), cell('Paid', { rowspan: 2 }, 'tableHeader')], [cell('Rice'), cell('12')], [cell('a\nb'), cell(''), cell('7%')]), p('Shops'), table([cell('x')]), table([cell('y')]), h('Prices 2026'), table([cell('z')])] }, 'My file', 'Tableau')!;
  assert.deepEqual(w.sheets.map((s) => s.name), ['Prices 2026', 'Shops', 'Tableau 3', 'Prices 2026 2']); const s = w.sheets[0]!; assert.deepEqual(s.merges, ['A1:B1', 'C1:C2']); assert.deepEqual([s.cells.A1, s.cells.C1!.v, s.cells.B2!.v, s.cells.A3, s.cells.B3, s.cells.C3!.v], [{ v: 'Item', s: { b: 1 } }, 'Paid', 12, { v: 'a\nb', s: { wrap: 1, v: 'top' } }, undefined, 0.07]); assert.equal(tablesWorkbook({ type: 'doc', content: [p('no table')] }, 'x'), null);
});
test('amounts, dates and codes are what they mean, in the way the table itself writes them', () => {
  assert.deepEqual(one('(1,200.50)', '300.00-', '−5', 'NGN 1,500', '20.50 USD', '₦2,000', '007', '1234567890123456', 'ABC 12', '3 March 2026').map((c) => [c!.v, c!.s?.nf ?? '']), [[-1200.5, '#,##0.00'], [-300, '#,##0.00'], [-5, ''], [1500, '"NGN "#,##0;-"NGN "#,##0'], [20.5, '#,##0.00 "USD";-#,##0.00 "USD"'], [2000, '"₦"#,##0;-"₦"#,##0'], ['007', '@'], ['1234567890123456', '@'], ['ABC 12', ''], [46084, 'd mmm yyyy']]);
  assert.deepEqual(one('1.250,75', '0,5', '(3,20)').map((c) => c!.v), [1250.75, 0.5, -3.2]); assert.deepEqual(one('04/03/2026', '25/03/2026').map((c) => [c!.v, c!.s!.nf]), [[46085, 'dd/mm/yyyy'], [46106, 'dd/mm/yyyy']]); assert.equal(one('04/03/2026', '03/25/2026')[0]!.v, 46115);
  const c = csvWorkbook('Date,Account,Sum\n04/03/2026,12345678901234567890,(1)\n25/03/2026,0803555,TRUE\n03 Mar 2026,+233 24,x\n', 'x').sheets[0]!.cells; assert.deepEqual([c.A2!.v, c.B2!.v, c.C2!.v, c.B3!.v, c.C3!.v, c.A4!.v, c.B4!.v], [46085, '12345678901234567890', -1, '0803555', true, 46084, '+233 24']);
});
