/** Words that depend on the list of a mail merge, and choosing the rows of that list. */
import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Editor } from '@tiptap/core';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { choiceOf, fieldsOf, needsValue, TESTS, valueOf, type Choice, type Condition, type Node as DocNode, type Test } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button, Dialog } from '../ui/kit.tsx';
import { TEST_NAMES } from './fields.ts';
import type { MergeList } from './Merge.tsx';

export function ConditionRow({ columns, list, now, onChange, focus }: { columns: string[]; list: MergeList | null; now: Condition; onChange: (c: Condition) => void; focus?: boolean }) {
  const id = useId(), values = [...new Set((list?.all ?? []).map((p) => (valueOf(p, now.name) ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)).slice(0, 200);
  return <div className="condition">
    {columns.length ? <select autoFocus={focus} aria-label={t('Column')} value={now.name} onChange={(e) => onChange({ ...now, name: e.target.value })}>{[...new Set([...columns, ...(now.name ? [now.name] : [])])].map((c) => <option key={c}>{c}</option>)}</select>
      : <input autoFocus={focus} aria-label={t('Column')} placeholder={t('City')} required maxLength={100} value={now.name} onChange={(e) => onChange({ ...now, name: e.target.value })} />}
    <select aria-label={t('How to compare')} value={now.test} onChange={(e) => onChange({ ...now, test: e.target.value as Test })}>{TESTS.map((x) => <option key={x} value={x}>{t(TEST_NAMES[x])}</option>)}</select>
    {needsValue(now.test) && <><input aria-label={t('Value')} placeholder={t('Value')} list={id} maxLength={500} value={now.value} onChange={(e) => onChange({ ...now, value: e.target.value })} /><datalist id={id}>{values.map((v) => <option key={v} value={v} />)}</datalist></>}
  </div>;
}

function ChoiceDialog({ start, fresh, columns, list, onSave, onClose }: { start: Choice; fresh: boolean; columns: string[]; list: MergeList | null; onSave: (c: Choice) => void; onClose: () => void }) {
  const [c, setC] = useState(start), last = useRef<'yes' | 'no'>('yes'), boxes = { yes: useRef<HTMLTextAreaElement>(null), no: useRef<HTMLTextAreaElement>(null) };
  const put = (name: string) => { const b = boxes[last.current].current!, words = `{${name}}`; b.focus(); if (!document.execCommand('insertText', false, words)) { b.setRangeText(words, b.selectionStart, b.selectionEnd, 'end'); setC({ ...c, [last.current]: b.value }); } };
  const box = (k: 'yes' | 'no', label: string) => <label className="field">{label}<textarea ref={boxes[k]} rows={3} maxLength={5000} value={c[k]} onFocus={() => { last.current = k; }} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></label>;
  return <Dialog title={fresh ? t('Words that depend on the list') : t('Change the words that depend on the list')} onClose={onClose}><form className="choice" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (c.name.trim() && (c.yes || c.no)) onSave({ ...c, name: c.name.trim(), value: needsValue(c.test) ? c.value.trim() : '' }); }}>
    <fieldset className="plain"><legend>{t('If')}</legend><ConditionRow focus columns={columns} list={list} now={c} onChange={(x) => setC({ ...c, ...x })} /></fieldset>
    {box('yes', t('Then write'))}{box('no', t('Otherwise write'))}
    {columns.length > 0 && <div className="chips" role="group" aria-label={t('Columns of the list')}>{columns.map((x) => <button type="button" key={x} onMouseDown={(e) => e.preventDefault()} onClick={() => put(x)}>{x}</button>)}</div>}
    <p className="hint">{t('A name in curly brackets, such as {example}, is replaced by what the list says. An empty box writes nothing.', { example: `{${columns[0] ?? t('City')}}` })}</p>
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={!c.name.trim() || !(c.yes || c.no)}>{fresh ? t('Insert') : t('Save')}</Button></footer></form></Dialog>;
}

/** Opens the window when new words are wanted or some in the text are to be changed. */
export function Choices({ editor, list }: { editor: Editor; list: MergeList | null }) {
  const [now, setNow] = useState<{ pos: number | null; start: Choice; columns: string[] } | null>(null), latest = useRef(list); latest.current = list;
  useEffect(() => {
    const f = ({ pos }: { pos: number | null }) => { if (!editor.isEditable) return; const n = pos === null ? null : editor.state.doc.nodeAt(pos), old = n?.type.name === 'field' ? choiceOf(n.attrs) : null, columns = latest.current?.columns ?? fieldsOf(editor.getJSON() as DocNode); setNow({ pos: old ? pos : null, start: old ?? { name: columns[0] ?? '', test: 'is', value: '', yes: '', no: '' }, columns }); };
    editor.on('choice', f); return () => { editor.off('choice', f); };
  }, [editor]);
  if (!now) return null; const close = () => { flushSync(() => setNow(null)); editor.view.focus(); };
  return <ChoiceDialog start={now.start} fresh={now.pos === null} columns={now.columns} list={list} onClose={close} onSave={(c) => {
    const step = () => (yUndoPluginKey.getState(editor.state) as { undoManager?: { stopCapturing(): void } } | undefined)?.undoManager?.stopCapturing(), was = (n: { type: { name: string }; attrs: object } | null) => n?.type.name === 'field' && JSON.stringify(choiceOf(n.attrs)) === JSON.stringify(now.start); step();
    if (now.pos === null) editor.commands.insertContent({ type: 'field', attrs: { ...c } });
    // Someone else may have changed the text in the meantime; then the words are looked up by what they were.
    else { let at = was(editor.state.doc.nodeAt(now.pos)) ? now.pos : -1; if (at < 0) editor.state.doc.descendants((n, pos) => { if (at < 0 && was(n)) at = pos; }); if (at >= 0) { const { tr } = editor.state; for (const k of ['name', 'test', 'value', 'yes', 'no'] as const) tr.setNodeAttribute(at, k, c[k]); editor.view.dispatch(tr); } }
    step(); close();
  }} />;
}
