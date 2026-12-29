import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { cited, cleanSource, DEFAULT_META, fieldsOf, holds, picks, letterFor, merge, peopleOf, plainText, readBibtex, type CiteStyle, type Mark, type Node, type Test } from '../src/index.ts';
import { exportDocx, importDocx } from '../src/docx/index.ts';

const src = (o: object) => cleanSource({ kind: 'book', ...o })!, text = (t: string, ...marks: NonNullable<Node['marks']>): Node => ({ type: 'text', text: t, ...(marks.length ? { marks } : {}) }), p = (...content: Node[]): Node => ({ type: 'paragraph', content }), doc = (...content: Node[]): Node => ({ type: 'doc', content }), field = (name: string): Node => ({ type: 'field', attrs: { name } });
const book = src({ id: 'b', authors: 'Mensah, Ama K.; Boateng, Kofi', title: 'Markets of Accra', year: '2021', publisher: 'Volta Press', place: 'Accra' });
const paper = src({ id: 'p', kind: 'article', authors: 'Okafor, Ngozi; Diallo, Awa; Banda, Tino', title: 'Rain and maize', year: '2019', container: 'Journal of Farming', volume: '12', issue: '3', pages: '40-52' });
const web = src({ id: 'w', kind: 'web', authors: 'World Health Organization', title: 'Clean water', year: '2023', container: 'WHO', url: 'https://example.org/water', accessed: '4 May 2026' });
const cite = (s: object, page = ''): Node => ({ type: 'citation', attrs: { source: s, page } }), all = doc(p(cite(web), cite(book, '12'), cite(paper), cite(book)));
const list = (style: CiteStyle, d = all) => cited(d, style).entries.map((e) => e.runs.map((r) => (r.italic ? `*${r.text}*` : r.text)).join(''));

test('each style names sources and lists them by its own rules', () => {
  assert.deepEqual(list('apa'), ['Mensah, A. K., & Boateng, K. (2021). *Markets of Accra.* Volta Press.', 'Okafor, N., Diallo, A., & Banda, T. (2019). Rain and maize. *Journal of Farming*, *12*(3), 40–52.', 'World Health Organization. (2023). *Clean water.* WHO. https://example.org/water']);
  assert.deepEqual(list('mla'), ['Mensah, Ama K., and Kofi Boateng. *Markets of Accra*. Volta Press, 2021.', 'Okafor, Ngozi, et al. “Rain and maize.” *Journal of Farming*, vol. 12, no. 3, 2019, pp. 40–52.', 'World Health Organization. “Clean water.” *WHO*, 2023. https://example.org/water. Accessed 4 May 2026.']);
  assert.deepEqual(list('chicago'), ['Mensah, Ama K., and Kofi Boateng. 2021. *Markets of Accra*. Accra: Volta Press.', 'Okafor, Ngozi, Awa Diallo, and Tino Banda. 2019. “Rain and maize.” *Journal of Farming* 12 (3): 40–52.', 'World Health Organization. 2023. “Clean water.” WHO. https://example.org/water. Accessed 4 May 2026.']);
  assert.deepEqual(list('harvard'), ['Mensah, A. K. and Boateng, K. (2021) *Markets of Accra*. Accra: Volta Press.', 'Okafor, N., Diallo, A. and Banda, T. (2019) ‘Rain and maize’, *Journal of Farming*, 12(3), pp. 40–52.', 'World Health Organization (2023) *Clean water*. WHO. Available at: https://example.org/water (Accessed: 4 May 2026).']);
  assert.deepEqual(list('ieee'), ['[1] World Health Organization, “Clean water,” WHO, 2023. https://example.org/water (accessed 4 May 2026)', '[2] A. K. Mensah and K. Boateng, *Markets of Accra*. Accra: Volta Press, 2021.', '[3] N. Okafor, A. Diallo, and T. Banda, “Rain and maize,” *Journal of Farming*, vol. 12, no. 3, pp. 40–52, 2019.']);
  const mark = (s: CiteStyle) => [cited(all, s).mark('b', '12'), cited(all, s).mark('p', '40-41')];
  assert.deepEqual([mark('apa'), mark('mla'), mark('chicago'), mark('harvard'), mark('ieee')], [['(Mensah & Boateng, 2021, p. 12)', '(Okafor et al., 2019, pp. 40-41)'], ['(Mensah and Boateng 12)', '(Okafor et al. 40-41)'], ['(Mensah and Boateng 2021, 12)', '(Okafor et al. 2019, 40-41)'], ['(Mensah and Boateng, 2021, p. 12)', '(Okafor et al., 2019, pp. 40-41)'], ['[2, p. 12]', '[3, pp. 40-41]']]);
  const twins = doc(p(cite({ ...book, id: 'x', title: 'Zebras' }), cite(book), cite(src({ id: 'n', title: 'A leaflet without a name or a year' })))); assert.equal(cited(twins, 'apa').mark('x'), '(Mensah & Boateng, 2021b)'); assert.equal(cited(twins, 'apa').mark('b'), '(Mensah & Boateng, 2021a)'); assert.equal(cited(twins, 'apa').mark('n'), '(“A leaflet without a name…”, n.d.)');
  assert.equal(cleanSource({ id: '<b>' }), null); assert.equal(cleanSource({ id: 'a', title: 7, kind: 'x' })!.title, '');
});

test('BibTeX from libraries is read', () => {
  const [a, b, ...none] = readBibtex(`@article{ade2020, title={The {Nile} {\\'e}tude \\& more}, author={Ade, Tunde and Mary W. Kamau and others}, journal={Water}, volume={7}, number={2}, pages={1--9}, year={2020}, doi={10.1/x} }\n@comment{no}\n@book{k, author = "Chinua Achebe", title = "Things Fall Apart", publisher = "Heinemann", year = 1958}`);
  assert.deepEqual([a!.kind, a!.authors, a!.title, a!.container, a!.pages, a!.url], ['article', 'Ade, Tunde; Kamau, Mary W.', 'The Nile étude & more', 'Water', '1–9', 'https://doi.org/10.1/x']); assert.deepEqual([b!.kind, b!.authors, b!.year, b!.publisher], ['book', 'Achebe, Chinua', '1958', 'Heinemann']); assert.equal(none.length, 0); assert.deepEqual(readBibtex('hello @ you {'), []);
});

test('mail merge fills every letter, and lines without words close up', () => {
  const { columns, people } = peopleOf([[], ['First name', 'Street', 'Box ', '', 'Box'], ['Ama', 'High St\nKumasi', '', 'x', 'y'], ['', '', ''], ['Kofi', 'Ring Rd', 'PO 5']]); assert.deepEqual(columns, ['First name', 'Street', 'Box']); assert.equal(people.length, 2);
  const letter = doc(p(text('Dear '), { ...field('first_name'), marks: [{ type: 'bold' }] }, text(',')), p(field('Street')), p(field('Box')), p(), p(text('Bye '), field('Nobody'))); assert.deepEqual(fieldsOf(letter), ['first_name', 'Street', 'Box', 'Nobody']);
  assert.equal(plainText(letterFor(letter, people[0]!)), 'Dear Ama,\nHigh St\nKumasi\nBye'); const made = merge(letter, people); assert.equal(made.content!.filter((n) => n.type === 'pageBreak').length, 1); assert.match(plainText(made), /Dear Kofi,\nRing Rd\nPO 5/); assert.deepEqual(made.content![0]!.content![1], { type: 'text', text: 'Ama', marks: [{ type: 'bold' }] }); assert.equal(letterFor(doc(p(field('x'))), {}).content!.length, 1);
});

test('words that depend on the list', async () => {
  const p1 = { City: 'Accra', Title: 'Dr', 'Last name': 'Mensah', Owes: '1,250' }, p2 = { City: 'kumasi', Title: '', 'Last name': 'Boateng', Owes: '80' }, is = (name: string, test: Test, value = '') => [holds(p1, { name, test, value }), holds(p2, { name, test, value })];
  assert.deepEqual([is('city', 'is', 'KUMASI'), is('City', 'not', 'Accra'), is('City', 'has', 'cc'), is('Title', 'filled'), is('Title', 'empty'), is('Owes', 'more', '100'), is('Owes', 'less', '100'), is('Owes', 'is', '1250'), is('Owes', 'more', 'x'), is('Nobody', 'is', 'x'), is('City', 'has', '')], [[false, true], [false, true], [true, false], [true, false], [false, true], [true, false], [false, true], [true, false], [false, false], [false, false], [false, false]]);
  const either = (attrs: object, marks?: Mark[]) => ({ type: 'field', attrs, ...(marks ? { marks } : {}) }), d = doc(p(text('Dear '), either({ name: 'Title', test: 'filled', value: '', yes: '{Title} {Last name}', no: 'friend "of" \\ ours' }, [{ type: 'bold' }]), text(',')), p(either({ name: 'Owes', test: 'more', value: '100', yes: 'Please pay {Owes}.', no: '' })), p(either({ name: 'City', test: 'has', value: 'cc', yes: 'Coast', no: 'Inland' }), field('City')));
  assert.equal(plainText(letterFor(d, p1)), 'Dear Dr Mensah,\nPlease pay 1,250.\nCoastAccra'); assert.equal(plainText(letterFor(d, p2)), 'Dear friend "of" \\ ours,\nInlandkumasi'); assert.deepEqual(fieldsOf(d), ['Title', 'Last name', 'Owes', 'City']); assert.match(plainText(d), /«Owes > 100: Please pay \{Owes\}\. \| –»/);
  const back = await importDocx(await exportDocx({ doc: d, meta: DEFAULT_META, comments: [] }, { asset: async () => null })); assert.deepEqual(back.warnings, []); assert.deepEqual(back.doc, d);
});

test('fields, columns and sources in Word files', async () => {
  const d = doc(p(text('Dear '), { ...field('First name'), marks: [{ type: 'bold' }] }), p(text('Seen in '), cite(book, '3')), { type: 'bibliography' }), file = await exportDocx({ doc: d, meta: { ...DEFAULT_META, columns: 2, citationStyle: 'mla' }, comments: [] }, { asset: async () => null }), xml = strFromU8(unzipSync(file)['word/document.xml']!);
  assert.match(xml, /<w:cols [^>]*w:num="2"/); assert.match(xml, /MERGEFIELD &quot;First name&quot;/); const back = await importDocx(file); assert.deepEqual(back.warnings, []); assert.equal(back.meta.columns, 2); assert.deepEqual(back.doc.content![0], d.content![0]); assert.match(plainText(back.doc), /Seen in \(Mensah and Boateng 3\)\nMensah, Ama K\., and Kofi Boateng\. Markets/);
});

test('rows of a list are chosen by several conditions', () => {
  const p = { City: 'Accra', Owes: '1,250' }, a = { name: 'City', test: 'is', value: 'accra' } as const, b = { name: 'Owes', test: 'less', value: '1000' } as const;
  assert.deepEqual([picks(p, { how: 'all', list: [a] }), picks(p, { how: 'all', list: [a, b] }), picks(p, { how: 'any', list: [a, b] }), picks(p, { how: 'any', list: [b] })], [true, false, true, false]);
});
