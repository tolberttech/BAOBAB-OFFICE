import type { Editor } from '@tiptap/core';
import { useMemo, useState } from 'react';
import { cleanMark, suggestWords, type Node } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, toast } from '../ui/kit.tsx';
import { alone, marksLike, placesFor, putMarks, removeMarks } from './wordindex.ts';

/** The chosen words, or the word the caret is in. */
function chosen(editor: Editor): { words: string; end: number } {
  const { from, to, $from, empty } = editor.state.selection; if (!empty) { const text = editor.state.doc.textBetween(from, to, ' ', ''); return { words: text.replace(/\s+/g, ' ').trim().slice(0, 120), end: to - (text.length - text.trimEnd().length) }; }
  if (!$from.parent.isTextblock) return { words: '', end: from }; const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, '\ufffc'), part = /[\p{L}\p{M}\p{N}'’-]/u; let a = $from.parentOffset, b = a; while (a > 0 && part.test(text[a - 1]!)) a--; while (b < text.length && part.test(text[b]!)) b++;
  return { words: text.slice(a, b), end: $from.start() + b };
}

export function IndexDialog({ editor, pos, onClose }: { editor: Editor; /** A mark that is already there. */ pos: number | null; onClose: () => void }) {
  const doc = editor.state.doc, [old] = useState(() => (pos === null ? null : cleanMark(doc.nodeAt(pos)?.attrs))), [here] = useState(() => chosen(editor));
  const [word, setWord] = useState(old ? old.under || old.term : here.words), [below, setBelow] = useState(old?.under ? old.term : ''), [see, setSee] = useState(old?.see ?? ''), [more, setMore] = useState(false);
  const mark = cleanMark(below.trim() ? { term: below, under: word, see } : { term: word, see }), look = old ? '' : here.words, places = useMemo(() => (look && !see.trim() ? placesFor(doc, look, mark) : []), [doc, look, see, mark.term, mark.under]), alike = old && pos !== null ? marksLike(doc, old) : [];
  const said = (n: number) => toast(n === 1 ? t('1 place is marked for the index.') : t('{n} places are marked for the index.', { n }), { action: { label: t('Undo'), run: () => editor.commands.undo() } });
  const put = (all: boolean) => {
    if (!word.trim()) return; if (old && pos !== null) { const { tr, schema } = editor.state; tr.setNodeMarkup(pos, schema.nodes.indexMark, mark); alone(editor, tr); onClose(); return; }
    if (all) { putMarks(editor, places.map((at) => ({ at, mark }))); said(places.length); } else putMarks(editor, [{ at: here.end, mark }]); onClose();
  };
  if (more) return <Suggest editor={editor} onClose={onClose} onBack={() => setMore(false)} onDone={(n) => { said(n); onClose(); }} />;
  return <Dialog title={old ? t('Mark in the index') : t('Mark for the index')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); put(false); }}>
    <Field label={t('As it is written in the index')} value={word} maxLength={120} required onChange={(e) => setWord(e.target.value)} />
    <Field label={t('Listed below another word (optional)')} value={below} maxLength={120} placeholder={t('Such as: Water')} onChange={(e) => setBelow(e.target.value)} />
    <Field label={t('Points to another word instead of a page (optional)')} value={see} maxLength={120} placeholder={t('Such as: Wells')} onChange={(e) => setSee(e.target.value)} />
    {!old && <button type="button" className="index-more" onClick={() => setMore(true)}>{t('Let Baobab suggest words…')}</button>}
    <footer>{old ? <><Button type="button" look="danger" onClick={() => { removeMarks(editor, [pos!]); onClose(); }}>{t('Remove')}</Button>{alike.length > 1 && <Button type="button" onClick={() => { removeMarks(editor, alike); onClose(); }}>{t('Remove all {n}', { n: alike.length })}</Button>}<Button look="primary" type="submit">{t('Save')}</Button></>
      : <><Button type="button" onClick={onClose}>{t('Cancel')}</Button>{places.length > 1 && <Button type="button" disabled={!word.trim()} onClick={() => put(true)}>{t('Mark in all {n} paragraphs', { n: places.length })}</Button>}<Button look="primary" type="submit" disabled={!word.trim()}>{t('Mark here')}</Button></>}</footer></form></Dialog>;
}

/** Names and short forms that come up more than once. */
function Suggest({ editor, onClose, onBack, onDone }: { editor: Editor; onClose: () => void; onBack: () => void; onDone: (n: number) => void }) {
  const [all] = useState(() => suggestWords(editor.getJSON() as Node)), [off, setOff] = useState<string[]>([]), on = all.filter((w) => !off.includes(w.words));
  const put = () => { const list = on.flatMap(({ words }) => { const mark = cleanMark({ term: words }); return placesFor(editor.state.doc, words, mark).map((at) => ({ at, mark })); }); putMarks(editor, list); onDone(list.length); };
  return <Dialog title={t('Words for the index')} onClose={onClose}>{all.length ? <form className="stack" onSubmit={(e) => { e.preventDefault(); put(); }}><p className="hint">{t('These names and short forms come up more than once. Take away the tick from those you do not want.')}</p>
    <div className="refer-list" role="group" aria-label={t('Words for the index')}>{all.map((w) => <label key={w.words}><input type="checkbox" checked={!off.includes(w.words)} onChange={() => setOff(off.includes(w.words) ? off.filter((x) => x !== w.words) : [...off, w.words])} /><span>{w.words}</span><small>{w.count}×</small></label>)}</div>
    <footer><Button type="button" onClick={onBack}>{t('Back')}</Button><Button look="primary" type="submit" disabled={!on.length}>{t('Mark them')}</Button></footer></form>
    : <><p>{t('Baobab found no names that come up more than once. Choose words in the text and mark them yourself.')}</p><footer><Button look="primary" onClick={onBack}>{t('Back')}</Button></footer></>}</Dialog>;
}
