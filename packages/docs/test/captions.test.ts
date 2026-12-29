import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { cleanLabel, DEFAULT_META, placesIn, plainText, refersTo, type Node } from '../src/index.ts';
import { exportDocx, importDocx } from '../src/docx/index.ts';

const text = (t: string): Node => ({ type: 'text', text: t }), p = (...content: (Node | string)[]): Node => ({ type: 'paragraph', content: content.map((c) => (typeof c === 'string' ? text(c) : c)) }), h = (t: string, ref?: string): Node => ({ type: 'heading', attrs: { level: 1, ...(ref ? { ref } : {}) }, content: [text(t)] });
const count = (label: string, id: string): Node => ({ type: 'counter', attrs: { label, id } }), ref = (target: string, shows: string): Node => ({ type: 'crossRef', attrs: { target, shows } }), list = (of: string): Node => ({ type: 'tableOfContents', attrs: { of } });
const doc = (...content: Node[]): Node => ({ type: 'doc', content }), file = (d: Node, pdf = false) => exportDocx({ doc: d, meta: { ...DEFAULT_META, title: 'Captions' }, comments: [] }, { asset: async () => null, pdf }), read = async (f: Uint8Array) => { const r = await importDocx(f, 'c.docx'); assert.deepEqual(r.warnings, []); return r.doc; };
const xmlOf = (f: Uint8Array) => strFromU8(unzipSync(f)['word/document.xml']!);
const REPORT = doc(h('Water', '111'), p('See ', ref('301', 'label'), ', number ', ref('302', 'number'), ', “', ref('302', 'text'), '”, chapter ', ref('111', 'text'), ' on page ', ref('111', 'page'), '.'), p(count('Figure', '301'), ': A well'), p(count('Table', '401'), ' People'), p(count('Figure', '302'), ': Two pumps'), list('Figure'), p('End'));

test('captions are counted by their label, and references say what they are asked to', () => {
  assert.deepEqual(placesIn(REPORT).map((x) => [x.kind, x.id, x.label, x.number, x.text]), [['heading', '111', '', 0, 'Water'], ['caption', '301', 'Figure', 1, 'A well'], ['caption', '401', 'Table', 1, 'People'], ['caption', '302', 'Figure', 2, 'Two pumps']]);
  assert.equal(plainText(REPORT), 'Water\nSee Figure 1, number 2, “Two pumps”, chapter Water on page ….\nFigure 1: A well\nTable 1 People\nFigure 2: Two pumps\nEnd'); assert.equal(refersTo(placesIn(REPORT)[0]!, 'page', 4), '4');
  // What someone suggested taking out is no longer counted, and what leads nowhere says so.
  const cut = structuredClone(REPORT); cut.content![2]!.content![0]!.marks = [{ type: 'deletion' }]; assert.equal(placesIn(cut).filter((x) => x.label === 'Figure')[0]!.number, 1); assert.match(plainText(cut), /See \(\?\), number 1/); assert.equal(cleanLabel('<b>Map</b>\n 2'), 'bMapb 2'); assert.equal(cleanLabel(7), 'Figure');
});

test('captions, references and lists of figures go to Word as its own fields and come back', async () => {
  const f = await file(REPORT), xml = xmlOf(f); for (const s of ['SEQ Figure \\* ARABIC', 'SEQ Table \\* ARABIC', 'REF _Ref301 \\h', 'REF _Ref302n \\h', 'REF _Ref302w \\h', 'REF _Ref111 \\h', 'PAGEREF _Ref111 \\h', 'w:dirty="true"', 'w:val="Caption"']) assert.ok(xml.includes(s), s); assert.match(xml, /TOC [^<]*\\c (?:&quot;|")Figure/);
  const back = await read(f); assert.equal(plainText(back), plainText(REPORT)); const all = (type: string, n = back): Node[] => [...(n.type === type ? [n] : []), ...(n.content ?? []).flatMap((c) => all(type, c))];
  assert.deepEqual(all('counter').map((n) => n.attrs), [{ label: 'Figure', id: '301' }, { label: 'Table', id: all('counter')[1]!.attrs!.id }, { label: 'Figure', id: '302' }]); assert.deepEqual(all('crossRef').map((n) => n.attrs), [{ target: '301', shows: 'label' }, { target: '302', shows: 'number' }, { target: '302', shows: 'text' }, { target: '111', shows: 'text' }, { target: '111', shows: 'page' }]);
  assert.deepEqual(all('tableOfContents').map((n) => n.attrs), [{ of: 'Figure' }]); assert.ok(!all('text').some((n) => n.marks?.length), 'the look of captions does not become marks'); assert.deepEqual(back.content!.map((n) => n.type), REPORT.content!.map((n) => n.type));
  // A second time nothing changes any more.
  assert.deepEqual(await read(await file(back)), back);
});

test('Word files of others: labels in their language, fields in pieces, and what we do not know stays as words', async () => {
  const f = await file(doc(p('MARK'), p('x'))), z = unzipSync(f), run = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`, field = (parts: string[], shown: string) => `<w:r><w:fldChar w:fldCharType="begin"/></w:r>${parts.map((x) => `<w:r><w:instrText xml:space="preserve">${x}</w:instrText></w:r>`).join('')}<w:r><w:fldChar w:fldCharType="separate"/></w:r>${run(shown)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  const put = async (body: string) => { const y = { ...z, 'word/document.xml': strToU8(strFromU8(z['word/document.xml']!).replace(/<w:p>(?:(?!<\/w:p>).)*MARK.*?<\/w:p>/, body)) }; return (await importDocx(zipSync(y), 'w.docx')).doc.content!; };
  const made = await put(`<w:p><w:pPr><w:pStyle w:val="Caption"/></w:pPr><w:bookmarkStart w:id="1" w:name="_Ref87654321"/>${run('Tableau ')}${field([' SEQ Tab', 'leau \\* ARABIC '], '7')}<w:bookmarkEnd w:id="1"/>${run(' – Les puits')}</w:p><w:p>${run('Voir ')}${field([' REF _Ref876', '54321 \\h '], 'Tableau 7')}${run(', puis ')}${field([' REF elsewhere \\h '], 'autre chose')}${run(' et ')}${field([' REF _Ref87654321 \\p \\h '], 'ci-dessus')}</w:p><w:p>${run('Plan ')}${field([' SEQ Plan \\* ROMAN '], 'IV')}</w:p><w:p>${field([' SEQ Loose \\* ARABIC '], '3')}${run(' apples')}</w:p>`);
  assert.deepEqual(made[0]!.content![0]!.attrs, { label: 'Tableau', id: '87654321' }); assert.equal(plainText({ type: 'doc', content: made }), 'Tableau 1 – Les puits\nVoir Tableau 1, puis autre chose et ci-dessus\nPlan IV\n3 apples\nx'); assert.deepEqual(made.slice(1, 4).map((n) => n.content!.filter((c) => c.type !== 'text').length), [1, 0, 0]);
});

test('in the file a PDF is made from, the list has names to find the pages by', async () => { const xml = xmlOf(await file(REPORT, true)); assert.equal(xml.match(/w:name="_Cap\d"/g)?.length, 2); assert.equal(xml.match(/PAGEREF _Cap\d/g)?.length, 2); });
