/** Functions that LibreOffice does not have. The expected results were worked out by hand or are Microsoft's own examples. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { bookOf, emptyWorkbook, FUNCTIONS, isError, type Cell } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';
import { Pattern, PatternError } from '../src/more/pattern.ts';

const LIST = [['Region', 'Year', 'Sales', 'Units'], ['North', 2024, 10, 1], ['South', 2024, 20, 2], ['North', 2025, 30, 3], ['East', 2025, 40, 4], ['South', 2025, 5, 5]];
function results(formula: string, list: (string | number | boolean | null)[][] = LIST): (string | number | boolean | null)[][] {
  const w = emptyWorkbook(), cells: Record<string, Cell> = w.sheets[0]!.cells; list.forEach((row, r) => row.forEach((v, c) => { if (v !== null) cells[`${'ABCDEFG'[c]}${r + 1}`] = { v }; })); cells.H1 = { f: formula };
  const book = bookOf(w), s = book.order[0]!, read = (r: number, c: number) => { const v = book.value(s, r, c); return isError(v) ? v.code : v; }, first = read(0, 7), box = book.fills(s, 0, 7); if (!box) return [[first]];
  return Array.from({ length: box.r2 - box.r1 + 1 }, (_, r) => Array.from({ length: box.c2 - box.c1 + 1 }, (_x, c) => read(r, 7 + c)));
}
const one = (f: string) => results(f)[0]![0];

test('GROUPBY adds up per group', () => {
  assert.deepEqual(results('GROUPBY(A2:A6,C2:C6,SUM)'), [['East', 40], ['North', 40], ['South', 25], ['Total', 105]]);
  assert.deepEqual(results('GROUPBY(A1:A6,C1:D6,SUM,3,0,-2)'), [['Region', 'Sales', 'Units'], ['East', 40, 4], ['North', 40, 4], ['South', 25, 7]]);
  assert.deepEqual(results('GROUPBY(A2:A6,C2:C6,LAMBDA(x,MAX(x)-MIN(x)),0,0)'), [['East', 0], ['North', 20], ['South', 15]]);
  assert.deepEqual(results('GROUPBY(A2:A6,C2:C6,PERCENTOF,0,-1,,B2:B6=2025)'), [['Total', 1], ['East', 40 / 75], ['North', 0.4], ['South', 5 / 75]]);
  assert.deepEqual(results('GROUPBY(A2:B6,C2:C6,SUM,0,2)'), [['East', 2025, 40], ['East', '', 40], ['North', 2024, 10], ['North', 2025, 30], ['North', '', 40], ['South', 2024, 20], ['South', 2025, 5], ['South', '', 25], ['Grand Total', '', 105]]);
  assert.equal(one('GROUPBY(A2:A6,C2:C5,SUM)'), '#VALUE!'); assert.equal(one('GROUPBY(A2:A6,C2:C6,5)'), '#VALUE!');
});
test('PIVOTBY adds up down and across', () => {
  assert.deepEqual(results('PIVOTBY(A2:A6,B2:B6,C2:C6,SUM)'), [['', 2024, 2025, 'Total'], ['East', '', 40, 40], ['North', 10, 30, 40], ['South', 20, 5, 25], ['Total', 30, 75, 105]]);
  assert.deepEqual(results('PIVOTBY(A2:A6,B2:B6,C2:C6,PERCENTOF,0,0,,0,,,1)'), [['', 2024, 2025], ['East', '', 1], ['North', 0.25, 0.75], ['South', 0.8, 0.2]]);
});
test('a file with GROUPBY and its sisters keeps them in Excel', async () => {
  const w = emptyWorkbook(); w.sheets[0]!.cells = { A1: { v: 'a' }, B1: { v: 1 }, C1: { f: 'GROUPBY(A1:A1,B1:B1,SUM,0,0)' }, C8: { f: 'LET(f,LAMBDA(n,n+B1),f(4))' }, C9: { f: 'LAMBDA(x,x*2)(B1)' }, C5: { f: 'REGEXTEST(A1,"a")' }, C6: { f: 'T.DIST(1,2,TRUE)' } };
  const file = exportXlsx(bookOf(w)), xml = strFromU8(unzipSync(file)['xl/worksheets/sheet1.xml']!), back = (await importXlsx(file)).workbook.sheets[0]!.cells;
  for (const part of ['_xlfn.GROUPBY(A1:A1,B1:B1,_xleta.SUM,0,0)', '_xlfn.LET(_xlpm.f,_xlfn.LAMBDA(_xlpm.n,_xlpm.n+B1),_xlpm.f(4))', '_xlfn.T.DIST(']) assert.ok(xml.includes(part), part);
  for (const [at, c] of Object.entries(w.sheets[0]!.cells)) if (c.f) assert.equal(back[at]!.f, c.f);
});
test('patterns', () => {
  const say = (f: string, v: unknown) => assert.deepEqual(one(f), v, f);
  say('REGEXTEST("alfalfa","a")', true); say('REGEXTEST("alfalfa","^b")', false); say('REGEXTEST("ALFA","alf",1)', true); say('REGEXEXTRACT("DylanWilliams","[A-Z][a-z]+")', 'Dylan'); say('REGEXEXTRACT("abc","\\d")', '#N/A'); say('REGEXTEST("a","(")', '#VALUE!'); say('REGEXTEST("a","(?=a)")', '#VALUE!');
  assert.deepEqual(results('REGEXEXTRACT("DylanWilliams","[A-Z][a-z]+",1)'), [['Dylan'], ['Williams']]); assert.deepEqual(results('REGEXEXTRACT("+254 712 345678","\\+(\\d+) (\\d+)",2)'), [['254', '712']]);
  say('REGEXREPLACE("SoniaBrown","([A-Z][a-z]+)([A-Z][a-z]+)","$2, $1")', 'Brown, Sonia'); say('REGEXREPLACE("555-1234","\\d","*",-1)', '555-123*'); say('REGEXREPLACE("a1b2","[0-9]","")', 'ab');
});
test('patterns find the same as the search of the language, and never take for ever', () => {
  let n = 7; const rand = (k: number) => (n = (n * 1103515245 + 12345) % 2147483648) % k, pick = <T>(a: T[]) => a[rand(a.length)]!;
  const make = (deep: number): string => Array.from({ length: 1 + rand(3) }, () => { const atom = deep && !rand(3) ? `(${rand(2) ? '' : '?:'}${make(deep - 1)}${rand(2) ? `|${make(deep - 1)}` : ''})` : pick(['a', 'b', 'c', '.', '[ab]', '[^a]', '\\d', '\\w', '1']); /* JavaScript has a rule of its own for repeating nothing, which Excel does not have. */ return new RegExp(`^${atom}$`).test('') ? atom : atom + pick(['', '', '', '*', '+', '?', '*?', '+?', '{1,2}', '{2}']); }).join('');
  let compared = 0;
  for (let i = 0; i < 4000; i++) { const p = make(2), s = Array.from({ length: rand(9) }, () => pick(['a', 'b', 'c', '1', '-'])).join(''), theirs = new RegExp(p).exec(s), ours = new Pattern(p).find([...s]); assert.equal(ours && s.slice(ours[0], ours[1]), theirs && theirs[0], `${p} in ${s}`); if (ours) assert.equal(ours[0], theirs!.index); compared++; }
  assert.equal(compared, 4000);
  const at = Date.now(); assert.equal(new Pattern('(a+)+b').find([...'a'.repeat(30_000)]), null); assert.throws(() => new Pattern(`${'(a?){500}'}{900}`), PatternError); assert.ok(Date.now() - at < 5000);
});
test('words, places and parts', () => {
  const say = (f: string, v: unknown) => assert.deepEqual(one(f), v, f);
  say('ARRAYTOTEXT(A1:B2)', 'Region, Year, North, 2024'); say('ARRAYTOTEXT(A1:B2,1)', '{"Region","Year";"North",2024}'); say('VALUETOTEXT("a",1)', '"a"'); say('FORMULATEXT(A1)', '#N/A'); say('PERCENTOF(C2:C3,C2:C6)', 30 / 105); say('SHEET("nowhere")', '#N/A'); say('ISREF(ZZZ9999999)', false); say('MULTINOMIAL(-1)', '#NUM!');
  assert.deepEqual(results('TRIMRANGE(A1:D30)').length, 6); assert.deepEqual(results('MODE.MULT(1,2,3,2,1)'), [[1], [2]]);
  const w = emptyWorkbook(); w.sheets[0]!.cells = { A1: { f: 'SUM(1,2)' }, A2: { f: 'FORMULATEXT(A1)' }, A3: { f: 'AGGREGATE(9,4,A1:A2)' } }; const book = bookOf(w); assert.equal(book.value(book.order[0]!, 1, 0), '=SUM(1,2)');
  say('LET(f,LAMBDA(a,b,IF(ISOMITTED(b),"none",b)),f(1))', 'none'); say('LET(f,LAMBDA(a,b,IF(ISOMITTED(b),"none",b)),f(1,2))', 2); say('LAMBDA(x,y,x*y)(3,4)', 12); say('LET(k,10,f,LAMBDA(x,x+k),g,LAMBDA(x,f(f(x))),g(1))', 21); say('SUM(MAP({1,2,3},LET(f,LAMBDA(x,x*x),f)))', '#VALUE!'); say('LET(twice,LAMBDA(x,2*x),SUM(MAP({1,2,3},twice)))', 12); assert.deepEqual(results('LET(f,LAMBDA(x,x*{1,2}),f(3))'), [[3, 6]]); assert.deepEqual(results('LAMBDA(r,SORT(r))(C2:C6)'), [[5], [10], [20], [30], [40]]);
});
test('interest that has built up', () => {
  const near = (f: string, v: number) => assert.ok(Math.abs((one(f) as number) - v) < 1e-6, `${f}: ${one(f)}`);
  near('ACCRINT(DATE(2008,3,1),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0)', 16.666667); near('ACCRINT(DATE(2008,3,5),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0,FALSE)', 15.555556); near('ACCRINT(DATE(2008,4,5),DATE(2008,8,31),DATE(2008,5,1),0.1,1000,2,0,TRUE)', 7.2222222);
  near('T.INV.2T(0.05,1)', 12.706204736); near('COMBINA(10,3)', 220);
});
test('odd arguments give an error and never stop the sheet', () => {
  const odd = ['-1', '0', '0.5', '5', '1E+15', '1E+300', '"x"', 'TRUE', '1/0', 'A1:D6', 'A9'], slow: string[] = [];
  for (const [name, f] of Object.entries(FUNCTIONS)) for (const x of odd) { for (const mixed of [false, true]) for (let where = 0; where < (mixed ? Math.min(f.min, 8) : 1); where++) { const at = Date.now(), n = Math.min(Math.max(f.min, 1), 8), v = one(`${name}(${Array.from({ length: n }, (_, i) => (!mixed || i === where ? x : [0.5, 3, 40000][(i + where) % 3])).join(',')})`); assert.ok(v !== undefined && !(typeof v === 'number' && !Number.isFinite(v)), `${name}(${x}…): ${v}`); if (Date.now() - at > 1000) slow.push(`${name} ${x} ${Date.now() - at}`); } }
  assert.deepEqual(slow, []);
});
