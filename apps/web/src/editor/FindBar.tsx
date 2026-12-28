import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { CaseSensitive, ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n.ts';
import { Button, IconButton } from '../ui/kit.tsx';
import { findKey, type FindState } from './find.ts';

export function FindBar({ editor, editable, onClose }: { editor: Editor; editable: boolean; onClose: () => void }) {
  const s = useEditorState({ editor, selector: ({ editor: e }) => { const f = findKey.getState(e.state)!; return { n: f.found.length, at: f.at, matchCase: f.matchCase, query: f.query }; } }), [replace, setReplace] = useState(''), field = useRef<HTMLInputElement>(null);
  const set = (change: Partial<FindState>) => {
    editor.view.dispatch(editor.state.tr.setMeta(findKey, change));
    requestAnimationFrame(() => editor.view.dom.querySelector('.found.current')?.scrollIntoView({ block: 'center' }));
  };
  useEffect(() => {
    const { from, to } = editor.state.selection, chosen = editor.state.doc.textBetween(from, to, ' ');
    if (chosen && chosen.length < 100) set({ query: chosen, at: 0 });
    return () => { if (!editor.isDestroyed) set({ query: '' }); };
  }, [editor]);
  const swap = (everything: boolean) => {
    // Undo should take back this replacement, not the typing just before it.
    yUndoPluginKey.getState(editor.state)?.undoManager.stopCapturing();
    const f = findKey.getState(editor.state)!, targets = everything ? [...f.found].reverse() : f.found.slice(f.at, f.at + 1), tr = editor.state.tr;
    // From the end backwards, so that earlier positions stay right.
    for (const { from, to } of targets) if (replace) tr.insertText(replace, from, to); else tr.delete(from, to);
    // Carry on after the new text, or it would be found again when it contains the word searched for.
    if (!everything && targets[0]) { const after = targets[0].from + replace.length; editor.view.dispatch(tr); const next = findKey.getState(editor.state)!.found.findIndex((x) => x.from >= after); set({ at: Math.max(0, next) }); } else editor.view.dispatch(tr);
    // With nothing left to replace, the button that was pressed turns off and would take the keyboard focus with it.
    if (!findKey.getState(editor.state)!.found.length) field.current?.focus();
  };
  return (
    <div className="find" role="search" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <input ref={field} autoFocus aria-label={t('Find')} placeholder={t('Find')} value={s.query} onChange={(e) => set({ query: e.target.value, at: 0 })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); set({ at: s.at + (e.shiftKey ? -1 : 1) }); } }} />
      <span className="found-count" role="status">{s.query ? (s.n ? t('{a} of {n}', { a: s.at + 1, n: s.n }) : t('Not found')) : ''}</span>
      <IconButton label={t('Match capitals')} active={s.matchCase} onClick={() => set({ matchCase: !s.matchCase, at: 0 })}><CaseSensitive /></IconButton><IconButton label={t('Previous')} disabled={!s.n} onClick={() => set({ at: s.at - 1 })}><ChevronUp /></IconButton><IconButton label={t('Next')} disabled={!s.n} onClick={() => set({ at: s.at + 1 })}><ChevronDown /></IconButton>
      {editable && <><input aria-label={t('Replace with')} placeholder={t('Replace with')} value={replace} onChange={(e) => setReplace(e.target.value)} /><Button disabled={!s.n} onClick={() => swap(false)}>{t('Replace')}</Button><Button disabled={!s.n} onClick={() => swap(true)}>{t('Replace all')}</Button></>}
      <IconButton label={t('Close')} onClick={onClose}><X /></IconButton>
    </div>
  );
}
