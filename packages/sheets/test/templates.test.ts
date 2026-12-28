import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookOf, isError, parseAddress } from '../src/index.ts';
import { SHEET_TEMPLATES } from '../src/templates.ts';

test('templates start without errors and add up', () => {
  for (const t of SHEET_TEMPLATES) { const b = bookOf(t.make('₦')); for (const s of b.order) for (const key of s.formulas.keys()) { const p = s.place(key)!; assert.ok(!isError(b.value(s, p.r, p.c)), `${t.id} ${b.input(s, p.r, p.c)}`); } }
  const fill = (id: string, cells: Record<string, string>, want: Record<string, string>) => { const b = bookOf(SHEET_TEMPLATES.find((t) => t.id === id)!.make('₦')), s = b.order[0]!; for (const [a, v] of Object.entries(cells)) { const p = parseAddress(a)!; b.type(s, p.r, p.c, v); } for (const [a, v] of Object.entries(want)) { const p = parseAddress(a)!; assert.equal(b.text(s, p.r, p.c), v, `${id} ${a}`); } };
  fill('budget', { B5: '1000', B11: '300', C5: '900', C12: '950' }, { B8: '₦1,000.00', B21: '₦300.00', B23: '₦700.00', C23: '-₦50.00', D23: '-₦750.00' });
  fill('invoice', { B9: '2', C9: '50', D9: '10%', B10: '1', C10: '5', E3: '2026-01-15' }, { E19: '₦105.00', E20: '₦10.00', E21: '₦115.00', E5: '14 Feb 2026' });
  fill('attendance', { A5: 'Ama', B5: 'P', C5: 'A', D5: 'L', E5: 'P' }, { Y5: '3', Z5: '75%' });
  fill('stock', { A5: 'Soap', B5: '10', C5: '5', D5: '12', F5: '3', G5: '100', H5: '150' }, { E5: '3', I45: '₦300.00', J45: '₦600.00' });
});
