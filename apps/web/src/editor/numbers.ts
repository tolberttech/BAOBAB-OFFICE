/** Headings that count themselves, and the signs of lists. */
import { Extension, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { bulletOf, closeOf, headingCounter, type HeadingNumbers } from '@baobab/docs';

declare module '@tiptap/core' { interface Commands<ReturnType> { numbers: { /** Changes the list the caret is in, or makes one of this kind. */ setList: (type: 'bulletList' | 'orderedList', attrs: Record<string, unknown>) => ReturnType } } }
const key = new PluginKey<{ style: HeadingNumbers; shown: DecorationSet }>('headingNumbers');
const draw = (doc: PmNode, style: HeadingNumbers): DecorationSet => { if (style === 'none') return DecorationSet.empty; const count = headingCounter(style), out: Decoration[] = []; doc.descendants((n, pos) => { if (n.type.name === 'heading') { const no = count(Number(n.attrs.level) || 1, n.attrs.plain); if (no) out.push(Decoration.node(pos, pos + n.nodeSize, { 'data-no': no })); } return !n.isTextblock; }); return DecorationSet.create(doc, out); };
export const numberStyle = (editor: Editor): HeadingNumbers => key.getState(editor.state)?.style ?? 'none';
export function showNumbers(editor: Editor, style: HeadingNumbers) { if (numberStyle(editor) === style) return; editor.view.dispatch(editor.state.tr.setMeta(key, style).setMeta('addToHistory', false)); editor.emit('fields', {}); }

/** The innermost list around the caret. */
export function listAt({ selection: { $from, $to } }: EditorState): { pos: number; node: PmNode } | null { for (let d = $from.sharedDepth($to.pos); d > 0; d--) if (/List$/.test($from.node(d).type.name)) return { pos: $from.before(d), node: $from.node(d) }; return null; }
/** The number with which a list goes on where the one before it in the same place ended, or null when there is none. */
export function goesOnAt(state: EditorState): number | null {
  const at = listAt(state); if (at?.node.type.name !== 'orderedList') return null; const $at = state.doc.resolve(at.pos); for (let i = $at.index() - 1; i >= 0; i--) { const n = $at.parent.child(i); if (n.type.name === 'orderedList') return (Number(n.attrs.start) || 1) + n.childCount; } return null;
}
export const Numbers = Extension.create({
  name: 'numbers',
  addGlobalAttributes: () => [
    { types: ['heading'], attributes: { /** Counts not. */ plain: { default: null, keepOnSplit: false, parseHTML: (e: HTMLElement) => e.hasAttribute('data-plain') || null, renderHTML: (a: Record<string, unknown>) => (a.plain ? { 'data-plain': '' } : {}) } } },
    { types: ['bulletList'], attributes: { sign: { default: null, parseHTML: (e: HTMLElement) => bulletOf(e.getAttribute('data-sign')), renderHTML: (a: Record<string, unknown>) => (bulletOf(a.sign) ? { 'data-sign': a.sign } : {}) } } },
    { types: ['orderedList'], attributes: { close: { default: null, parseHTML: (e: HTMLElement) => closeOf(e.getAttribute('data-close')), renderHTML: (a: Record<string, unknown>) => (closeOf(a.close) ? { 'data-close': a.close } : {}) }, chain: { default: null, parseHTML: (e: HTMLElement) => e.hasAttribute('data-chain') || null, renderHTML: (a: Record<string, unknown>) => (a.chain ? { 'data-chain': '' } : {}) } } },
  ],
  addCommands: () => ({
    setList: (type, attrs) => ({ state, chain }) => {
      const at = listAt(state); if (at?.node.type.name === type) return chain().command(({ tr }) => { for (const [k, v] of Object.entries(attrs)) tr.setNodeAttribute(at.pos, k, v); return true; }).run();
      return (type === 'bulletList' ? chain().toggleBulletList() : chain().toggleOrderedList()).command(({ tr, state: now }) => { const made = listAt({ selection: tr.selection, doc: tr.doc } as EditorState) ?? listAt(now); if (made?.node.type.name === type) for (const [k, v] of Object.entries(attrs)) tr.setNodeAttribute(made.pos, k, v); return true; }).run();
    },
  }),
  addProseMirrorPlugins: () => [new Plugin({ key, state: { init: (): { style: HeadingNumbers; shown: DecorationSet } => ({ style: 'none', shown: DecorationSet.empty }), apply(tr, old) { const style = (tr.getMeta(key) as HeadingNumbers | undefined) ?? old.style; return style !== old.style || tr.docChanged ? { style, shown: draw(tr.doc, style) } : old; } }, props: { decorations: (s) => key.getState(s)?.shown } })],
});
