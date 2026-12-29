/** Marks under words that the check of grammar and style has something to say about. The rules themselves come only when somebody opens that panel. */
import { Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Hint, Kind, Lang } from '@baobab/docs/proof';

export const proofKey = new PluginKey<DecorationSet>('proof');
export const Proofs = Extension.create({
  name: 'proofs',
  addProseMirrorPlugins: () => [new Plugin<DecorationSet>({ key: proofKey, state: { init: () => DecorationSet.empty, apply: (tr, old) => (tr.getMeta(proofKey) as DecorationSet | undefined) ?? (tr.docChanged && old !== DecorationSet.empty ? old.map(tr.mapping, tr.doc) : old) }, props: { decorations(s) { return this.getState(s); } } })],
});

/** A finding at its place in the document. */
export interface Found extends Hint { kind: Kind; /** The words as they stand, and some before and after them. */ text: string; before: string; after: string }
/** The words of a paragraph with the place of each letter. What was deleted while changes are tracked is not read; pictures, formulas and code are one sign. */
export function lettersOf(block: Node): { text: string; at: number[] } {
  let text = ''; const at: number[] = []; block.forEach((n, off) => {
    if (!n.isText) { text += n.type.name === 'hardBreak' ? '\n' : '\ufffc'; at.push(off); return; } if (n.marks.some((m) => m.type.name === 'deletion')) return; const hide = n.marks.some((m) => m.type.name === 'code');
    for (let i = 0; i < n.text!.length; i++) { text += hide ? '\ufffc' : n.text![i]; at.push(off + i); }
  }); return { text, at };
}
export type Engine = typeof import('@baobab/docs/proof');
interface Read { asked: string; lang: Lang; text: string; hints: Hint[] }
/** Paragraphs that did not change are not looked at again. */
const seen = new WeakMap<Node, Read>();
export function readAll(doc: Node, engine: Engine, asked: Lang | 'auto'): { found: Found[]; paragraphs: { text: string; lang: Lang }[]; lang: Lang } {
  const blocks: { node: Node; pos: number }[] = []; doc.descendants((n, pos) => { if (!n.isTextblock) return !n.isAtom; if (!n.type.spec.code) blocks.push({ node: n, pos }); return false; });
  let sample = ''; if (asked === 'auto') for (const b of blocks) { sample += `${b.node.textContent} `; if (sample.length > 6000) break; } const lang = asked === 'auto' ? engine.languageOf(sample) ?? 'other' : asked, found: Found[] = [], paragraphs: { text: string; lang: Lang }[] = [];
  for (const { node, pos } of blocks) {
    let r = seen.get(node); if (r?.asked !== `${asked} ${lang}`) { const { text, at } = lettersOf(node), own = asked === 'auto' ? engine.languageOf(text) ?? lang : asked; r = { asked: `${asked} ${lang}`, lang: own, text, hints: engine.proof(text, own).map((h) => ({ ...h, from: at[h.from]!, to: at[h.to - 1]! + 1 })) }; seen.set(node, r); }
    paragraphs.push(r); for (const h of r.hints) { const s = node.textBetween(0, node.content.size, undefined, '\ufffc'), text = s.slice(h.from, h.to); found.push({ ...h, from: pos + 1 + h.from, to: pos + 1 + h.to, kind: engine.kindOf(h.rule), text, before: s.slice(Math.max(0, h.from - 32), h.from), after: s.slice(h.to, h.to + 32) }); }
  } return { found, paragraphs, lang };
}
export const marksOf = (doc: Node, found: Found[], now: Found | null) => DecorationSet.create(doc, found.map((f) => Decoration.inline(f.from, f.to, { class: `hint-${f.kind}${f === now ? ' current' : ''}` })));
