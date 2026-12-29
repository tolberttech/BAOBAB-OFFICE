import type { Editor } from '@tiptap/core';
import { useState } from 'react';
import { labelsIn, type Node, type Shows } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button, Dialog } from '../ui/kit.tsx';
import { spotsOf, type Spot } from './captions.ts';

const LABELS = ['Figure', 'Table', 'Chart', 'Map', 'Example'], OWN = '\u0000';
const LabelPick = ({ all, value, onChange }: { all: string[]; value: string; onChange: (v: string) => void }) => <label className="field">{t('Label')}<select value={value} onChange={(e) => onChange(e.target.value)}>{all.map((l) => <option key={l}>{l}</option>)}<option value={OWN}>{t('Another word…')}</option></select></label>;

export function CaptionDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [all] = useState(() => [...new Set([...LABELS.map((l) => t(l)), ...labelsIn(editor.getJSON() as Node)])]), table = editor.isActive('table'), [label, setLabel] = useState(table ? t('Table') : t('Figure')), [own, setOwn] = useState(''), [words, setWords] = useState(''), [above, setAbove] = useState(table), name = label === OWN ? own : label;
  return <Dialog title={t('Caption')} onClose={onClose}><form className="stack" onSubmit={(e) => { e.preventDefault(); if (name.trim() && editor.commands.insertCaption(name, words, above)) onClose(); }}>
    <label className="field">{t('Caption text')}<input value={words} maxLength={300} placeholder={t('Such as: Wells in the north')} onChange={(e) => setWords(e.target.value)} /></label>
    <LabelPick all={all} value={label} onChange={(l) => { setLabel(l); if (l !== OWN) setAbove(l === t('Table')); }} />{label === OWN && <label className="field">{t('Your own label')}<input value={own} maxLength={40} required onChange={(e) => setOwn(e.target.value)} /></label>}
    <label className="field">{t('Where it stands')}<select value={above ? 'above' : 'below'} onChange={(e) => setAbove(e.target.value === 'above')}><option value="below">{t('Below')}</option><option value="above">{t('Above')}</option></select></label>
    <p className="hint">{t('The number counts by itself, and stays right when captions come, go or move.')}</p><footer><Button type="button" onClick={onClose}>{t('Cancel')}</Button><Button look="primary" type="submit" disabled={!name.trim()}>{t('Insert')}</Button></footer></form></Dialog>;
}

export function ReferDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [all] = useState(() => spotsOf(editor)), [find, setFind] = useState(''), [at, setAt] = useState<Spot | null>(null), [shows, setShows] = useState<Shows>('label'), name = (s: Spot) => (s.kind === 'heading' ? `${s.no ? `${s.no} ` : ''}${s.text}` : `${s.label} ${s.number}${s.text ? `: ${s.text}` : ''}`), look = find.trim().toLocaleLowerCase(), found = all.filter((s) => name(s).toLocaleLowerCase().includes(look));
  const ways: [Shows, string][] = at?.kind === 'heading' ? [['text', t('The words of the heading')], ...(at.no ? [['number', t('The number of the heading')] as [Shows, string]] : []), ['page', t('The number of the page')]] : at ? [['label', `${at.label} ${at.number}`], ['number', t('Only the number')], ...(at.text ? [['text', t('The words of the caption')] as [Shows, string]] : []), ['page', t('The number of the page')]] : [];
  const pick = (s: Spot) => { setAt(s); setShows((was) => (s.kind === 'heading' ? (was === 'page' || (was === 'number' && s.no) ? was : 'text') : was === 'text' && !s.text ? 'label' : at?.kind === 'heading' && was === 'text' ? 'label' : was)); };
  return <Dialog title={t('Refer to a heading or caption')} onClose={onClose}>{!all.length ? <><p>{t('There is nothing to refer to yet. Add a heading or a caption first.')}</p><footer><Button look="primary" onClick={onClose}>{t('Close')}</Button></footer></> : <form className="stack" onSubmit={(e) => { e.preventDefault(); if (at && editor.commands.insertReference(at, shows)) onClose(); }}>
    {all.length > 8 && <label className="field">{t('Find')}<input type="search" value={find} onChange={(e) => setFind(e.target.value)} /></label>}
    <div className="refer-list" role="radiogroup" aria-label={t('What to refer to')}>{found.map((s) => <label key={s.pos} style={{ paddingInlineStart: s.kind === 'heading' ? 10 + (s.level - 1) * 14 : 10 }}><input type="radio" name="at" checked={at?.pos === s.pos} onChange={() => pick(s)} /><span>{name(s)}</span></label>)}{!found.length && <p className="hint">{t('Nothing found.')}</p>}</div>
    {at && <label className="field">{t('What to show')}<select value={shows} onChange={(e) => setShows(e.target.value as Shows)}>{ways.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
    <footer><Button type="button" onClick={onClose}>{t('Cancel')}</Button><Button look="primary" type="submit" disabled={!at}>{t('Insert')}</Button></footer></form>}</Dialog>;
}

export function ListDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [all] = useState(() => labelsIn(editor.getJSON() as Node)), [label, setLabel] = useState(all[0] ?? '');
  return <Dialog title={t('List of figures or tables')} onClose={onClose}>{!all.length ? <><p>{t('There are no captions yet. Add one to a picture or table first.')}</p><footer><Button look="primary" onClick={onClose}>{t('Close')}</Button></footer></> : <form className="stack" onSubmit={(e) => { e.preventDefault(); if (editor.chain().insertContent([{ type: 'tableOfContents', attrs: { of: label } }, { type: 'paragraph' }]).run()) onClose(); }}>
    <label className="field">{t('What to list')}<select value={label} onChange={(e) => setLabel(e.target.value)}>{all.map((l) => <option key={l}>{l}</option>)}</select></label><p className="hint">{t('Every caption with this label is listed with its page, and new ones come in by themselves.')}</p>
    <footer><Button type="button" onClick={onClose}>{t('Cancel')}</Button><Button look="primary" type="submit">{t('Insert')}</Button></footer></form>}</Dialog>;
}
