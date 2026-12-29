import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bits, blocks, flat, meant, onlyPictures } from '../src/teams/words.ts';

const show = (s: string, names: string[] = []): string => { const say = (all: ReturnType<typeof bits>): string => all.map((b) => ('in' in b ? `<${b.is}>${say(b.in)}</${b.is}>` : b.is === 'text' ? b.text : `[${b.is} ${b.text}]`)).join(''); return say(bits(s, names)); };
test('signs in a message become its look, and ordinary text stays as it is', () => {
  assert.equal(show('*Good* _morning_ ~not~ `x*y*`'), '<b>Good</b> <i>morning</i> <s>not</s> [code x*y*]'); assert.equal(show('*bold and _both_*'), '<b>bold and <i>both</i></b>');
  for (const s of ['2*3*4', 'snake_case_name', '5 * 3 = 15 * 1', '**', '* a', 'a*', '~', '`', 'x ` y', '*open']) assert.equal(show(s), s);
  assert.ok(show('*_~'.repeat(1300) + 'a' + '~_*'.repeat(1300)).length > 7000); assert.equal(show('See https://baobab.example/a_b_c?x=(1). Ok'), 'See [link https://baobab.example/a_b_c?x=(1)]. Ok'); assert.equal(show('(https://a.example/x)'), '([link https://a.example/x])'); assert.equal(show('javascript:alert(1) https://'), 'javascript:alert(1) https://');
  assert.equal(show('Hi @Ama Mensah and @Ama, @Amara mail@Ama', ['Ama', 'Ama Mensah']), 'Hi [name @Ama Mensah] and [name @Ama], @Amara mail@Ama');
});
test('lines, lists, quotes and code', () => {
  assert.deepEqual(blocks('Plan:\n1. seeds\n2) water\n- rice\n> he said\n> so\n```\n*a*\n b\n```\nend').map((b) => [b.is, b.is === 'code' ? b.text : b.in.length]), [['line', 1], ['list', 2], ['list', 1], ['quote', 2], ['code', '*a*\n b'], ['line', 1]]);
  assert.equal(flat('*Good*\n- one\n- two\n`x`'), 'Good one two x'); assert.equal(blocks('```never closed')[0]!.is, 'line');
});
test('picture signs alone are large, and names say who is meant', () => {
  for (const s of ['👍', '👍🏾 🇱🇷', '👩🏿‍🌾']) assert.ok(onlyPictures(s), s); for (const s of ['1', 'ok 👍', '👍👍👍👍', '']) assert.ok(!onlyPictures(s), s);
  const people = [{ id: '1', name: 'Ama' }, { id: '2', name: 'Kofi' }]; assert.deepEqual(meant('*@Ama* and `@Kofi`, @everyone', people), { mentions: ['1'], everyone: true });
});
