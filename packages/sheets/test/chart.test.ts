/** How charts look: what is kept, and what goes to Excel and comes back. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { bookOf, cleanLook, emptySheet, type Chart, type ChartLook, type Workbook } from '../src/index.ts';
import { exportXlsx, importXlsx } from '../src/xlsx/index.ts';

const soffice = process.env.SOFFICE_PATH ?? ['/usr/bin/soffice', '/usr/bin/libreoffice'].find((p) => existsSync(p));
const chart = (n: number, kind: Chart['kind'], look: ChartLook, range = 'A1:D5'): Chart => ({ id: `c${n}`, kind, title: `Chart ${n}`, range, x: 400, y: n * 300, w: 460, h: 280, ...look });
const charts = [
  chart(1, 'column', { labels: 1, lines: [1], xTitle: 'Month', yTitle: 'Naira <1000>', min: 0, max: 50 }), chart(2, 'bar', { stacked: 1, full: 1, labels: 1, xTitle: 'Month' }), chart(3, 'line', { trend: 1, min: -5 }), chart(4, 'area', { stacked: 1 }),
  chart(5, 'doughnut', { labels: 1 }, 'A1:B5'), chart(6, 'radar', {}), chart(7, 'scatter', { trend: 1, xTitle: 'Rain', yTitle: 'Harvest', max: 90 }, 'B1:C5'), chart(8, 'column', { stacked: 1, lines: [0, 2] }), chart(9, 'pie', { labels: 1 }, 'A1:B5'), chart(10, 'column', { trend: 1 }),
];
const cells = Object.fromEntries([['Month', 'Rice', 'Maize', 'Beans'], ['Jan', 10, 14, 9], ['Feb', 20, 18, 12], ['Mar', 15, 30, 14], ['Apr', 32, 28, 20]].flatMap((r, i) => r.map((v, c) => [`${'ABCD'[c]}${i + 1}`, { v }])));
const farm: Workbook = { meta: { title: 'Farm' }, names: {}, sheets: [{ ...emptySheet('Farm', 's1'), cells, charts }] }, bare = (c: Chart[]) => c.map((x) => ({ ...x, id: '' }));

test('only what a look can be is kept', () => {
  assert.deepEqual(cleanLook({ stacked: 1, full: true, labels: 1, lines: [3, 1, 1, -2, 'x', 2.5], xTitle: '  Month ', yTitle: ' ', min: 5, max: 5, title: 'no' }), { stacked: 1, labels: 1, lines: [1, 3], xTitle: 'Month', min: 5 });
  assert.deepEqual(cleanLook(null), {}); assert.deepEqual(cleanLook({ min: NaN, max: Infinity, lines: [] }), {}); assert.equal(cleanLook({ yTitle: 'x'.repeat(500) }).yTitle!.length, 100);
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
