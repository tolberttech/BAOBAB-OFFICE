/** The index at the back: order, pages, files for Word, and a PDF with the right pages. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { cleanMark, DEFAULT_META, indexOf, letterOf, markField, marksOf, placesOfWords, plainText, readMark, suggestWords, walk, writtenIn, type Node } from '../src/index.ts';
import { exportDocx, importDocx, pagesSaid } from '../src/docx/index.ts';

const p = (...c: (string | Node)[]): Node => ({ type: 'paragraph', content: c.map((x) => (typeof x === 'string' ? { type: 'text', text: x } : x)) }), m = (term: string, under = '', see = ''): Node => ({ type: 'indexMark', attrs: { term, under, see } }), doc = (...content: Node[]): Node => ({ type: 'doc', content });
const flat = (marks: Node[], pages?: number[]) => indexOf(marks.map((x) => cleanMark(x.attrs)), pages && ((i) => pages[i])).map((g) => `${g.letter}: ${g.lines.map((l) => `${l.under ? '> ' : ''}${[l.words, ...l.pages.map((x) => x.page ?? '?'), ...l.see.map((s) => `see ${s}`)].join(' ')}`).join(' | ')}`);

test('the order of an index: accents, capitals, words below others, each page once', () => {
  assert.deepEqual(flat([m('water'), m('Élan'), m('Water', 'wells'), m('Water'), m('zebra'), m('eagle'), m('Ọyọ'), m('3 rivers'), m('Pump', '', 'Water'), m('Water', 'wells')], [2, 9, 4, 2, 1, 3, 5, 8, 1, 3]), ['#: 3 rivers 8', 'E: eagle 3 | Élan 9', 'O: Ọyọ 5', 'P: Pump see Water', 'W: water 2 | > wells 3 4', 'Z: zebra 1']);
  assert.deepEqual(flat([m('A'), m('A')]), ['A: A ? ?']); assert.equal(letterOf('“Über”'), 'U'); assert.deepEqual(flat([]), []);
});
test('fields of Word: there and back, also with odd signs', () => {
  for (const x of [cleanMark({ term: 'Time: 5 "past" \\ six', under: 'a:b', see: 'the "end"' }), cleanMark({ term: 'Water' }), cleanMark({ term: 'Eau', see: 'Puits' })]) assert.deepEqual(readMark(` ${markField(x, 'Voir')} `), x);
  assert.deepEqual(readMark(' XE "Water:Wells:Deep" \\b \\t "See also Pumps"'), { term: 'Water', under: 'Wells, Deep', see: 'Pumps' }); assert.equal(readMark(' XE nothing'), null); assert.equal(readMark(' XE ""'), null);
});
test('whole words are found, and names are suggested', () => {
  assert.deepEqual(placesOfWords('Water, underwater, water-pump and WATER', 'water'), [0, 19, 34]);
  assert.deepEqual(suggestWords(doc(p('The farms near Lake Volta sell fish. Maybe Kofi Mensah knows.'), p('We asked Kofi Mensah about Lake Volta and WHO rules. The end.'), p('Then WHO came to the farms.', m('WHO')))), [{ words: 'Kofi Mensah', count: 2 }, { words: 'Lake Volta', count: 2 }]);
  assert.equal(writtenIn(doc(p('Le puits est dans la cour et les pompes'))), 'fr'); assert.equal(writtenIn(doc(p('The well is in the yard'))), 'en'); assert.deepEqual(pagesSaid('x #0= 3; #1 =\n12; #3=4;'), [3, 12, undefined, 4]); assert.equal(pagesSaid('nothing'), null);
});
test('a file for Word has the marks and the index as fields, and comes back the same', async () => {
  const d = doc(p('The wells', m('Water', 'wells'), ' are deep.'), p('A pump', m('Pump', '', 'Water'), ' and water', m('Water')), { type: 'wordIndex' }, p('The end')), content = { doc: d, meta: DEFAULT_META, comments: [] }, bytes = await exportDocx(content, { asset: async () => null, pages: [3, 4, 5] }), xml = strFromU8(unzipSync(bytes)['word/document.xml']!);
  assert.equal((xml.match(/<w:t[^>]*>[^<]*/g) ?? []).map((s) => s.replace(/<.*>/, '')).join('').replace('Index', ''), 'The wells are deep.A pump and waterPPump, see WaterWWater, 5wells, 3The end'); assert.match(xml, / INDEX \\h &quot;A&quot; \\e &quot;, &quot; /); assert.ok(!xml.includes('w:dirty'));
  assert.equal((xml.match(/fldCharType="begin"/g) ?? []).length, (xml.match(/fldCharType="end"/g) ?? []).length); assert.ok(strFromU8(unzipSync(await exportDocx(content, { asset: async () => null }))['word/document.xml']!).includes('w:dirty="true"'));
  const back = (await importDocx(bytes, 'x.docx')).doc; assert.deepEqual(marksOf(back).map((x) => x.mark), marksOf(d).map((x) => x.mark)); assert.deepEqual(back.content!.map((n) => n.type), ['paragraph', 'paragraph', 'wordIndex', 'paragraph']); assert.equal(plainText(back), plainText(d)); assert.equal([...walk(back)].filter((n) => n.type === 'wordIndex').length, 1);
  // Without an index, the marks still go along; in a PDF nobody sees them.
  const paper = strFromU8(unzipSync(await exportDocx({ ...content, doc: doc(d.content![0]!) }, { asset: async () => null, pdf: true }))['word/document.xml']!); assert.ok(!/XE |bookmark/i.test(paper));
});
