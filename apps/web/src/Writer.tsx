import { pageNumber } from './editor/captions.ts';
import { marksIn } from './editor/wordindex.ts';
import './editor/look.css';
import { Collaboration } from '@tiptap/extension-collaboration';
import { CollaborationCaret } from '@tiptap/extension-collaboration-caret';
import type { Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { Download, FilePenLine, FileText, History, ListTree, LockKeyhole, MessageSquare, Printer, Settings2, SpellCheck, Volume2, Speech, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assetsOf, compare, LOGO, logoHeight, logoPlace, placeLogo, DEFAULT_META, edgePieces, edgeWords, footZones, type Zones, zonesOf, HEADINGS, otherSide, paperOf, sheetSvg, PARAGRAPH, partOf, type PartSettings, plainText, type Comment, type DocumentContent, type Meta, type Node } from '@baobab/docs';
import { officeBytes, pickFile, withPassword, type Seal } from './actions.ts';
import { ApiError, messageOf, request, type User } from './api.ts';
import { assetBytes, assetUrl, claimAsset, keepAsset, loadAsset, preparePicture } from './assets.ts';
import { createDocument } from './documents.ts';
import { Changes, type View } from './editor/Changes.tsx';
import { changesOf, TrackChanges } from './editor/changes.ts';
import { LineNumbers } from './editor/LineNumbers.tsx';
import { showNumbers } from './editor/numbers.ts';
import { Ruler } from './editor/Ruler.tsx';
import { chartIn, diagramIn, chartOut, diagramOut } from './documents.ts';
import { documentExtensions } from './editor/extensions.ts';
import { showFields } from './editor/fields.ts';
import { FindBar } from './editor/FindBar.tsx';
import { Choices } from './editor/Condition.tsx';
import { ChartWindow, Equations } from './editor/Equation.tsx';
import { openFields } from './editor/entries.ts';
import { FormBar, FormFields } from './editor/Forms.tsx';
import { canPage, goToPage, lookOf, numberOf, pageAt, Pages, showPages, type Logo, type PageInfo } from './editor/pages.ts';
import { breaksIn, pageNames, partAt, printParts, showParts, splitSettings, widest, type Break } from './editor/parts.ts';
import { Merge, type MergeList } from './editor/Merge.tsx';
import { Sources } from './editor/Sources.tsx';
import { Comments, Outline, PageSetup, VersionPreview } from './editor/Panels.tsx';
import { Toolbar } from './editor/Toolbar.tsx';
import { FileBar, ImportNotes, OpenFile, ReadingNotice, saveOriginal, Versions } from './Frame.tsx';
import { FALLBACK, heightOf } from './fonts.ts';
import { locale, t } from './i18n.ts';
import { go } from './router.ts';
import type { DocSession, SessionState } from './session.ts';
import { Button, colorOf, download, IconButton, MenuItem, toast } from './ui/kit.tsx';

async function rescue(session: DocSession, title: string, user: User) {
  const { yXmlFragmentToProsemirrorJSON } = await import('@tiptap/y-tiptap');
  return `/d/${await createDocument({ doc: yXmlFragmentToProsemirrorJSON(session.doc.getXmlFragment('body')) as Node, meta: { ...session.state.meta, title } }, { owner: user.name })}`;
}
export default function Writer({ file, user }: { file: string; user: User }) {
  return <OpenFile file={file} rescue={(s, title) => rescue(s, title, user)}>{(session, state) => <Document session={session} state={state} user={user} />}</OpenFile>;
}

type Panel = 'comments' | 'changes' | 'outline' | 'versions' | 'page' | 'merge' | 'sources' | 'proof' | null;
/** With all its rules, so only when it is asked for. */
const ReadAloud = lazy(() => import('./editor/ReadAloud.tsx'));
const Dictate = lazy(() => import('./editor/Dictate.tsx'));
const Proof = lazy(() => import('./editor/Proof.tsx'));

function Document({ session, state, user }: { session: DocSession; state: SessionState; user: User }) {
  const { file } = session, { meta, role, info } = state, writer = role !== 'viewer', locked = writer && meta.fillOnly, editable = writer && !locked;
  const [panel, setPanel] = useState<Panel>(null), [find, setFind] = useState(false), [aloud, setAloud] = useState(false), [hears, setHears] = useState(false), [zoom, setZoom] = useState(1), [draft, setDraft] = useState<string | null>(null), [making, setMaking] = useState(false);
  const [list, setList] = useState<MergeList | null>(null), [person, setPerson] = useState<number | null>(null), [view, setView] = useState<View>('all'), live = useRef({ editable, tracking: meta.tracking }); live.current = { editable, tracking: meta.tracking };

  const addPictures = useCallback(async (files: File[], editor: Editor, at?: number) => {
    for (const f of files) {
      try {
        const { bytes, width } = await preparePicture(f), asset = await keepAsset(file, bytes);
        editor.chain().focus().insertContentAt(at ?? editor.state.selection, { type: 'image', attrs: { asset, alt: '', width: Math.min(width, 480) } }).run();
      } catch (e) { toast(messageOf(e), { error: true }); }
    }
  }, [file]);

  const swapPicture = useCallback(async (f: File) => { try { return { asset: await keepAsset(file, (await preparePicture(f)).bytes) }; } catch (e) { toast(messageOf(e), { error: true }); return null; } }, [file]);
  const editor = useEditor({
    extensions: [
      ...documentExtensions({ load: (a) => assetUrl(file, a), add: (f, e, at) => { if (live.current.editable) void addPictures(f, e, at); }, claim: (a) => void claimAsset(file, a) }),
      Pages,
      TrackChanges.configure({ author: () => (live.current.tracking ? { id: user.id, name: user.name } : null) }),
      Collaboration.configure({ fragment: session.doc.getXmlFragment('body') }),
      CollaborationCaret.configure({ provider: { awareness: session.awareness }, user: { name: user.name, color: colorOf(user.id) } }),
    ],
    editable, shouldRerenderOnTransaction: false,
    editorProps: { attributes: { 'aria-label': t('Document text'), role: 'textbox', 'aria-multiline': 'true', spellcheck: 'true', class: 'text' } },
  }, [session]);
  useEffect(() => { const can = editable && view !== 'original'; if (editor.isEditable !== can) editor.setEditable(can, false); }, [editor, editable, view]);
  useEffect(() => showParts(editor, meta), [editor, meta]); useEffect(() => showNumbers(editor, meta.headingNumbers), [editor, meta.headingNumbers]);
  useEffect(() => printParts(editor), [editor]);
  const breaks = useDocument(editor, () => breaksIn(editor.state.doc)), at = useEditorState({ editor, selector: ({ editor: e }) => partAt(e.state.doc, e.state.selection.from) });
  const mark = useLogo(file, meta.logo), logo = useMemo(() => (meta.logo ? { src: mark?.src ?? null, height: meta.logoHeight } : null), [mark, meta.logo, meta.logoHeight]), under = useLogo(file, meta.watermarkPicture);
  const [ruler, setRuler] = useState(() => { try { return localStorage.getItem('baobab-ruler') !== 'off'; } catch { return true; } });
  const [paged, setPaged] = useState(() => { try { return localStorage.getItem('baobab-pages') !== 'off'; } catch { return true; } }), [pages, setPages] = useState<PageInfo | null>(null), look = useRef(lookOf(meta, breaks, todayWords(), logo)), shown = useRef<ReturnType<typeof showPages> | null>(null); look.current = lookOf(meta, breaks, todayWords(), logo);
  useEffect(() => { if (!paged) return; const p = shown.current = showPages(editor, () => look.current, setPages); return () => { shown.current = null; p.end(); }; }, [editor, paged]);
  useEffect(() => { shown.current?.refresh(); }, [meta, breaks, zoom, view, logo]);
  const setPage = (m: Partial<Meta>) => {
    const [part, rest] = splitSettings(m); if (at.end === null) { session.setMeta(m); return; } if (Object.keys(rest).length) session.setMeta(rest);
    if (Object.keys(part).length) editor.view.dispatch(editor.state.tr.setNodeAttribute(at.end, 'part', { ...at.settings!, ...part }));
  };
  const forAll = () => { const page = at.settings ?? partOf(meta), tr = editor.state.tr; for (const b of breaksIn(tr.doc)) tr.setNodeAttribute(b.pos, 'part', page); editor.view.dispatch(tr); session.setMeta(page); };
  const joinParts = () => { if (at.start !== null) editor.view.dispatch(editor.state.tr.delete(at.start, at.start + 1)); };
  useEffect(() => openFields(editor, locked), [editor, locked, editable]);
  useEffect(() => showFields(editor, { style: meta.citationStyle, person: person === null ? null : list?.people[person] ?? null }), [editor, meta.citationStyle, person, list]);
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
      if (e.key === 'F7' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); setPanel((p) => (p === 'proof' ? null : 'proof')); }
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space' && e.altKey) { e.preventDefault(); setFind(false); setHears(false); setAloud((on) => !on); }
      if (e.code === 'KeyD' && e.altKey && !e.shiftKey && live.current.editable) { e.preventDefault(); setAloud(false); setHears((on) => !on); }
      if (k === 'f' && !e.shiftKey) { e.preventDefault(); setAloud(false); setFind(true); }
      if (k === 'h' && !e.shiftKey && live.current.editable) { e.preventDefault(); setFind(true); }
      if (k === 's' && !e.shiftKey) { e.preventDefault(); toast(session.state.connected ? t('Baobab saves as you type.') : t('Saved on this device. It is sent when you are online again.')); }
      if (k === 'e' && e.shiftKey && live.current.editable) { e.preventDefault(); const on = !live.current.tracking; session.setMeta({ tracking: on }); toast(on ? t('Changes are marked from now on.') : t('Changes are made right away again.')); }
      if (k === 'm' && e.altKey) { e.preventDefault(); addComment(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [session, addComment]);

  const content = (): DocumentContent => ({ doc: editor.getJSON() as Node, meta, comments });
  const saveDocx = async (seal: Seal = (b) => b) => {
    setMaking(true);
    try {
      const { exportDocx } = await import('@baobab/docs/docx');
      let missing = 0;
      const pages = marksIn(editor.state.doc).map((m) => pageNumber(editor, m.pos)), bytes = await exportDocx(content(), { ...(pages.length && pages.every(Boolean) ? { pages } : {}), asset: async (h) => { const b = await assetBytes(file, h); if (!b) missing++; return b; }, chart: chartOut, diagram: diagramOut, author: user.name });
      download(new Blob([await seal(bytes) as Uint8Array<ArrayBuffer>], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${meta.title}.docx`);
      if (missing) toast(t('{n} pictures are not on this device, so the file has a note in their place. Download it again when you are online.', { n: missing }), { error: true });
    } catch (e) { toast(messageOf(e), { error: true }); } finally { setMaking(false); }
  };
  const savePdf = async (seal: Seal = (b) => b) => {
    setMaking(true);
    try {
      if (!(await session.whenSaved(state.connected ? 8000 : 0))) throw new ApiError(0, 'offline', t('Making a PDF needs a connection. You can also use Print and choose “Save as PDF”.'));
      download(new Blob([await seal(new Uint8Array(await (await request('GET', `/files/${file}/export?format=pdf`)).arrayBuffer())) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${meta.title}.pdf`);
    } catch (e) { toast(messageOf(e), { error: true, action: { label: t('Print'), run: () => print() } }); } finally { setMaking(false); }
  };
  const chooseLogo = async () => {
    const f = await pickFile('image/png,image/jpeg,image/gif,image/webp'); if (!f) return;
    try {
      const { bytes } = await preparePicture(f, 1000), asset = await keepAsset(file, bytes), now: Meta = { ...session.state.meta, ...at.settings }, high = now.logo ? now.logoHeight : DEFAULT_META.logoHeight;
      setPage({ logo: asset, logoHeight: high, ...(logoPlace(now) ? {} : placeLogo(now, { foot: false, at: 0, first: false })) });
    } catch (e) { toast(messageOf(e), { error: true }); }
  };
  const chooseUnder = async () => {
    const f = await pickFile('image/png,image/jpeg,image/gif,image/webp'); if (!f) return;
    try { const { bytes } = await preparePicture(f, 1400); setPage({ watermarkPicture: await keepAsset(file, bytes) }); } catch (e) { toast(messageOf(e), { error: true }); }
  };
  const compareWith = async () => {
    const f = await pickFile('.docx'); if (!f) return;
    try {
      const inside = await officeBytes(f); if (!inside) return;
      const { importDocx } = await import('@baobab/docs/docx'), old = await importDocx(inside, f.name, { chart: chartIn, diagram: diagramIn }), assets = new Map(old.assets);
      for (const a of assetsOf(editor.getJSON() as Node, meta)) { const b = await assetBytes(file, a); if (b) assets.set(a, b); }
      go(`/d/${await createDocument({ doc: compare(old.doc, editor.getJSON() as Node, { author: user.name, at: new Date().toISOString() }), meta: { ...meta, title: t('{title}, compared with {other}', { title: meta.title, other: f.name.replace(/\.docx$/i, '') }).slice(0, 200) } }, { assets, owner: user.name })}`);
    } catch (e) { toast(messageOf(e), { error: true }); }
  };
  const toggle = (p: Panel) => setPanel(panel === p ? null : p);
  const open = comments.filter((c) => !c.parent && !c.resolved).length;

  return (
    <div className="writer">
      <PaperStyle meta={meta} breaks={breaks} logo={mark} under={under} resolved={comments.filter((c) => c.resolved).map((c) => c.id)} />
      <FileBar session={session} state={state} user={user} usual={DEFAULT_META.title} making={making} downloads={<>
        <MenuItem icon={<FileText />} onClick={() => void saveDocx()}>{t('Word document (.docx)')}</MenuItem><MenuItem icon={<LockKeyhole />} onClick={() => void withPassword({ name: t('Word document (.docx)'), save: saveDocx }, savePdf)}>{t('Locked with a password…')}</MenuItem><MenuItem icon={<Download />} onClick={() => void savePdf()}>{t('PDF')}</MenuItem><MenuItem icon={<Printer />} onClick={() => print()} hint="Ctrl P">{t('Print')}</MenuItem>
        {info?.original && <MenuItem icon={<FileText />} onClick={() => saveOriginal(file, info)}>{t('The file it was imported from')}</MenuItem>}</>} />
      {editable && <><Equations editor={editor} /><ChartWindow editor={editor} /><Choices editor={editor} list={list} /><FormFields editor={editor} /></>}
      {locked ? <FormBar editor={editor} onUnlock={() => session.setMeta({ fillOnly: false })} /> : editable ? <Toolbar editor={editor} meta={meta} onPictures={(f) => void addPictures(f, editor)} onComment={addComment} onFind={() => { setAloud(false); setFind(true); }} onPanel={setPanel} onSwap={swapPicture} onHeadings={(headingNumbers) => session.setMeta({ headingNumbers })} onLock={() => session.setMeta({ fillOnly: true })} /> : <ReadingNotice info={info} />}
      <ImportNotes file={file} />
      <div className="desk">
        <div className="scroll">
          {ruler && editable && !locked && writer && editor && <Ruler editor={editor} onMore={() => editor.emit('measures', {})} />}
          {aloud && <Suspense fallback={null}><ReadAloud editor={editor} onClose={() => { setAloud(false); editor.commands.focus(); }} /></Suspense>}
          {hears && editable && !locked && <Suspense fallback={null}><Dictate editor={editor} onClose={() => { setHears(false); editor.commands.focus(); }} /></Suspense>}
          {find && <FindBar editor={editor} editable={editable} onClose={() => { setFind(false); editor.commands.focus(); }} />}
          <article className={`paper show-${view}${meta.watermark.trim() || meta.watermarkPicture || meta.pageBorder !== 'none' ? ' sheet' : ''}`} style={{ zoom }} onDoubleClick={(e) => { const edge = (e.target as Element).closest('.gap-head, .gap-foot, .page-head, .page-foot'); if (!edge || !writer) return; setPanel('page'); const box = /head/.test(edge.className) ? 'header' : 'footer'; setTimeout(() => document.querySelector<HTMLInputElement>(`.panel-side [name="${box}"]`)?.focus(), 60); }}>
            <div className="page-head"><EdgeLine zones={pages?.first.head ?? topOf(breaks[0]?.part ?? meta, meta.title)} logo={logo} margin={(breaks[0]?.part ?? meta).marginTop} /></div>
            <EditorContent editor={editor} />{meta.lineNumbers !== 'none' && canPage(look.current) && <LineNumbers editor={editor} every={meta.lineEvery} fresh={meta.lineNumbers === 'page'} />}
            <Notes editor={editor} editable={editable} places={pages?.notes} />
            <div className="page-foot" title={pages ? undefined : t('Real page numbers appear in PDF and print')}><EdgeLine zones={pages?.last.foot ?? sayEdge(footZones(meta.footer, meta.pageNumbers, meta.pageTotal), meta.title)} logo={logo} margin={meta.marginBottom} /></div>
          </article>
        </div>
        {panel && <aside className="panel-side"><header><h2>{{ comments: t('Comments'), changes: t('Changes'), outline: t('Outline'), versions: t('Versions'), page: t('Page setup'), merge: t('Mail merge'), sources: t('Sources'), proof: t('Check the text') }[panel]}</h2><IconButton label={t('Close')} onClick={() => setPanel(null)}><X /></IconButton></header>
          {panel === 'comments' && <Comments session={session} editor={editor} user={user} comments={comments} editable={writer} draft={draft} onDraft={setDraft} />}
          {panel === 'changes' && <Changes editor={editor} editable={editable} tracking={meta.tracking} onTracking={(tracking) => session.setMeta({ tracking })} view={view} onView={setView} onCompare={() => void compareWith()} />}
          {panel === 'outline' && <Outline editor={editor} />}
          {panel === 'proof' && <Suspense fallback={<p className="hint">{t('Loading…')}</p>}><Proof editor={editor} editable={editable && view !== 'original'} file={file} /></Suspense>}
          {panel === 'versions' && <Versions<DocumentContent> session={session} editable={writer} connected={state.connected} preview={(c) => <VersionPreview file={file} content={c} now={editor.getJSON() as Node} author={t('Since then')} />} restore={(c) => { session.setMeta(c.meta); editor.chain().setMeta('settled', true).setContent(c.doc).run(); }} />}
          {panel === 'merge' && editable && <Merge editor={editor} file={file} user={user} content={content} list={list} onList={setList} person={person} onPerson={setPerson} />}
          {panel === 'sources' && <Sources editor={editor} editable={editable} style={meta.citationStyle} onStyle={(citationStyle) => session.setMeta({ citationStyle })} />}
          {panel === 'page' && <PageSetup meta={{ ...meta, ...at.settings }} editable={writer} onChange={setPage} logo={mark?.src ?? null} onLogo={() => void chooseLogo()} under={under?.src ?? null} onUnder={() => void chooseUnder()}>{at.count > 1 && <div className="part-setup"><p><b>{t('Part {n} of {all}', { n: at.index + 1, all: at.count })}</b></p><p className="hint">{t('These settings are for the part in which the cursor stands. Font and text size are for the whole document.')}</p>
            {at.start !== null && <label className="field">{t('This part starts')}<select value={at.here ? 'here' : 'page'} onChange={(e) => editor.view.dispatch(editor.state.tr.setNodeAttribute(at.start!, 'here', e.target.value === 'here'))}><option value="page">{t('On a new page')}</option><option value="here">{t('On the same page')}</option></select></label>}
            <div className="row"><Button onClick={forAll}>{t('Use for all parts')}</Button>{at.start !== null && <Button onClick={joinParts}>{t('Join with the part before')}</Button>}</div></div>}</PageSetup>}
        </aside>}
        <nav className="rail" aria-label={t('Panels')}>
          <IconButton label={open ? t('Comments: {n}', { n: open }) : t('Comments')} active={panel === 'comments'} onClick={() => toggle('comments')}><MessageSquare />{open > 0 && <span className="count">{open}</span>}</IconButton>
          <ChangesButton editor={editor} tracking={meta.tracking} active={panel === 'changes'} onClick={() => toggle('changes')} />
          <IconButton label={t('Outline')} active={panel === 'outline'} onClick={() => toggle('outline')}><ListTree /></IconButton>
          <IconButton label={t('Check the text')} active={panel === 'proof'} onClick={() => toggle('proof')}><SpellCheck /></IconButton>
          <IconButton label={t('Read aloud')} active={aloud} onClick={() => { setFind(false); setHears(false); setAloud(!aloud); }}><Volume2 /></IconButton>
          {editable && !locked && <IconButton label={t('Dictate')} active={hears} onClick={() => { setAloud(false); setHears(!hears); }}><Speech /></IconButton>}
          <IconButton label={t('Versions')} active={panel === 'versions'} onClick={() => toggle('versions')}><History /></IconButton>
          <IconButton label={t('Page setup')} active={panel === 'page'} onClick={() => toggle('page')}><Settings2 /></IconButton>
        </nav>
      </div>
      <Status editor={editor} zoom={zoom} onZoom={setZoom} pages={pages} ruler={editable && !locked && writer ? ruler : null} onRuler={(on) => { setRuler(on); try { localStorage.setItem('baobab-ruler', on ? 'on' : 'off'); } catch { /* It lasts until the page is closed. */ } }} paged={paged} onPaged={(on) => { setPaged(on); try { localStorage.setItem('baobab-pages', on ? 'on' : 'off'); } catch { /* It lasts until the page is closed. */ } }} />
    </div>
  );
}

function ChangesButton({ editor, tracking, active, onClick }: { editor: Editor; tracking: boolean; active: boolean; onClick: () => void }) {
  const n = useDocument(editor, () => changesOf(editor.state.doc).length);
  return <IconButton label={n ? t('Changes: {n}', { n }) : tracking ? t('Changes are tracked') : t('Changes')} className={tracking ? 'tracking' : ''} active={active} onClick={onClick}><FilePenLine />{n > 0 && <span className="count">{n > 99 ? '99+' : n}</span>}</IconButton>;
}

export function useComments(session: DocSession): Comment[] {
  const map = session.doc.getMap<Comment>('comments'), read = () => [...map.values()].filter((c) => c && typeof c.text === 'string').sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const [list, setList] = useState(read);
  useEffect(() => { const f = () => setList(read()); f(); map.observe(f); return () => map.unobserve(f); }, [session]);
  return list;
}

/** What stands above the text on screen: the header of the first page. */
const topOf = (p: PartSettings, title: string) => sayEdge(zonesOf(p.firstOwn ? p.firstHeader : p.header), title), todayWords = () => new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });
const sayEdge = (z: Zones, title: string) => z.map((s) => edgeWords(s, { page: '1', pages: '1', title, date: todayWords() })) as Zones;
const EdgeLine = ({ zones, logo, margin }: { zones: Zones; logo: Logo | null; margin: number }) => (zones.some(Boolean) ? <div className="edge">{zones.map((z, i) => <span key={i} className={logo && z.includes(LOGO) ? 'with-logo' : undefined}>{logo ? edgePieces(z).map((x, j) => ('text' in x || x.field !== 'logo' ? <i key={j}>{'text' in x ? x.text : `{${x.field}}`}</i> : logo.src && <img key={j} src={logo.src} alt={t('Picture of the header')} draggable={false} style={{ height: `${logoHeight(logo.height, margin)}mm` }} />)) : z}</span>)}</div> : null);
interface Mark { src: string; /** The picture itself as text, for the margins of printed pages. */ data: string; ratio: number }
/** Fetches the picture for headers. Pictures can come a moment later than the text, so it asks again for a while. */
function useLogo(file: string, asset: string | null): Mark | null {
  const [mark, setMark] = useState<Mark | null>(null);
  useEffect(() => {
    setMark(null); if (!asset) return; let on = true, timer = 0, tries = 0;
    const load = async () => { const blob = await loadAsset(file, asset), src = blob && (await assetUrl(file, asset)); if (!on) return; if (!blob || !src) { if (tries++ < 8) timer = window.setTimeout(() => void load(), 1500 * tries); return; }
      const [data, b] = await Promise.all([new Promise<string>((f) => { const r = new FileReader(); r.onload = () => f(String(r.result)); r.readAsDataURL(blob); }), createImageBitmap(blob)]); if (on) setMark({ src, data, ratio: b.width / b.height || 1 }); b.close(); };
    void load().catch(() => {}); return () => { on = false; clearTimeout(timer); };
  }, [file, asset]); return mark;
}

/** Margins of printed pages show a picture in its own size only, so it is put into a drawing that has the wanted one. */
const printed = (l: Mark, high: number) => { const w = Math.round(high * l.ratio * 10) / 10; return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${high}mm" viewBox="0 0 ${w} ${high}"><image width="${w}" height="${high}" href="${l.data}"/></svg>`)}")`; };
/** The page's size, margins and text style, and the same settings for printing. */
export function PaperStyle({ meta, breaks, resolved, logo = null, under = null }: { logo?: Mark | null; under?: Mark | null; meta: Meta; breaks: Break[]; resolved: string[] }) {
  const css = useMemo(() => {
    const [paper, h] = paperOf(meta), parts = [...breaks.map((b, i) => ({ settings: b.part, here: i > 0 && breaks[i - 1]!.here })), { settings: partOf(meta), here: breaks.at(-1)?.here ?? false }], w = breaks.length ? Math.round(widest(parts.map((p) => p.settings)) + meta.marginLeft + meta.marginRight) : paper, quote = (s: string) => `"${s.replace(/[\\"<]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `).replace(/\s+/g, ' ')}"`;
    const font = `"${meta.font}", ${FALLBACK[meta.font] ?? 'sans-serif'}`;
    const sheet = (p: PartSettings, only = meta, cut?: [number, number, number, number]) => { const svg = sheetSvg(only, paperOf(p), [p.marginTop, p.marginRight, p.marginBottom, p.marginLeft], cut, under); return svg && `url("data:image/svg+xml,${encodeURIComponent(svg)}")`; }, behind = sheet(parts[0]!.settings);
    /** Nothing on a printed page may stand over its margins but the boxes there, so each of them draws its piece of the border. */
    const bare = { ...meta, watermark: '', watermarkPicture: null }, edged = meta.pageBorder !== 'none', piece = (p: PartSettings, cut: [number, number, number, number]) => sheet(p, bare, cut), frame = (p: PartSettings) => { if (!edged) return ''; const [pw, ph] = paperOf(p), { marginTop: t0, marginRight: r, marginBottom: b, marginLeft: l } = p, box = (at: string, cut: [number, number, number, number]) => (pw - cut[1] - cut[3] > 0 && ph - cut[0] - cut[2] > 0 ? `@${at}{content:${piece(p, cut)};font-size:0;line-height:0;padding:0;margin:0;vertical-align:top;text-align:left}` : ''); return box('top-left-corner', [0, pw - l, ph - t0, 0]) + box('top-right-corner', [0, 0, ph - t0, pw - r]) + box('bottom-left-corner', [ph - b, pw - l, 0, 0]) + box('bottom-right-corner', [ph - b, 0, 0, pw - r]) + box('left-middle', [t0, pw - l, b, 0]) + box('right-middle', [t0, 0, b, pw - r]); };
    const strip = (p: PartSettings, side: 'top' | 'bottom', i: number) => { if (!edged) return ''; const [pw, ph] = paperOf(p), third = (pw - p.marginLeft - p.marginRight) / 3, left = p.marginLeft + i * third, high = side === 'top' ? p.marginTop : p.marginBottom; return third > 0 && high > 0 ? `;box-sizing:border-box;width:33.34%;background:${piece(p, side === 'top' ? [0, pw - left - third, ph - high, left] : [ph - high, pw - left - third, 0, left])} -.2mm 0/calc(100% + .4mm) 100% no-repeat` : ''; };
    const page = (p: PartSettings) => { const [pw, ph] = paperOf(p); return `{size:${pw}mm ${ph}mm;margin:${p.marginTop}mm ${p.marginRight}mm ${p.marginBottom}mm ${p.marginLeft}mm;${frame(p)}
${around(p, p.header, p.footer, p.pageNumbers)}}`; };
    // The browser counts pages from one. Another first number is a way of writing them: “1” is written “5”, “2” is written “6”.
    const from = parts[0]!.settings.pageFrom, number = from === null || from === 1 ? 'counter(page)' : 'counter(page,own)';
    /** Every place is named each time, because a first or left page would otherwise keep what the others have there. */
    const around = (p: PartSettings, head: string, foot: string, where: PartSettings['pageNumbers']) => { const say = (s: string, margin: number) => edgePieces(s).map((x) => ('text' in x ? quote(x.text) : x.field === 'logo' ? logo ? printed(logo, logoHeight(meta.logoHeight, margin)) : meta.logo ? '""' : quote(LOGO) : x.field === 'page' ? number : x.field === 'pages' ? 'counter(pages)' : quote(x.field === 'title' ? meta.title : todayWords()))).join(' ') || (meta.edgeLine || edged ? '""' : 'none'), line = (side: 'top' | 'bottom', z: Zones) => (['left', 'center', 'right'] as const).map((at, i) => `@${side}-${at}{content:${z.some(Boolean) || edged ? say(z[i]!, side === 'top' ? p.marginTop : p.marginBottom) : 'none'};font:${meta.edgeItalic ? 'italic ' : ''}${meta.edgeBold ? 'bold ' : ''}${meta.edgeSize}pt ${font};color:${meta.edgeColor}${meta.edgeLine ? `;border-${side === 'top' ? 'bottom' : 'top'}:.5pt solid #a0aec0;margin-${side === 'top' ? 'bottom' : 'top'}:${Math.min(5, (side === 'top' ? p.marginTop : p.marginBottom) / 4)}mm;vertical-align:${side === 'top' ? 'bottom' : 'top'};padding:3pt 0` : ''}${strip(p, side, i)}}`).join(''); return line('top', zonesOf(head)) + line('bottom', footZones(foot, where, p.pageTotal)); };
    const pages = (name: string, p: PartSettings, first: boolean) => `@page ${name}${page(p)}${p.evenOwn ? `\n@page ${name}:left{${around(p, p.evenHeader, p.evenFooter, otherSide(p.pageNumbers))}}` : ''}${first && p.firstOwn ? `\n@page ${name}:first{${around(p, p.firstHeader, p.firstFooter, p.firstNumber ? p.pageNumbers : 'none')}}` : ''}`;
    return `${behind ? `.paper.sheet::before{background-image:${behind}}${[...new Map(parts.map((p) => [paperOf(p.settings).join('x'), p.settings] as const))].map(([k, p]) => `.paper.sheet .gap-head[data-paper="${k}"]::before{background-image:${sheet(p)}}`).join('')}\n@media print{.writer .paper.sheet::before{inset:-${meta.marginTop}mm auto auto -${meta.marginLeft}mm;width:${paper}mm;height:${h}mm;background-image:${sheet(parts[0]!.settings, { ...meta, pageBorder: 'none' }) ?? 'none'}}}\n` : ''}.paper{--w:${w}mm;--h:${h}mm;--mt:${meta.marginTop}mm;--mr:${meta.marginRight}mm;--mb:${meta.marginBottom}mm;--ml:${meta.marginLeft}mm}
.page-head,.page-foot,.paper .notes,.paper .notes input,.page-gap .edge{font-family:${font}}
.page-head,.page-foot,.page-gap .edge{font-size:${meta.edgeSize}pt;color:${meta.edgeColor};font-weight:${meta.edgeBold ? 700 : 400};font-style:${meta.edgeItalic ? 'italic' : 'normal'}}${meta.edgeLine ? '.page-head .edge,.gap-head .edge{border-bottom:1px solid #a0aec0}.page-foot .edge,.gap-foot .edge{border-top:1px solid #a0aec0}' : ''}
.text,.version-text .tiptap{font-family:${font};font-size:${meta.fontSize}pt;--single:${heightOf(meta.font)};line-height:calc(${PARAGRAPH.line} * var(--single))}
.text p,.version-text p{margin:0 0 ${PARAGRAPH.after}pt}
${HEADINGS.map((x, i) => `.tiptap h${i + 1}{font-size:${x.size}pt;color:${x.color};margin:${x.before}pt 0 ${x.after}pt${x.italic ? ';font-style:italic' : ''}}`).join('\n')}
${meta.columns > 1 && !breaks.length ? `.text,.version-text .tiptap{column-count:${meta.columns};column-gap:12.7mm}.text .page-break{column-span:all}` : ''}
${resolved.filter((r) => /^[\w-]+$/.test(r)).map((r) => `.commented[data-comment="${r}"]{background:none;border:0}`).join('')}
${number.includes('own') ? `@counter-style own{system:fixed;symbols:${Array.from({ length: 2000 }, (_, i) => `"${from! + i}"`).join(' ')};suffix:""}\n` : ''}${breaks.length ? [...new Map(pageNames(parts).map((n, i) => [n, pages(n, parts[i]!.settings, !i)] as const)).values()].join('\n') : pages('', partOf(meta), true)}`;
  }, [meta, breaks, resolved.join(), logo, under]);
  return <style>{css}</style>;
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
function Notes({ editor, editable, places }: { editor: Editor; editable: boolean; places?: PageInfo['notes'] }) {
  const read = () => { const out: { pos: number; text: string }[] = []; editor.state.doc.descendants((n, pos) => { if (n.type.name === 'footnote') out.push({ pos, text: String(n.attrs.text) }); }); return out; };
  const [notes, setNotes] = useState(read);
  useEffect(() => { const f = () => setNotes((old) => { const now = read(); return JSON.stringify(old) === JSON.stringify(now) ? old : now; }); f(); editor.on('transaction', f); return () => { editor.off('transaction', f); }; }, [editor]);
  // A footnote just put in is written at once: the cursor goes to it, as soon as it has its place on the page. Enter leads back to the text.
  const list = useRef<HTMLOListElement>(null), fresh = useRef<number | null>(null);
  useEffect(() => {
    const f = ({ transaction: tr }: { transaction: Transaction }) => { if (!tr.docChanged || tr.getMeta('y-sync$') || tr.steps.length !== 1) return; const count = (d: PmNode) => { let n = 0; d.descendants((x) => { if (x.type.name === 'footnote') n++; }); return n; }, at = tr.selection.$from.nodeBefore; if (at?.type.name === 'footnote' && !at.attrs.text && count(tr.doc) === count(tr.before) + 1) { let n = -1; tr.doc.nodesBetween(0, tr.selection.from, (x, pos) => { if (x.type.name === 'footnote' && pos < tr.selection.from) n++; }); fresh.current = n; } };
    editor.on('transaction', f); return () => { editor.off('transaction', f); };
  }, [editor]);
  useEffect(() => { const n = fresh.current; if (n === null || !editable || !notes[n] || (places && places.length !== notes.length)) return; const box = list.current?.querySelectorAll('input')[n]; fresh.current = null; box?.focus({ preventScroll: true }); box?.scrollIntoView({ block: 'nearest' }); }, [notes, places, editable]);
  const back = (pos: number) => { editor.chain().setTextSelection(pos + 1).focus().scrollIntoView().run(); };
  if (!notes.length) return null;
  const change = (pos: number, text: string) => { if (editor.state.doc.nodeAt(pos)?.type.name === 'footnote') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'text', text)); };
  return <ol ref={list} className="notes" aria-label={t('Footnotes')}>{notes.map((n, i) => <li key={i} className={places?.[i]?.first ? 'first' : ''} style={places?.[i] && { top: `calc(var(--mt) + ${places[i].top}px)` }}>{editable ? <input aria-label={t('Footnote {n}', { n: i + 1 })} placeholder={t('Type the footnote')} value={n.text} onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === 'Escape') && !e.nativeEvent.isComposing) { e.preventDefault(); back(n.pos); } }} onChange={(e) => change(n.pos, e.target.value)} /> : n.text}</li>)}</ol>;
}

/** The page the cursor is on. Pressing it takes a number to go to. */
function PageSpot({ now, all, onGo }: { now: number; all: number; onGo: (n: number) => void }) {
  const [asking, setAsking] = useState(false); if (!asking) return <button type="button" className="page-spot" title={t('Go to a page. Where pages end is worked out here; in a PDF or in Word it can differ by a line.')} onClick={() => setAsking(true)}>{t('Page {n} of {all}', { n: now, all })}</button>;
  return <form className="page-spot" onSubmit={(e) => { e.preventDefault(); const n = Number(new FormData(e.currentTarget).get('page')); setAsking(false); if (n) onGo(n); }}><label>{t('Go to page')} <input name="page" inputMode="numeric" autoFocus defaultValue={now} onFocus={(e) => e.currentTarget.select()} onBlur={() => setAsking(false)} onKeyDown={(e) => { if (e.key === 'Escape') setAsking(false); }} /></label></form>;
}

function Status({ ruler, onRuler, editor, zoom, onZoom, pages, paged, onPaged }: { ruler: boolean | null; onRuler: (on: boolean) => void; editor: Editor; zoom: number; onZoom: (z: number) => void; pages: PageInfo | null; paged: boolean; onPaged: (on: boolean) => void }) {
  const page = useEditorState({ editor, selector: ({ editor: e }) => (pages ? pageAt(pages, e.state.selection.head) : 0) });
  const { words, letters } = useDocument(editor, (doc) => { const s = plainText(doc); return { words: s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}'’-]*/gu)?.length ?? 0, letters: [...s.replace(/\n/g, '')].length }; });
  return <footer className="status">{pages && page > 0 && <PageSpot now={numberOf(pages, page)} all={pages.count} onGo={(n) => goToPage(editor, pages, n - pages.first.number + 1)} />}<span>{words === 1 ? t('1 word') : t('{n} words', { n: words.toLocaleString(locale) })}</span><span>{t('{n} characters', { n: letters.toLocaleString(locale) })}</span><span className="space" />
    {ruler !== null && <label className="pages-choice ruler-choice"><input type="checkbox" checked={ruler} onChange={(e) => onRuler(e.target.checked)} />{t('Ruler')}</label>}
    <label className="pages-choice">{t('View')} <select value={paged ? 'pages' : 'sheet'} onChange={(e) => onPaged(e.target.value === 'pages')}><option value="pages">{t('Pages')}</option><option value="sheet">{t('One long sheet')}</option></select></label>
    <label>{t('Zoom')} <select value={zoom} onChange={(e) => onZoom(Number(e.target.value))}>{[0.5, 0.75, 0.9, 1, 1.25, 1.5, 2].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}</select></label></footer>;
}
