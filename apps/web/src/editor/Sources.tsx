import './look.css';
import type { Editor } from '@tiptap/core';
import { BookOpen, List, Pencil, Plus, Quote } from 'lucide-react';
import { useState } from 'react';
import { CITE_STYLES, cited, cleanSource, readBibtex, type CiteStyle, type Source, type SourceKind } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button, Dialog, IconButton, toast } from '../ui/kit.tsx';
import { useDocument } from '../Writer.tsx';

const STYLES: Record<CiteStyle, string> = { apa: 'APA', mla: 'MLA', chicago: 'Chicago', harvard: 'Harvard', ieee: 'IEEE' }, KINDS: [SourceKind, string][] = [['book', 'Book'], ['article', 'Article in a journal'], ['web', 'Web page'], ['report', 'Report or thesis']];
const PARTS: [keyof Source, string, SourceKind[] | null][] = [['title', 'Title', null], ['year', 'Year', null], ['container', 'Journal or website', ['article', 'web']], ['volume', 'Volume', ['article']], ['issue', 'Number', ['article']], ['pages', 'Pages', ['article']], ['publisher', 'Publisher or institution', ['book', 'report']], ['place', 'Place', ['book', 'report']], ['url', 'Web address', null], ['accessed', 'Date you read it', ['web']]];

/** The sources of a document: cite them in the text and list them at the end. */
export function Sources({ editor, editable, style, onStyle }: { editor: Editor; editable: boolean; style: CiteStyle; onStyle: (s: CiteStyle) => void }) {
  const doc = useDocument(editor, (d) => d), { entries } = cited(doc, style), [form, setForm] = useState<Source | 'new' | null>(null), [paste, setPaste] = useState(false), [extra, setExtra] = useState<Source[]>([]), [page, setPage] = useState('');
  const waiting = extra.filter((s) => !entries.some((e) => e.source.id === s.id)), listed = doc.content?.some((n) => n.type === 'bibliography');
  const cite = (source: Source) => { editor.chain().focus().insertContent([{ type: 'citation', attrs: { source, page: page.trim() } }]).run(); setPage(''); };
  const keep = (s: Source) => {
    // Every citation carries its source, so a correction goes to all of them.
    const { tr } = editor.state; editor.state.doc.descendants((n, pos) => { if (n.type.name === 'citation' && n.attrs.source?.id === s.id) tr.setNodeAttribute(pos, 'source', s); }); if (tr.docChanged) editor.view.dispatch(tr); setExtra((all) => [...all.filter((x) => x.id !== s.id), s]); setForm(null);
  };
  const row = (s: Source, runs: { text: string; italic?: boolean }[]) => <li key={s.id}><p>{runs.map((r, i) => (r.italic ? <i key={i}>{r.text}</i> : <span key={i}>{r.text}</span>))}</p>{editable && <span className="row"><Button icon={<Quote />} onClick={() => cite(s)}>{t('Cite')}</Button><IconButton label={t('Change')} onClick={() => setForm(s)}><Pencil /></IconButton></span>}</li>;
  return (
    <div className="sources">
      <label className="field">{t('Style')}<select value={style} disabled={!editable} onChange={(e) => onStyle(e.target.value as CiteStyle)}>{CITE_STYLES.map((s) => <option key={s} value={s}>{STYLES[s]}</option>)}</select></label>
      {editable && <div className="row"><Button icon={<Plus />} onClick={() => setForm('new')}>{t('New source')}</Button><Button icon={<BookOpen />} onClick={() => setPaste(true)}>{t('Paste BibTeX')}</Button></div>}
      {editable && (entries.length > 0 || waiting.length > 0) && <label className="field">{t('Page, for the next citation')}<input value={page} maxLength={40} onChange={(e) => setPage(e.target.value)} /></label>}
      <ul>{entries.map((e) => row(e.source, e.runs))}{waiting.map((s) => row(s, cited({ type: 'doc', content: [{ type: 'citation', attrs: { source: s } }] }, style).entries[0]!.runs))}</ul>
      {waiting.length > 0 && <p className="hint">{t('A source is kept with the document once it is cited in the text.')}</p>}
      {!entries.length && !waiting.length && <p className="hint">{t('Add a book, an article or a web page, then cite it where the caret is.')}</p>}
      {editable && !listed && entries.length > 0 && <Button look="primary" icon={<List />} onClick={() => { editor.chain().focus('end').insertContent([{ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: style === 'mla' ? t('Works cited') : t('References') }] }, { type: 'bibliography' }, { type: 'paragraph' }]).run(); }}>{t('Add the list at the end')}</Button>}
      {form && <SourceForm source={form === 'new' ? null : form} onClose={() => setForm(null)} onKeep={keep} />}
      {paste && <Dialog title={t('Paste BibTeX')} onClose={() => setPaste(false)}><form onSubmit={(e) => { e.preventDefault(); const found = readBibtex(String(new FormData(e.currentTarget).get('text'))); if (!found.length) { toast(t('No sources were found in this text.'), { error: true }); return; } setExtra([...extra, ...found]); setPaste(false); }}><label className="field">{t('In Google Scholar, choose Cite, then BibTeX, and copy the text here.')}<textarea name="text" rows={9} required autoFocus spellCheck={false} /></label><footer><Button onClick={() => setPaste(false)}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Add')}</Button></footer></form></Dialog>}
    </div>
  );
}

function SourceForm({ source, onClose, onKeep }: { source: Source | null; onClose: () => void; onKeep: (s: Source) => void }) {
  const [kind, setKind] = useState<SourceKind>(source?.kind ?? 'book');
  return <Dialog title={source ? t('Change source') : t('New source')} onClose={onClose}><form className="source-form" onSubmit={(e) => { e.preventDefault(); const s = cleanSource({ ...source, ...Object.fromEntries(new FormData(e.currentTarget)), id: source?.id ?? crypto.randomUUID(), kind }); if (s) onKeep(s); }}>
    <label className="field">{t('Kind')}<select value={kind} onChange={(e) => setKind(e.target.value as SourceKind)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select></label>
    <label className="field">{t('Authors')}<input name="authors" defaultValue={source?.authors} placeholder="Mensah, Ama; Boateng, Kofi" maxLength={500} autoFocus aria-describedby="authors-hint" /><small id="authors-hint">{t('Family name, comma, first name. A semicolon between two people. Write an organisation as it is.')}</small></label>
    {PARTS.filter(([, , only]) => !only || only.includes(kind)).map(([k, l]) => <label key={k} className="field">{t(l)}<input name={k} defaultValue={source?.[k]} maxLength={500} required={k === 'title'} /></label>)}
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Save')}</Button></footer></form></Dialog>;
}
