/** Reading a document or a page of notes aloud. */
import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { spoken, type Reader, type Sentence } from '../aloud/voices.ts';
import { t } from '../i18n.ts';
import { aloudKey } from './aloud.ts';
import { lettersOf } from './proof.ts';

/** All that can be said in a paragraph. Words crossed out are not. */
function inBlock(node: Node, pos: number): Sentence[] { const { text, at } = lettersOf(node); return spoken(text, at.map((x) => pos + 1 + x)); }
/** The sentence at a place, or the next one behind it. */
export function sentenceFrom(doc: Node, pos: number): Sentence | null {
  let found: Sentence | null = null; doc.descendants((n, p) => { if (found) return false; if (p + n.nodeSize <= pos) return false; if (!n.isTextblock) return true; found = inBlock(n, p).find((s) => s.to > pos) ?? null; return false; }); return found;
}
/** The one before a place. */
export function sentenceBefore(doc: Node, pos: number): Sentence | null {
  let found: Sentence | null = null; doc.descendants((n, p) => { if (p >= pos) return false; if (!n.isTextblock) return true; found = inBlock(n, p).filter((s) => s.to <= pos).at(-1) ?? found; return false; }); return found;
}
/** Where the cursor is, or what is chosen. In a text that can only be read the browser alone knows. */
export function chosenIn(editor: Editor): { from: number; to: number } {
  const s = getSelection(), { view } = editor; if (!editor.isEditable && s?.rangeCount && view.dom.contains(s.anchorNode)) { const r = s.getRangeAt(0); try { return { from: view.posAtDOM(r.startContainer, r.startOffset), to: view.posAtDOM(r.endContainer, r.endOffset) }; } catch { /* Not a place in the text. */ } }
  return editor.state.selection;
}
export const editorReader = (editor: Editor): Reader => ({
  none: t('There are no words to read here.'), gone: () => editor.isDestroyed, chosen: () => chosenIn(editor), from: (pos) => sentenceFrom(editor.state.doc, pos), before: (pos) => sentenceBefore(editor.state.doc, pos) ?? sentenceFrom(editor.state.doc, 0),
  sample: () => editor.state.doc.textBetween(0, Math.min(editor.state.doc.content.size, 8000), ' ', ' '), now: () => aloudKey.getState(editor.state)?.now ?? null, mark: (p) => { if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(aloudKey, p).setMeta('addToHistory', false)); },
  show: () => requestAnimationFrame(() => { const el = editor.isDestroyed ? null : editor.view.dom.querySelector('.aloud'), box = el?.getBoundingClientRect(); if (el && box && (box.top < 170 || box.bottom > innerHeight - 90)) el.scrollIntoView({ block: 'center' }); }),
});
