/** Numbered captions in the text, and references to them and to headings. */
import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { cleanLabel, isPlaceId, newPlaceId, placesIn, refersTo, showsOf, type Node as DocNode, type Place, type Shows } from '@baobab/docs';
import { t } from '../i18n.ts';
import { drawn } from './fields.ts';
import { numberStyle } from './numbers.ts';
import { pageAt, pagesOf, numberOf } from './pages.ts';

declare module '@tiptap/core' { interface Commands<ReturnType> { captions: { insertCaption: (label: string, words: string, above: boolean) => ReturnType; insertReference: (at: Spot, shows: Shows) => ReturnType } } }
/** A caption or heading as it stands in this editor. */
export interface Spot extends Place { /** Where its number stands, or where the heading begins. */ pos: number }
const cache = new WeakMap<PmNode, { style: string; spots: Spot[] }>();
export function spotsOf(editor: Editor): Spot[] {
  const doc = editor.state.doc, style = numberStyle(editor), known = cache.get(doc); if (known?.style === style) return known.spots;
  const at: number[] = []; doc.descendants((n, pos) => { if (n.type.name === 'heading') { if (placesIn(n.toJSON() as DocNode).length) at.push(pos); } else if (n.type.name === 'paragraph') { let done = false; n.forEach((c, off) => { if (!done && c.type.name === 'counter' && !c.marks.some((m) => m.type.name === 'deletion')) { done = true; at.push(pos + 1 + off); } }); } return !n.isTextblock; });
  const spots = placesIn(doc.toJSON() as DocNode, style).map((p, i) => ({ ...p, pos: at[i] ?? 0 })); cache.set(doc, { style, spots }); return spots;
}
/** Leads to a place in the text. */
export function goTo(editor: Editor, pos: number) { const $p = editor.state.doc.resolve(pos), start = $p.parent.isTextblock ? $p.before() : pos; editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(start + 1))).setMeta('addToHistory', false)); editor.view.focus(); (editor.view.nodeDOM(start) as HTMLElement | null)?.scrollIntoView?.({ block: 'center' }); }

export const Counter = Node.create({
  name: 'counter', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({ label: { default: 'Figure', parseHTML: (e) => cleanLabel(e.getAttribute('data-counter')), renderHTML: (a) => ({ 'data-counter': a.label }) }, id: { default: '', parseHTML: (e) => { const id = e.getAttribute('data-id'); return isPlaceId(id) ? id : newPlaceId(); }, renderHTML: (a) => ({ 'data-id': a.id }) } }),
  parseHTML: () => [{ tag: 'span[data-counter]' }], renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'counter' }), cleanLabel(node.attrs.label)], renderText: ({ node }) => cleanLabel(node.attrs.label),
  addNodeView() { return ({ node, editor, getPos }) => { const dom = document.createElement('span'), label = cleanLabel(node.attrs.label); dom.className = 'counter'; dom.title = t('This number counts by itself'); const text = () => { const pos = getPos(), s = spotsOf(editor).find((x) => x.kind === 'caption' && x.pos === pos); return s ? `${label} ${s.number}` : label; }; return drawn(editor, dom, text, () => { dom.textContent = text(); }); }; },
});

export const CrossRef = Node.create({
  name: 'crossRef', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => ({ target: { default: '', parseHTML: (e) => { const id = e.getAttribute('data-ref'); return isPlaceId(id) ? id : ''; }, renderHTML: (a) => ({ 'data-ref': a.target }) }, shows: { default: 'label', parseHTML: (e) => showsOf(e.getAttribute('data-shows')), renderHTML: (a) => ({ 'data-shows': a.shows }) } }),
  parseHTML: () => [{ tag: 'span[data-ref]' }], renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { class: 'cross-ref' })],
  addNodeView() {
    return ({ node, editor }) => {
      const dom = document.createElement('span'), target = String(node.attrs.target), find = () => (target ? spotsOf(editor).find((s) => s.id === target) : undefined); dom.className = 'cross-ref'; let was = false;
      dom.addEventListener('pointerdown', () => { was = dom.classList.contains('ProseMirror-selectednode'); }); dom.addEventListener('click', (e) => { const s = find(); if (s && (was || e.detail === 2 || e.ctrlKey || e.metaKey || !editor.isEditable)) { e.preventDefault(); goTo(editor, s.pos); } });
      const text = () => { const s = find(); return s ? refersTo(s, showsOf(node.attrs.shows), pageNumber(editor, s.pos)) : t('(not found)'); };
      return drawn(editor, dom, text, () => { dom.textContent = text(); dom.classList.toggle('lost', !find()); dom.title = find() ? t('Double-click to go there') : t('What this refers to is gone. Delete it, or put a new reference here.'); });
    };
  },
  addKeyboardShortcuts() { return { Enter: () => { const { selection } = this.editor.state, n = this.editor.state.doc.nodeAt(selection.from); if (n?.type.name !== 'crossRef' || selection.to !== selection.from + 1 || selection.empty) return false; const s = spotsOf(this.editor).find((x) => x.id === n.attrs.target); if (!s) return false; goTo(this.editor, s.pos); return true; } }; },
  addCommands() {
    return {
      // The caption stands below the paragraph or table the caret is in, or above it. An empty line is used itself.
      insertCaption: (label, words, above) => ({ state, tr, dispatch }) => {
        const { $from } = state.selection, { paragraph, counter } = state.schema.nodes; if (!paragraph || !counter) return false; let depth = 0; for (let d = $from.depth; d > 0; d--) { if ($from.node(d).type.name === 'table') { depth = d; break; } if (!depth && $from.node(d).isTextblock) depth = d; }
        const made = paragraph.create(null, [counter.create({ label: cleanLabel(label), id: newPlaceId() }), ...(words.trim() ? [state.schema.text(`: ${words.trim()}`)] : [])]), holds = depth ? $from.node(depth) : null, bare = !!holds?.isTextblock && holds.type === paragraph && !holds.content.size, from = !depth ? $from.pos : above || bare ? $from.before(depth) : $from.after(depth), to = bare ? $from.after(depth) : from, $at = state.doc.resolve(from);
        if (!$at.parent.canReplaceWith($at.index(), state.doc.resolve(to).index(), paragraph)) return false; if (dispatch) { tr.replaceWith(from, to, made); tr.setSelection(TextSelection.create(tr.doc, from + made.nodeSize - 1)).scrollIntoView(); } return true;
      },
      insertReference: (at, shows) => ({ state, tr, dispatch, editor }) => {
        const target = state.doc.nodeAt(at.pos), type = state.schema.nodes.crossRef; if (!target || !type) return false; const key = at.kind === 'heading' ? 'ref' : 'id', twice = spotsOf(editor).find((s) => s.id === at.id)?.pos !== at.pos, id = isPlaceId(at.id) && !twice ? at.id : newPlaceId();
        // A copied caption still has the name of the first one.
        if (dispatch) { if (target.attrs[key] !== id) tr.setNodeMarkup(at.pos, undefined, { ...target.attrs, [key]: id }, target.marks); tr.replaceSelectionWith(type.create({ target: id, shows }), true).scrollIntoView(); } return true;
      },
    };
  },
});
/** The number of the page a place is on, when the text is shown in pages. */
export function pageNumber(editor: Editor, pos: number): number | undefined { const pages = pagesOf(editor); return pages ? numberOf(pages, pageAt(pages, pos)) : undefined; }
