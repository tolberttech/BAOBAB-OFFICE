import './look.css';
import type { Editor } from '@tiptap/core';
import { ChevronLeft, ChevronRight, FileSpreadsheet, FileStack, FolderArchive, Plus, Split, Table2, Tags, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { fieldsOf, letterFor, merge, peopleOf, picks, valueOf, type RowPick, type DocumentContent, type Person } from '@baobab/docs';
import { officeBytes, pickFile } from '../actions.ts';
import { api, messageOf, request, type FileInfo, type User } from '../api.ts';
import { assetBytes } from '../assets.ts';
import { chartOut, diagramOut, createDocument } from '../documents.ts';
import { t } from '../i18n.ts';
import { go } from '../router.ts';
import { Button, Dialog, download, IconButton, toast } from '../ui/kit.tsx';
import { useDocument } from '../Writer.tsx';
import { Labels } from './Labels.tsx';
import { ConditionRow } from './Condition.tsx';

export interface MergeList { name: string; columns: string[]; people: Person[]; /** Everyone, also those the condition leaves out. */ all: Person[]; only: RowPick | null }
const MOST = 2000, FILES = 300;

/** Mail merge. The list of people stays in this window's memory: it is not stored in the document, because others may be able to open that. */
export function Merge({ editor, file, user, content, list, onList, person, onPerson }: { editor: Editor; file: string; user: User; content: () => DocumentContent; list: MergeList | null; onList: (l: MergeList) => void; person: number | null; onPerson: (n: number | null) => void }) {
  const used = useDocument(editor, fieldsOf), [sheets, setSheets] = useState<FileInfo[] | null>(null), [busy, setBusy] = useState(false), [own, setOwn] = useState(''), [labels, setLabels] = useState(false);
  const people = list?.people ?? [], unknown = list ? used.filter((f) => valueOf(Object.fromEntries(list.columns.map((c) => [c, ''])), f) === undefined) : [];
  useEffect(() => () => onPerson(null), []);
  const take = (name: string, rows: string[][]) => { const l = peopleOf(rows); if (!l.people.length) throw new Error(t('This list has no rows. The first row must hold the names of the columns, with one person in each row below.')); if (l.people.length > MOST) throw new Error(t('This list has more than {n} rows. Divide it into parts.', { n: MOST })); onList({ name, ...l, all: l.people, only: null }); onPerson(null); };
  const only = (c: RowPick | null) => { onList({ ...list!, only: c, people: c ? list!.all.filter((p) => picks(p, c)) : list!.all }); onPerson(null); };
  const work = async (f: () => Promise<void>) => { setBusy(true); try { await f(); } catch (e) { toast(messageOf(e), { error: true }); } finally { setBusy(false); } };
  const fromDevice = async () => { const f = await pickFile('.xlsx,.xlsm,.csv,.tsv'); if (f) await work(async () => { const { bookOf, readCsv } = await import('@baobab/sheets'); if (/\.[ct]sv$/i.test(f.name)) take(f.name, readCsv(await f.text())); else { const inside = await officeBytes(f); if (!inside) return; const { importXlsx } = await import('@baobab/sheets/xlsx'), book = bookOf((await importXlsx(inside, f.name)).workbook); take(f.name, readCsv(book.csv(book.shown[0]!), ',')); } }); };
  const choose = () => work(async () => { setSheets((await api<{ files: FileInfo[] }>('GET', '/files?view=recent')).files.filter((f) => f.kind === 'spreadsheet')); });
  const fromBaobab = (f: FileInfo) => work(async () => { setSheets(null); const { readCsv } = await import('@baobab/sheets'); take(f.title, readCsv(await (await request('GET', `/files/${f.id}/export?format=csv`)).text(), ',')); });
  // The text gets the keyboard at once. Left to the editor it would come a moment later, and lose a quick first letter.
  const insert = (name: string) => { editor.chain().focus().insertContent([{ type: 'field', attrs: { name } }]).run(); editor.view.focus(); };
  const together = () => work(async () => {
    const c = content(), assets = new Map<string, Uint8Array>(), { assetsOf } = await import('@baobab/docs'); for (const a of assetsOf(c.doc, c.meta)) { const b = await assetBytes(file, a); if (b) assets.set(a, b); }
    go(`/d/${await createDocument({ doc: merge(c.doc, people, c.meta), meta: { ...c.meta, tracking: false, title: t('{title} for {n} people', { title: c.meta.title, n: people.length }).slice(0, 200) } }, { assets, owner: user.name })}`);
  });
  const apart = () => work(async () => {
    if (people.length > FILES) throw new Error(t('At most {n} separate files can be made at once.', { n: FILES })); const c = content(), { exportDocx } = await import('@baobab/docs/docx'), { zipSync } = await import('fflate'), out: Record<string, Uint8Array> = {};
    for (const [i, p] of people.entries()) { const name = `${String(i + 1).padStart(3, '0')} ${(p[list!.columns[0]!] ?? '').replace(/[\\/:*?"<>|\p{Cc}]/gu, ' ').trim().slice(0, 80)}`.trim(); out[`${name}.docx`] = await exportDocx({ ...c, doc: letterFor(c.doc, p), comments: [] }, { asset: (h) => assetBytes(file, h), chart: chartOut, diagram: diagramOut, author: user.name }); if (i % 10 === 9) await new Promise((r) => setTimeout(r)); }
    download(new Blob([zipSync(out, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `${c.meta.title}.zip`);
  });
  const now = person === null ? null : people[person];
  return (
    <div className="merge">
      <section><h3>{t('1. The list of people')}</h3>
        {list ? <p><b>{list.name}</b><br />{list.only ? t('{i} of {n} rows', { i: people.length, n: list.all.length }) : t('{n} rows', { n: people.length })}</p> : <p className="hint">{t('A table with a row for each person and the names of the columns on top.')}</p>}
        <div className="row"><Button icon={<FileSpreadsheet />} disabled={busy} onClick={fromDevice}>{t('From this device…')}</Button><Button icon={<Table2 />} disabled={busy} onClick={choose}>{t('From Baobab…')}</Button></div>
        {list && <label className="check"><input type="checkbox" checked={!!list.only} onChange={(e) => only(e.target.checked ? { how: 'all', list: [{ name: list.columns[0]!, test: 'filled', value: '' }] } : null)} />{t('Only some rows')}</label>}{list?.only && ((o) => <>
          {o.list.length > 1 && <label className="field">{t('Take a row when')}<select value={o.how} onChange={(e) => only({ ...o, how: e.target.value as RowPick['how'] })}><option value="all">{t('all of these are true')}</option><option value="any">{t('at least one of these is true')}</option></select></label>}
          {o.list.map((c, i) => <div key={i} className="one-condition" role="group" aria-label={t('Condition {n}', { n: i + 1 })}><ConditionRow columns={list.columns} list={list} now={c} onChange={(x) => only({ ...o, list: o.list.with(i, x) })} />{o.list.length > 1 && <IconButton label={t('Remove condition {n}', { n: i + 1 })} onClick={() => only({ ...o, list: o.list.filter((_, k) => k !== i) })}><X /></IconButton>}</div>)}
          {o.list.length < 6 && <Button icon={<Plus />} onClick={() => only({ ...o, list: [...o.list, { name: list.columns[Math.min(o.list.length, list.columns.length - 1)]!, test: 'filled', value: '' }] })}>{t('Another condition')}</Button>}</>)(list.only)}</section>
      <section><h3>{t('2. Put fields in the text')}</h3>
        {list ? <div className="chips">{list.columns.map((c) => <button type="button" key={c} onMouseDown={(e) => e.preventDefault()} onClick={() => insert(c)}>{c}</button>)}</div>
          : <form className="row" onSubmit={(e) => { e.preventDefault(); if (own.trim()) { insert(own.trim()); setOwn(''); } }}><input aria-label={t('Name of a field')} placeholder={t('First name')} value={own} maxLength={100} onChange={(e) => setOwn(e.target.value)} /><Button type="submit">{t('Add field')}</Button></form>}
        <Button icon={<Split />} disabled={busy} onClick={() => editor.emit('choice', { pos: null })}>{t('If … then … otherwise')}</Button>
        {unknown.length > 0 && <p className="notice">{t('Not in the list, so left empty: {names}', { names: unknown.join(', ') })}</p>}</section>
      {list && <section><h3>{t('3. Look and finish')}</h3>
        <label className="check"><input type="checkbox" checked={!!now} disabled={!people.length} onChange={(e) => onPerson(e.target.checked ? 0 : null)} />{t('Show the text for one person')}</label>
        {now && <div className="row"><IconButton label={t('Previous person')} disabled={!person} onClick={() => onPerson(person! - 1)}><ChevronLeft /></IconButton><span>{t('{n} of {all}', { n: person! + 1, all: people.length })}: <b>{now[list.columns[0]!]}</b></span><IconButton label={t('Next person')} disabled={person === people.length - 1} onClick={() => onPerson(person! + 1)}><ChevronRight /></IconButton></div>}
        <Button look="primary" icon={<FileStack />} disabled={busy || !used.length || !people.length} onClick={together}>{t('Make one document with all')}</Button><Button icon={<FolderArchive />} disabled={busy || !used.length || !people.length} onClick={apart}>{t('Download a Word file for each')}</Button>
        {!used.length && <p className="hint">{t('Put at least one field in the text first.')}</p>}</section>}
      <section><h3>{t('Labels and envelopes')}</h3><p className="hint">{list ? t('One for each person in the list, to the millimetre.') : t('A sheet of labels with the same words, or an envelope. With a list there is one for each person.')}</p><Button icon={<Tags />} onClick={() => setLabels(true)}>{t('Labels and envelopes…')}</Button></section>
      {labels && <Labels list={list} font={content().meta.font} onClose={() => setLabels(false)} />}
      {sheets && <Dialog title={t('Choose a spreadsheet')} onClose={() => setSheets(null)}>{sheets.length ? <ul className="pick">{sheets.map((f) => <li key={f.id}><button type="button" onClick={() => fromBaobab(f)}><Table2 />{f.title}</button></li>)}</ul> : <p>{t('You have no spreadsheets in Baobab yet.')}</p>}<p className="hint">{t('The first sheet is used.')}</p></Dialog>}
    </div>
  );
}
