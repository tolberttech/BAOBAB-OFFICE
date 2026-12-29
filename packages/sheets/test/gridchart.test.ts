import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { chartWords, plainText, type Node } from '@baobab/docs';
import { exportDocx, importDocx } from '@baobab/docs/docx';
import { DEFAULT_META } from '@baobab/docs';
import { chartOf, cleanGridChart } from '../src/gridchart.ts';
import { importXlsx, wordChart } from '../src/xlsx/index.ts';

const data = JSON.stringify({ chart: 'column', title: 'Harvest & "sales"', stacked: 1, xTitle: 'Month', grid: [[null, 'Maize', 'Beans'], ['May', 12, 3.5], ['June', null, 4], ['July', -2, 5]] });
const paper = (attrs: object): Node => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Before ' }, { type: 'chart', attrs }, { type: 'text', text: ' after' }] }] });
const content = (attrs: object) => ({ doc: paper(attrs), meta: { ...DEFAULT_META, title: 'Report' }, comments: [] });
const options = { asset: async () => null, chart: async (d: string) => wordChart.write(d) }, reading = { chart: async (r: Parameters<typeof wordChart.read>[0]) => wordChart.read(r) };
const charts = (n: Node): Node[] => [...(n.type === 'chart' ? [n] : []), ...(n.content ?? []).flatMap(charts)];

test('a chart from anywhere is made safe, and has words that can be found', () => {
  assert.deepEqual(cleanGridChart('nonsense {'), { chart: 'column', title: '', grid: [[null, null], [null, null]] }); assert.deepEqual(cleanGridChart({ chart: 'spiral', title: 5, grid: [['a', {}], [1, Infinity], 'x'], evil: 1 }), { chart: 'column', title: '', grid: [['a', null], [1, null]] });
  assert.equal(cleanGridChart({ grid: Array.from({ length: 900 }, () => Array(90).fill(1)) }).grid.length, 200); assert.deepEqual(chartOf(cleanGridChart(data)).series.map((s) => s.values), [[12, null, -2], [3.5, 4, 5]]);
  assert.equal(chartWords(data), 'Harvest & "sales" Maize Beans May June July'); assert.equal(chartWords('{"grid":5}'), ''); assert.equal(plainText(paper({ data })), 'Before  Harvest & "sales" Maize Beans May June July  after');
});

test('a chart goes to Word as a real chart with its numbers, and comes back the same', async () => {
  const file = await exportDocx(content({ data, width: 500, height: 300, alt: '' }), options), zip = unzipSync(file), at = (f: string) => strFromU8(zip[f]!);
  assert.match(at('word/charts/chart1.xml'), /<c:barChart>/); assert.match(at('word/_rels/document.xml.rels'), /Id="rIdChart1"[^>]*Target="charts\/chart1.xml"/); assert.match(at('[Content_Types].xml'), /\/word\/charts\/chart1.xml/); assert.equal(at('[Content_Types].xml').match(/Extension="xlsx"/g)!.length, 1);
  const book = await importXlsx(zip['word/embeddings/chart1.xlsx']!, 'c.xlsx'); assert.equal(book.workbook.sheets[0]!.cells.B2!.v, 12);
  const back = await importDocx(file, 'r.docx', reading), [chart] = charts(back.doc); assert.equal(chart!.attrs!.width, 500); assert.equal(chart!.attrs!.height, 300); assert.equal(chart!.attrs!.alt, ''); assert.deepEqual(back.warnings, []);
  const now = JSON.parse(chart!.attrs!.data), was = JSON.parse(data); assert.deepEqual({ ...now, grid: now.grid.slice(1) }, { ...was, grid: was.grid.slice(1) }); assert.deepEqual(now.grid[0].slice(1), ['Maize', 'Beans']);
  // Wider than the page: it is made smaller, and keeps its form. Written words of its own stay.
  const big = await importDocx(await exportDocx(content({ data, width: 1400, height: 700, alt: 'A good year' }), options), 'r.docx', reading), [b] = charts(big.doc); assert.ok(b!.attrs!.width < 700); assert.equal(Math.round(b!.attrs!.width / b!.attrs!.height), 2); assert.equal(b!.attrs!.alt, 'A good year');
});

test('charts of other programs come in, those of unknown kinds are named, and without a way to draw them they stay words', async () => {
  const file = await exportDocx(content({ data }), options), zip = unzipSync(file), other = (from: string | RegExp, to: string, f = 'word/charts/chart1.xml') => { const z = { ...zip }; z[f] = strToU8(strFromU8(z[f]!).replace(from, to)); return zipSync(z); };
  const strange = await importDocx(other(/<c:barChart>[\s\S]*<\/c:barChart>/, '<c:surfaceChart/>'), 'r.docx', reading); assert.deepEqual(charts(strange.doc), []); assert.deepEqual(strange.warnings.map((w) => w.code), ['chart']);
  const word = { ...zip }; for (const f of ['word/document.xml', 'word/_rels/document.xml.rels']) word[f] = strToU8(strFromU8(word[f]!).replaceAll('rIdChart1', 'rId77')); const come = await importDocx(zipSync(word), 'r.docx', reading); assert.equal(charts(come.doc).length, 1); assert.deepEqual(come.warnings.map((w) => w.code), ['chartStyle']);
  assert.deepEqual((await importDocx(file, 'r.docx')).warnings.map((w) => w.code), ['chart']); assert.match(strFromU8(unzipSync(await exportDocx(content({ data }), { asset: async () => null }))['word/document.xml']!), /\[Chart: Harvest &amp; /);
});
