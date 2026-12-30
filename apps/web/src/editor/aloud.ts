/** Where reading aloud stands. It moves along when somebody changes the text meanwhile. */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

interface Place { from: number; to: number; word: { from: number; to: number } | null }
export const aloudKey = new PluginKey<{ now: Place | null; marks: DecorationSet }>('aloud');
export const Aloud = Extension.create({
  name: 'aloud',
  addProseMirrorPlugins: () => [new Plugin<{ now: Place | null; marks: DecorationSet }>({ key: aloudKey, state: { init: () => ({ now: null, marks: DecorationSet.empty }), apply(tr, old) {
    const set = tr.getMeta(aloudKey) as Place | null | undefined; if (set === undefined && (!old.now || !tr.docChanged)) return old;
    let now = set === undefined ? old.now : set; if (now && set === undefined) { const m = (p: { from: number; to: number }) => ({ from: tr.mapping.map(p.from, 1), to: tr.mapping.map(p.to, -1) }), word = now.word && m(now.word), all = m(now); now = { from: all.from, to: Math.max(all.from, all.to), word: word && word.to > word.from ? word : null }; }
    return { now, marks: now && now.to > now.from ? DecorationSet.create(tr.doc, [Decoration.inline(now.from, now.to, { class: 'aloud' }), ...(now.word ? [Decoration.inline(now.word.from, now.word.to, { class: 'aloud-word' })] : [])]) : DecorationSet.empty };
  } }, props: { decorations: (s) => aloudKey.getState(s)?.marks } })],
});
