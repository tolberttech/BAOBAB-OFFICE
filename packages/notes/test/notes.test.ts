import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as Y from 'yjs';
import { exportDocx, importDocx } from '@baobab/docs/docx';
import { plainText } from '@baobab/docs';
import { blank, bodyOf, cleanNotebook, family, fillNotebook, LiveNotebook, MAX_PAGES, notebookText, readNotebook, tagsOf, type Notebook } from '../src/index.ts';
import { bookPaper, pagePaper } from '../src/paper.ts';
import { NOTEBOOK_TEMPLATES, PAGE_TEMPLATES } from '../src/templates.ts';

const para = (s: string, attrs?: object) => ({ type: 'paragraph', ...(attrs ? { attrs } : {}), ...(s ? { content: [{ type: 'text', text: s }] } : {}) }), pg = (id: string, more: object = {}) => ({ id, section: 'a', title: id, level: 0, made: '2026-05-31T10:00:00.000Z', doc: { type: 'doc', content: [para(`text of ${id}`)] }, ...more });
const N = (pages: object[]): Notebook => cleanNotebook({ meta: { title: 'N' }, sections: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], pages });
const two = (n: Notebook) => { const a = new Y.Doc(), b = new Y.Doc(), sync = () => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); }; fillNotebook(a, n); sync(); return { x: new LiveNotebook(a), y: new LiveNotebook(b), sync }; }, tree = (l: LiveNotebook, s = 'a') => l.read().pages.filter((p) => p.section === s).map((p) => '>'.repeat(p.level) + p.id).join(' ');
const write = (l: LiveNotebook, id: string, s: string) => ((l.body(id)!.get(0) as Y.XmlElement).get(0) as Y.XmlText).insert(0, s);

test('every template survives writing, reading and cleaning unchanged', () => { for (const t of NOTEBOOK_TEMPLATES) { const n = t.make(), d = new Y.Doc(); fillNotebook(d, n); assert.deepEqual(readNotebook(d), n, t.id); assert.deepEqual(cleanNotebook(n), n, t.id); } for (const t of PAGE_TEMPLATES) assert.ok(t.doc().content!.length, t.id); });
test('formatted text comes back as it was, and going back to a version keeps the pages that are still there', () => {
  const doc = { type: 'doc', content: [{ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'One ' }, { type: 'text', text: 'two', marks: [{ type: 'bold', attrs: {} }, { type: 'link', attrs: { href: 'https://example.org' } }] }, { type: 'image', attrs: { asset: 'a'.repeat(64), alt: '' } }, { type: 'text', text: ' end' }] }, para('')] }, n = N([pg('1', { doc }), pg('2')]), d = new Y.Doc(); fillNotebook(d, n); assert.deepEqual(readNotebook(d), n);
  const l = new LiveNotebook(d), body = l.body('1')!; l.removePage('2'); l.addPage({ section: 'a', title: 'new' }); fillNotebook(d, { ...n, pages: [{ ...n.pages[0]!, doc: { type: 'doc', content: [para('changed')] } }, n.pages[1]!] }); assert.equal(l.body('1'), body); assert.deepEqual(l.whole().pages.map((p) => [p.id, plainText(p.doc)]), [['1', 'changed'], ['2', 'text of 2']]);
});
test('pages move with those below them, change their level, and two people can do it at once', () => {
  const { x, y, sync } = two(N([pg('1'), pg('2', { level: 1 }), pg('3', { level: 2 }), pg('4'), pg('5', { section: 'b' })])); assert.equal(tree(x), '1 >2 >>3 4'); assert.deepEqual(family(x.read().pages, '1').map((p) => p.id), ['1', '2', '3']);
  x.movePage('1', 'a', null); assert.equal(tree(x), '4 1 >2 >>3'); x.shift('4', 1); assert.equal(tree(x), '1 >2 >>3 4'); x.shift('4', -1); assert.equal(tree(x), '4 1 >2 >>3'); x.indent('1', 1); assert.equal(tree(x), '4 >1 >>2 >>3'); x.indent('4', 1); assert.equal(tree(x), '4 >1 >>2 >>3'); x.indent('1', -1); x.movePage('2', 'b', null); assert.equal(tree(x), '4 1 >3'); assert.equal(tree(x, 'b'), '5 2'); x.indent('2', 1); sync();
  x.movePage('4', 'b', '5'); y.movePage('1', 'b', '5'); write(y, '4', 'Hello '); sync(); assert.deepEqual(x.whole(), y.whole()); assert.equal(plainText(x.whole().pages.find((p) => p.id === '4')!.doc), 'Hello text of 4');
  x.removeSection('b'); const n = y.addPage({ section: 'b', title: 'late' }); sync(); assert.deepEqual(x.whole(), y.whole()); assert.equal(x.read().pages.find((p) => p.id === n)!.section, 'a'); assert.equal(x.read().sections.length, 1); x.removeSection('a'); assert.equal(x.read().sections.length, 1);
});
test('a deleted page comes back with its text, also with what others wrote', () => {
  const { x, y, sync } = two(N([pg('1'), pg('2', { level: 1 })])); write(y, '2', 'Kofi: '); sync(); x.removePage('1'); assert.equal(tree(x), ''); sync(); assert.equal(tree(y), ''); x.undo.undo(); sync(); assert.equal(tree(y), '1 >2'); assert.deepEqual(y.whole().pages.map((p) => plainText(p.doc)), ['text of 1', 'Kofi: text of 2']);
  const c = x.copyPage('2', 'Copy')!; assert.equal(plainText(bodyOf(x.body(c)!)), 'Kofi: text of 2'); assert.equal(x.read().pages.at(-1)!.id, c); let told = 0; x.subscribe(() => { told++; }); write(x, '1', 'typing'); assert.equal(told, 0); x.change('1', { title: 'T' }); assert.equal(told, 1);
});
test('an empty notebook works, and hostile content becomes harmless', () => {
  const l = new LiveNotebook(new Y.Doc()); assert.equal(l.read().sections.length, 1); const p = l.addPage({ section: l.read().sections[0]!.id }); l.addSection('Two'); assert.equal(l.read().sections.length, 2); assert.equal(l.read().pages[0]!.section, l.read().sections[0]!.id); assert.ok(l.body(p)); l.moveSection(l.read().sections[1]!.id, 0); assert.equal(l.read().sections[0]!.name, 'Two'); assert.notEqual(l.read().sections[0]!.color, l.read().sections[1]!.color);
  assert.deepEqual(cleanNotebook('x'), cleanNotebook({})); const n = cleanNotebook({ meta: 5, sections: [{ id: '../x' }, { id: 'a', name: 7, color: 'url(x)' }, { id: 'a' }], pages: [{ id: 'q', section: 'gone', level: 9, title: 'x'.repeat(999), doc: { content: [null, 5, { type: 'paragraph' }] } }, null] }); assert.equal(n.sections.length, 1); assert.deepEqual([n.pages[0]!.section, n.pages[0]!.level, n.pages[0]!.title.length, n.pages[0]!.doc], ['a', 0, 200, blank()]);
  assert.equal(cleanNotebook({ pages: Array.from({ length: MAX_PAGES + 5 }, (_, i) => ({ id: `p${i}` })) }).pages.length, MAX_PAGES);
});
test('marks are found, and notebooks go to Word with their sections as headings', async () => {
  const n = N([pg('1', { doc: { type: 'doc', content: [para('Buy seed', { tag: 'todo' }), { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Inside' }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [para('Call', { tag: 'contact' })] }] }, para('Bought', { tag: 'done' })] } }), pg('2', { section: 'b', level: 0 })]); assert.deepEqual(tagsOf(n.pages[0]!.doc), [{ tag: 'todo', text: 'Buy seed', n: 0 }, { tag: 'contact', text: 'Call', n: 1 }, { tag: 'done', text: 'Bought', n: 2 }]); assert.equal(notebookText(n), 'A\n1\nBuy seed\nInside\nCall\nBought\nB\n2\ntext of 2');
  const back = await importDocx(await exportDocx(bookPaper(n), { asset: async () => null, author: 'A' }), 'n.docx'), heads: [number, string][] = []; const see = (x: { type: string; attrs?: Record<string, unknown>; content?: unknown[] }) => { if (x.type === 'heading') heads.push([Number(x.attrs!.level), plainText(x as never)]); (x.content as typeof x[] | undefined)?.forEach(see); }; see(back.doc as never); assert.deepEqual(heads.filter(([, s]) => s !== 'Contents'), [[1, 'N'], [1, 'A'], [2, '1'], [3, 'Inside'], [1, 'B'], [2, '2']]); assert.match(plainText(back.doc), /☐ Buy seed[\s\S]*☎ Call[\s\S]*☑ Bought/); assert.equal(pagePaper(n.pages[1]!).doc.content![0]!.content![0]!.text, '2');
});
test('a sound is named on paper, and the moments of a recording do not go into a document', () => {
  const n = cleanNotebook({ sections: [{ id: 'a' }], pages: [{ id: '1', section: 'a', title: 'T', doc: { type: 'doc', content: [{ type: 'sound', attrs: { id: 's', asset: 'x', name: 'Lesson', seconds: 83 } }, { type: 'paragraph', attrs: { heard: 's 20', tag: 'question' }, content: [{ type: 'text', text: 'Why' }] }] } }] }), d = pagePaper(n.pages[0]!).doc;
  assert.match(plainText(d), /♪ Lesson \(1:23\)[\s\S]*\? Why/); assert.doesNotMatch(JSON.stringify(d), /heard|"sound"/);
});
