/** Words marked for the index, and the index itself with the pages they are on. */
import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { NodeSelection, type Transaction } from '@tiptap/pm/state';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { cleanMark, indexOf, placesOfWords, type IndexMark as Marked } from '@baobab/docs';
import { t } from '../i18n.ts';
import { goTo, pageNumber } from './captions.ts';
import { drawn } from './fields.ts';

declare module '@tiptap/core' { interface EditorEvents { /** Someone wants to mark words for the index, or to change the mark at `pos`. */ indexMark: { pos: number | null } } }

export function marksIn(doc: PmNode): { pos: number; mark: Marked }[] { const out: { pos: number; mark: Marked }[] = []; doc.descendants((n, pos) => { if (n.type.name === 'indexMark' && !n.marks.some((m) => m.type.name === 'deletion')) { const mark = cleanMark(n.attrs); if (mark.term) out.push({ pos, mark }); } }); return out; }
const same = (a: Marked, b: Marked) => (['term', 'under', 'see'] as const).every((k) => a[k].toLowerCase() === b[k].toLowerCase());
/** The first place of these words in every paragraph that has no such mark yet: behind the words. */
export function placesFor(doc: PmNode, look: string, mark: Marked): number[] {
  const out: number[] = []; doc.descendants((n, pos) => {
    if (!n.isTextblock) return true; if (n.type.name === 'codeBlock') return false; let has = false; n.forEach((c) => { if (c.type.name === 'indexMark' && same(cleanMark(c.attrs), mark)) has = true; }); if (has) return false;
    const at = placesOfWords(n.textBetween(0, n.content.size, undefined, '\ufffc'), look)[0]; if (at !== undefined) out.push(pos + 1 + at + look.trim().length); return false;
  }); return out;
}
/** One step for undo, apart from what was typed just before and after. */
export function alone(editor: Editor, tr: Transaction) { if (!tr.docChanged) return; const step = () => yUndoPluginKey.getState(editor.state)?.undoManager.stopCapturing(); step(); editor.view.dispatch(tr); step(); }
/** Marks at these places, as one step for undo. */
export function putMarks(editor: Editor, list: { at: number; mark: Marked }[]) { const { tr, schema } = editor.state; for (const { at, mark } of [...list].sort((a, b) => b.at - a.at)) tr.insert(at, schema.nodes.indexMark!.create(mark)); alone(editor, tr); }
export function removeMarks(editor: Editor, places: number[]) { const { tr } = editor.state; for (const p of [...places].sort((a, b) => b - a)) tr.delete(p, p + 1); alone(editor, tr); }
export const marksLike = (doc: PmNode, mark: Marked) => marksIn(doc).filter((m) => same(m.mark, mark)).map((m) => m.pos);

const inWords = (m: Marked) => `${m.term}${m.under ? ` › ${m.under}` : ''}${m.see ? `, ${t('see {name}', { name: m.see })}` : ''}`;
export const IndexMark = Node.create({
  name: 'indexMark', group: 'inline', inline: true, atom: true, selectable: true,
  addAttributes: () => Object.fromEntries((['term', 'under', 'see'] as const).map((k) => [k, { default: '', parseHTML: (e: HTMLElement) => cleanMark({ [k]: e.getAttribute(`data-${k}`) })[k], renderHTML: (a: Record<string, unknown>) => (a[k] || k === 'term' ? { [`data-${k}`]: a[k] } : {}) }])),
  parseHTML: () => [{ tag: 'span[data-index-mark]' }], renderHTML: ({ HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes, { 'data-index-mark': '', class: 'index-mark' })], renderText: () => '',
  addKeyboardShortcuts() { const open = () => { const { selection } = this.editor.state; if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'indexMark') return false; this.editor.emit('indexMark', { pos: selection.from }); return true; }; return { 'Alt-Shift-x': () => { if (!open()) this.editor.emit('indexMark', { pos: null }); return true; }, Enter: open, F2: open }; },
  // It takes no room, so that the text stands as it will on paper.
  addNodeView() { return ({ node, editor, getPos }) => { const dom = document.createElement('span'); dom.className = 'index-mark'; const draw = (n: PmNode) => { dom.title = `${t('In the index')}: ${inWords(cleanMark(n.attrs))}`; }; draw(node); dom.addEventListener('click', () => { const pos = getPos(); if (editor.isEditable && typeof pos === 'number') editor.emit('indexMark', { pos }); }); return { dom, ignoreMutation: () => true, update: (n) => { if (n.type !== node.type) return false; draw(n); return true; } }; }; },
});

export const WordIndex = Node.create({
  name: 'wordIndex', group: 'block', atom: true, selectable: true,
  parseHTML: () => [{ tag: 'div[data-word-index]' }], renderHTML: () => ['div', { 'data-word-index': '' }],
  addNodeView() {
    return ({ editor }) => {
      const dom = document.createElement('div'); dom.className = 'contents word-index'; dom.contentEditable = 'false'; const make = (tag: string, text = '', at?: number) => { const e = Object.assign(document.createElement(tag), { textContent: text }); if (at !== undefined) { e.dataset.at = String(at); e.title = t('Go there'); } return e; };
      const groups = () => { const marks = marksIn(editor.state.doc); return indexOf(marks.map((m) => m.mark), (at) => pageNumber(editor, marks[at]!.pos)); };
      dom.addEventListener('click', (e) => { const at = (e.target as Element).closest<HTMLElement>('[data-at]')?.dataset.at, to = at === undefined ? undefined : marksIn(editor.state.doc)[Number(at)]; if (to) goTo(editor, to.pos); });
      return drawn(editor, dom, () => JSON.stringify(groups()), () => {
        const all = groups(); dom.replaceChildren(make('strong', t('Index')), ...(all.length ? all.flatMap((g) => [make('b', g.letter), ...g.lines.map((l) => {
          const p = make('p'); p.toggleAttribute('data-under', l.under); p.append(make('span', l.words, l.pages[0]?.at)); for (const x of l.pages) if (x.page !== null) p.append(', ', make('span', String(x.page), x.at)); for (const s of l.see) p.append(', ', make('i', t('see {name}', { name: s }))); return p;
        })]) : [make('p', t('Words you mark for the index will be listed here.'))]));
      });
    };
  },
});
