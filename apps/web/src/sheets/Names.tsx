/** Names for places, values and functions of your own, used in formulas instead of addresses. */
import './look.css';
import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { FormulaSyntax, inputIn, inputOut, limitOut, quoteSheet, rangeName, SheetError } from '@baobab/sheets';
import { t } from '../i18n.ts';
import { Button, Field, IconButton } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

/** What a name stands for, in the person's own writing. */
const own = (f: string) => (/^[-\d.%]+$/.test(f) ? limitOut(f) : inputOut(`=${f.replace(/^=/, '')}`, false).slice(f.startsWith('=') ? 0 : 1)), kept = (x: string) => (x.startsWith('=') || inputIn(x) !== x ? inputIn(x) : inputIn(`=${x}`).slice(1));
export const placeName = (desk: Desk) => `${quoteSheet(desk.s!.name)}!${rangeName(desk.q).replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}`;
export function NamesPanel({ desk }: { desk: Desk }) {
  const { book } = desk, list = book.namesOf(), [name, setName] = useState(''), [what, setWhat] = useState<string | null>(null), [old, setOld] = useState<string | null>(null), [wrong, setWrong] = useState(''), place = placeName(desk);
  const reset = () => { setName(''); setWhat(null); setOld(null); setWrong(''); };
  const save = () => { try { book.setName(name, what === null ? place : kept(what), desk.s!, old ?? undefined); reset(); } catch (e) { if (!(e instanceof SheetError || e instanceof FormulaSyntax)) throw e; setWrong(t(e.message)); } };
  return (
    <div className="versions">
      {desk.editable && <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <Field label={t('Name')} value={name} required maxLength={255} error={wrong || undefined} placeholder={t('For example: Prices')} onChange={(e) => setName(e.target.value)} />
        <Field label={t('Stands for')} value={what ?? place} required hint={t('The chosen cells, a value such as {n}, or a formula', { n: inputOut('0.15', true) })} onChange={(e) => setWhat(e.target.value)} />
        <div className="row-buttons"><Button type="submit" look="primary">{old ? t('Save') : t('Add name')}</Button>{old && <Button onClick={reset}>{t('Cancel')}</Button>}</div></form>}
      <ul className="rules">{list.map((n) => <li key={n.name}><span>{n.at ? <button type="button" className="link" onClick={() => { desk.show(n.at!.sheet.id); desk.selectRange(n.at!.q); }}>{n.name}</button> : <b>{n.name}</b>}<small>{own(n.f)}</small></span>{desk.editable && <><IconButton label={t('Change the name {name}', { name: n.name })} onClick={() => { setOld(n.name); setName(n.name); setWhat(own(n.f)); setWrong(''); }}><Pencil /></IconButton><IconButton label={t('Delete the name {name}', { name: n.name })} onClick={() => desk.run(() => book.removeName(n.name))}><Trash2 /></IconButton></>}</li>)}</ul>
      {!list.length && <p className="hint">{t('With a name you can write =SUM(Prices) instead of =SUM(D2:D90).')}</p>}
    </div>
  );
}
