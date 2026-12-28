import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { Check, RotateCcw, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { outline, type Comment, type DocumentContent, type Meta } from '@baobab/docs';
import { api, messageOf, type User } from '../api.ts';
import { assetUrl } from '../assets.ts';
import { t, when } from '../i18n.ts';
import type { DocSession } from '../session.ts';
import { Avatar, Button, Dialog, IconButton, toast } from '../ui/kit.tsx';
import { useDocument } from '../Writer.tsx';
import { documentExtensions } from './extensions.ts';
import { FONTS } from './Toolbar.tsx';

/** The first place in the text that carries a comment. */
function placeOf(editor: Editor, id: string): { from: number; text: string } | null {
  let from = -1, text = '';
  editor.state.doc.descendants((n, pos) => { if (n.marks.some((m) => m.type.name === 'comment' && m.attrs.id === id)) { if (from < 0) from = pos; text += n.text ?? ''; } });
  return from < 0 ? null : { from, text };
}
function removeMark(editor: Editor, id: string) {
  const tr = editor.state.tr;
  editor.state.doc.descendants((n, pos) => { const m = n.marks.find((x) => x.type.name === 'comment' && x.attrs.id === id); if (m) tr.removeMark(pos, pos + n.nodeSize, m); });
  editor.view.dispatch(tr);
}

export function Comments({ session, editor, user, comments, editable, draft, onDraft }: { session: DocSession; editor: Editor; user: User; comments: Comment[]; editable: boolean; draft: string | null; onDraft: (id: string | null) => void }) {
  const [done, setDone] = useState(false), map = session.doc.getMap<Comment>('comments');
  const put = (id: string, text: string, parent?: string) => { map.set(id, { id, author: user.name, authorId: user.id, text: text.trim().slice(0, 5000), at: new Date().toISOString(), ...(parent ? { parent } : {}) }); };
  const remove = (c: Comment) => { session.doc.transact(() => { for (const x of comments) if (x.id === c.id || x.parent === c.id) map.delete(x.id); }); if (!c.parent) removeMark(editor, c.id); };
  const show = (id: string) => { const p = placeOf(editor, id); if (p) { editor.commands.setTextSelection(p.from + 1); (editor.view.domAtPos(p.from + 1).node.parentElement)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  const threads = comments.filter((c) => !c.parent && (done || !c.resolved)), resolved = comments.filter((c) => !c.parent && c.resolved).length;
  return (
    <div className="comments">
      {draft && <form className="comment draft" onSubmit={(e) => { e.preventDefault(); const text = String(new FormData(e.currentTarget).get('text')); if (text.trim()) { put(draft, text); onDraft(null); } }}><blockquote>{placeOf(editor, draft)?.text.slice(0, 120)}</blockquote><textarea name="text" aria-label={t('Your comment')} placeholder={t('Write a comment')} autoFocus rows={3} required maxLength={5000} /><footer><Button onClick={() => { removeMark(editor, draft); onDraft(null); }}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Comment')}</Button></footer></form>}
      {!threads.length && !draft && <p className="hint">{editable ? t('Select some words, then press the comment button.') : t('There are no comments.')}</p>}
      {threads.map((c) => (
        <article key={c.id} className={c.resolved ? 'comment resolved' : 'comment'}>
          <button type="button" className="quoted" onClick={() => show(c.id)}>{placeOf(editor, c.id)?.text.slice(0, 120) || t('The words this was about were deleted.')}</button>
          {[c, ...comments.filter((r) => r.parent === c.id)].map((x) => <div key={x.id} className="said"><Avatar name={x.author} /><div><b>{x.author}</b> <small>{when(x.at)}</small><p>{x.text}</p></div>{editable && (x.authorId === user.id || session.state.role === 'owner') && <IconButton label={t('Delete comment')} onClick={() => remove(x)}><Trash2 /></IconButton>}</div>)}
          {editable && <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, text = String(new FormData(f).get('text')); if (text.trim()) { put(crypto.randomUUID(), text, c.id); f.reset(); } }}><input name="text" aria-label={t('Reply')} placeholder={t('Reply')} maxLength={5000} /><IconButton label={c.resolved ? t('Open again') : t('Mark as done')} onClick={() => map.set(c.id, { ...c, resolved: !c.resolved })}>{c.resolved ? <RotateCcw /> : <Check />}</IconButton></form>}
        </article>
      ))}
      {resolved > 0 && <Button look="quiet" onClick={() => setDone(!done)}>{done ? t('Hide finished comments') : t('Show {n} finished', { n: resolved })}</Button>}
    </div>
  );
}

export function Outline({ editor }: { editor: Editor }) {
  const items = useDocument(editor, outline);
  const show = (n: number) => { const all = [...editor.view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter((h) => h.textContent?.trim()); all[n]?.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  return items.length ? <ul className="outline">{items.map((h, i) => <li key={i}><button type="button" style={{ paddingInlineStart: `${h.level * 12}px` }} onClick={() => show(i)}>{h.text}</button></li>)}</ul> : <p className="hint">{t('Use heading styles and the parts of your document will be listed here.')}</p>;
}

export function PageSetup({ meta, editable, onChange }: { meta: Meta; editable: boolean; onChange: (m: Partial<Meta>) => void }) {
  const margin = (key: 'marginTop' | 'marginRight' | 'marginBottom' | 'marginLeft', label: string) => <label className="field">{label}<input type="number" min={0} max={80} step={0.1} value={meta[key]} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 0 && n <= 80) onChange({ [key]: n }); }} /></label>;
  return (
    <fieldset className="page-setup" disabled={!editable}>
      <label className="field">{t('Paper')}<select value={meta.pageSize} onChange={(e) => onChange({ pageSize: e.target.value as Meta['pageSize'] })}><option value="A4">A4</option><option value="Letter">Letter</option></select></label>
      <label className="field">{t('Direction')}<select value={meta.landscape ? 'l' : 'p'} onChange={(e) => onChange({ landscape: e.target.value === 'l' })}><option value="p">{t('Upright')}</option><option value="l">{t('Sideways')}</option></select></label>
      <div className="four"><span>{t('Margins (mm)')}</span>{margin('marginTop', t('Top'))}{margin('marginBottom', t('Bottom'))}{margin('marginLeft', t('Left'))}{margin('marginRight', t('Right'))}</div>
      <label className="field">{t('Header')}<input value={meta.header} maxLength={500} onChange={(e) => onChange({ header: e.target.value })} /></label><label className="field">{t('Footer')}<input value={meta.footer} maxLength={500} onChange={(e) => onChange({ footer: e.target.value })} /></label>
      <label className="field">{t('Page numbers')}<select value={meta.pageNumbers} onChange={(e) => onChange({ pageNumbers: e.target.value as Meta['pageNumbers'] })}><option value="none">{t('None')}</option><option value="left">{t('Bottom left')}</option><option value="center">{t('Bottom centre')}</option><option value="right">{t('Bottom right')}</option></select></label>
      <label className="field">{t('Document font')}<select value={meta.font} onChange={(e) => onChange({ font: e.target.value })}>{[...new Set([...FONTS, meta.font])].map((f) => <option key={f}>{f}</option>)}</select></label>
      <label className="field">{t('Text size')}<input type="number" min={6} max={72} step={0.5} value={meta.fontSize} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 6 && n <= 72) onChange({ fontSize: n }); }} /></label>
      <p className="hint">{t('Text is shown as one long page while you write. Pages are divided exactly in PDF, Word and print.')}</p>
    </fieldset>
  );
}

interface Version { id: string; name: string | null; at: string; by: string | null }
export function Versions({ session, editor, editable, connected }: { session: DocSession; editor: Editor; editable: boolean; connected: boolean }) {
  const [list, setList] = useState<Version[] | null>(null), [open, setOpen] = useState<{ version: Version; content: DocumentContent } | null>(null), url = `/files/${session.file}/versions`;
  const load = useCallback(() => { api<Version[]>('GET', url).then(setList).catch(() => setList(null)); }, [url]);
  useEffect(load, [load, connected]);
  const look = async (v: Version) => { try { setOpen({ version: v, content: await api('GET', `${url}/${v.id}`) }); } catch (e) { toast(messageOf(e), { error: true }); } };
  const restore = async ({ version, content }: NonNullable<typeof open>) => {
    try {
      if (!(await session.whenSaved(8000))) throw new Error(t('Wait until the document is saved, then try again.'));
      await api('POST', url, { name: t('Before going back to {date}', { date: new Date(version.at).toLocaleString() }).slice(0, 100) });
      // An ordinary change to the shared document, so everyone sees it at once and it can be undone.
      session.setMeta(content.meta);
      editor.commands.setContent(content.doc);
      setOpen(null); load(); toast(t('This is the document as it was. The later version is kept in the list.'));
    } catch (e) { toast(messageOf(e), { error: true }); }
  };
  if (!connected) return <p className="hint">{t('Versions are kept on the server. Connect to see them.')}</p>;
  return (
    <div className="versions">
      {editable && <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget, name = String(new FormData(f).get('name')); void (async () => { try { await session.whenSaved(8000); await api('POST', url, { name }); f.reset(); load(); toast(t('Version saved.')); } catch (err) { toast(messageOf(err), { error: true }); } })(); }}><label className="field">{t('Name this version')}<input name="name" required maxLength={100} placeholder={t('For example: sent to the board')} /></label><Button type="submit">{t('Save version')}</Button></form>}
      <ul>{list?.map((v) => <li key={v.id}><button type="button" onClick={() => look(v)}><b>{v.name ?? new Date(v.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</b><small>{[v.name && when(v.at), v.by].filter(Boolean).join(' · ')}</small></button></li>)}</ul>
      {list && !list.length && <p className="hint">{t('Versions are saved by themselves while you work.')}</p>}
      {open && <Dialog wide title={open.version.name ?? new Date(open.version.at).toLocaleString()} onClose={() => setOpen(null)}><Preview file={session.file} content={open.content} /><footer><Button onClick={() => setOpen(null)}>{t('Close')}</Button>{editable && <Button look="primary" icon={<RotateCcw />} onClick={() => restore(open)}>{t('Go back to this version')}</Button>}</footer></Dialog>}
    </div>
  );
}
function Preview({ file, content }: { file: string; content: DocumentContent }) {
  const editor = useEditor({ extensions: documentExtensions({ load: (a) => assetUrl(file, a) }), content: content.doc, editable: false });
  return <div className="version-text"><EditorContent editor={editor} /></div>;
}
