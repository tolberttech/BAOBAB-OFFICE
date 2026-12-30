/** Baobab Notes: a notebook with sections and pages. */
import './look.css';
import type { Editor } from '@tiptap/core';
import { ArrowLeft, BookOpen, Download, MessageSquare, FileText, FileType, History, NotebookTabs, Paintbrush, Printer, SpellCheck, Volume2, Tags as TagsIcon, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { DEFAULT_META, type Comment } from '@baobab/docs';
import { cleanNotebook, COLORS, fillNotebook, HERE, LiveNotebook, PAPERS, readNotebook, tagsOf, type Notebook, type Page, type PageInfo, type Paper, type Tag, type Tagged } from '@baobab/notes';
import { bookPaper, pagePaper } from '@baobab/notes/paper';
import { ApiError, messageOf, request, type User } from '../api.ts';
import { assetBytes } from '../assets.ts';
import { chartOut, diagramOut, createDocument, createNotebook } from '../documents.ts';
import { Comments } from '../editor/Panels.tsx';
import { FileBar, OpenFile, ReadingNotice, Splash, Versions } from '../Frame.tsx';
import { t } from '../i18n.ts';
import { go } from '../router.ts';
import type { DocSession, SessionState } from '../session.ts';
import { COLOR_NAMES } from '../ui/colors.ts';
import { download, IconButton, MenuItem, toast } from '../ui/kit.tsx';
import { PaperStyle, useComments } from '../Writer.tsx';
import Look from './Look.tsx';
import { pageName, PageView } from './Page.tsx';
import { RecordBar, useRecorder } from './Recorder.tsx';
import { Side } from './Side.tsx';
import { CHOICES, TAG_NAMES, tagIcon } from './tags.ts';

const Proof = lazy(() => import('../editor/Proof.tsx'));

const PAPER_NAMES: Record<Paper, string> = { plain: 'Plain', lines: 'Lines', grid: 'Squares', dots: 'Dots' };
const rescue = async (s: DocSession, title: string, user: User) => `/n/${await createNotebook({ ...readNotebook(s.doc), meta: { title } }, { owner: user.name })}`;
export default function Notes({ file, page, user }: { file: string; page: string | null; user: User }) { return <OpenFile file={file} rescue={(s, title) => rescue(s, title, user)}>{(session, state) => <Loaded session={session} state={state} user={user} at={page} />}</OpenFile>; }
interface Props { session: DocSession; state: SessionState; user: User; at: string | null }
function Loaded({ session, ...rest }: Props) { const [live, setLive] = useState<LiveNotebook | null>(null); useEffect(() => { const l = new LiveNotebook(session.doc); setLive(l); return () => { l.destroy(); setLive(null); }; }, [session]); return live ? <Workspace live={live} session={session} {...rest} /> : <Splash />; }

const small = () => matchMedia('(max-width: 860px)').matches;
/** Who else has this notebook open, and on which page. */
function useReaders(session: DocSession) {
  const [here, setHere] = useState(new Map<string, { id: string; name: string }[]>()); useEffect(() => { const a = session.awareness, read = () => { const m = new Map<string, { id: string; name: string }[]>(); for (const [client, s] of a.getStates()) { if (client === a.clientID || typeof s.page !== 'string' || !s.user?.name) continue; const list = m.get(s.page) ?? []; if (!list.some((x) => x.id === String(s.who))) list.push({ id: String(s.who), name: String(s.user.name) }); m.set(s.page, list); } setHere((was) => (JSON.stringify([...was]) === JSON.stringify([...m]) ? was : m)); }; read(); a.on('change', read); return () => a.off('change', read); }, [session]); return here;
}

function Workspace({ live, session, state, user, at }: Props & { live: LiveNotebook }) {
  const shape = useSyncExternalStore(live.subscribe, live.read), { file } = session, { role, info, meta, connected } = state, editable = role !== 'viewer', key = `baobab-notes-${file}`, page = at ? shape.pages.find((p) => p.id === at) ?? null : null, body = page && live.body(page.id), [chosen, setChosen] = useState<string | null>(null), section = shape.sections.find((s) => s.id === (page?.section ?? chosen)) ?? shape.sections[0]!, [panel, setPanel] = useState<'comments' | 'marks' | 'look' | 'versions' | 'proof' | null>(null), [find, setFind] = useState(false), [aloud, setAloud] = useState(false), [making, setMaking] = useState(false), [editor, setEditor] = useState<Editor | null>(null), [wanted, setWanted] = useState<number | null>(null), here = useReaders(session), rec = useRecorder(live, file), comments = useComments(session), [draft, setDraft] = useState<string | null>(null), mine = comments.filter((c) => c.page === page?.id), waiting = comments.filter((c) => !c.parent && !c.resolved && shape.pages.some((p) => p.id === c.page)), comment = useCallback((id: string) => { setDraft(id); setPanel('comments'); }, []);
  useEffect(() => { setDraft(null); setAloud(false); }, [page?.id]);
  const open = useCallback((id: string | null) => { setFind(false); if (small()) setPanel(null); go(id ? `/n/${file}/${id}` : `/n/${file}`, !small()); }, [file]);
  useEffect(() => { document.title = `${page ? `${pageName(page)} · ` : ''}${meta.title} · Baobab Notes`; }, [meta.title, page?.title]); useEffect(() => { session.awareness.setLocalStateField('page', page?.id ?? null); session.awareness.setLocalStateField('who', user.id); if (page) localStorage.setItem(key, page.id); }, [session, page?.id, user.id, key]);
  // When the open page goes away, its section stays.
  useEffect(() => { if (page) setChosen(page.section); }, [page?.section]);
  // On a wide screen some page is always open: the last one read here, or the first. A small screen begins with the list.
  useEffect(() => { if (page || small()) return; const last = localStorage.getItem(key), next = chosen ? shape.pages.find((p) => p.section === chosen) : shape.pages.find((p) => p.id === last) ?? shape.pages[0]; if (next) go(`/n/${file}/${next.id}`, true); }, [page, chosen, shape, file, key]);
  const turn = (id: string) => { setChosen(id); const first = shape.pages.find((p) => p.section === id); if (small()) open(null); else open(first?.id ?? null); };
  useEffect(() => { const press = (e: KeyboardEvent) => { if (e.key === 'F7' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && !document.querySelector('dialog[open]')) { e.preventDefault(); setPanel((p) => (p === 'proof' ? null : 'proof')); return; } if (!(e.ctrlKey || e.metaKey) || document.querySelector('dialog[open]')) return; const k = e.key.toLowerCase(); if (e.code === 'Space' && e.altKey) { e.preventDefault(); setFind(false); setAloud((on) => !on); } else if (k === 's' && !e.shiftKey) { e.preventDefault(); toast(connected ? t('Baobab saves as you type.') : t('Saved on this device. It is sent when you are online again.')); } else if (k === 'f' && e.shiftKey) { e.preventDefault(); if (small()) open(null); requestAnimationFrame(() => document.querySelector<HTMLElement>('.note-search input')?.focus()); } else if (k === 'f') { e.preventDefault(); setAloud(false); setFind(true); } }; addEventListener('keydown', press); return () => removeEventListener('keydown', press); }, [connected, open]);
  // From the list of marks: to the paragraph itself, once its page is there.
  useEffect(() => { if (wanted === null || !editor) return; const timer = setTimeout(() => { const el = [...editor.view.dom.querySelectorAll<HTMLElement>('[data-tag]:is(p, h1, h2, h3, h4, h5, h6)')][wanted]; setWanted(null); if (!el) return; el.scrollIntoView({ block: 'center' }); el.classList.add('note-flash'); setTimeout(() => el.classList.remove('note-flash'), 1600); if (editable) editor.chain().setTextSelection(editor.view.posAtDOM(el, 0)).focus(undefined, { scrollIntoView: false }).run(); }, 60); return () => clearTimeout(timer); }, [wanted, editor, editable]);

  const whole = (id?: string) => { const n = live.whole(); return id ? { ...pagePaper(n.pages.find((p) => p.id === id)!, t('Untitled page')), comments: comments.filter((c) => c.page === id) } : { ...bookPaper(n), comments: comments.filter((c) => n.pages.some((p) => p.id === c.page)) }; }, name = (id?: string) => (id && page ? pageName(page) : meta.title);
  const run = async (work: () => Promise<void>) => { setMaking(true); try { await work(); } catch (e) { toast(messageOf(e), { error: true }); } finally { setMaking(false); } };
  const word = (id?: string) => run(async () => { const { exportDocx } = await import('@baobab/docs/docx'); let missing = 0; const bytes = await exportDocx(whole(id), { asset: async (h) => { const b = await assetBytes(file, h); if (!b) missing++; return b; }, chart: chartOut, diagram: diagramOut, author: user.name }); download(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), `${name(id)}.docx`); if (missing) toast(t('{n} pictures are not on this device, so the file has a note in their place. Download it again when you are online.', { n: missing }), { error: true }); });
  const pdf = (id?: string) => run(async () => { if (!(await session.whenSaved(connected ? 8000 : 0))) throw new ApiError(0, 'offline', t('Making a PDF needs a connection. You can also use Print and choose “Save as PDF”.')); download(await (await request('GET', `/files/${file}/export?format=pdf${id ? `&page=${id}` : ''}`)).blob(), `${name(id)}.pdf`); });
  const toDocument = () => run(async () => { const d = whole(page!.id), assets = new Map<string, Uint8Array>(); for (const h of new Set(JSON.stringify(d.doc).match(/(?<="asset":")[0-9a-f]{64}/g) ?? [])) { const b = await assetBytes(file, h); if (b) assets.set(h, b); } go(`/d/${await createDocument(d, { assets, owner: user.name })}`); });
  const toggle = (p: typeof panel) => setPanel(panel === p ? null : p);
  return <div className="writer notes-app" data-color={shape.color} data-page={page ? '' : undefined}><PaperStyle meta={DEFAULT_META} breaks={[]} resolved={[]} /><style>{[draft, ...mine.filter((c) => !c.parent && !c.resolved).map((c) => c.id)].filter((x) => x && /^[\w-]+$/.test(x)).map((x) => `@media screen{.note-sheet .commented[data-comment="${x}"]{background:#fff1c2;border-bottom:2px solid #f0b429}}`).join('')}</style>
    <FileBar session={session} state={state} user={user} usual="Untitled notebook" making={making} downloads={<>{page && <><MenuItem icon={<FileText />} onClick={() => void word(page.id)}>{t('This page for Word (.docx)')}</MenuItem><MenuItem icon={<Download />} onClick={() => void pdf(page.id)}>{t('This page as PDF')}</MenuItem><MenuItem icon={<Printer />} hint="Ctrl P" onClick={() => print()}>{t('Print this page')}</MenuItem><MenuItem icon={<FileType />} onClick={() => void toDocument()}>{t('Make a document of this page')}</MenuItem><hr /></>}<MenuItem icon={<FileText />} onClick={() => void word()}>{t('The notebook for Word (.docx)')}</MenuItem><MenuItem icon={<Download />} onClick={() => void pdf()}>{t('The notebook as PDF')}</MenuItem></>} />
    {!editable && <ReadingNotice info={info} />}
    <div className="desk"><Side live={live} shape={shape} section={section} page={page} editable={editable} by={user.name} here={here} onSection={turn} onPage={open} />
      <main className="note-main">{page && <button type="button" className="note-back" onClick={() => open(null)}><ArrowLeft />{section.name || t('Pages')}</button>}
        {rec.now && <RecordBar rec={rec.now} name={shape.pages.find((p) => p.id === rec.now!.page)?.title || t('Untitled page')} onPage={rec.now.page === page?.id ? null : () => open(rec.now!.page)} />}
        {page && body ? <PageView key={`${page.id} ${(body as unknown as { _item: { id: { client: number; clock: number } } | null })._item?.id.clock}`} live={live} body={body} page={page} file={file} user={user} session={session} editable={editable} find={find} onFind={(on) => { if (on) setAloud(false); setFind(on); }} aloud={aloud} onAloud={setAloud} onEditor={setEditor} rec={rec.now} onRecord={(e) => void rec.start(page.id, e)} onComment={comment} /> : <div className="note-none"><BookOpen /><p>{shape.pages.some((p) => p.section === section.id) ? t('Choose a page.') : t('This section has no page yet.')}</p></div>}</main>
      {panel && <aside className="panel-side"><header><h2>{{ comments: t('Comments'), marks: t('Marked in this notebook'), look: t('How it looks'), versions: t('Versions'), proof: t('Check the text') }[panel]}</h2><IconButton label={t('Close')} onClick={() => setPanel(null)}><X /></IconButton></header>
        {panel === 'comments' && <>{page && editor && !editor.isDestroyed ? <Comments key={page.id} session={session} editor={editor} user={user} comments={mine} editable={editable} draft={draft} onDraft={setDraft} page={page.id} /> : <p className="hint">{t('Choose a page.')}</p>}<OtherPages all={waiting.filter((c) => c.page !== page?.id)} pages={shape.pages} onGo={(p) => open(p)} /></>}
        {panel === 'proof' && (page && editor && !editor.isDestroyed ? <Suspense fallback={<p className="hint">{t('Loading…')}</p>}><Proof key={page.id} editor={editor} editable={editable} file={file} /></Suspense> : <p className="hint">{t('Choose a page.')}</p>)}
        {panel === 'marks' && <Marked live={live} onGo={(p, n) => { open(p); setWanted(n); }} />}
        {panel === 'versions' && <Versions<Notebook> session={session} editable={editable} connected={connected} preview={(c) => <Look file={file} content={c} />} restore={(c) => fillNotebook(session.doc, cleanNotebook(c), HERE)} />}
        {panel === 'look' && <fieldset disabled={!editable} className="forms-settings">{page && <fieldset className="note-papers"><legend>{t('Paper of this page')}</legend>{PAPERS.map((p) => <label key={p} data-paper={p}><input type="radio" name="paper" checked={page.paper === p} onChange={() => live.change(page.id, { paper: p })} /><i aria-hidden="true" />{t(PAPER_NAMES[p])}</label>)}</fieldset>}<fieldset className="cal-colors"><legend>{t('Color of the notebook')}</legend>{COLORS.map((c) => <label key={c} data-color={c} title={t(COLOR_NAMES[c]!)}><input type="radio" name="book-color" aria-label={t(COLOR_NAMES[c]!)} checked={shape.color === c} onChange={() => live.paint(c)} />{shape.color === c && <span aria-hidden="true">✓</span>}</label>)}</fieldset></fieldset>}</aside>}
      <nav className="rail" aria-label={t('Panels')}><IconButton label={waiting.length ? t('Comments: {n}', { n: waiting.length }) : t('Comments')} active={panel === 'comments'} onClick={() => toggle('comments')}><MessageSquare />{waiting.length > 0 && <span className="count">{waiting.length}</span>}</IconButton><IconButton label={t('Check the text')} active={panel === 'proof'} onClick={() => toggle('proof')}><SpellCheck /></IconButton>{page && <IconButton label={t('Read aloud')} active={aloud} onClick={() => { setFind(false); setAloud(!aloud); }}><Volume2 /></IconButton>}<IconButton label={t('Marked in this notebook')} active={panel === 'marks'} onClick={() => toggle('marks')}><TagsIcon /></IconButton><IconButton label={t('How it looks')} active={panel === 'look'} onClick={() => toggle('look')}><Paintbrush /></IconButton><IconButton label={t('Versions')} active={panel === 'versions'} onClick={() => toggle('versions')}><History /></IconButton>{page && <IconButton className="note-list" label={t('Sections and pages')} onClick={() => open(null)}><NotebookTabs /></IconButton>}</nav></div>
  </div>;
}

/** Open conversations elsewhere in the notebook, so that none is overlooked. */
function OtherPages({ all, pages, onGo }: { all: Comment[]; pages: PageInfo[]; onGo: (page: string) => void }) {
  const list = pages.map((p) => ({ page: p, all: all.filter((c) => c.page === p.id) })).filter((x) => x.all.length); if (!list.length) return null;
  return <section className="note-marked note-talk"><h3>{t('On other pages')}</h3><ul>{list.map(({ page, all }) => <li key={page.id}><button type="button" onClick={() => onGo(page.id)}><span className="count">{all.length}</span><span><b>{pageName(page)}</b><small>{all.at(-1)!.author}: {all.at(-1)!.text.slice(0, 80)}</small></span></button></li>)}</ul></section>;
}

/** Every marked paragraph of all pages, to find what is still to be done or asked. */
function Marked({ live, onGo }: { live: LiveNotebook; onGo: (page: string, n: number) => void }) {
  const read = () => live.whole().pages.map((p) => ({ page: p, all: tagsOf(p.doc) })).filter((x) => x.all.length), [found, setFound] = useState<{ page: Page; all: Tagged[] }[]>(read), [only, setOnly] = useState<Tag | ''>(''), [done, setDone] = useState(false);
  useEffect(() => { let timer = 0; const f = () => { clearTimeout(timer); timer = window.setTimeout(() => setFound(read()), 300); }; live.doc.on('update', f); return () => { clearTimeout(timer); live.doc.off('update', f); }; }, [live]);
  const shown = useMemo(() => found.map(({ page, all }) => ({ page, all: all.filter((x) => x.text.trim() && (x.tag === 'done' ? done && (!only || only === 'todo') : !only || x.tag === only)) })).filter((x) => x.all.length), [found, only, done]);
  return <><select aria-label={t('Which marks')} value={only} onChange={(e) => setOnly(e.target.value as Tag | '')}><option value="">{t('All marks')}</option>{CHOICES.map((c) => <option key={c} value={c}>{t(TAG_NAMES[c])}</option>)}</select><label className="check"><input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} />{t('Also what is done')}</label>
    {!shown.length && <p className="hint">{t('Nothing is marked. Use the box or the tag above the page, or type [] and a space.')}</p>}{shown.map(({ page, all }) => <section key={page.id} className="note-marked"><h3>{pageName(page)}</h3><ul>{all.map((x) => <li key={x.n}><button type="button" onClick={() => onGo(page.id, x.n)}><span className="note-tag-icon" data-tag={x.tag} title={t(TAG_NAMES[x.tag])} dangerouslySetInnerHTML={{ __html: tagIcon(x.tag) }} /><span className="sr">{t(TAG_NAMES[x.tag])}: </span>{x.text}</button></li>)}</ul></section>)}</>;
}
