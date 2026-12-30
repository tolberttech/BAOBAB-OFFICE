/** What is said when a text is read aloud, and with which voice. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Schema } from '@tiptap/pm/model';
import { voiceFor, within, type Voice } from '../src/aloud/voices.ts';
import { sentenceBefore, sentenceFrom } from '../src/editor/reader.ts';
import { pageWords, wordsReader, type Item } from '../src/pdf/aloud.ts';

const schema = new Schema({ nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'inline*' }, text: { group: 'inline' }, dot: { group: 'inline', inline: true, atom: true } }, marks: { deletion: {} } }), p = (...x: (string | ReturnType<typeof schema.node>)[]) => schema.node('paragraph', null, x.map((s) => (typeof s === 'string' ? schema.text(s) : s))), gone = (s: string) => schema.text(s, [schema.mark('deletion')]);
const all = (d: ReturnType<typeof schema.node>) => { const out: string[] = []; for (let at = 0; ;) { const s = sentenceFrom(d, at); if (!s) return out; assert.equal(s.at.length, s.text.length); assert.ok(s.to > at); out.push(s.text); at = s.to; } };

test('sentences follow each other, without crossed out words, and signs alone are not said', () => {
  const d = schema.node('doc', null, [p('One is here. Dr. Ama is ', gone('not '), 'two.'), p('* * *'), p(), p('Three', schema.node('dot'), ' and on')]); assert.deepEqual(all(d), ['One is here.', 'Dr. Ama is two.', 'Three  and on']);
  const two = sentenceFrom(d, 14)!; assert.equal(d.textBetween(two.from, two.to), 'Dr. Ama is not two.'); assert.equal(sentenceBefore(d, two.from)!.text, 'One is here.'); assert.equal(sentenceBefore(d, 1), null); assert.equal(sentenceFrom(d, 3)!.text, 'One is here.');
});
test('a sentence without end is said in parts that lose nothing, and only chosen letters are said', () => {
  const long = `${'We went to the market and bought maize, yams and cloth for the people of the village, '.repeat(9)}and home`, parts = all(schema.node('doc', null, [p(long)])); assert.ok(parts.length > 2 && parts.every((x) => x.length <= 260)); assert.equal(parts.join(' '), long); assert.equal(all(schema.node('doc', null, [p('a'.repeat(600))])).join(''), 'a'.repeat(600));
  const s = sentenceFrom(schema.node('doc', null, [p('One is here.')]), 0)!; assert.equal(within(s, 5, 7)!.text, 'is'); assert.equal(within(s, 0, 99), s); assert.equal(within(s, 40, 50), null);
});
test('a voice that sends the words away is never taken unasked', () => {
  const v = (id: string, lang: string, here: boolean, usual = false) => ({ id, name: id, lang, here, own: { default: usual } }) as Voice; assert.equal(voiceFor('en', [v('far', 'en-GB', false, true), v('luc', 'fr-FR', true)]), null); assert.equal(voiceFor('en', [v('far', 'en-US', false), v('a', 'en-ZA', true), v('b', 'en-NG', true, true)])!.id, 'b'); assert.equal(voiceFor('other', [v('a', 'en-ZA', true)]), null);
});
test('the lines of a PDF become sentences, without page numbers, and each letter keeps its place', async () => {
  const line = (str: string, y: number, size = 12, x = 60): Item => ({ str, transform: [size, 0, 0, size, x, y], width: str.length * size * 0.5 }), space: Item = { str: ' ', transform: [12, 0, 0, 12, 200, 700], width: 3 }, empty: Item = { str: '', transform: [12, 0, 0, 12, 0, 0], width: 0, hasEOL: true };
  const items = [line('About the lease', 760, 22), empty, line('The tenant pays the rent on time, and the land-', 700), line('lord keeps the roof whole. A second', 685), space, line('sentence begins here and goes on to its', 670), line('end.', 655), line('Short line', 640), line('Another one that is a good deal longer than it', 625), line('• First', 600), line('• Second', 585), line('12', 30)], all = pageWords(items, 842), flat = items.map((i) => i.str).join('');
  assert.deepEqual(all.map((s) => s.text), ['About the lease', 'The tenant pays the rent on time, and the landlord keeps the roof whole.', 'A second sentence begins here and goes on to its end.', 'Short line', 'Another one that is a good deal longer than it', '• First', '• Second']);
  for (const s of all) { assert.equal(s.text.length, s.at.length); for (const [i, at] of s.at.entries()) if (s.text[i] !== ' ') assert.equal(flat[at], s.text[i]); }
  assert.deepEqual(pageWords([line('Year', 600), line('12', 585)], 842).map((s) => s.text), ['Year 12']);
  // From page to page, over one without words, and back.
  const pages = [all, [], pageWords([line('Page two.', 700)], 842)], r = wordsReader(() => 3, async (n) => pages[n]!), seen: string[] = []; for (let at = 0; ;) { const s = await r.from(at); if (!s) break; seen.push(s.text); assert.ok(s.to > at); at = s.to; } assert.equal(seen.length, 8); const two = (await r.from(1.5e6))!; assert.equal(two.text, 'Page two.'); assert.equal((await r.before(two.from))!.text, '• Second'); assert.equal((await r.before(0))!.text, 'About the lease');
});
