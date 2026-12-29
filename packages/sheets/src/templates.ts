/** Ready-made spreadsheets. Amounts start empty or as clearly marked examples, and every total is a real formula. */
import { CURRENCIES, currencyFormat } from './values.ts';
import { address, emptySheet, emptyWorkbook, type Cell, type Sheet, type Style, type Workbook } from './model.ts';

export interface SheetTemplate { id: string; name: string; about: string; make(sign?: string): Workbook }
const HEAD: Style = { b: 1, color: '#ffffff', fill: '#0b1f4b', v: 'middle' }, TOTAL: Style = { b: 1, bt: 'thin #0b1f4b', fill: '#eef3fb' }, TITLE: Style = { b: 1, size: 18, color: '#0b1f4b' }, NOTE: Style = { color: '#5b6780', i: 1 }, INPUT: Style = { fill: '#fff8e1' };
type Entry = string | number | null | [string | number | null, Style];
function lay(name: string, rows: (Entry[] | null)[], widths: number[], more: Partial<Sheet> = {}): Sheet {
  const cells: Record<string, Cell> = {};
  rows.forEach((row, r) => row?.forEach((e, c) => { const [v, s] = Array.isArray(e) ? e : [e, undefined], cell: Cell = { ...(typeof v === 'string' && v.startsWith('=') ? { f: v.slice(1) } : v !== null && v !== '' ? { v } : {}), ...(s ? { s } : {}) }; if (Object.keys(cell).length) cells[address(r, c)] = cell; }));
  return { ...emptySheet(name), cells, colInfo: Object.fromEntries(widths.map((size, i) => [i, { size }])), rowInfo: { 0: { size: 36 } }, ...more };
}
const heads = (...t: string[]): Entry[] => t.map((x, i) => [x, { ...HEAD, h: i ? 'right' : 'left' }]);
const money = (sign?: string) => (sign ? currencyFormat(CURRENCIES.find((c) => c.sign === sign) ?? { sign, decimals: 2 }) : '#,##0.00');

export const SHEET_TEMPLATES: SheetTemplate[] = [
  { id: 'blank', name: 'Blank spreadsheet', about: 'Start with empty cells', make: () => emptyWorkbook() },
  { id: 'budget', name: 'Monthly budget', about: 'Plan income and costs, and see what is left', make: (sign) => {
    const m: Style = { nf: money(sign) }, i: Style = { ...m, ...INPUT }, t: Style = { ...m, ...TOTAL }, line = (name: string, r: number): Entry[] => [name, [null, i], [null, i], [`=C${r}-B${r}`, m]];
    const income = ['Salary', 'Business', 'Other income'], costs = ['Rent', 'Food', 'Transport', 'Electricity and water', 'Phone and internet', 'School fees', 'Health', 'Family support', 'Savings', 'Other'];
    const rows: (Entry[] | null)[] = [[['Monthly budget', TITLE]], [['Fill in the yellow cells. Everything else is worked out for you.', NOTE]], null, heads('Income', 'Planned', 'Actual', 'Difference'), ...income.map((x, k) => line(x, 5 + k)), [['Total income', TOTAL], ['=SUM(B5:B7)', t], ['=SUM(C5:C7)', t], ['=C8-B8', t]], null, heads('Costs', 'Planned', 'Actual', 'Difference'), ...costs.map((x, k) => line(x, 11 + k)), [['Total costs', TOTAL], ['=SUM(B11:B20)', t], ['=SUM(C11:C20)', t], ['=C21-B21', t]], null, [['Left over', { ...TOTAL, size: 13 }], ['=B8-B21', { ...t, size: 13 }], ['=C8-C21', { ...t, size: 13 }], ['=C23-B23', { ...t, size: 13 }]]];
    return { meta: { title: 'Monthly budget' }, names: {}, sheets: [lay('Budget', rows, [210, 130, 130, 130], { charts: [{ id: 'c1', kind: 'bar', title: 'Planned and actual costs', range: 'A10:C20', x: 640, y: 80, w: 520, h: 420 }], rules: [{ id: 'r1', range: 'B23:C23', kind: 'less', a: '0', style: { color: '#b3261e' } }] })] };
  } },
  { id: 'invoice', name: 'Invoice', about: 'Quantities, prices, tax and a total', make: (sign) => {
    const m: Style = { nf: money(sign) }, i: Style = { ...m, ...INPUT }, t: Style = { ...m, ...TOTAL };
    const rows: (Entry[] | null)[] = [[['Invoice', TITLE]], [['Your business name', INPUT], null, null, ['Invoice number', { h: 'right' }], [null, INPUT]], [['Your address and phone', INPUT], null, null, ['Date', { h: 'right' }], [null, { ...INPUT, nf: 'd mmm yyyy' }]], null, [['Bill to', { b: 1 }], null, null, ['Payment due', { h: 'right' }], ['=IF(E3="","",E3+30)', { nf: 'd mmm yyyy' }]], [['Customer', INPUT]], null, [['Description', HEAD], ['Quantity', { ...HEAD, h: 'right' }], ['Unit price', { ...HEAD, h: 'right' }], ['Tax rate', { ...HEAD, h: 'right' }], ['Amount', { ...HEAD, h: 'right' }]],
      ...Array.from({ length: 10 }, (_, k): Entry[] => [[null, INPUT], [null, INPUT], [null, i], [null, { ...INPUT, nf: '0.0%' }], [`=IF(B${9 + k}="","",B${9 + k}*C${9 + k})`, m]]), [null, null, null, ['Subtotal', { h: 'right' }], ['=SUM(E9:E18)', m]], [null, null, null, ['Tax', { h: 'right' }], ['=SUMPRODUCT(B9:B18,C9:C18,D9:D18)', m]], [null, null, null, ['Total', { ...TOTAL, h: 'right' }], ['=E19+E20', { ...t, size: 13 }]], null, [['Bank or mobile money details', INPUT]]];
    return { meta: { title: 'Invoice' }, names: {}, sheets: [lay('Invoice', rows, [280, 90, 120, 120, 140])] };
  } },
  { id: 'attendance', name: 'Class register', about: 'Attendance for a month, counted for each learner', make: () => {
    const days = 23, last = address(0, days).replace(/\d+/, ''), rows: (Entry[] | null)[] = [[['Class register', TITLE]], [['P is present, A is absent, L is late.', NOTE]], null, [['Learner', HEAD], ...Array.from({ length: days }, (_, d): Entry => [d + 1, { ...HEAD, h: 'center' }]), ['Present', { ...HEAD, h: 'right' }], ['Attendance', { ...HEAD, h: 'right' }]],
      ...Array.from({ length: 30 }, (_, k): Entry[] => [[null, INPUT], ...Array.from({ length: days }, (): Entry => [null, { h: 'center' }]), `=COUNTIF(B${k + 5}:${last}${k + 5},"P")+COUNTIF(B${k + 5}:${last}${k + 5},"L")`, [`=IF(COUNTA(B${k + 5}:${last}${k + 5})=0,"",Y${k + 5}/COUNTA(B${k + 5}:${last}${k + 5}))`, { nf: '0%' }]])];
    return { meta: { title: 'Class register' }, names: {}, sheets: [lay('Register', rows, [200, ...Array.from({ length: days }, () => 34), 80, 90], { frozen: { rows: 4, cols: 1 }, lists: [{ range: `B5:${last}34`, list: 'P,A,L' }], rules: [{ id: 'r1', range: `B5:${last}34`, kind: 'equal', a: 'A', style: { fill: '#fde2e0', color: '#8c1d18' } }, { id: 'r2', range: `B5:${last}34`, kind: 'equal', a: 'L', style: { fill: '#fff0c2' } }] })] };
  } },
  { id: 'stock', name: 'Shop stock', about: 'What came in, what was sold and what to reorder', make: (sign) => {
    const m: Style = { nf: money(sign) }, i: Style = { ...m, ...INPUT }, t: Style = { ...m, ...TOTAL };
    const rows: (Entry[] | null)[] = [[['Shop stock', TITLE]], [['Fill in the yellow cells. Items at or below their reorder level are marked.', NOTE]], null, heads('Item', 'Opening', 'Bought', 'Sold', 'In stock', 'Reorder at', 'Unit cost', 'Selling price', 'Stock value', 'Profit on sales'),
      ...Array.from({ length: 40 }, (_, k): Entry[] => { const r = k + 5; return [[null, INPUT], [null, INPUT], [null, INPUT], [null, INPUT], `=B${r}+C${r}-D${r}`, [null, INPUT], [null, i], [null, i], [`=E${r}*G${r}`, m], [`=D${r}*(H${r}-G${r})`, m]]; }), [['Total', TOTAL], ...Array.from({ length: 7 }, (): Entry => [null, TOTAL]), ['=SUM(I5:I44)', t], ['=SUM(J5:J44)', t]]];
    return { meta: { title: 'Shop stock' }, names: {}, sheets: [lay('Stock', rows, [200, 80, 80, 80, 80, 90, 110, 110, 120, 120], { frozen: { rows: 4, cols: 1 }, rules: [{ id: 'r1', range: 'E5:E44', kind: 'formula', a: '=AND($A5<>"",$E5<=$F5)', style: { fill: '#fde2e0', color: '#8c1d18', b: 1 } }] })] };
  } },
];
