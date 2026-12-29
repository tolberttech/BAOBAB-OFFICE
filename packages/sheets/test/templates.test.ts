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
  fill('cashbook', { B3: '100', D7: '50', E8: '30', E10: '200' }, { F7: '₦150.00', F8: '₦120.00', F9: '', F10: '-₦80.00', D4: '₦50.00', F4: '-₦80.00' });
  // Checked against the usual formula by hand: 10 000 at 18% a year for 24 months.
  fill('loan', { B7: '2026-01-31' }, { B9: '₦499.24', B10: '₦11,981.78', B11: '₦1,981.78', D14: '₦150.00', E14: '₦349.24', B15: '28 Feb 2026', F37: '₦0.00', A38: '', F38: '' }); fill('loan', { B5: '0' }, { B9: '₦416.67', D14: '₦0.00' }); fill('loan', { B6: '' }, { B9: '', A14: '' });
  { const b = bookOf(SHEET_TEMPLATES[0]!.make()), s = b.order[0]!; b.type(s, 0, 0, '=ROUND(-0.001,2)'); assert.ok(Object.is(b.value(s, 0, 0), 0)); }
  fill('savings', { B3: '20', B4: '3', A7: 'Ama', C7: '20', D7: '20', A8: 'Kofi', C8: '60' }, { O7: '₦40.00', P7: '₦20.00', P8: '₦0.00', C37: '₦80.00', O9: '' });
  fill('marks', { A6: 'Ama', B6: '80', C6: '60', D6: '70', E6: '90', A7: 'Kofi', B7: '50', E7: '80' }, { F6: '78.0', G6: 'B', H6: '1', F7: '70.0', G7: 'B', H7: '2', F56: '74.0', F8: '', G8: '' });
  fill('timesheet', { B4: '2026-03-02', B5: '10', B8: '8:30', C8: '17:00', D8: '30', B9: '22:00', C9: '6:00' }, { A9: 'Tue 3 Mar', E8: '8.00', E9: '8.00', E3: '16.00', E4: '₦160.00' });
  fill('plan', { A5: 'Dig', C5: '2026-03-04', D5: '10', C6: '2026-03-20', D6: '1' }, { F5: '13 Mar 2026', G4: '2 Mar', H4: '9 Mar', F7: '' });
});
