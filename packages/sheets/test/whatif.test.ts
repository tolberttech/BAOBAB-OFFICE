/** What-if tables and scenarios: results, nothing left behind, files for Excel, and LibreOffice as the judge. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { bookOf, compareScenarios, emptyWorkbook, endsOf, makeWhatIf, parseAddress, scenarioSheet, scenarioShown, stepsFrom, type Book, type Scalar, type SheetView } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const make = (cells: Record<string, Scalar>) => { const w = emptyWorkbook(); w.sheets[0]!.rows = 3000; for (const [k, v] of Object.entries(cells)) w.sheets[0]!.cells[k] = typeof v === 'string' && v.startsWith('=') ? { f: v.slice(1) } : { v }; const b = bookOf(w); return { b, s: b.order[0]! }; };
const at = (a: string) => parseAddress(a)!, v = (b: Book, s: SheetView, a: string) => { const x = b.value(s, at(a).r, at(a).c); return x && typeof x === 'object' ? x.code : x; }, put = (b: Book, s: SheetView, a: string, x: Scalar) => b.edit(s, [{ ...at(a), raw: x }]);
const SHOP = { A1: 'Price', B1: 5, A2: 'Pieces', B2: 100, A3: 'Cost', B3: 2, A4: 'Income', B4: '=B1*B2', A5: 'Profit', B5: '=B4-B2*B3-50' };

test('WHATIF down, across and both ways, live, and the sheet stays as it is', () => {
  const { b, s } = make({ ...SHOP, D2: 4, D3: 6, D4: 10, E1: '=B4', F1: '=B5', E2: '=WHATIF(E1:F1,B1,D2:D4)', H1: '=B5', I1: 100, J1: 200, H2: 5, H3: 6, I2: '=WHATIF(H1,B1,H2:H3,B2,I1:J1)', D8: '=B5', E7: 1, F7: 2, E8: '=WHATIF(D8,B3,E7:F7)' });
  assert.deepEqual(['E2', 'F2', 'E3', 'F3', 'E4', 'F4'].map((a) => v(b, s, a)), [400, 150, 600, 350, 1000, 750]); assert.deepEqual(['I2', 'J2', 'I3', 'J3'].map((a) => v(b, s, a)), [250, 550, 350, 750]); assert.deepEqual(['E8', 'F8'].map((a) => v(b, s, a)), [350, 250]);
  assert.deepEqual(['B1', 'B4', 'B5'].map((a) => v(b, s, a)), [5, 500, 250]); put(b, s, 'B3', 3); assert.deepEqual(['F2', 'B5', 'I2', 'E8'].map((a) => v(b, s, a)), [50, 150, 150, 350]); put(b, s, 'D2', 1); assert.equal(v(b, s, 'F2'), -250); put(b, s, 'B1', 7); assert.deepEqual(['F2', 'B5'].map((a) => v(b, s, a)), [-250, 350]);
});
test('long chains, looking up, formulas that fill cells, and what cannot be', () => {
  const chain: Record<string, Scalar> = { A1: 1, C1: 2, C2: 3 }; for (let r = 2; r <= 3000; r++) chain[`A${r}`] = `=A${r - 1}+$A$1`; const { b, s } = make({ ...chain, D1: '=WHATIF(A3000,A1,C1:C2)' }); assert.deepEqual([v(b, s, 'D1'), v(b, s, 'D2'), v(b, s, 'A3000')], [6000, 9000, 3000]);
  const l = make({ A1: 'a', B1: 1, A2: 'b', B2: 2, D1: 'a', D2: '=VLOOKUP(D1,A1:B2,2,FALSE)', E1: 'b', E2: 'a', E3: 'x', F1: '=WHATIF(D2,D1,E1:E3)', G1: 2, H1: '=SUM(SEQUENCE(G1))', H3: '=SEQUENCE(G1)', I3: '=SUM(H3:H9)', J1: 3, J2: 4, K1: '=WHATIF(I3,G1,J1:J2)', L1: '=INDIRECT("G1")*2', M1: '=WHATIF(L1,G1,J1:J2)' });
  assert.deepEqual(['F1', 'F2', 'F3', 'K1', 'K2', 'M1', 'M2', 'I3', 'H4', 'H5'].map((a) => v(l.b, l.s, a)), [2, 1, '#N/A', 6, 10, 6, 8, 3, 2, null]);
  const bad = make({ A1: 1, A2: 2, B1: '=A1', C1: '=WHATIF(B1,A1:A2,A1:A2)', C4: '=WHATIF(B1,5,A1:A2)', C7: '=WHATIF(D7,A1,A1:A2)', D7: '=C7+1', C10: '=WHATIF(B1,A1,A1:A2,A2)' }); assert.deepEqual(['C1', 'C4', 'C7', 'C10'].map((a) => v(bad.b, bad.s, a)), ['#VALUE!', '#VALUE!', '#CYCLE!', '#VALUE!']); assert.equal(v(bad.b, bad.s, 'B1'), 1);
});
test('the table is made in one step, with looks, and not over other cells', () => {
  const { b, s } = make(SHOP); b.format(s, { r1: 4, r2: 4, c1: 1, c2: 1 }, { nf: '#,##0.00' }); assert.deepEqual(stepsFrom(4, 6, 0.5), [4, 4.5, 5, 5.5, 6]); assert.deepEqual(stepsFrom(3, 1, 1), [3, 2, 1]); assert.throws(() => stepsFrom(0, 1000, 1), /200/); assert.throws(() => stepsFrom(0, 1, 0));
  const w = { results: [at('B5')], down: { ...at('B1'), values: [4, 6] }, title: 'Profit' }; assert.throws(() => makeWhatIf(b, s, { ...w, at: at('A4') }), /not empty/); assert.throws(() => makeWhatIf(b, s, { ...w, results: [at('B2')], at: at('E1') }), /formula/); assert.throws(() => makeWhatIf(b, s, { ...w, across: { ...at('B1'), values: [1] }, at: at('E1') }), /two different/);
  assert.deepEqual(makeWhatIf(b, s, { ...w, across: { ...at('B2'), values: [10, 20, 30] }, colors: true, at: at('E1') }), { r1: 0, c1: 4, r2: 3, c2: 7 }); assert.deepEqual(['E1', 'E2', 'F2', 'E3', 'F3', 'H4'].map((a) => v(b, s, a)), ['Profit', 250, 10, 4, -30, 70]); assert.equal(b.said(s, 2, 5).text, '-30.00'); assert.equal(b.rulesOf(s).length, 1);
  b.undo.undo(); assert.equal(b.has(s, 0, 4), false); assert.equal(b.rulesOf(s).length, 0);
});
const xml = (x: Uint8Array) => strFromU8(unzipSync(x)['xl/worksheets/sheet1.xml']!);
test('Excel files: data tables and scenarios, there and back', async () => {
  const { b, s } = make({ ...SHOP, C20: '=WHATIF(B5,B1,B1:B2)' }); makeWhatIf(b, s, { results: [at('B4'), at('B5')], down: { ...at('B1'), values: [4, 6] }, at: at('E1'), title: 'One' }); makeWhatIf(b, s, { results: [at('B5')], down: { ...at('B1'), values: [4, 6] }, across: { ...at('B2'), values: [10, 20] }, at: at('E10'), title: 'Two' });
  b.saveScenario(s, { name: 'Good <year>', note: 'A "note"', cells: [['B1', 9], ['A1', 'Price & tax'], ['B3', null], ['B2', true]] }); const file = exportXlsx(b), out = xml(file);
  assert.match(out, /<c r="F3"[^>]*><f t="dataTable" ref="F3:G4" dt2D="0" dtr="0" r1="B1"><\/f><v>400<\/v><\/c>/); assert.match(out, /<f t="dataTable" ref="F12:G13" dt2D="1" dtr="1" r1="B2" r2="B1"><\/f><v>-30<\/v>/); assert.ok(!out.includes('WHATIF')); assert.match(out, /<c r="C20"[^>]*><v>250<\/v>/); assert.match(out, /<scenarios><scenario name="Good &lt;year&gt;" count="4" comment="A &quot;note&quot;">/);
  const back = await importXlsx(file, 'x.xlsx'); assert.deepEqual(back.warnings, []); const c = bookOf(back.workbook), t = c.order[0]!; assert.equal(back.workbook.sheets[0]!.cells.F3!.f, 'WHATIF(F2:G2,B1,E3:E4)'); assert.equal(back.workbook.sheets[0]!.cells.F12!.f, 'WHATIF(E11,B1,E12:E13,B2,F11:G11)'); assert.deepEqual(['F3', 'G4', 'F12', 'G13'].map((a) => v(c, t, a)), ['F3', 'G4', 'F12', 'G13'].map((a) => v(b, s, a)));
  assert.deepEqual(c.scenariosOf(t).map(({ id: _, ...x }) => x), b.scenariosOf(s).map(({ id: _, ...x }) => x));
  // Across, with the results at the left.
  const w = make({ ...SHOP, D8: '=B5', E7: 1, F7: 2, E8: '=WHATIF(D8:D8,B3,E7:F7)' }), f = exportXlsx(w.b); assert.match(xml(f), /ref="E8:F8" dt2D="0" dtr="1" r1="B3"/); assert.equal((await importXlsx(f, 'x')).workbook.sheets[0]!.cells.E8!.f, 'WHATIF(D8,B3,E7:F7)');
});
test('LibreOffice works the data tables out to the same numbers', { skip: !existsSync('/usr/bin/soffice') && 'LibreOffice is not installed' }, () => {
  const { b, s } = make({ ...SHOP, D30: '=B5', E29: 1, F29: 2, E30: '=WHATIF(D30,B3,E29:F29)' }); makeWhatIf(b, s, { results: [at('B4'), at('B5')], down: { ...at('B1'), values: [4, 6] }, at: at('E1'), title: 'One' }); makeWhatIf(b, s, { results: [at('B5')], down: { ...at('B1'), values: [4, 6] }, across: { ...at('B2'), values: [10, 20] }, at: at('E10'), title: 'Two' });
  const cells = ['F3', 'G3', 'F4', 'G4', 'F12', 'G12', 'F13', 'G13', 'E30', 'F30'], dir = mkdtempSync(join(tmpdir(), 'whatif-')), turn = (to: string, from: string) => execFileSync('/usr/bin/soffice', [`-env:UserInstallation=file://${dir}/p`, '--headless', '--convert-to', to, '--outdir', dir, join(dir, from)], { stdio: 'ignore', timeout: 90_000 });
  try {
    // Its own kind of file has the tables without results, so it works them out itself.
    writeFileSync(join(dir, 'x.xlsx'), exportXlsx(b)); turn('fods', 'x.xlsx'); const own = readFileSync(join(dir, 'x.fods'), 'utf8').match(/table:formula="of:=MULTIPLE[^>]*/g) ?? []; assert.equal(own.length, 10); assert.ok(own.every((x) => !x.includes('office:value='))); turn('csv', 'x.fods');
    const rows = readFileSync(join(dir, 'x.csv'), 'utf8').split('\n').map((l) => l.split(',')); assert.deepEqual(cells.map((a) => Number(rows[at(a).r]![at(a).c])), cells.map((a) => v(b, s, a)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('scenarios: kept by cell, shown, compared, copied, undone, and never over a formula', () => {
  const { b, s } = make(SHOP), id = b.saveScenario(s, { name: 'Good', cells: [['B1', 8], ['B2', 150]] }); b.saveScenario(s, { name: 'Bad', note: 'Drought', cells: [['B1', 3], ['B2', 20]] });
  assert.throws(() => b.saveScenario(s, { name: 'good', cells: [['B1', 1]] }), /already/); assert.throws(() => b.saveScenario(s, { name: 'X', cells: [['B5', 1]] }), /not formulas/); assert.throws(() => b.saveScenario(s, { name: ' ', cells: [['B1', 1]] }), /name/); assert.throws(() => b.saveScenario(s, { name: 'X', cells: [] }), /Choose/);
  assert.deepEqual(endsOf(b, s, [at('B1'), at('B2')]), [at('B5')]); const list = b.scenariosOf(s); assert.deepEqual(list.map((x) => x.name), ['Good', 'Bad']); assert.deepEqual(compareScenarios(b, s, list, [at('B4'), at('B5')]).map((x) => [x.now, ...x.then]), [[500, 1200, 60], [250, 850, -30]]); assert.equal(v(b, s, 'B5'), 250);
  const sheet = b.sheet(scenarioSheet(b, s, list, [at('B5')], { sheet: 'Scenarios', now: 'Now', name: (p) => String(b.value(s, p.r, 0)) }))!; assert.equal(b.csv(sheet).trim().replaceAll('\r', ''), ',Now,Good,Bad\nPrice,5,8,3\nPieces,100,150,20\nProfit,250,850,-30');
  b.showScenario(s, list[0]!); assert.equal(v(b, s, 'B5'), 850); assert.ok(scenarioShown(b, s, list[0]!)); b.undo.undo(); assert.equal(v(b, s, 'B5'), 250);
  b.insert(s, 'rows', 0, 2); assert.deepEqual(b.scenariosOf(s)[0]!.cells, [['B3', 8], ['B4', 150]]); const copy = b.sheet(b.copySheet(s))!; assert.equal(b.scenariosOf(copy).length, 2); b.removeScenario(s, id); assert.deepEqual(b.scenariosOf(s).map((x) => x.name), ['Bad']); assert.equal(b.scenariosOf(copy).length, 2);
});
