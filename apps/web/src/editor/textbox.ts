/** A box in the text: across the page, or at its side with the text running past it. */
import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import { Fragment, type Node as PmNode, type ResolvedPos } from '@tiptap/pm/model';
import { Selection, TextSelection } from '@tiptap/pm/state';
import { BOX_LOOKS, cleanBox, type BoxAttrs } from '@baobab/docs';

declare module '@tiptap/core' { interface Commands<ReturnType> { textBox: { insertTextBox: () => ReturnType; changeTextBox: (part: Partial<BoxAttrs>) => ReturnType; freeTextBox: () => ReturnType; removeTextBox: () => ReturnType } } }
/** The box the caret is in. */
export function boxAt($p: ResolvedPos): { node: PmNode; pos: number; depth: number } | null { for (let d = $p.depth; d > 0; d--) if ($p.node(d).type.name === 'textBox') return { node: $p.node(d), pos: $p.before(d), depth: d }; return null; }
export const textBoxOf = (e: Editor): BoxAttrs | null => { const b = boxAt(e.state.selection.$from); return b && cleanBox(b.node.attrs); };

export const TextBox = Node.create({
  name: 'textBox', group: 'block', content: '(paragraph | heading | bulletList | orderedList | blockquote | codeBlock | table | horizontalRule)+', isolating: true, defining: true,
  addAttributes: () => ({
    side: { default: 'full', parseHTML: (e) => cleanBox({ side: e.getAttribute('data-side') }).side, renderHTML: (a) => ({ 'data-side': a.side }) },
    width: { default: 40, parseHTML: (e) => cleanBox({ width: Number(e.getAttribute('data-width')) }).width, renderHTML: (a) => ({ 'data-width': a.width }) },
    fill: { default: BOX_LOOKS[0]!.fill, parseHTML: (e) => cleanBox({ fill: e.getAttribute('data-fill') || null }).fill, renderHTML: (a) => ({ 'data-fill': a.fill ?? '' }) },
    line: { default: BOX_LOOKS[0]!.line, parseHTML: (e) => cleanBox({ line: e.getAttribute('data-line') || null }).line, renderHTML: (a) => ({ 'data-line': a.line ?? '' }) },
  }),
  parseHTML: () => [{ tag: 'div[data-text-box]' }],
  renderHTML({ node, HTMLAttributes }) { const a = cleanBox(node.attrs); return ['div', mergeAttributes(HTMLAttributes, { 'data-text-box': '', class: 'text-box', style: `${a.side === 'full' ? '' : `width: ${a.width}%; `}background-color: ${a.fill ?? 'transparent'}; border-color: ${a.line ?? 'transparent'}` }), 0]; },
  addCommands() {
    return {
      // What is chosen goes into the box. Without a choice the box is empty, and there is a line after it to go on writing.
      insertTextBox: () => ({ state, tr, dispatch }) => {
        const { $from, $to, empty } = state.selection, type = this.type; if (boxAt($from)) return false; const para = state.schema.nodes.paragraph!;
        const range = $from.blockRange($to), inner = range && !empty ? Array.from({ length: range.endIndex - range.startIndex }, (_, i) => range.parent.child(range.startIndex + i)) : [];
        if (range && inner.length && type.validContent(Fragment.from(inner)) && range.parent.canReplaceWith(range.startIndex, range.endIndex, type)) { if (dispatch) { const last = range.endIndex === range.parent.childCount; tr.replaceWith(range.start, range.end, [type.create(null, inner), ...(last ? [para.create()] : [])]); tr.setSelection(TextSelection.near(tr.doc.resolve(range.start + 2))).scrollIntoView(); } return true; }
        const depth = $from.depth, bare = $from.parent.isTextblock && !$from.parent.content.size, at = depth ? (bare ? $from.before() : $from.after()) : $from.pos, end = bare ? $from.after() : at, $at = state.doc.resolve(at); if (!$at.parent.canReplaceWith($at.index(), state.doc.resolve(end).index(), type)) return false;
        if (dispatch) { const more = state.doc.resolve(end).nodeAfter?.isTextblock; tr.replaceWith(at, end, [type.create(null, para.create()), ...(more ? [] : [para.create()])]); tr.setSelection(TextSelection.near(tr.doc.resolve(at + 2))).scrollIntoView(); } return true;
      },
      changeTextBox: (part) => ({ state, tr, dispatch }) => { const b = boxAt(state.selection.$from); if (!b) return false; if (dispatch) for (const [k, v] of Object.entries(cleanBox({ ...b.node.attrs, ...part }))) if (b.node.attrs[k] !== v) tr.setNodeAttribute(b.pos, k, v); return true; },
      freeTextBox: () => ({ state, tr, dispatch }) => { const b = boxAt(state.selection.$from); if (!b) return false; if (dispatch) { const at = state.selection.from; tr.replaceWith(b.pos, b.pos + b.node.nodeSize, b.node.content); tr.setSelection(Selection.near(tr.doc.resolve(Math.max(0, at - 1)))); } return true; },
      removeTextBox: () => ({ state, tr, dispatch }) => { const b = boxAt(state.selection.$from); if (!b) return false; if (dispatch) { const $b = state.doc.resolve(b.pos); if ($b.parent.childCount === 1) tr.replaceWith(b.pos, b.pos + b.node.nodeSize, state.schema.nodes.paragraph!.create()); else tr.delete(b.pos, b.pos + b.node.nodeSize); tr.setSelection(Selection.near(tr.doc.resolve(Math.min(b.pos, tr.doc.content.size)))).scrollIntoView(); } return true; },
    };
  },
  addKeyboardShortcuts() {
    return {
      // Enter on an empty line at the end goes on after the box, as it does in lists.
      Enter: () => this.editor.commands.command(({ state, tr, dispatch }) => {
        const { $from, empty } = state.selection, b = boxAt($from); if (!b || !empty || $from.depth !== b.depth + 1 || $from.parent.type.name !== 'paragraph' || $from.parent.content.size || b.node.childCount < 2 || $from.index(b.depth) !== b.node.childCount - 1) return false;
        if (dispatch) { const after = b.pos + b.node.nodeSize; if (!state.doc.resolve(after).nodeAfter?.isTextblock) tr.insert(after, state.schema.nodes.paragraph!.create()); tr.delete($from.before(), $from.after()); tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(after, 1) + (state.doc.resolve(after).nodeAfter?.isTextblock ? 1 : -1)))).scrollIntoView(); } return true;
      }),
      // An empty box goes away with Backspace.
      Backspace: () => { const { $from, empty } = this.editor.state.selection, b = boxAt($from); return !!b && empty && b.node.childCount === 1 && $from.parent.isTextblock && !$from.parent.content.size && this.editor.commands.removeTextBox(); },
    };
  },
});
