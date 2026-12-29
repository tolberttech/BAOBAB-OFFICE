import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { Check, ChevronDown, ChevronUp, FileDiff, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { t, when } from '../i18n.ts';
import { Avatar, Button, IconButton } from '../ui/kit.tsx';
import { colorOf } from './color.ts';
import { changesOf, settle, type Change } from './changes.ts';

export type View = 'all' | 'final' | 'original';
const key = (c: Change) => `${c.from}-${c.kind}`;

/** Suggested changes, one under the other, to accept or reject. */
export function Changes({ editor, editable, tracking, onTracking, view, onView, onCompare }: { editor: Editor; editable: boolean; tracking: boolean; onTracking: (on: boolean) => void; view: View; onView: (v: View) => void; onCompare: () => void }) {
  const { changes, now } = useEditorState({ editor, selector: ({ editor: e }) => { const list = changesOf(e.state.doc), { from } = e.state.selection; return { changes: list, now: list.findIndex((c) => from >= c.from && from <= c.to) }; } }), list = useRef<HTMLUListElement>(null);
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [now]);
  const show = (c: Change | undefined) => { if (!c) return; editor.commands.setTextSelection({ from: c.from, to: c.to }); const at = editor.view.domAtPos(c.from + 1).node; (at instanceof Element ? at : at.parentElement)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  const decide = (which: Change[], accept: boolean) => {
    editor.view.dispatch(settle(editor.state.tr, which, accept));
    if (which.length === 1) { const left = changesOf(editor.state.doc), at = which[0]!.from; show(left.find((c) => c.from >= at - 1) ?? left[0]); }
  };
  const step = (by: number) => { if (!changes.length) return; const { from } = editor.state.selection, at = now >= 0 ? now + by : by > 0 ? changes.findIndex((c) => c.from >= from) : changes.findLastIndex((c) => c.to <= from); show(changes[((at < 0 && now < 0 ? (by > 0 ? 0 : -1) : at) + changes.length) % changes.length]); };
  return (
    <div className="changes">
      {editable && <label className="switch"><input type="checkbox" checked={tracking} onChange={(e) => onTracking(e.target.checked)} /><span><b>{t('Track changes')}</b><small>{tracking ? t('Everyone’s changes are marked until someone accepts them.') : t('Changes are made right away.')}</small></span></label>}
      <label className="field">{t('Show')}<select value={view} onChange={(e) => onView(e.target.value as View)}><option value="all">{t('All changes')}</option><option value="final">{t('As if all were accepted')}</option><option value="original">{t('As it was before')}</option></select></label>
      {changes.length > 0 && <div className="row"><span>{changes.length === 1 ? t('1 change') : t('{n} changes', { n: changes.length })}</span><IconButton label={t('Previous change')} onClick={() => step(-1)}><ChevronUp /></IconButton><IconButton label={t('Next change')} onClick={() => step(1)}><ChevronDown /></IconButton></div>}
      {editable && changes.length > 1 && <div className="row"><Button icon={<Check />} onClick={() => decide(changes, true)}>{t('Accept all')}</Button><Button icon={<X />} onClick={() => decide(changes, false)}>{t('Reject all')}</Button></div>}
      {/* Thousands of changes would make the page slow; the rest follow as these are settled. */}
      <ul ref={list}>{changes.slice(0, 200).map((c, i) => <li key={key(c)} aria-current={i === now || undefined}>
        <button type="button" className="quoted" onClick={() => show(c)}><span className="said"><Avatar name={c.author} color={colorOf(c.authorId ?? c.author)} /><span><b>{c.author}</b> <small>{c.at && when(c.at)}</small></span></span><span className="what">{c.parts[0]!.edge === 'column' ? <>{c.kind === 'insertion' ? t('New table column') : t('Deleted table column')}{c.text && <>: <q>{c.text.slice(0, 160)}</q></>}</> : c.parts[0]!.edge === 'row' ? <>{c.kind === 'insertion' ? (c.parts.length > 1 ? t('{n} new table rows', { n: c.parts.length }) : t('New table row')) : c.parts.length > 1 ? t('{n} deleted table rows', { n: c.parts.length }) : t('Deleted table row')}{/[^¶\s]/.test(c.text) && <>: <q>{c.text.replace(/¶+$/, '').replaceAll('¶', ' ¶ ').slice(0, 160)}</q></>}</> : !/[^¶\s]/.test(c.text) && c.kind !== 'restyled' ? (c.kind === 'insertion' ? t('New paragraph') : t('Joined with the paragraph before')) : <>{c.kind === 'insertion' ? t('Added') : c.kind === 'deletion' ? t('Deleted') : (c.look ?? []).map((l) => (l.off ? t('without {name}', { name: t(l.name) }) : t(l.name))).join(', ') || t('Formatting')}: <q>{c.text.slice(0, 160).replace(/^¶+/, '').replaceAll('¶', ' ¶ ').trim()}{c.text.length > 160 ? '…' : ''}</q></>}</span></button>
        {editable && <span className="decide"><IconButton label={t('Accept')} onClick={() => decide([c], true)}><Check /></IconButton><IconButton label={t('Reject')} onClick={() => decide([c], false)}><X /></IconButton></span>}
      </li>)}</ul>
      {!changes.length && <p className="hint">{t('There are no changes to look at.')}</p>}
      <Button icon={<FileDiff />} onClick={onCompare}>{t('Compare with a Word file…')}</Button>
    </div>
  );
}
