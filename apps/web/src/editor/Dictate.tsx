import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { languageOf } from '@baobab/docs/proof';
import { useState } from 'react';
import DictateBar, { type Desk } from '../aloud/Dictate.tsx';
import { language } from '../i18n.ts';

/** Writes at the cursor. What was said last can be taken back while it still stands there. */
function deskOf(editor: Editor): Desk {
  let last: { from: number; text: string } | null = null;
  // A picture or another whole thing that is chosen is not written over: the words go behind it.
  const start = () => { const { state } = editor, { selection } = state; if (!(selection instanceof TextSelection)) editor.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(selection.to)))); return editor.state.selection; };
  // The bar stays above the text, so the line being written must not slip under it.
  const seen = () => requestAnimationFrame(() => { if (editor.isDestroyed) return; const { top, bottom } = editor.view.coordsAtPos(editor.state.selection.from), box = editor.view.dom.closest('.scroll'), bar = box?.querySelector('.hears')?.getBoundingClientRect(); if (!box || !bar) return; const low = box.getBoundingClientRect().bottom - 30; if (top < bar.bottom + 8) box.scrollTop -= bar.bottom + 8 - top; else if (bottom > low) box.scrollTop += bottom - low; });
  return {
    lang: () => languageOf(editor.state.doc.textBetween(0, Math.min(editor.state.doc.content.size, 8000), ' ', ' ')) ?? language,
    before: () => { const { $from } = start(); return $from.parent.textBetween(0, $from.parentOffset, ' ', ' '); },
    write: (p) => {
      if (editor.isDestroyed || !editor.isEditable || p === 'next') return;
      if (p === 'scratch') { const x = last; last = null; if (x && editor.state.doc.content.size >= x.from + x.text.length && editor.state.doc.textBetween(x.from, x.from + x.text.length) === x.text) editor.view.dispatch(editor.state.tr.delete(x.from, x.from + x.text.length)); seen(); return; }
      const { from } = start(); if (p === 'paragraph') { editor.commands.splitBlock(); seen(); return; } if (p === 'line') { editor.commands.setHardBreak(); seen(); return; }
      editor.view.dispatch(editor.state.tr.insertText(p.text)); seen(); last = { from, text: p.text };
    },
  };
}
export default function Dictate({ editor, onClose }: { editor: Editor; onClose: () => void }) { const [desk] = useState(() => deskOf(editor)); return <DictateBar desk={desk} onClose={onClose} />; }
