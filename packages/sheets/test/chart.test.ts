/** How charts look: what is kept, and what goes to Excel and comes back. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { bookOf, chartData, cleanLook, emptySheet, type Chart, type ChartLook, fitOf, fitText, type Trend, type Workbook } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const soffice = process.env.SOFFICE_PATH ?? ['/usr/bin/soffice', '/usr/bin/libreoffice'].find((p) => existsSync(p));
const chart = (n: number, kind: Chart['kind'], look: ChartLook, range = 'A1:D5'): Chart => ({ id: `c${n}`, kind, title: `Chart ${n}`, range, x: 400, y: n * 300, w: 460, h: 280, ...look });
const charts = [
  chart(1, 'column', { labels: 1, lines: [1], xTitle: 'Month', yTitle: 'Naira <1000>', min: 0, max: 50 }), chart(2, 'bar', { stacked: 1, full: 1, labels: 1, xTitle: 'Month' }), chart(3, 'line', { trend: 1, min: -5 }), chart(4, 'area', { stacked: 1 }),
  chart(5, 'doughnut', { labels: 1 }, 'A1:B5'), chart(6, 'radar', {}), chart(7, 'scatter', { trend: 1, xTitle: 'Rain', yTitle: 'Harvest', max: 90 }, 'B1:C5'), chart(8, 'column', { stacked: 1, lines: [0, 2] }), chart(9, 'pie', { labels: 1 }, 'A1:B5'), chart(10, 'column', { trend: 1 }),
  chart(11, 'line', { trend: 'poly3', trendText: 1, ahead: 2 }), chart(12, 'column', { trend: 'avg2' }), chart(13, 'scatter', { trend: 'power', ahead: 5 }, 'B1:C5'), chart(14, 'bar', { trend: 'exp', trendText: 1 }), chart(15, 'line', { trend: 'log' }),
];
const cells = Object.fromEntries([['Month', 'Rice', 'Maize', 'Beans'], ['Jan', 10, 14, 9], ['Feb', 20, 18, 12], ['Mar', 15, 30, 14], ['Apr', 32, 28, 20]].flatMap((r, i) => r.map((v, c) => [`${'ABCD'[c]}${i + 1}`, { v }])));
const farm: Workbook = { meta: { title: 'Farm' }, names: {}, sheets: [{ ...emptySheet('Farm', 's1'), cells, charts }] }, bare = (c: Chart[]) => c.map((x) => ({ ...x, id: '' }));

test('only what a look can be is kept', () => {
  assert.deepEqual(cleanLook({ stacked: 1, full: true, labels: 1, lines: [3, 1, 1, -2, 'x', 2.5], xTitle: '  Month ', yTitle: ' ', min: 5, max: 5, title: 'no' }), { stacked: 1, labels: 1, lines: [1, 3], xTitle: 'Month', min: 5 });
  assert.deepEqual(cleanLook(null), {}); assert.deepEqual(cleanLook({ min: NaN, max: Infinity, lines: [] }), {}); assert.equal(cleanLook({ yTitle: 'x'.repeat(500) }).yTitle!.length, 100);
});
test('trends: only real ones are kept, each finds the curve its points were made of, and none is invented', () => {
  assert.deepEqual([1, 'exp', 'poly2', 'avg50', 'poly7', 'poly1', 'avg1', 'avg51', 'line', 2, null].map((trend) => cleanLook({ trend }).trend), [1, 'exp', 'poly2', 'avg50', undefined, undefined, undefined, undefined, undefined, undefined, undefined]); assert.deepEqual(cleanLook({ ahead: -2, trendText: true }), {}); assert.equal(cleanLook({ ahead: 3 }).ahead, 3);
  const say = (n: number) => String(Number(n.toPrecision(4))), xs = [1, 2, 3, 4, 5, 6], fit = (trend: Trend, f: (x: number) => number, at = xs) => { const r = fitOf(trend, at.map((x) => [x, f(x)] as const)); return r && [fitText(trend, r, say), Number(r.r2.toFixed(6))]; };
  assert.deepEqual(fit(1, (x) => 2 * x + 4), ['y = 2x + 4', 1]); assert.deepEqual(fit(1, (x) => 7 - x), ['y = −x + 7', 1]); assert.deepEqual(fit('poly2', (x) => x * x - 3 * x + 1), ['y = x² − 3x + 1', 1]); assert.deepEqual(fit('poly4', (x) => 0.5 * x ** 4 - x), ['y = 0.5x⁴ − x', 1]); assert.deepEqual(fit('exp', (x) => 3 * Math.exp(0.5 * x)), ['y = 3 · e^(0.5x)', 1]); assert.deepEqual(fit('power', (x) => 2 * x ** 1.5), ['y = 2 · x^(1.5)', 1]); assert.deepEqual(fit('log', (x) => 5 - 2 * Math.log(x)), ['y = −2 · ln(x) + 5', 1]);
  // Years: large numbers beside small steps.
  const years = fitOf('poly2', [2019, 2020, 2021, 2022, 2023].map((x) => [x, (x - 2020) ** 2] as const))!; assert.ok(Math.abs(years.at(2025)! - 25) < 1e-6); assert.ok(years.r2 > 0.999999);
  const avg = fitOf('avg2', [[1, 10], [2, 20], [3, 40]])!; assert.deepEqual([1, 2, 3].map(avg.at), [null, 15, 30]);
  assert.equal(fitOf('exp', [[1, 2], [2, 0], [3, 4]]), null); assert.equal(fitOf('power', [[0, 2], [2, 1], [3, 4]]), null); assert.equal(fitOf('poly3', [[1, 2], [2, 1], [3, 4]]), null); assert.equal(fitOf(1, [[1, 2], [1, 5]]), null); assert.equal(fitOf('avg3', [[1, 2], [2, 5]]), null); assert.equal(fitOf(1, []), null); assert.equal(fitOf(1, [[1, 5], [2, 5]])!.r2, 1);
});
test('looks of charts go to Excel and come back', async () => {
  const file = exportXlsx(bookOf(farm)), back = await importXlsx(file, 'Farm.xlsx'), xml = strFromU8(unzipSync(file)['xl/charts/chart1.xml']!);
  assert.deepEqual(bare(back.workbook.sheets[0]!.charts), bare(charts)); assert.match(xml, /<c:barChart>.*<\/c:barChart><c:lineChart>/s); assert.equal(xml.match(/<c:axId val="111"\/>/g)!.length, 3);
  // Series with a second scale of their own are not drawn as if they shared the first.
  const { readLook } = await import('../src/xlsx/index.ts'), { parseXml } = await import('@baobab/docs/xml'); assert.equal(readLook(parseXml(xml))!.kind, 'column'); assert.equal(readLook(parseXml(xml.replace(/(<c:lineChart>.*?)<c:axId val="222"\/>/s, '$1<c:axId val="333"/>'))), null);
});
test('through LibreOffice: looks of charts survive another program', { skip: !soffice && 'LibreOffice is not installed' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'baobab-charts-'));
  try {
    writeFileSync(join(dir, 'in.xlsx'), exportXlsx(bookOf(farm))); execFileSync(soffice!, [`-env:UserInstallation=${pathToFileURL(join(dir, 'profile'))}`, '--headless', '--convert-to', 'xlsx:Calc MS Excel 2007 XML', '--outdir', join(dir, 'out'), join(dir, 'in.xlsx')], { stdio: 'pipe', timeout: 120_000 });
    const { workbook } = await importXlsx(new Uint8Array(readFileSync(join(dir, 'out/in.xlsx')))), look = (c: Chart) => ({ kind: c.kind, title: c.title, range: c.range, ...cleanLook(c) }); assert.deepEqual(workbook.sheets[0]!.charts.map(look), charts.map(look));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('a chart leaves columns out, keeps doing so when others come before them, and goes to Excel and back', async () => {
  const b = bookOf({ ...farm, sheets: [{ ...farm.sheets[0]!, charts: [{ ...chart(1, 'column', { lines: [1] }), skip: [2] }] }] }), s = b.order[0]!, now = () => b.charts(s)[0]!, names = () => chartData(b, s, now().q!, now()).series.map((x) => x.name);
  assert.deepEqual([now().skip, names()], [[2], ['Rice', 'Beans']]); b.insert(s, 'cols', 1, 1); assert.deepEqual([now().skip, names()], [[3], ['Rice', 'Beans']]); b.undo.undo();
  const { workbook, warnings } = await importXlsx(exportXlsx(b)); assert.deepEqual(warnings.map((w) => w.code), []); assert.deepEqual(bare(workbook.sheets[0]!.charts), [{ ...chart(1, 'column', { lines: [1] }), id: '', skip: [2] }]);
  const copy = b.sheet(b.copySheet(s))!; assert.deepEqual(b.charts(copy)[0]!.skip, [2]); b.updateChart(s, now().id, { skip: undefined }); assert.deepEqual([now().skip, names()], [undefined, ['Rice', 'Maize', 'Beans']]);
});
test('years in the first column can be names', async () => {
  const cells = Object.fromEntries([['Year', 'Rice'], [2021, 10], [2022, 20], [2023, 15]].flatMap((r, i) => r.map((v, c) => [`${'AB'[c]}${i + 1}`, { v }]))), b = bookOf({ meta: { title: 'x' }, names: {}, sheets: [{ ...emptySheet('S', 's1'), cells, charts: [chart(1, 'column', {}, 'A1:B4'), { ...chart(2, 'column', {}, 'A1:B4'), first: 'names' }] }] }), s = b.order[0]!, [one, two] = b.charts(s).map((c) => chartData(b, s, c.q!, c));
  assert.deepEqual([one!.series.map((x) => x.name), two!.series.map((x) => x.name), two!.labels], [['Year', 'Rice'], ['Rice'], ['2021', '2022', '2023']]); const back = (await importXlsx(exportXlsx(b))).workbook.sheets[0]!.charts; assert.deepEqual(back.map((c) => c.first), [undefined, 'names']);
});
test('single columns and points of their own colour: Excel gets them, and those of other programs come along', async () => {
  assert.deepEqual(cleanLook({ spots: [[1, 2, '#ABCDEF'], [0, 3, '#112233'], [0, 3, '#445566'], [-1, 0, '#112233'], [0, 2000, '#112233'], [0, 1.5, '#112233'], [0, 1, 'red'], 'x'] }), { spots: [[0, 3, '#445566'], [1, 2, '#abcdef']] });
  const all = [...(['column', 'bar', 'line', 'scatter'] as const).map((k, i) => chart(i + 1, k, { spots: [[0, 1, '#123456'], [1, 0, '#654321']] }, k === 'scatter' ? 'B1:D5' : 'A1:D5')), chart(5, 'column', { lines: [1], spots: [[1, 2, '#fedcba']], colors: [[0, '#b9c0cc']] })], file = exportXlsx(bookOf({ ...farm, sheets: [{ ...farm.sheets[0]!, charts: all }] })), back = await importXlsx(file);
  assert.deepEqual(bare(back.workbook.sheets[0]!.charts), bare(all)); assert.deepEqual(back.warnings, []);
  // What a kind cannot draw is not written, and one series whose columns Excel colours by itself keeps those colours.
  const pie = strFromU8(unzipSync(exportXlsx(bookOf({ ...farm, sheets: [{ ...farm.sheets[0]!, charts: [chart(1, 'area', { spots: [[0, 1, '#123456']] })] }] })))['xl/charts/chart1.xml']!); assert.ok(!pie.includes('dPt'));
  const { readCharts } = await import('../src/xlsx/index.ts'), { parseXml } = await import('@baobab/docs/xml'), theme = ['ffffff', '000000', 'eeeeee', '333333', '4472c4', 'ed7d31', 'a5a5a5', 'ffc000', '5b9bd5', '70ad47'], one = strFromU8(unzipSync(exportXlsx(bookOf({ ...farm, sheets: [{ ...farm.sheets[0]!, charts: [chart(1, 'column', {}, 'A1:B5')] }] })))['xl/charts/chart1.xml']!).replace('varyColors val="0"', 'varyColors val="1"');
  assert.deepEqual(readCharts(parseXml(one.replace(/<c:ser>(.*?)<c:spPr>.*?<\/c:spPr>/s, '<c:ser>$1')), theme).made[0]!.spots, [[0, 1, '#ed7d31'], [0, 2, '#a5a5a5'], [0, 3, '#ffc000']]); assert.equal(readCharts(parseXml(one), theme).made[0]!.spots, undefined);
});
test('a chart with two scales becomes two charts in its place', async () => {
  const one = { ...farm, sheets: [{ ...farm.sheets[0]!, charts: [chart(1, 'column', { lines: [1], yTitle: 'Bags' })] }] }, zip = unzipSync(exportXlsx(bookOf(one))), at = 'xl/charts/chart1.xml';
  // As Excel writes it: the line has two axes of its own.
  const xml = strFromU8(zip[at]!).replace(/(<c:lineChart>.*?)<c:axId val="111"\/><c:axId val="222"\/>/s, '$1<c:axId val="333"/><c:axId val="444"/>').replace('</c:plotArea>', '<c:valAx><c:axId val="444"/><c:scaling><c:orientation val="minMax"/><c:max val="70"/></c:scaling><c:delete val="0"/><c:axPos val="r"/><c:crossAx val="333"/></c:valAx><c:catAx><c:axId val="333"/><c:scaling/><c:delete val="1"/><c:axPos val="b"/><c:crossAx val="444"/></c:catAx></c:plotArea>'); zip[at] = strToU8(xml);
  const { workbook, warnings } = await importXlsx(zipSync(zip)), got = workbook.sheets[0]!.charts; assert.deepEqual(warnings.map((w) => w.code).sort(), ['scales']);
  // Each series keeps the colour it had beside the others.
  assert.deepEqual(got.map(({ id: _i, ...c }) => c), [{ ...chart(1, 'column', { yTitle: 'Bags', colors: [[1, '#00b894']] }), h: 140, skip: [2] }, { ...chart(1, 'line', { max: 70, colors: [[0, '#f47230']] }, 'A1:C5'), h: 140, y: 440, title: 'Chart 1 – Maize', skip: [1] }].map(({ id: _i, ...c }) => c));
  const { readCharts, wordChart } = await import('../src/xlsx/index.ts'), { parseXml } = await import('@baobab/docs/xml'), own = readCharts(parseXml(xml)); assert.equal(own.lost, false); assert.deepEqual(own.made.map((c) => [c.chart, c.grid[0], c.grid[1]]), [['column', ['', 'Rice', 'Beans'], ['Jan', 10, 9]], ['line', ['', 'Maize'], ['Jan', 14]]]);
  assert.equal(wordChart.read(parseXml(xml)).charts.length, 2); assert.deepEqual(wordChart.read(parseXml(xml.replace('<c:lineChart>', '<c:stockChart>').replace('</c:lineChart>', '</c:stockChart>'))), { charts: [JSON.stringify(JSON.parse(wordChart.read(parseXml(xml)).charts[0]!))], lost: true, plain: false });
});
test('colours of a chart: only real ones are kept, Excel gets them, and those of other programs come along', async () => {
  assert.deepEqual(cleanLook({ colors: [[2, '#ABCDEF'], [0, '#112233'], [0, '#445566'], [-1, '#112233'], [1, 'red'], [3, 'url(x)'], 'x'] }), { colors: [[0, '#445566'], [2, '#abcdef']] }); assert.deepEqual(cleanLook({ colors: [] }), {});
  const kinds = (['column', 'line', 'scatter', 'radar'] as const).map((k, i) => chart(i + 1, k, { colors: [[1, '#123456']] }, k === 'scatter' ? 'B1:D5' : 'A1:D5')), all = [...kinds, chart(5, 'pie', { colors: [[0, '#654321'], [3, '#b9c0cc']] }, 'A1:B5'), chart(6, 'column', { lines: [1], colors: [[1, '#123456'], [2, '#fedcba']] })];
  const file = exportXlsx(bookOf({ ...farm, sheets: [{ ...farm.sheets[0]!, charts: all }] })), back = await importXlsx(file); assert.deepEqual(bare(back.workbook.sheets[0]!.charts), bare(all)); assert.deepEqual(back.warnings, []);
  // As Excel leaves it: the colours are those of the file's theme, one is made darker, and one series says none.
  const { readCharts } = await import('../src/xlsx/index.ts'), { parseXml } = await import('@baobab/docs/xml'), xml = strFromU8(unzipSync(file)['xl/charts/chart1.xml']!), theme = ['ffffff', '000000', 'eeeeee', '333333', '4472c4', 'ed7d31', 'a5a5a5', 'ffc000', '5b9bd5', '70ad47'];
  const parts = xml.split('<c:ser>'), dress = (n: number, how: string) => { parts[n] = parts[n]!.replace(/<c:spPr>.*?<\/c:spPr>/, how); }; dress(1, '<c:spPr><a:solidFill><a:schemeClr val="accent2"/></a:solidFill></c:spPr>'); dress(2, '<c:spPr><a:solidFill><a:schemeClr val="accent1"><a:lumMod val="50000"/></a:schemeClr></a:solidFill></c:spPr>'); dress(3, '');
  const got = readCharts(parseXml(parts.join('<c:ser>')), theme), colors = got.made[0]!.colors!; assert.equal(got.plain, false); assert.deepEqual([colors[0], colors[2]], [[0, '#ed7d31'], [2, '#a5a5a5']]); assert.match(colors[1]![1], /^#2[0-9a-f]3[0-9a-f]6[0-9a-f]$/);
  // Fonts, and columns that cannot be seen, are left out, and that is said.
  for (const more of ['<c:dPt><c:idx val="1"/><c:spPr><a:noFill/></c:spPr></c:dPt>', '<c:txPr/>']) assert.equal(readCharts(parseXml(xml.replace('<c:invertIfNegative val="0"/>', more))).plain, true);
});
