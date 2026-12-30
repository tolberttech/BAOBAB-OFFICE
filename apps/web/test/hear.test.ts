/** What was said becomes text with its signs. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parts, tongueFor } from '../src/aloud/hear.ts';

const said = (heard: string, before = '', lang = 'en-GB') => parts(heard, before, lang).map((p) => (typeof p === 'string' ? `<${p}>` : p.text)).join('');
test('signs said by name are written, with spaces and capital letters as they belong', () => {
  assert.equal(said('good morning comma everybody full stop we begin'), 'Good morning, everybody. We begin'); assert.equal(said('and then', 'We ate'), ' and then'); assert.equal(said('and then', 'We ate. '), 'And then'); assert.equal(said('comma but', 'We ate'), ', but');
  assert.equal(said('is it true question mark'), 'Is it true?'); assert.equal(said('the price open bracket in cedis close bracket is fair'), 'The price (in cedis) is fair'); assert.equal(said('yams semi colon maize semicolon beans'), 'Yams; maize; beans');
  assert.equal(said('it costs 3.5 cedis at 10:30 on example.com'), 'It costs 3.5 cedis at 10:30 on example.com');
});
test('a common word is a sign only where the speaker stopped, and a part of a word never is', () => {
  assert.equal(said('a long period of rain period'), 'A long period of rain.'); assert.equal(said('the commander came'), 'The commander came'); assert.equal(said('un point important point', '', 'fr-FR'), 'Un point important.');
});
test('new lines, new paragraphs and taking back', () => {
  assert.equal(said('first new line second new paragraph third'), 'First<line>Second<paragraph>Third'); assert.equal(said('scratch that', 'We ate'), '<scratch>'); assert.equal(said('First. New paragraph. Second.'), 'First.<paragraph>Second.');
});
test('in a sheet one can say where to go', () => {
  const cells = (s: string, lang = 'en-GB') => parts(s, '', lang, true).map((p) => (typeof p === 'string' ? `<${p}>` : p.text)).join('');
  assert.equal(cells('maize next cell 25 next row beans'), 'Maize<next>25<line>Beans'); assert.equal(cells('Maize. Next cell. 25. New line.'), 'Maize.<next>25.<line>'); assert.equal(cells('riz cellule suivante 12 ligne suivante', 'fr-FR'), 'Riz<next>12<line>'); assert.equal(said('the next cell is full'), 'The next cell is full');
});
test('a browser that sets signs itself does not make them double', () => { assert.equal(said('Good morning, comma, everybody.'), 'Good morning, everybody.'); assert.equal(said('Is it true? Question mark.'), 'Is it true?'); assert.equal(said('It is. Full stop.'), 'It is.'); });
test('French signs keep their space', () => { assert.equal(said("bonjour virgule ça va point d'interrogation", '', 'fr-FR'), 'Bonjour, ça va\u00a0?'); assert.equal(said('ouvrir les guillemets oui fermer les guillemets', 'Il dit', 'fr-FR'), ' «\u00a0oui\u00a0»'); });
test('other languages are written as they are heard', () => { assert.equal(said('habari ya asubuhi', '', 'sw-KE'), 'Habari ya asubuhi'); assert.equal(said('   '), ''); });
test('the language one speaks: the one kept, the one of the browser, or one that fits the text', () => { assert.equal(tongueFor('en', ['en-NG', 'en'], null), 'en-NG'); assert.equal(tongueFor('fr', ['en-GB'], null), 'fr-FR'); assert.equal(tongueFor('fr', ['en-GB'], 'sw-KE'), 'sw-KE'); assert.equal(tongueFor('xx', [], 'nonsense'), 'en-GB'); });
