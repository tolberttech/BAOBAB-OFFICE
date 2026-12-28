import { Collaboration } from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { ArrowLeft, Cloud, CloudOff, Download, FileText, History, ListTree, LoaderCircle, MessageSquare, Printer, Settings2, Star, UserPlus, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { DEFAULT_META, HEADINGS, PAGE_MM, PARAGRAPH, plainText, type Comment, type DocumentContent, type Meta, type Node } from '@baobab/docs';
import { importNotes } from './actions.ts';
import { api, ApiError, messageOf, request, type FileInfo, type User } from './api.ts';
import { assetBytes, assetUrl, claimAsset, keepAsset, preparePicture } from './assets.ts';
import { createDocument } from './documents.ts';
import { documentExtensions } from './editor/extensions.ts';
import { FindBar } from './editor/FindBar.tsx';
import { Comments, Outline, PageSetup, Versions } from './editor/Panels.tsx';
import { Share } from './editor/Share.tsx';
import { Toolbar } from './editor/Toolbar.tsx';
import { t } from './i18n.ts';
import { forget, local } from './local.ts';
import { go } from './router.ts';
import { DocSession, type SessionState } from './session.ts';
import { Avatar, Button, colorOf, Dialog, download, IconButton, MenuItem, Popover, toast } from './ui/kit.tsx';

export default function Writer({ file, user }: { file: string; user: User }) {
  const [session, setSession] = useState<DocSession | null>(null);
  useEffect(() => { const s = new DocSession(file); setSession(s); return () => { setSession(null); s.destroy(); }; }, [file]);
  return session ? <Open session={session} user={user} /> : <Splash />;
}
const Splash = () => <div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>;

function Open({ session, user }: { session: DocSession; user: User }) {
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  if (state.phase === 'loading') return <Splash />;
  if (state.phase === 'unavailable') return <Sorry icon={<CloudOff />} title={t('This document is not on this device yet')}>{t('Connect to the internet once to open it. After that it also works offline.')}</Sorry>;
  if ((state.phase === 'denied' || state.phase === 'deleted') && state.saved) return <Sorry icon={<FileText />} title={t('This document is not available')}>{t('It was deleted, or it is no longer shared with you. Ask its owner if you need it.')}</Sorry>;
  if (state.phase !== 'ready') return <Rescue session={session} user={user} />;
  return <Document session={session} state={state} user={user} />;
}
const Sorry = ({ icon, title, children, more }: { icon: ReactNode; title: string; children: ReactNode; more?: ReactNode }) => <main className="sorry">{icon}<h1>{title}</h1><p>{children}</p>{more}<Button look="primary" onClick={() => go('/')}>{t('Go to Home')}</Button></main>;

/** Access ended while this device still held changes nobody else has. They are offered back instead of being dropped. */
function Rescue({ session, user }: { session: DocSession; user: User }) {
  const keep = async () => {
    const { yXmlFragmentToProsemirrorJSON } = await import('@tiptap/y-tiptap');
    const doc = yXmlFragmentToProsemirrorJSON(session.doc.getXmlFragment('body')) as Node, meta = session.state.meta;
    const id = await createDocument({ doc, meta: { ...meta, title: t('{title} (my changes)', { title: meta.title }).slice(0, 200) } }, { owner: user.name });
    await forget(session.file);
    go(`/d/${id}`, true);
  };
  return <Sorry icon={<FileText />} title={t('You can no longer change this document')} more={<Button look="gold" onClick={keep}>{t('Keep my changes as a new document')}</Button>}>{t('This device has changes that were not sent before your access ended.')}</Sorry>;
}

type Panel = 'comments' | 'outline' | 'versions' | 'page' | null;

function Document({ session, state, user }: { session: DocSession; state: SessionState; user: User }) {
  const { file } = session, { meta, role, info } = state, editable = role !== 'viewer';
  const [panel, setPanel] = useState<Panel>(null), [share, setShare] = useState(false), [find, setFind] = useState(false), [zoom, setZoom] = useState(1), [notes, setNotes] = useState(() => importNotes.get(file) ?? null), [draft, setDraft] = useState<string | null>(null), [making, setMaking] = useState(false), [starred, setStarred] = useState(info?.starred ?? false);
  const live = useRef({ editable }); live.current.editable = editable;

  const addPictures = useCallback(async (files: File[], editor: Editor, at?: number) => {
    for (const f of files) {
      try {
        const { bytes, width } = await preparePicture(f), asset = await keepAsset(file, bytes);
        editor.chain().focus().insertContentAt(at ?? editor.state.selection, { type: 'image', attrs: { asset, alt: '', width: Math.min(width, 480) } }).run();
      } catch (e) { toast(messageOf(e), { error: true }); }
    }
  }, [file]);

  const editor = useEditor({
    extensions: [
      ...documentExtensions({ load: (a) => assetUrl(file, a), add: (f, e, at) => { if (live.current.editable) void addPictures(f, e, at); }, claim: (a) => void claimAsset(file, a) }),
      Collaboration.configure({ fragment: session.doc.getXmlFragment('body') }),
      CollaborationCaret.configure({ provider: { awareness: session.awareness }, user: { name: user.name, color: colorOf(user.id) } }),
    ],
    editable, shouldRerenderOnTransaction: false,
    editorProps: { attributes: { 'aria-label': t('Document text'), role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true', class: 'text' } },
  }, [session]);
  useEffect(() => { if (editor.isEditable !== editable) editor.setEditable(editable, false); }, [editor, editable]);
  // Without a caret to move, the keyboard can only reach the far side of a wide table if the table itself takes focus.
  useEffect(() => {
    const reach = () => { for (const w of editor.view.dom.querySelectorAll<HTMLElement>('.tableWrapper')) if (editable) w.removeAttribute('tabindex'); else w.tabIndex = 0; };
    reach();
    editor.on('update', reach);
    return () => { editor.off('update', reach); };
  }, [editor, editable]);
  useEffect(() => { document.title = `${meta.title} · Baobab Writer`; }, [meta.title]);

  const comments = useComments(session);
  const addComment = useCallback(() => {
    if (!live.current.editable) return;
    if (editor.state.selection.empty) { toast(t('Select the words you want to comment on first.')); return; }
    const id = crypto.randomUUID();
    editor.chain().setMark('comment', { id }).run();
    setDraft(id); setPanel('comments');
  }, [editor]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'f' && !e.shiftKey) { e.preventDefault(); setFind(true); }
      if (k === 'h' && !e.shiftKey && live.current.editable) { e.preventDefault(); setFind(true); }
      if (k === 's') { e.preventDefault(); toast(session.state.connected ? t('Baobab saves as you type.') : t('Saved on this device. It is sent when you are online again.')); }
      if (k === 'm' && e.altKey) { e.preventDefault(); addComment(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [session, addComment]);

  const content = (): DocumentContent => ({ doc: editor.getJSON() as Node, meta, comments });
  const saveDocx = async () => {
    setMaking(true);
    try {
      const { exportDocx } = await import('@baobab/docs/docx');
      let missing = 0;
      const bytes = await exportDocx(content(), { asset: async (h) => { const b = await assetBytes(file, h); if (!b) missing++; return b; }, author: user.name });
      download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${meta.title}.docx`);
      if (missing) toast(t('{n} pictures are not on this device, so the file has a note in their place. Download it again when you are online.', { n: missing }), { error: true });
    } catch (e) { toast(messageOf(e), { error: true }); } finally { setMaking(false); }
  };
  const savePdf = async () => {
    setMaking(true);
    try {
      if (!(await session.whenSaved(state.connected ? 8000 : 0))) throw new ApiError(0, 'offline', t('Making a PDF needs a connection. You can also use Print and choose “Save as PDF”.'));
      download(await (await request('GET', `/files/${file}/export?format=pdf`)).blob(), `${meta.title}.pdf`);
    } catch (e) { toast(messageOf(e), { error: true, action: { label: t('Print'), run: () => print() } }); } finally { setMaking(false); }
  };
  const saveOriginal = async () => { try {
    // Until it has been uploaded, the only copy is the one here.
    const d = await local(), waiting = await d.get('uploads', `${file}/original`), blob = waiting && (await d.get('blobs', waiting.hash))?.blob;
    if (waiting && blob) { download(blob, waiting.name); return; }
    download(await (await request('GET', `/files/${file}/original`)).blob(), info?.original ?? 'original.docx'); } catch (e) { toast(messageOf(e), { error: true }); } };
  const star = async () => { setStarred(!starred); try { await api<FileInfo>('PATCH', `/files/${file}`, { starred: !starred }); } catch (e) { setStarred(starred); toast(messageOf(e), { error: true }); } };
  const toggle = (p: Panel) => setPanel(panel === p ? null : p);
  const open = comments.filter((c) => !c.parent && !c.resolved).length;

  return (
    <div className="writer">
      <PaperStyle meta={meta} resolved={comments.filter((c) => c.resolved).map((c) => c.id)} />
      <header className="bar">
        <IconButton label={t('Home')} onClick={() => go('/')}><ArrowLeft /></IconButton>
        <Title value={meta.title} editable={editable} onChange={(title) => session.setMeta({ title })} />
        <IconButton label={starred ? t('Remove star') : t('Star')} active={starred} className="star" onClick={star}><Star /></IconButton>
        <Saved state={state} />
        <span className="space" />
        <People session={session} me={user} />
        <Popover menu align="right" label={t('Download')} disabled={making} button={making ? <LoaderCircle className="spin" /> : <Download />}>{() => <>
          <MenuItem icon={<FileText />} onClick={saveDocx}>{t('Word document (.docx)')}</MenuItem><MenuItem icon={<Download />} onClick={savePdf}>{t('PDF')}</MenuItem><MenuItem icon={<Printer />} onClick={() => print()} hint="Ctrl P">{t('Print')}</MenuItem>
          {info?.original && <MenuItem icon={<FileText />} onClick={saveOriginal}>{t('The file it was imported from')}</MenuItem>}</>}</Popover>
        <Button look="primary" icon={<UserPlus />} onClick={() => setShare(true)}>{t('Share')}</Button>
      </header>
      {editable ? <Toolbar editor={editor} meta={meta} onPictures={(f) => void addPictures(f, editor)} onComment={addComment} onFind={() => setFind(true)} /> : <p className="notice reading">{info?.trashedAt ? t('This document is in the trash. Restore it from Home to make changes.') : t('You can read this document. Ask {name} if you need to change it.', { name: info?.owner ?? t('the owner') })}</p>}
      {notes && <Dialog title={t('Some parts were changed to open this file')} onClose={() => { importNotes.delete(file); setNotes(null); }}><ul className="warnings">{notes.map((w) => <li key={w.code}>{t(w.message)}</li>)}</ul><p>{t('The file you imported is kept unchanged. Find it under Download.')}</p><footer><Button look="primary" onClick={() => { importNotes.delete(file); setNotes(null); }}>{t('Continue')}</Button></footer></Dialog>}
      <div className="desk">
        <div className="scroll">
          {find && <FindBar editor={editor} editable={editable} onClose={() => { setFind(false); editor.commands.focus(); }} />}
          <article className="paper" style={{ zoom }}>
            <div className="page-head" aria-hidden={!meta.header}>{meta.header}</div>
            <EditorContent editor={editor} />
            <Notes editor={editor} editable={editable} />
            <div className={`page-foot ${meta.pageNumbers}`}><span>{meta.footer}</span>{meta.pageNumbers !== 'none' && <span title={t('Real page numbers appear in PDF and print')}>1</span>}</div>
          </article>
        </div>
        {panel && <aside className="panel-side"><header><h2>{{ comments: t('Comments'), outline: t('Outline'), versions: t('Versions'), page: t('Page setup') }[panel]}</h2><IconButton label={t('Close')} onClick={() => setPanel(null)}><X /></IconButton></header>
          {panel === 'comments' && <Comments session={session} editor={editor} user={user} comments={comments} editable={editable} draft={draft} onDraft={setDraft} />}
          {panel === 'outline' && <Outline editor={editor} />}
          {panel === 'versions' && <Versions session={session} editor={editor} editable={editable} connected={state.connected} />}
          {panel === 'page' && <PageSetup meta={meta} editable={editable} onChange={(m) => session.setMeta(m)} />}
        </aside>}
        <nav className="rail" aria-label={t('Panels')}>
          <IconButton label={open ? t('Comments: {n}', { n: open }) : t('Comments')} active={panel === 'comments'} onClick={() => toggle('comments')}><MessageSquare />{open > 0 && <span className="count">{open}</span>}</IconButton>
          <IconButton label={t('Outline')} active={panel === 'outline'} onClick={() => toggle('outline')}><ListTree /></IconButton>
          <IconButton label={t('Versions')} active={panel === 'versions'} onClick={() => toggle('versions')}><History /></IconButton>
          <IconButton label={t('Page setup')} active={panel === 'page'} onClick={() => toggle('page')}><Settings2 /></IconButton>
        </nav>
      </div>
      <Status editor={editor} zoom={zoom} onZoom={setZoom} />
      {share && <Share file={file} title={meta.title} user={user} role={role} onClose={() => setShare(false)} />}
    </div>
  );
}

function useComments(session: DocSession): Comment[] {
  const map = session.doc.getMap<Comment>('comments'), read = () => [...map.values()].filter((c) => c && typeof c.text === 'string').sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const [list, setList] = useState(read);
  useEffect(() => { const f = () => setList(read()); f(); map.observe(f); return () => map.unobserve(f); }, [session]);
  return list;
}

/** The page's size, margins and text style, and the same settings for printing. */
function PaperStyle({ meta, resolved }: { meta: Meta; resolved: string[] }) {
  const css = useMemo(() => {
    const [short, long] = PAGE_MM[meta.pageSize], [w, h] = meta.landscape ? [long, short] : [short, long], quote = (s: string) => `"${s.replace(/[\\"<]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `).replace(/\s+/g, ' ')}"`;
    const font = `"${meta.font}", ${FALLBACK[meta.font] ?? 'sans-serif'}`, where = meta.pageNumbers;
    return `.paper{--w:${w}mm;--h:${h}mm;--mt:${meta.marginTop}mm;--mr:${meta.marginRight}mm;--mb:${meta.marginBottom}mm;--ml:${meta.marginLeft}mm}
.text,.version-text .tiptap{font-family:${font};font-size:${meta.fontSize}pt;line-height:${PARAGRAPH.line}}
.text p,.version-text p{margin:0 0 ${PARAGRAPH.after}pt}
${HEADINGS.map((x, i) => `.tiptap h${i + 1}{font-size:${x.size}pt;color:${x.color};margin:${x.before}pt 0 ${x.after}pt${x.italic ? ';font-style:italic' : ''}}`).join('\n')}
${resolved.filter((r) => /^[\w-]+$/.test(r)).map((r) => `.commented[data-comment="${r}"]{background:none;border:0}`).join('')}
@page{size:${w}mm ${h}mm;margin:${meta.marginTop}mm ${meta.marginRight}mm ${meta.marginBottom}mm ${meta.marginLeft}mm;
${meta.header ? `@top-left{content:${quote(meta.header)};font:9pt ${font};color:#4a5568}` : ''}${meta.footer ? `@bottom-${where === 'left' ? 'right' : 'left'}{content:${quote(meta.footer)};font:9pt ${font};color:#4a5568}` : ''}${where !== 'none' ? `@bottom-${where}{content:counter(page);font:9pt ${font}}` : ''}}`;
  }, [meta, resolved.join()]);
  return <style>{css}</style>;
}
/** Fonts with the same letter widths, so lines break in the same places on a computer without Microsoft's fonts. */
const FALLBACK: Record<string, string> = { Calibri: 'Carlito, "Segoe UI", sans-serif', Cambria: 'Caladea, Georgia, serif', Arial: '"Liberation Sans", Helvetica, sans-serif', 'Times New Roman': '"Liberation Serif", Times, serif', Georgia: 'Gelasio, serif', 'Courier New': '"Liberation Mono", monospace' };

function Title({ value, editable, onChange }: { value: string; editable: boolean; onChange: (s: string) => void }) {
  const [text, setText] = useState(value), [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setText(value); }, [value, editing]);
  return <input className="title" aria-label={t('Name of the document')} value={text} maxLength={200} readOnly={!editable} size={Math.min(40, Math.max(8, text.length))} onFocus={(e) => { setEditing(true); if (value === DEFAULT_META.title && editable) e.target.select(); }} onChange={(e) => setText(e.target.value)}
    onBlur={() => { setEditing(false); const next = text.trim(); if (next && next !== value) onChange(next); else setText(value); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setText(value); setTimeout(() => (document.activeElement as HTMLElement).blur()); } }} />;
}

function Saved({ state }: { state: SessionState }) {
  const { connected, saved, role, kept, full } = state;
  const text = role === 'viewer' ? (connected ? t('View only') : t('Offline')) : connected ? (saved ? t('Saved') : t('Saving…')) : saved ? t('Offline') : full ? t('This device is full. Not saved!') : kept ? t('Offline. Saved on this device') : t('Saving…');
  return <span className="saved" role="status" data-state={connected ? (saved ? 'saved' : 'saving') : 'offline'}>{connected ? <Cloud /> : <CloudOff />}<span>{text}</span></span>;
}

function People({ session, me }: { session: DocSession; me: User }) {
  const [names, setNames] = useState<{ name: string; color: string }[]>([]);
  useEffect(() => {
    const f = () => {
      const others = [...session.awareness.getStates()].filter(([id]) => id !== session.doc.clientID).map(([, s]) => s.user as { name?: unknown; color?: unknown } | undefined).filter((u) => typeof u?.name === 'string');
      setNames([...new Map(others.map((u) => [String(u!.name).slice(0, 100), { name: String(u!.name).slice(0, 100), color: /^#[0-9a-f]{6}$/i.test(String(u!.color)) ? String(u!.color) : '#1f4d8f' }])).values()]);
    };
    f(); session.awareness.on('change', f);
    return () => session.awareness.off('change', f);
  }, [session, me]);
  return <span className="people" role="group" aria-label={t('Also here')}>{names.slice(0, 5).map((n) => <Avatar key={n.name} {...n} />)}{names.length > 5 && <small>+{names.length - 5}</small>}</span>;
}

/** Re-reads something from the document shortly after typing pauses. */
export function useDocument<T>(editor: Editor, read: (doc: Node) => T): T {
  const [value, setValue] = useState(() => read(editor.getJSON() as Node));
  useEffect(() => {
    let timer = 0;
    const f = () => { clearTimeout(timer); timer = window.setTimeout(() => setValue(read(editor.getJSON() as Node)), 250); };
    setValue(read(editor.getJSON() as Node));
    editor.on('update', f);
    return () => { clearTimeout(timer); editor.off('update', f); };
  }, [editor]);
  return value;
}

/** Footnotes, listed under the page and edited there. In PDF, Word and print from Word they sit at the foot of their own page. */
function Notes({ editor, editable }: { editor: Editor; editable: boolean }) {
  const read = () => { const out: { pos: number; text: string }[] = []; editor.state.doc.descendants((n, pos) => { if (n.type.name === 'footnote') out.push({ pos, text: String(n.attrs.text) }); }); return out; };
  const [notes, setNotes] = useState(read);
  useEffect(() => { const f = () => setNotes((old) => { const now = read(); return JSON.stringify(old) === JSON.stringify(now) ? old : now; }); f(); editor.on('transaction', f); return () => { editor.off('transaction', f); }; }, [editor]);
  if (!notes.length) return null;
  const change = (pos: number, text: string) => { if (editor.state.doc.nodeAt(pos)?.type.name === 'footnote') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'text', text)); };
  return <ol className="notes" aria-label={t('Footnotes')}>{notes.map((n, i) => <li key={i}>{editable ? <input aria-label={t('Footnote {n}', { n: i + 1 })} placeholder={t('Type the footnote')} value={n.text} onChange={(e) => change(n.pos, e.target.value)} /> : n.text}</li>)}</ol>;
}

function Status({ editor, zoom, onZoom }: { editor: Editor; zoom: number; onZoom: (z: number) => void }) {
  const { words, letters } = useDocument(editor, (doc) => { const s = plainText(doc); return { words: s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu)?.length ?? 0, letters: [...s.replace(/\n/g, '')].length }; });
  return <footer className="status"><span>{words === 1 ? t('1 word') : t('{n} words', { n: words.toLocaleString() })}</span><span>{t('{n} characters', { n: letters.toLocaleString() })}</span><span className="space" />
    <label>{t('Zoom')} <select value={zoom} onChange={(e) => onZoom(Number(e.target.value))}>{[0.5, 0.75, 0.9, 1, 1.25, 1.5, 2].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}</select></label></footer>;
}
