/** The window for a form field's settings, and the bar above a text of which only the fields are open. */
import './look.css';
import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { ClipboardPen } from 'lucide-react';
import { cleanEntry, ENTRY_KINDS, type Entry, type EntryKind } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button, Dialog, toast } from '../ui/kit.tsx';
import { emptyFields, fieldsIn, KINDS, nextField } from './entries.ts';
import { useDocument } from '../Writer.tsx';

const ABOUT: Record<EntryKind, string> = { text: 'Words or numbers', check: 'Yes or no', choice: 'One from a list', date: 'A day, from a calendar' };

function FieldDialog({ entry, fresh, onSave, onClose }: { entry: Entry; fresh: boolean; onSave: (e: Entry) => void; onClose: () => void }) {
  const [kind, setKind] = useState(entry.kind), [label, setLabel] = useState(entry.label), [options, setOptions] = useState(entry.options.join('\n')), made = cleanEntry({ kind, label, options: options.split('\n'), value: kind === entry.kind ? entry.value : '' });
  return (
    <Dialog title={fresh ? t('New form field') : t('Form field')} onClose={onClose}>
      <form className="field-form" onSubmit={(e) => { e.preventDefault(); onSave(made); }}>
        <fieldset className="field-kinds"><legend>{t('What will be filled in')}</legend>{ENTRY_KINDS.map((k) => <label key={k}><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} /><b>{t(KINDS[k])}</b><small>{t(ABOUT[k])}</small></label>)}</fieldset>
        <label className="field">{t('Name of the field')}<input value={label} maxLength={200} autoFocus placeholder={t('For example: Date of birth')} onChange={(e) => setLabel(e.target.value)} /></label>
        <p className="hint">{t('It is shown in the empty field unless it stands beside it, and read aloud by screen readers.')}</p>
        {kind === 'choice' && <label className="field">{t('Choices, one on each line')}<textarea rows={5} value={options} onChange={(e) => setOptions(e.target.value)} /></label>}
        <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={kind === 'choice' && !made.options.length}>{fresh ? t('Insert') : t('Save')}</Button></footer>
      </form>
    </Dialog>
  );
}

export function FormFields({ editor }: { editor: Editor }) {
  const [now, setNow] = useState<{ pos: number | null; entry: Entry } | null>(null);
  useEffect(() => { const f = ({ pos }: { pos: number | null }) => setNow({ pos, entry: cleanEntry(pos === null ? {} : editor.state.doc.nodeAt(pos)?.attrs) }); editor.on('entry', f); return () => { editor.off('entry', f); }; }, [editor]);
  if (!now) return null;
  return <FieldDialog entry={now.entry} fresh={now.pos === null} onClose={() => setNow(null)} onSave={(entry) => {
    setNow(null);
    if (now.pos === null) { editor.chain().focus().insertContent([{ type: 'entry', attrs: { ...entry } }, { type: 'text', text: ' ' }]).run(); return; }
    // The place is looked up again: someone else may have written before it.
    const same = (p: number) => { const n = editor.state.doc.nodeAt(p); return n?.type.name === 'entry' && JSON.stringify(cleanEntry(n.attrs)) === JSON.stringify(now.entry); }, at = same(now.pos) ? now.pos : fieldsIn(editor.state.doc).find((f) => same(f.pos))?.pos;
    if (at === undefined) { toast(t('Someone changed this field in the meantime.')); return; } editor.view.dispatch(editor.state.tr.setNodeMarkup(at, undefined, { ...entry }, editor.state.doc.nodeAt(at)!.marks));
  }} />;
}

export function FormBar({ editor, onUnlock }: { editor: Editor; onUnlock: () => void }) {
  const [done, all] = useDocument(editor, () => { const list = fieldsIn(editor.state.doc).filter((f) => f.entry.kind !== 'check'); return [list.filter((f) => f.entry.value).length, list.length] as const; });
  return (
    <div className="form-bar" role="region" aria-label={t('Form')}><ClipboardPen aria-hidden /><p>{t('Fill in the fields of this form.')} <span role="status">{all > 0 && t('{n} of {all} are filled in.', { n: done, all })}</span></p>
      <Button onClick={() => { const at = document.activeElement; if (!nextField(editor, at && editor.view.dom.contains(at) ? at : null, true)) toast(t('All fields are filled in.')); }}>{t('Next empty field')}</Button><Button onClick={() => emptyFields(editor)}>{t('Clear answers')}</Button><Button onClick={onUnlock}>{t('Change the form')}</Button>
    </div>
  );
}
