import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface FindState { query: string; matchCase: boolean; at: number; found: { from: number; to: number }[]; marks: DecorationSet }
export const findKey = new PluginKey<FindState>('find');

export function search(doc: Node, query: string, matchCase: boolean): FindState['found'] {
  const found: FindState['found'] = [];
  if (!query) return found;
  // Only change case one character at a time, so positions stay true for letters whose capitals are longer, such as ß.
  const fold = (s: string) => (matchCase ? s : [...s].map((c) => { const l = c.toLowerCase(); return l.length === c.length ? l : c; }).join(''));
  const want = fold(query);
  doc.descendants((block, pos) => {
    if (!block.isTextblock) return;
    // Marks for the index stand between the letters, but nobody looks for them.
    const gaps: number[] = []; block.forEach((n, off) => { if (n.type.name === 'indexMark') gaps.push(off); }); const all = block.textBetween(0, block.content.size, undefined, '\ufffc'), text = fold(gaps.length ? [...all.split('')].filter((_, i) => !gaps.includes(i)).join('') : all), place = (i: number) => { for (const g of gaps) if (g <= i) i++; return pos + 1 + i; };
    for (let i = text.indexOf(want); i >= 0; i = text.indexOf(want, i + want.length)) found.push({ from: place(i), to: place(i + want.length - 1) + 1 });
    return false;
  });
  return found;
}
const paint = (doc: Node, found: FindState['found'], at: number) => DecorationSet.create(doc, found.map((f, i) => Decoration.inline(f.from, f.to, { class: i === at ? 'found current' : 'found' })));
const EMPTY: FindState = { query: '', matchCase: false, at: 0, found: [], marks: DecorationSet.empty };

export const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins: () => [new Plugin<FindState>({
    key: findKey,
    state: {
      init: () => EMPTY,
      apply(tr, old) {
        const next = tr.getMeta(findKey) as Partial<FindState> | undefined;
        if (!next && (!tr.docChanged || !old.query)) return old;
        const query = next?.query ?? old.query, matchCase = next?.matchCase ?? old.matchCase;
        const found = search(tr.doc, query, matchCase), at = found.length ? (((next?.at ?? old.at) % found.length) + found.length) % found.length : 0;
        return { query, matchCase, at, found, marks: paint(tr.doc, found, at) };
      },
    },
    props: { decorations: (state: EditorState) => findKey.getState(state)?.marks },
  })],
});
