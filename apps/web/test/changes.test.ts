import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSchema } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { chainCommands, deleteSelection, joinBackward, splitBlock } from '@tiptap/pm/commands';
import { addColumnAfter, addRowAfter, deleteColumn, deleteRow, deleteTable } from '@tiptap/pm/tables';
import { shapeOf } from '@baobab/docs';
import { changesOf, settle, suggest } from '../src/editor/changes.ts';
import { documentExtensions } from '../src/editor/extensions.ts';

const schema = getSchema(documentExtensions()), ama = { id: 'a', name: 'Ama' }, kofi = { id: 'k', name: 'Kofi' };
const p = (...parts: string[]) => ({ type: 'paragraph', ...(parts.length ? { content: parts.map((text) => ({ type: 'text', text })) } : {}) });
const open = (...content: object[]) => EditorState.create({ schema, doc: schema.nodeFromJSON({ type: 'doc', content }) });
/** Writes [new] and {gone} around the words, so a whole state fits on one line. */
const show = (doc: Node) => { const out: string[] = []; doc.descendants((n) => { if (n.isTextblock) out.push(''); if (n.isText) { let s = n.text!; for (const m of n.marks) { if (m.type.name === 'insertion') s = `[${s}]`; if (m.type.name === 'deletion') s = `{${s}}`; } out[out.length - 1] += s; } }); return out.join('|').replaceAll('][', '').replaceAll('}{', ''); };
const act = (s: EditorState, make: (tr: Transaction) => Transaction, me = ama, now?: Date) => { const tr = make(s.tr); return s.apply(suggest(s, tr, me, now) ?? tr); };
const at = (s: EditorState, from: number, to = from) => s.apply(s.tr.setSelection(TextSelection.create(s.doc, from, to)));
const end = (s: EditorState, accept: boolean) => show(settle(s.tr, changesOf(s.doc), accept).doc);

test('typing and deleting become suggestions, and the caret goes where Word puts it', () => {
  let s = at(open(p('Hello world')), 7); // Hello |world
  for (const [i, c] of [...'big '].entries()) s = act(s, (tr) => tr.insertText(c), ama, new Date(Date.UTC(2026, 0, 1, 8, i)));
  assert.equal(show(s.doc), 'Hello [big ]world'); assert.equal(changesOf(s.doc).length, 1, 'one change, also when minutes pass between letters');
  s = act(s, (tr) => tr.delete(s.selection.from - 1, s.selection.from)); assert.equal(show(s.doc), 'Hello [big]world', 'own new words really go');
  const back = at(open(p('abc')), 4); let b = act(back, (tr) => tr.delete(3, 4)); assert.equal(b.selection.from, 3); b = act(b, (tr) => tr.delete(2, 3)); assert.equal(show(b.doc), 'a{bc}'); assert.equal(b.selection.from, 2); assert.equal(changesOf(b.doc).length, 1);
  const forward = act(at(open(p('abc')), 1), (tr) => tr.delete(1, 2)); assert.equal(show(forward.doc), '{a}bc'); assert.equal(forward.selection.from, 2);
  const over = act(at(open(p('one two three')), 5, 8), (tr) => tr.insertText('2')); assert.equal(show(over.doc), 'one {two}[2] three'); assert.equal(over.selection.from, 9);
  const typed = act(over, (tr) => tr.insertText('nd')); assert.equal(show(typed.doc), 'one {two}[2nd] three');
});

test('accepting and rejecting give the new and the old text back', () => {
  const start = open(p('First one'), p('Second'), p('Third one')), old = show(start.doc);
  // From the middle of the first paragraph to the middle of the last, replaced by a word.
  let s = act(at(start, 7, 24), (tr) => tr.insertText('X')); assert.equal(show(s.doc), 'First {one}|{Second}|{Thir}[X]d one');
  assert.equal(end(s, false), old); assert.equal(end(s, true), 'First Xd one', 'the paragraphs become one');
  s = at(start, 10); s = act(s, (tr) => { let out = tr; splitBlock(s, (x) => { out = x; }); return out; }); s = act(s, (tr) => tr.insertText('New line')); assert.equal(show(s.doc), 'First one|[New line]|Second|Third one'); assert.equal(end(s, false), old); assert.equal(end(s, true), 'First one|New line|Second|Third one');
  const pasted = act(at(start, 12), (tr) => tr.replaceSelection(schema.nodeFromJSON({ type: 'doc', content: [p('alpha'), p('beta')] }).slice(1, 12))); assert.equal(end(pasted, true).split('|').length, 4); assert.match(show(pasted.doc), /\[alpha\].*\[beta\]/); assert.equal(end(pasted, false).replaceAll('|', ''), old.replaceAll('|', ''));
});

test('a new look is a change too: the first look is kept until someone decides', () => {
  const mark = (s: EditorState, from: number, to: number, type: string, on = true, attrs?: object, me = ama) => act(s, (tr) => (on ? tr.addMark(from, to, schema.marks[type]!.create(attrs)) : tr.removeMark(from, to, schema.marks[type]!)), me);
  const looks = (doc: Node) => { const out: string[] = []; doc.descendants((n) => { if (n.isText) out.push(`${n.text}:${n.marks.filter((m) => m.type.name !== 'restyled').map((m) => m.type.name + (m.attrs.color ?? '')).join('+')}`); }); return out; }, said = (s: EditorState) => changesOf(s.doc).map((c) => [c.text, ...(c.look ?? []).map((l) => `${l.off ? '-' : ''}${l.name}`)]);
  const start = open({ type: 'paragraph', content: [{ type: 'text', text: 'one ' }, { type: 'text', text: 'two', marks: [{ type: 'bold' }] }, { type: 'text', text: ' three' }] });
  let s = mark(start, 1, 14, 'italic'); assert.deepEqual(said(s), [['one two three', 'Italic']], 'one change over words with different looks'); s = mark(s, 5, 8, 'bold', false); assert.deepEqual(said(s), [['one ', 'Italic'], ['two', '-Bold', 'Italic'], [' three', 'Italic']]);
  assert.deepEqual(looks(settle(s.tr, changesOf(s.doc), false).doc), ['one :', 'two:bold', ' three:']); assert.deepEqual(looks(settle(s.tr, changesOf(s.doc), true).doc), ['one two three:italic']); assert.deepEqual(changesOf(settle(s.tr, changesOf(s.doc), true).doc), []);
  s = mark(s, 5, 8, 'bold'); s = mark(s, 1, 14, 'italic', false, undefined, kofi); assert.deepEqual(changesOf(s.doc), [], 'back to the first look'); assert.ok(s.doc.eq(start.doc));
  // Red, then blue: one change, and rejecting gives black again. New words of one's own simply get their look.
  s = mark(mark(start, 1, 4, 'textStyle', true, { color: '#ff0000' }), 1, 4, 'textStyle', true, { color: '#0000ff' }, kofi); assert.deepEqual(changesOf(s.doc).map((c) => [c.author, c.look]), [['Kofi', [{ name: 'Text colour', off: false }]]]); assert.deepEqual(looks(settle(s.tr, changesOf(s.doc), false).doc), ['one :', 'two:bold', ' three:']);
  s = act(at(start, 5), (tr) => tr.insertText('and ')); assert.deepEqual(changesOf(mark(s, 5, 8, 'bold').doc).map((c) => c.kind), ['insertion']);
  s = act(at(mark(start, 1, 4, 'bold'), 3), (tr) => tr.insertText('X')); assert.deepEqual(changesOf(s.doc).map((c) => [c.kind, c.text]), [['restyled', 'on'], ['insertion', 'X'], ['restyled', 'e']]);
  // What is kept is not trusted.
  const bad = open({ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'restyled', attrs: { author: 'A', before: '[{"type":"link","attrs":{"href":"javascript:1"}},{"type":"textStyle","attrs":{"color":"red;background:url(x)"}},{"type":"bold"}]' } }] }] }); assert.deepEqual(looks(settle(bad.tr, changesOf(bad.doc), false).doc), ['x:bold']);
});

test('several people: each change keeps its author, and one can be settled alone', () => {
  let s = act(at(open(p('Pay 100 now')), 5, 8), (tr) => tr.insertText('200')); s = act(at(s, 1), (tr) => tr.insertText('Please ')), s = act(at(s, 1), (tr) => tr.insertText('Do '), kofi);
  assert.deepEqual(changesOf(s.doc).map((c) => [c.author, c.kind, c.text]), [['Kofi', 'insertion', 'Do '], ['Ama', 'insertion', 'Please '], ['Ama', 'deletion', '100'], ['Ama', 'insertion', '200']]);
  const mine = settle(s.tr, changesOf(s.doc).filter((c) => c.author === 'Ama'), true).doc; assert.equal(show(mine), '[Do ]Please Pay 200 now');
  // Kofi crosses out what Ama added: both are kept until someone decides.
  const x = act(at(s, 4, 11), (tr) => tr.deleteSelection(), kofi); assert.equal(changesOf(x.doc).filter((c) => c.text === 'Please ').length, 2); assert.match(end(x, true), /^Do Pay 200/); assert.match(end(x, false), /^Pay 100 now/);
});

test('replacing in many places, lists, tables, pictures and code', () => {
  const many = act(open(p('a cat, a cat, a cat')), (tr) => { for (const i of [3, 10, 17]) tr.replaceWith(i, i + 3, schema.text('dog')); return tr; }); assert.equal(show(many.doc), 'a {cat}[dog], a {cat}[dog], a {cat}[dog]');
  const uneven = act(open(p('a cat, a cat')), (tr) => tr.insertText('elephant', 3, 6).insertText('elephant', 15, 18)); assert.equal(show(uneven.doc), 'a {cat}[elephant], a {cat}[elephant]');
  const list = open({ type: 'bulletList', content: ['one', 'two', 'three'].map((w) => ({ type: 'listItem', content: [p(w)] })) }), all = show(list.doc); let two = 0; list.doc.descendants((n, pos) => { if (n.text === 'two') two = pos; });
  const cut = act(at(list, two, two + 3), (tr) => tr.deleteSelection()); assert.equal(end(cut, false), all); assert.equal(end(cut, true), 'one||three', 'only the words were deleted');
  const wholeItem = act(list, (tr) => tr.delete(6, 13)); assert.equal(end(wholeItem, false), all); assert.equal(end(wholeItem, true), 'one|three');
  const cell = (w: string) => ({ type: 'tableCell', content: [p(w)] }), table = open({ type: 'table', content: [['a', 'b'], ['c', 'd']].map((r) => ({ type: 'tableRow', content: r.map(cell) })) }, p('end'));
  const range = (from: string, to: string) => { let a = 0, b = 0; table.doc.descendants((n, pos) => { if (n.text === from) a = pos; if (n.text === to) b = pos + 1; }); return [a, b] as const; };
  const row = act(table, (tr) => { const [a] = range('c', 'c'), [d] = range('d', 'd'); return tr.delete(a, a + 1).delete(d - 1, d); }); assert.equal(show(row.doc), 'a|b|{c}|{d}|end'); assert.equal(end(row, true), 'a|b|end'); assert.equal(end(row, false), 'a|b|c|d|end');
  const whole = act(table, (tr) => tr.delete(0, table.doc.firstChild!.nodeSize)); assert.equal(show(whole.doc), '{a}|{b}|{c}|{d}|end'); assert.equal(end(whole, true), 'end');
  const image = open({ type: 'paragraph', content: [{ type: 'text', text: 'x' }, { type: 'image', attrs: { asset: 'f'.repeat(64) } }] }), noImage = act(image, (tr) => tr.delete(2, 3)); assert.equal(changesOf(noImage.doc)[0]!.kind, 'deletion'); assert.equal(noImage.doc.firstChild!.childCount, 2);
  const code = act(at(open({ type: 'codeBlock', content: [{ type: 'text', text: 'let' }] }), 4), (tr) => tr.insertText('s')); assert.equal(show(code.doc), 'lets', 'code has no marks, so it simply changes');
});

const h = (level: number, text: string) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] });
/** The paragraphs with their form: P or H1, alignment, distances. */
const forms = (doc: Node) => { const out: string[] = []; doc.descendants((n) => { if (n.isTextblock) { const s = shapeOf(n.type.name, n.attrs); out.push(`${n.type.name === 'heading' ? `H${s.attrs.level}` : 'P'}${s.attrs.textAlign ? ` ${s.attrs.textAlign}` : ''}${s.attrs.indent ? ` +${s.attrs.indent}` : ''}:${n.textContent}`); } }); return out.join('|'); };
const done = (s: EditorState, accept: boolean) => { const { doc } = settle(s.tr, changesOf(s.doc), accept); doc.check(); assert.deepEqual(changesOf(doc), []); return forms(doc); };
const split = (s: EditorState, me = ama) => act(s, () => { let out = s.tr; splitBlock(s, (x) => { out = x; }); return out; }, me);
const back = (s: EditorState, me = ama) => act(s, () => { let out = s.tr; chainCommands(deleteSelection, joinBackward)(s, (x) => { out = x; }); return out; }, me);
const said = (s: EditorState) => changesOf(s.doc).map((c) => [c.kind, c.text.trim(), ...(c.look ?? []).map((l) => l.name)]);

test('the form of a paragraph is a change too', () => {
  const start = open(p('Title'), p('One'), h(2, 'Two')), old = forms(start.doc); let s = act(start, (tr) => tr.setBlockType(1, 1, schema.nodes.heading!, { level: 1 }));
  assert.deepEqual(said(s), [['restyled', 'Title', 'Heading 1']]); s = act(s, (tr) => tr.setNodeMarkup(0, undefined, { ...s.doc.firstChild!.attrs, textAlign: 'center' }), kofi); assert.deepEqual(changesOf(s.doc).map((c) => [c.author, c.look!.map((l) => l.name)]), [['Kofi', ['Heading 1', 'Centre']]]);
  assert.equal(done(s, true), 'H1 center:Title|P:One|H2:Two'); assert.equal(done(s, false), old);
  // Back to the first form: nothing is left to decide.
  s = act(s, (tr) => tr.setBlockType(1, 1, schema.nodes.paragraph!)); assert.deepEqual(changesOf(s.doc), []); assert.ok(s.doc.eq(start.doc));
  s = act(start, (tr) => tr.setNodeAttribute(0, 'indent', 36).setNodeAttribute(7, 'indent', 36)); assert.deepEqual(said(s), [['restyled', 'Title One', 'Indent']], 'the same change of several paragraphs is one'); assert.equal(done(s, false), old); assert.equal(done(s, true), 'P +36:Title|P +36:One|H2:Two');
  // What is kept is not trusted.
  const bad = open({ type: 'paragraph', attrs: { reshaped: '{"author":"A","before":{"type":"image","attrs":{"level":99,"indent":"1;x","textAlign":"url(x)","src":"x"}}}' }, content: [{ type: 'text', text: 'x' }] }); assert.equal(done(bad, false), 'P:x'); assert.deepEqual(changesOf(open({ type: 'paragraph', attrs: { reshaped: '{', parted: '7', joins: 'x' } }).doc), []);
});

test('new and joined paragraphs wait too', () => {
  const start = open(h(1, 'Title'), p('First one'), p('Second')), old = forms(start.doc);
  let s = split(at(start, 13)); assert.deepEqual(said(s), [['insertion', '¶']]); assert.equal(done(s, true), 'H1:Title|P:First|P: one|P:Second'); assert.equal(done(s, false), old);
  s = act(split(at(start, 17)), (tr) => tr.insertText('New')); s = act(split(s), (tr) => tr.insertText('Newer')); assert.deepEqual(said(s), [['insertion', '¶New¶Newer']], 'one change'); assert.equal(done(s, false), old); assert.equal(done(s, true), 'H1:Title|P:First one|P:New|P:Newer|P:Second');
  // An own new paragraph really goes again, and gets its form at once.
  s = split(at(start, 17)); s = act(s, (tr) => tr.setBlockType(s.selection.from, s.selection.from, schema.nodes.heading!, { level: 3 })); assert.deepEqual(said(s), [['insertion', '¶']]); s = back(split(at(start, 17))); assert.ok(s.doc.eq(start.doc), forms(s.doc));
  // Backspace at the start of a paragraph.
  s = back(at(start, 8)); assert.equal(forms(s.doc), old); assert.deepEqual(said(s), [['deletion', '¶']]); assert.equal(s.selection.from, 6, 'the caret goes on before the border'); assert.equal(done(s, true), 'H1:TitleFirst one|P:Second'); assert.equal(done(s, false), old);
  assert.equal(done(back(at(start, 8), kofi), true), 'H1:TitleFirst one|P:Second'); const both = back(at(split(at(start, 13)), 15), kofi); assert.deepEqual(changesOf(both.doc).map((c) => [c.author, c.kind]), [['Kofi', 'deletion'], ['Ama', 'insertion']]);
  // Several paragraphs at once.
  s = act(at(start, 3, 21), (tr) => tr.deleteSelection()); assert.deepEqual(said(s), [['deletion', 'tle¶First one¶Se']]); assert.equal(done(s, true), 'H1:Ticond'); assert.equal(done(s, false), old);
  const gap = open(p('a'), p(), p('b')); s = back(at(gap, 6)); assert.equal(done(s, true), 'P:a|P:b'); assert.equal(done(s, false), 'P:a|P:|P:b');
  const items = open({ type: 'bulletList', content: ['one', 'two'].map((w) => ({ type: 'listItem', content: [p(w)] })) }), li = act(at(items, 5), (tr) => tr.split(5, 2)); assert.equal(done(li, true), 'P:on|P:e|P:two'); assert.equal(done(li, false), 'P:one|P:two');
});

test('whatever is done: rejecting gives the old text, accepting what it would be without tracking', () => {
  let seed = 7; const dice = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let round = 0; round < 1000; round++) {
    const start = open(h(1, 'Title'), p('alpha beta'), p(), p('gamma'), p('delta epsilon')), who = [ama, kofi]; let s = start; const log: string[] = [];
    for (let i = 0; i < 6; i++) {
      const places: number[] = []; s.doc.descendants((n, pos) => { if (n.isTextblock) for (let k = 0; k <= n.content.size; k++) places.push(pos + 1 + k); }); const a = dice(places.length), b = Math.min(places.length - 1, a + dice(9)), me = who[round % 3 ? 0 : dice(2)]!, what = dice(5), before = at(s, places[a]!, places[b]!); log.push(`${['type', 'delete', 'split', 'form', 'back'][what]} ${places[a]}-${places[b]}`);
      s = what === 0 ? act(before, (tr) => tr.insertText('XY'), me) : what === 1 ? act(before, (tr) => tr.deleteSelection(), me) : what === 2 ? split(at(s, places[a]!), me) : what === 3 ? act(before, (tr) => (dice(2) ? tr.setBlockType(places[a]!, places[b]!, schema.nodes.heading!, { level: 1 + dice(2) }) : tr.setBlockType(places[a]!, places[b]!, schema.nodes.paragraph!)), me) : back(at(s, places[a]!), me);
      s.doc.check(); assert.equal(done(s, false), forms(start.doc), `round ${round}: ${log.join(', ')}\n${show(s.doc)}`); const yes = done(s, true); if (!i && what < 3) { const plain = what === 0 ? before.tr.insertText('XY') : what === 1 ? before.tr.deleteSelection() : before.tr; if (what === 2) continue; assert.equal(yes.replace(/(^|\|)[^:]*:/g, '$1'), forms(plain.doc).replace(/(^|\|)[^:]*:/g, '$1'), log[0]); }
    }
  }
});

const cellOf = (text: string, attrs = {}) => ({ type: 'tableCell', attrs, content: [text ? p(text) : p()] }), tableOf = (...rows: string[][]) => ({ type: 'table', content: rows.map((r) => ({ type: 'tableRow', content: r.map((c) => cellOf(c)) })) });
/** Each row with + when it is new and - when it goes. */
const grid = (doc: Node) => { const out: string[] = []; doc.descendants((n) => { if (n.type.name === 'tableRow') { out.push(`${n.attrs.added ? '+' : ''}${n.attrs.gone ? '-' : ''}${n.children.map((c) => c.textContent).join(',')}`); return false; } return true; }); return out; };
const find = (doc: Node, text: string) => { let at = -1; doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text!.includes(text)) at = pos; }); return at; };
const run = (s: EditorState, command: (s: EditorState, d: (tr: Transaction) => void) => boolean, me = ama) => { let out = s; assert.ok(command(s, (tr) => { out = s.apply(suggest(s, tr, me) ?? tr); })); return out; };

test('table rows that are new or go wait too, each as one change', () => {
  const start = open(p('Before'), tableOf(['Item', 'Price'], ['Rice', '40'], ['', ''], ['Oil', '90']), p('After'));
  // Two rows go: they stay, crossed out, and are one change.
  let s = at(start, find(start.doc, 'Rice')); s = run(s, deleteRow); assert.deepEqual(grid(s.doc), ['Item,Price', '-Rice,40', ',', 'Oil,90']); assert.deepEqual(changesOf(s.doc).map((c) => [c.kind, c.text, c.parts.length]), [['deletion', 'Rice · 40¶', 1]]);
  s = run(at(s, find(s.doc, 'Oil') - 6), deleteRow); assert.deepEqual(grid(s.doc), ['Item,Price', '-Rice,40', '-,', 'Oil,90']); assert.deepEqual(changesOf(s.doc).map((c) => c.parts.length), [2]);
  const settled = (x: EditorState, accept: boolean, which = changesOf(x.doc)) => settle(x.tr, which, accept).doc; assert.deepEqual(grid(settled(s, true)), ['Item,Price', 'Oil,90']); assert.ok(settled(s, false).eq(start.doc)); assert.deepEqual(changesOf(settled(s, true)), []);
  // A new row with words in it is one change. Kofi's words in it are his own.
  let n = run(at(start, find(start.doc, 'Rice')), addRowAfter); assert.deepEqual(grid(n.doc), ['Item,Price', 'Rice,40', '+,', ',', 'Oil,90']); const spot = find(n.doc, '40') + 2 + 5; n = act(at(n, spot), (tr) => tr.insertText('Salt')); assert.deepEqual(changesOf(n.doc).map((c) => [c.kind, c.text]), [['insertion', 'Salt¶']]);
  assert.ok(settled(n, false).eq(start.doc)); const kept = settled(n, true); assert.deepEqual(grid(kept), ['Item,Price', 'Rice,40', 'Salt,', ',', 'Oil,90']); assert.deepEqual(changesOf(kept), []); assert.ok(!show(kept).includes('['));
  const two = act(at(n, find(n.doc, 'Salt') + 4), (tr) => tr.insertText('y'), kofi); assert.deepEqual(changesOf(two.doc).map((c) => [c.author, c.text]), [['Ama', 'Salty¶'], ['Kofi', 'y']]); assert.deepEqual(grid(settled(two, true, changesOf(two.doc).slice(0, 1)))[2], 'Salty,'); assert.equal(changesOf(settled(two, true, changesOf(two.doc).slice(0, 1))).length, 1); assert.ok(settled(two, false).eq(start.doc));
  // One's own new row really goes; someone else's is crossed out, and either answer leaves nothing waiting.
  assert.ok(run(n, deleteRow).doc.eq(start.doc)); const both = run(n, deleteRow, kofi); assert.equal(grid(both.doc)[2], '+-Salt,'); assert.equal(changesOf(both.doc).length, 2); for (const yes of [true, false]) assert.ok(settled(both, yes).eq(start.doc));
});

test('a whole table that goes or comes, text around it, and cells over several rows', () => {
  const start = open(p('Before'), tableOf(['a', 'b'], ['c', 'd']), p('After')); let s = run(at(start, find(start.doc, 'c')), deleteTable); assert.deepEqual(grid(s.doc), ['-a,b', '-c,d']); assert.equal(changesOf(s.doc).length, 1);
  assert.equal(show(settle(s.tr, changesOf(s.doc), true).doc), 'Before|After'); assert.ok(settle(s.tr, changesOf(s.doc), false).doc.eq(start.doc));
  // Over text and a table with an empty row at once.
  const mixed = open(p('Before'), tableOf(['a', 'b'], ['', '']), p('After')); s = act(at(mixed, 4, mixed.doc.content.size - 3), (tr) => tr.deleteSelection()); assert.deepEqual(grid(s.doc), ['-a,b', '-,']); assert.ok(settle(s.tr, changesOf(s.doc), false).doc.eq(mixed.doc)); assert.deepEqual(grid(settle(s.tr, changesOf(s.doc), true).doc), []);
  s = act(at(open(p('x')), 1), (tr) => tr.insert(0, schema.nodeFromJSON(tableOf(['new', '']))) ); assert.deepEqual(grid(s.doc), ['+new,']); assert.equal(end(s, false), 'x'); assert.equal(end(s, true), 'new||x');
  const tall = open({ type: 'table', content: [{ type: 'tableRow', content: [cellOf('tall', { rowspan: 2 }), cellOf('1')] }, { type: 'tableRow', content: [cellOf('2')] }, { type: 'tableRow', content: [cellOf('3'), cellOf('4')] }] }, p('end'));
  s = run(at(tall, find(tall.doc, '1')), deleteRow); assert.deepEqual(grid(s.doc), ['-tall,1', '2', '3,4']); assert.ok(settle(s.tr, changesOf(s.doc), false).doc.eq(tall.doc)); const less = settle(s.tr, changesOf(s.doc), true).doc; assert.deepEqual(less.firstChild!.childCount, 2); assert.equal(less.firstChild!.firstChild!.childCount, 2); less.check();
  // The only thing in the document: an empty paragraph takes its place.
  const only = open(tableOf(['a'])); s = run(at(only, 4), deleteTable); assert.equal(show(settle(s.tr, changesOf(s.doc), true).doc), '');
  // What is kept is not trusted, and copied rows never bring a note along.
  const bad = open({ type: 'table', content: [{ type: 'tableRow', attrs: { added: 'nonsense', gone: '{"author":5}' }, content: [cellOf('a')] }] }, p('x')); assert.deepEqual(changesOf(bad.doc).map((c) => [c.kind, c.author]), [['deletion', '5']]);
});

/** Each row, with + before the cells of a new column and - before those of one that goes. */
const cols = (doc: Node) => { const out: string[] = []; doc.descendants((n) => { if (n.type.name === 'tableRow') { out.push(n.children.map((c) => `${c.attrs.added ? '+' : ''}${c.attrs.gone ? '-' : ''}${c.textContent}`).join(',')); return false; } return true; }); return out; };
test('table columns that are new or go wait too, each as one change', () => {
  const start = open(p('Before'), tableOf(['Item', 'Price', 'Shop'], ['Rice', '40', ''], ['Oil', '90', 'Makola']), p('After')), settled = (x: EditorState, accept: boolean, which = changesOf(x.doc)) => { const d = settle(x.tr, which, accept).doc; d.check(); return d; }, told = (x: EditorState) => changesOf(x.doc).map((c) => [c.kind, c.text, c.parts.length]);
  let s = run(at(start, find(start.doc, '40')), deleteColumn); assert.deepEqual(cols(s.doc), ['Item,-Price,Shop', 'Rice,-40,', 'Oil,-90,Makola']); assert.deepEqual(told(s), [['deletion', 'Price · 40 · 90', 3]]);
  assert.deepEqual(cols(settled(s, true)), ['Item,Shop', 'Rice,', 'Oil,Makola']); assert.ok(settled(s, false).eq(start.doc)); assert.deepEqual(changesOf(settled(s, true)), []);
  // Two at once are two changes; with all three the table goes.
  s = run(at(s, find(s.doc, 'Shop')), deleteColumn); assert.equal(changesOf(s.doc).length, 2); assert.deepEqual(cols(settled(s, true, changesOf(s.doc).slice(1))), ['Item,-Price', 'Rice,-40', 'Oil,-90']); s = run(at(s, find(s.doc, 'Item')), deleteColumn); assert.equal(show(settled(s, true)), 'Before|After'); assert.ok(settled(s, false).eq(start.doc));
  // A new column with words in it is one change; what Kofi writes in it is his.
  let n = run(at(start, find(start.doc, '40')), addColumnAfter); assert.deepEqual(cols(n.doc), ['Item,Price,+,Shop', 'Rice,40,+,', 'Oil,90,+,Makola']); assert.deepEqual(told(n), [['insertion', '', 3]]); n = act(at(n, find(n.doc, '40') + 2 + 4 - 0), (tr) => tr.insertText('kg')); assert.deepEqual(told(n), [['insertion', 'kg', 3]]);
  assert.ok(settled(n, false).eq(start.doc)); const kept = settled(n, true); assert.deepEqual(cols(kept), ['Item,Price,,Shop', 'Rice,40,kg,', 'Oil,90,,Makola']); assert.ok(!show(kept).includes('[')); assert.deepEqual(changesOf(kept), []);
  const two = act(at(n, find(n.doc, 'kg') + 2), (tr) => tr.insertText('s'), kofi); assert.deepEqual(changesOf(two.doc).map((c) => [c.author, c.text]), [['Ama', 'kgs'], ['Kofi', 's']]); assert.ok(settled(two, false).eq(start.doc));
  // One's own new column really goes; someone else's is crossed out.
  assert.ok(run(n, deleteColumn).doc.eq(start.doc)); const both = run(n, deleteColumn, kofi); assert.deepEqual(cols(both.doc)[1], 'Rice,40,+-kg,'); assert.equal(changesOf(both.doc).length, 2); for (const yes of [true, false]) assert.ok(settled(both, yes).eq(start.doc));
});
test('columns together with rows and joined cells', () => {
  const start = open(tableOf(['a', 'b'], ['c', 'd']), p('x')); let s = run(run(at(start, find(start.doc, 'd')), addColumnAfter), addRowAfter); s = run(at(s, find(s.doc, 'a')), deleteColumn); assert.deepEqual(changesOf(s.doc).map((c) => [c.kind, c.parts[0]!.edge]), [['deletion', 'column'], ['insertion', 'column'], ['insertion', 'row']]);
  for (const yes of [true, false]) { const d = settle(s.tr, changesOf(s.doc), yes).doc; d.check(); assert.deepEqual(changesOf(d), []); assert.deepEqual(cols(d), yes ? ['b,', 'd,', ','] : ['a,b', 'c,d']); }
  // A cell over two columns gets narrower only once the column has gone.
  const wide = open({ type: 'table', content: [{ type: 'tableRow', content: [cellOf('head', { colspan: 2 }), cellOf('z')] }, { type: 'tableRow', content: [cellOf('1'), cellOf('2'), cellOf('3')] }] }, p('x')); s = run(at(wide, find(wide.doc, '2')), deleteColumn); assert.deepEqual(cols(s.doc), ['head,z', '1,-2,3']); assert.equal(s.doc.firstChild!.firstChild!.firstChild!.attrs.colspan, 2);
  const less = settle(s.tr, changesOf(s.doc), true).doc; less.check(); assert.deepEqual(cols(less), ['head,z', '1,3']); assert.equal(less.firstChild!.firstChild!.firstChild!.attrs.colspan, 1); assert.ok(settle(s.tr, changesOf(s.doc), false).doc.eq(wide.doc));
});
