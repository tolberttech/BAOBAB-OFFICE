import './look.css';
import { Clapperboard, ClipboardPaste, Copy, Download, EyeOff, FileImage, FileText, Film, History, LockKeyhole, Mic, MicOff, MonitorUp, Paintbrush, PanelsTopLeft, ListVideo, Play, Plus, Presentation as Icon, Printer, Scissors, Speech, SlidersHorizontal, SquarePlus, Trash2, Eye, ArrowUp, ArrowDown, X, MessageSquare, MessageSquarePlus, Workflow } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { cleanDiagram, wordDiagramOf, assetsOf, allMasters, cleanPresentation, masterOf, onlyShow, pageOf, readDeck, slideName, type Presentation, type Slide } from '@baobab/slides';
import { pickFile, withPassword, type Seal } from '../actions.ts';
import { ApiError, messageOf, request, type User } from '../api.ts';
import { assetBytes, claimAsset, keepAsset, loadAsset, preparePicture } from '../assets.ts';
import { createPresentation } from '../documents.ts';
import { chartHtml, chartsFrom, drawnHtml } from '../sheets/copychart.ts';
import { FileBar, ImportNotes, OpenFile, ReadingNotice, saveOriginal, Splash, Versions } from '../Frame.tsx';
import { t } from '../i18n.ts';
import { useDictateKey } from '../aloud/key.ts';
import type { DocSession, SessionState } from '../session.ts';
import { Button, colorOf, Dialog, download, Field, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';
import { Canvas, follow, type Other } from './Canvas.tsx';
import { CommentsPanel, openTalks } from './Comments.tsx';
import { SlideDesk } from './desk.ts';
import { MasterBar, MasterThumbs } from './Masters.tsx';
import { pageName } from './names.ts';
import { MEDIA_ACCEPT, readMedia, Recorder } from './Media.tsx';
import { forget, isRecorded, type Part, type Take } from './take.ts';
import { TakeDone, TakeStart } from './Taking.tsx';
import { filmed, type Film as Reeling, type Reel } from './film.ts';
import { FilmDone, FilmStart } from './Filming.tsx';
import { AnimationPanel, DesignPanel, FormatPanel } from './Panels.tsx';
import { openSpeaker, Show } from './Show.tsx';
import { Choosing } from '../ui/Choosing.tsx';
import { ArrangeMenu, goodLink, Layouts, Toolbar } from './Toolbar.tsx';
import { fits, SlideView, Thumb } from './View.tsx';

const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation', MARK = 'data-baobab-slides';
async function rescue(session: DocSession, title: string, user: User) {
  const content = readDeck(session.doc), assets = new Map<string, Uint8Array>();
  for (const s of [...content.slides, ...allMasters(content)]) for (const a of assetsOf(s.items)) { const b = await assetBytes(session.file, a); if (b) assets.set(a, b); }
  return `/p/${await createPresentation({ ...content, meta: { title } }, { assets, owner: user.name })}`;
}
export default function Slides({ file, user }: { file: string; user: User }) {
  return <OpenFile file={file} rescue={(s, title) => rescue(s, title, user)}>{(session, state) => <Loaded session={session} state={state} user={user} />}</OpenFile>;
}
function Loaded({ session, state, user }: { session: DocSession; state: SessionState; user: User }) {
  const [desk, setDesk] = useState<SlideDesk | null>(null);
  useEffect(() => {
    const d = new SlideDesk(session.doc, session.file); d.onClaim = (from, asset) => { void loadAsset(from || session.file, asset).then((b) => { if (b) void claimAsset(session.file, asset); }); };
    setDesk(d); return () => { d.destroy(); setDesk(null); };
  }, [session]);
  return desk ? <Workspace desk={desk} session={session} state={state} user={user} /> : <Splash />;
}

type Panel = 'comments' | 'design' | 'format' | 'animation' | 'versions' | null;
type Paper = 'slides' | 'notes' | 'six';
/** The panels that also work for master pages. */
const SHARED = new Set<Panel>(['design', 'format']);
interface Spot { x: number; y: number }

function Workspace({ desk, session, state, user }: { desk: SlideDesk; session: DocSession; state: SessionState; user: User }) {
  useSyncExternalStore(desk.subscribe, desk.snapshot);
  const { file } = session, { meta, role, info } = state, editable = role !== 'viewer', show = desk.deck.read(), s = desk.s; desk.editable = editable;
  const [panel, setPanel] = useState<Panel>(null), [making, setMaking] = useState(false), [zoom, setZoom] = useState<number | null>(null), [menu, setMenu] = useState<Spot | null>(null), [link, setLink] = useState(false), [voice, setVoice] = useState(false), [showing, setShowing] = useState<{ from: string | null; own?: string; take?: Take; film?: Reeling } | null>(null), [filming, setFilming] = useState<{ own?: string } | null>(null), [choosing, setChoosing] = useState(false), [part, setPart] = useState<string | null>(null), [reel, setReel] = useState<Reel | null>(null), [asking, setAsking] = useState(false), [taken, setTaken] = useState<Part[] | null>(null), [paper, setPaper] = useState<Paper | null>(null), want = useRef<Paper>('slides'), focus = useRef<HTMLDivElement>(null), leaving = useRef(false), area = useRef<HTMLDivElement>(null), [room, setRoom] = useState({ w: 800, h: 450 }), others = useOthers(session);
  const [writing, setWriting] = useState(false), [hears, setHears] = useState<'notes' | 'slide' | null>(null);
  const back = useCallback(() => focus.current?.focus({ preventScroll: true }), []);
  useDictateKey(editable && s && !desk.master && !showing ? () => { const where = document.activeElement?.closest('.notes-side') ? 'notes' : 'slide'; setHears((x) => (x ? null : where)); } : null);
  useEffect(() => { document.title = `${meta.title} · Baobab Slides`; }, [meta.title]);
  useEffect(() => { const el = area.current; if (!el) return; const o = new ResizeObserver(() => setRoom({ w: el.clientWidth, h: el.clientHeight })); o.observe(el); return () => o.disconnect(); }, [!!s]);
  useEffect(() => { session.awareness.setLocalState({ user: { name: user.name, color: colorOf(user.id) }, ...(s ? { at: { slide: s.id, items: desk.sel.slice(0, 50) } } : {}) }); }, [session, user, s?.id, desk.sel.join()]);
  useEffect(() => { const on = () => flushSync(() => setPaper(want.current)), off = () => { setPaper(null); setPart(null); want.current = 'slides'; }; addEventListener('beforeprint', on); addEventListener('afterprint', off); return () => { removeEventListener('beforeprint', on); removeEventListener('afterprint', off); }; }, []);
  const pad = innerWidth <= 860 ? 36 : 56, fit = Math.max(0.1, Math.min((room.w - pad) / show.size.w, (room.h - pad) / show.size.h)), scale = zoom ?? fit, was = useRef(false);
  useEffect(() => { if (was.current && !desk.editing && !desk.cell && document.activeElement === document.body) back(); was.current = !!(desk.editing || desk.cell); });

  // What was just added or pasted answers to the keys at once.
  const held = desk.sel.join(); useEffect(() => { if (!held) return; const timer = setTimeout(() => { if (document.activeElement === document.body && !desk.editing) back(); }); return () => clearTimeout(timer); }, [held]);

  const print = (p: Paper) => { want.current = p; window.print(); };
  /** An own show on paper: first it is drawn, then the browser asks. */
  const printShow = (id: string) => { want.current = 'slides'; setPart(id); setTimeout(() => window.print()); };
  const present = (from: string | null, own?: string) => { desk.done(); desk.leaveMasters(); if (from && pageOf(from)) from = desk.s?.id ?? null; setShowing({ from, own }); };
  // From wherever the focus is: the browser would load the page anew.
  const begin = useRef(present); begin.current = present; useEffect(() => { const key = (e: globalThis.KeyboardEvent) => { if (e.key !== 'F5' || e.defaultPrevented || e.ctrlKey || e.metaKey) return; e.preventDefault(); if (!document.querySelector('.show')) begin.current(e.shiftKey ? desk.s?.id ?? null : null); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, [desk]);
  const makePptx = async (seal: Seal = (b) => b, only?: string) => {
    setMaking(true); const whole = desk.deck.read(), what = only ? onlyShow(whole, only) : whole;
    try { const { exportPptx } = await import('@baobab/slides/pptx'); download(new Blob([await seal(await exportPptx(what, { asset: (h) => assetBytes(file, h), author: user.name, fit: (a, b) => fits.get(`${a}:${b}`) })) as Uint8Array<ArrayBuffer>], { type: PPTX }), `${only ? what.meta.title.replace(/[\\/:*?"<>|]/g, ' ') : meta.title}.pptx`); } catch (e) { toast(messageOf(e), { error: true }); } finally { setMaking(false); }
  };
  const makePdf = async (seal: Seal = (b) => b) => {
    setMaking(true);
    try { if (!(await session.whenSaved(state.connected ? 8000 : 0))) throw new ApiError(0, 'offline', t('Making a PDF needs a connection. You can also use Print and choose “Save as PDF”.')); download(new Blob([await seal(new Uint8Array(await (await request('GET', `/files/${file}/export?format=pdf`)).arrayBuffer())) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${meta.title}.pdf`); } catch (e) { toast(messageOf(e), { error: true, action: { label: t('Print'), run: () => print('slides') } }); } finally { setMaking(false); }
  };
  const putPicture = async (blob: Blob, into?: string) => {
    try {
      const { bytes } = await preparePicture(blob), bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>])), asset = await keepAsset(file, bytes), old = into && desk.s?.items.find((i) => i.id === into);
      if (old) { const f = Math.min(old.w / bitmap.width, old.h / bitmap.height), w = bitmap.width * f, h = bitmap.height * f; desk.set({ [into]: { asset, crop: undefined, w, h, x: old.x + (old.w - w) / 2, y: old.y + (old.h - h) / 2 } }); return; }
      // An empty place for a picture on this slide is used first.
      const place = desk.master ? undefined : desk.s?.items.find((i) => i.kind === 'picture' && !i.asset); if (place && into === undefined) { await putPicture(blob, place.id); return; }
      const f = Math.min(1, (show.size.w * 0.6) / bitmap.width, (show.size.h * 0.7) / bitmap.height); desk.add([{ kind: 'picture', asset, ...desk.place(Math.round(bitmap.width * f), Math.round(bitmap.height * f)) } as Omit<Slide['items'][number], 'id'>]);
    } catch (e) { toast(messageOf(e), { error: true }); }
  };
  const putMedia = async (blob: Blob) => {
    const done = blob.size > 4_000_000 ? toast(t('Opening it…'), { stay: true }) : null;
    try {
      const m = await readMedia(blob), asset = await keepAsset(file, new Uint8Array(await m.poster.arrayBuffer())), media = { asset: await keepAsset(file, m.bytes), ...(m.sound ? { sound: 1 as const } : {}), ...(m.len ? { len: m.len } : {}) };
      const hole = m.sound || desk.master ? undefined : desk.s?.items.find((i) => i.kind === 'picture' && !i.asset), room = hole ?? { w: show.size.w * 0.6, h: show.size.h * 0.7 }, f = m.sound ? 1 : Math.min(room.w / m.w, room.h / m.h), w = Math.round(m.w * f), h = Math.round(m.h * f);
      if (hole) { desk.set({ [hole.id]: { asset, media, crop: undefined, w, h, x: hole.x + (hole.w - w) / 2, y: hole.y + (hole.h - h) / 2 } }); desk.select([hole.id]); } else desk.add([{ kind: 'picture', asset, media, ...desk.place(w, h, m.sound) } as Omit<Slide['items'][number], 'id'>]);
      setPanel('format');
    } catch (e) { toast(messageOf(e), { error: true }); } finally { done?.(); }
  };
  const putPoster = async (id: string, b: Blob) => { try { desk.set({ [id]: { asset: await keepAsset(file, new Uint8Array(await b.arrayBuffer())) } }); } catch (e) { toast(messageOf(e), { error: true }); } };
  const pickMedia = async () => { const f = await pickFile(MEDIA_ACCEPT); if (f) await putMedia(f); };
  /** A logo stands at the top right of every slide. */
  const pickLogo = async () => {
    const f = await pickFile('image/png,image/jpeg,image/gif,image/webp'); if (!f) return;
    try { const { bytes } = await preparePicture(f), b = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>])), asset = await keepAsset(file, bytes), k = Math.min(170 / b.width, 64 / b.height), w = Math.round(b.width * k), h = Math.round(b.height * k); desk.enterMasters(); desk.add([{ kind: 'picture', asset, x: show.size.w - w - 40, y: 24, w, h, alt: t('Logo') } as Omit<Slide['items'][number], 'id'>]); toast(masterOf(desk.show, 'title')?.plain ? t('The logo stands on every slide but the title slides now.') : t('The logo stands on every slide now. Drag it to its place.')); } catch (e) { toast(messageOf(e), { error: true }); }
  };
  const pickPicture = async (into?: string) => { const f = await pickFile('image/png,image/jpeg,image/gif,image/webp'); if (f) await putPicture(f, into); };

  const onCopy = (e: React.ClipboardEvent, cut: boolean) => { if (typing(e.target)) return; const slides = !!(e.target as Element).closest('.thumbs'), o = slides ? desk.copySlides(cut && editable) : desk.copyItems(cut && editable); if (!o) return; e.preventDefault(); e.clipboardData.setData('text/plain', o.text); e.clipboardData.setData('text/html', pack(o)); };
  const takeIn = (html: string, text: string, files: File[]): void => {
    const pictures = files.filter((f) => f.type.startsWith('image/')), m = new RegExp(`${MARK}="([^"]*)"`).exec(html); if (m) { try { if (desk.paste(JSON.parse(decodeURIComponent(m[1]!)))) return; } catch { /* Not ours after all. */ } }
    const charts = m ? [] : chartsFrom(html); if (charts.length) { desk.add(charts.map(({ chart, diagram, w, h, alt }) => { const k = Math.min(1.5, 1100 / w, 560 / h); return { ...(diagram ? { kind: 'diagram', ...cleanDiagram(diagram) } : { kind: 'chart', ...chart }), alt, ...desk.place(Math.round(w * k), Math.round(h * k)) } as Omit<Slide['items'][number], 'id'>; })); return; }
    const films = files.filter((f) => /^(video|audio)\//.test(f.type)); if (films.length) { void (async () => { for (const f of films) await putMedia(f); })(); return; }
    if (pictures.length) { for (const f of pictures) void putPicture(f); return; } desk.pasteText(text);
  };
  const onPaste = (e: React.ClipboardEvent) => { if (typing(e.target) || !editable) return; e.preventDefault(); takeIn(e.clipboardData.getData('text/html'), e.clipboardData.getData('text/plain'), [...e.clipboardData.files]); };
  const menuCopy = async (cut: boolean) => { const o = desk.copyItems(cut); if (o) try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([o.text], { type: 'text/plain' }), 'text/html': new Blob([pack(o)], { type: 'text/html' }) })]); } catch { toast(t('The browser does not allow this button to copy. Press Ctrl+C instead.')); } };
  const menuPaste = async () => { try { const [i] = await navigator.clipboard.read(); if (!i) return; const get = async (k: string) => (i.types.includes(k) ? await (await i.getType(k)).text() : ''), pic = i.types.find((k) => k.startsWith('image/')); takeIn(await get('text/html'), await get('text/plain'), pic ? [new File([await i.getType(pic)], 'picture', { type: pic })] : []); } catch { toast(t('The browser does not allow this button to read the clipboard. Press Ctrl+V instead.')); } };

  /** The list of the diagram stands beside the slide, ready to be written in. */
  const diagram = () => { setPanel('format'); setTimeout(() => document.querySelector<HTMLTextAreaElement>('.diagram-edit textarea')?.focus(), 60); };
  const comment = () => { setPanel('comments'); setWriting(true); };
  /** Keys that mean the same on the stage and in the list of slides. */
  const common = (e: KeyboardEvent): boolean => {
    const k = e.key, ctrl = e.ctrlKey || e.metaKey, take = (f: () => void) => { e.preventDefault(); f(); return true; };
    if (k === 'F5') return take(() => present(e.shiftKey ? desk.s?.id ?? null : null)); if (ctrl && e.altKey && e.code === 'KeyM' && editable && desk.s && !desk.master) return take(comment); if (!ctrl || e.altKey) return false; const l = k.toLowerCase();
    if (l === 's') return take(() => toast(state.connected ? t('Baobab saves as you type.') : t('Saved on this device. It is sent when you are online again.'))); if (l === 'p') return take(() => print('slides')); if (!editable) return false;
    if (l === 'z') return take(() => (e.shiftKey ? desk.redo() : desk.undo())); if (l === 'y') return take(() => desk.redo()); if (l === 'm') return take(() => desk.addSlide(desk.s?.layout === 'title' || !desk.s ? 'content' : desk.s.layout)); return false;
  };
  const key = (e: KeyboardEvent) => {
    const letter = e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' '; if (desk.editing) { if (letter || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); desk.early += e.key === 'Enter' ? '\n' : e.key; } else if (e.key === 'Escape') desk.done(); return; }
    // Typing with something chosen writes in it.
    if (letter && editable && desk.one?.kind === 'shape') { e.preventDefault(); const { id } = desk.one; desk.edit(id); if (desk.editing) desk.early = e.key; return; }
    if (common(e)) return; const k = e.key, ctrl = e.ctrlKey || e.metaKey, take = (f: () => void) => { e.preventDefault(); f(); }, arrow = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[k];
    if (k === 'Tab') { if (leaving.current) return; if (desk.cycle(e.shiftKey ? -1 : 1)) e.preventDefault(); return; }
    if (k === 'Escape') { if (desk.choosing) { desk.choose(false); return; } if (desk.cropping || desk.drawing) desk.done(); else { if (!desk.sel.length && desk.master) return desk.leaveMasters(); if (!desk.sel.length) leaving.current = true; desk.select([]); } return; } leaving.current = false;
    if (k === 'PageDown') return take(() => desk.step(1)); if (k === 'PageUp') return take(() => desk.step(-1)); if (ctrl && k.toLowerCase() === 'a') return take(() => desk.selectAll());
    if (!desk.sel.length) { if (arrow && !ctrl) take(() => desk.step(arrow[0] + arrow[1])); return; } if (!editable) return;
    if (arrow) return take(() => { const d = ctrl ? 1 : 8; desk.set(Object.fromEntries(desk.items.map((i) => [i.id, e.shiftKey && i.kind !== 'table' ? { w: Math.max(4, i.w + arrow[0] * d), h: Math.max(i.kind === 'line' ? 0 : 4, i.h + arrow[1] * d) } : { x: i.x + arrow[0] * d, y: i.y + arrow[1] * d }]))); });
    if (k === 'Enter' || k === 'F2') return take(() => { const i = desk.one; if (desk.cropping) desk.done(); else if (i?.kind === 'picture' && !i.asset) void pickPicture(i.id); else if (i) desk.edit(i.id); });
    if (k === 'Delete' || k === 'Backspace') return take(() => desk.remove()); if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) return take(() => { const b = document.getElementById(`item-${desk.sel[0]}`)?.getBoundingClientRect(); setMenu({ x: b?.left ?? 200, y: b?.top ?? 200 }); });
    if (ctrl && !e.altKey) { const l = k.toLowerCase(), m = ({ b: 'b', i: 'i', u: 'u' } as const)[l as 'b']; if (m) return take(() => desk.mark(m)); if (l === 'd') return take(() => desk.duplicate()); if (l === 'g') return take(() => (e.shiftKey ? desk.ungroup() : desk.group())); if (e.code === 'BracketRight') return take(() => desk.arrange(e.shiftKey ? 'front' : 'forward')); if (e.code === 'BracketLeft') return take(() => desk.arrange(e.shiftKey ? 'back' : 'backward')); if (l === '>' || (e.shiftKey && l === '.')) return take(() => desk.grow(1)); if (l === '<' || (e.shiftKey && l === ',')) return take(() => desk.grow(-1)); if (l === 'l' || l === 'e' || l === 'r') return take(() => desk.para({ align: ({ l: undefined, e: 'center', r: 'right' } as const)[l] })); }
  };
  const toggle = (p: Panel) => setPanel(panel === p ? null : p), theirs = others.filter((o) => o.slide === s?.id);
  return (
    <div className="writer slides" onCopy={(e) => onCopy(e, false)} onCut={(e) => onCopy(e, true)} onPaste={onPaste} onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { const f = [...e.dataTransfer.files]; if (!f.length) return; e.preventDefault(); if (editable) takeIn('', '', f); }}>
      <FileBar session={session} state={state} user={user} usual="Untitled presentation" making={making}
        extra={<span className="present"><Button look="gold" icon={<Play />} onClick={() => present(null)} title={t('Present from the first slide (F5)')}>{t('Present')}</Button><Popover menu align="right" label={t('Ways to present')} button={<Icon />}>{() => <><MenuItem icon={<Play />} hint="F5" onClick={() => present(null)}>{t('From the first slide')}</MenuItem><MenuItem icon={<Play />} hint="Shift F5" onClick={() => present(s?.id ?? null)}>{t('From this slide')}</MenuItem><MenuItem icon={<MonitorUp />} onClick={() => openSpeaker(file)}>{t('Open the speaker window')}</MenuItem><hr />{(show.shows ?? []).filter((w) => w.slides.length).map((w) => <MenuItem key={w.id} icon={<Play />} hint={String(w.slides.length)} onClick={() => present(null, w.id)}>{w.name}</MenuItem>)}{(editable || !!show.shows?.length) && <><MenuItem icon={<ListVideo />} onClick={() => { desk.done(); desk.leaveMasters(); setChoosing(true); }}>{t('Shows with some of the slides')}</MenuItem><hr /></>}<MenuItem icon={<Clapperboard />} onClick={() => { desk.done(); desk.leaveMasters(); setFilming({}); }}>{t('Save the show as a film')}</MenuItem>{editable && <><MenuItem icon={<Mic />} onClick={() => { desk.done(); desk.leaveMasters(); setAsking(true); }}>{t('Record the show')}</MenuItem>{isRecorded(desk.slides) && <MenuItem icon={<MicOff />} onClick={() => { forget(desk.deck); toast(t('The recording and the times are gone.'), { action: { label: t('Undo'), run: () => desk.deck.undoer.undo() } }); }}>{t('Take the recording away')}</MenuItem>}</>}</>}</Popover></span>}
        downloads={<><MenuItem icon={<Icon />} onClick={() => void makePptx()}>{t('PowerPoint presentation (.pptx)')}</MenuItem><MenuItem icon={<LockKeyhole />} onClick={() => void withPassword({ name: t('PowerPoint presentation (.pptx)'), save: makePptx }, makePdf)}>{t('Locked with a password…')}</MenuItem><MenuItem icon={<Download />} onClick={() => void makePdf()}>{t('PDF')}</MenuItem><MenuItem icon={<Printer />} onClick={() => print('slides')} hint="Ctrl P">{t('Print the slides')}</MenuItem><MenuItem icon={<Printer />} onClick={() => print('notes')}>{t('Print with notes')}</MenuItem><MenuItem icon={<Printer />} onClick={() => print('six')}>{t('Print handouts, six on a page')}</MenuItem>
          {info?.original && <MenuItem icon={<FileText />} onClick={() => saveOriginal(file, info)}>{t('The file it was imported from')}</MenuItem>}</>} />
      {editable ? <Toolbar desk={desk} onPicture={() => void pickPicture()} onMedia={() => void pickMedia()} onRecord={() => setVoice(true)} onLink={() => setLink(true)} onDiagram={diagram} onTable={() => { setPanel('format'); setTimeout(() => document.querySelector<HTMLElement>('.skins [aria-pressed=true]')?.focus(), 60); }} /> : <ReadingNotice info={info} />}
      {desk.master && <MasterBar desk={desk} />}
      <ImportNotes file={file} />
      <div className="desk">
        {desk.master ? <MasterThumbs desk={desk} show={desk.show} /> : <Thumbs desk={desk} show={show} others={others} onKey={common} />}
        <div className="stage">
          {desk.choosing && <Choosing n={desk.sel.length} onDone={() => { desk.choose(false); back(); }} />}
          {hears === 'slide' && editable && s && !desk.master && !showing && <Suspense fallback={null}><Dictate desk={desk} onClose={() => { setHears(null); if (desk.writing) desk.writing.commands.focus(); else back(); }} /></Suspense>}
          <div ref={area} className="stage-area" onPointerDown={(e) => { if (e.target === e.currentTarget && !desk.choosing) desk.select([]); }}>{s ? <Canvas key={s.id} desk={desk} show={desk.show} slide={s} scale={scale} others={theirs} focus={focus} onKey={key} onPicture={(id) => void pickPicture(id)} onDiagram={diagram} onMenu={(x, y) => setMenu({ x, y })} onTalk={() => setPanel('comments')} ways={panel === 'animation'} />
            : <div className="empty"><Icon /><p>{t('There are no slides yet.')}</p>{editable && <Button look="primary" icon={<Plus />} onClick={() => desk.addSlide('title')}>{t('Add a slide')}</Button>}</div>}</div>
          {s && !desk.master && <Notes key={s.id} value={s.notes} editable={editable} hears={hears === 'notes'} onHears={(on) => setHears(on ? 'notes' : null)} onChange={(n) => desk.deck.setNotes(s.id, n)} />}
        </div>
        {panel && !(desk.master && !SHARED.has(panel)) && <aside className="panel-side"><header><h2>{{ comments: t('Comments'), design: t('Design'), format: t('Format'), animation: t('Animation'), versions: t('Versions') }[panel]}</h2><IconButton label={t('Close')} onClick={() => setPanel(null)}><X /></IconButton></header>
          {panel === 'versions' ? <Versions<Presentation> session={session} editable={editable} connected={state.connected} preview={(c) => <VersionView content={c} file={file} />} restore={(c) => desk.deck.replace(cleanPresentation(c))} /> : panel === 'comments' ? <CommentsPanel desk={desk} user={user} owner={role === 'owner'} writing={writing} onWriting={setWriting} /> : <fieldset disabled={!editable}>{panel === 'design' ? <DesignPanel desk={desk} onLogo={() => void pickLogo()} /> : panel === 'format' ? <FormatPanel desk={desk} onReplace={(id) => void pickPicture(id)} onPoster={(id, b) => void putPoster(id, b)} /> : <AnimationPanel desk={desk} onPlay={() => present(s?.id ?? null)} />}</fieldset>}
        </aside>}
        <nav className="rail" aria-label={t('Panels')}>
          <IconButton label={t('Design')} active={panel === 'design'} onClick={() => toggle('design')}><Paintbrush /></IconButton><IconButton label={t('Format')} active={panel === 'format'} onClick={() => toggle('format')}><SlidersHorizontal /></IconButton>{!desk.master && <><IconButton label={t('Animation')} active={panel === 'animation'} onClick={() => toggle('animation')}><PanelsTopLeft /></IconButton><IconButton label={t('Comments')} active={panel === 'comments'} onClick={() => toggle('comments')}><MessageSquare /></IconButton><IconButton label={t('Versions')} active={panel === 'versions'} onClick={() => toggle('versions')}><History /></IconButton>{editable && s && <IconButton label={t('Dictate')} active={hears === 'slide'} onMouseDown={(e) => e.preventDefault()} onClick={() => setHears(hears === 'slide' ? null : 'slide')}><Speech /></IconButton>}</>}
        </nav>
      </div>
      <footer className="status"><span>{desk.master ? `${t('Master slides')}: ${pageName(pageOf(s!.id)!, desk.show)}` : s ? t('Slide {n} of {m}', { n: desk.index + 1, m: show.slides.length }) : t('No slides')}</span><span className="space" /><label>{t('Zoom')} <select aria-label={t('Zoom')} value={zoom ?? 'fit'} onChange={(e) => setZoom(e.target.value === 'fit' ? null : Number(e.target.value))}><option value="fit">{t('Fit')} ({Math.round(fit * 100)}%)</option>{[0.5, 0.75, 1, 1.5, 2].map((z) => <option key={z} value={z}>{z * 100}%</option>)}</select></label></footer>
      {menu && <Floating at={menu} onClose={() => { setMenu(null); back(); }}>{desk.sel.length ? <><MenuItem icon={<Scissors />} hint="Ctrl X" onClick={() => void menuCopy(true)}>{t('Cut')}</MenuItem><MenuItem icon={<Copy />} hint="Ctrl C" onClick={() => void menuCopy(false)}>{t('Copy')}</MenuItem></> : null}<MenuItem icon={<ClipboardPaste />} hint="Ctrl V" onClick={() => void menuPaste()}>{t('Paste')}</MenuItem>{desk.sel.length ? <><MenuItem icon={<SquarePlus />} hint="Ctrl D" onClick={() => desk.duplicate()}>{t('Duplicate')}</MenuItem><MenuItem icon={<Trash2 />} hint="Del" onClick={() => desk.remove()}>{t('Delete')}</MenuItem><hr /><ArrangeMenu desk={desk} /><hr />{desk.pair && <MenuItem icon={<Workflow />} onClick={() => desk.connect()}>{t('Connect the two chosen things')}</MenuItem>}{desk.one && !desk.master && <MenuItem icon={<MessageSquarePlus />} hint="Ctrl Alt M" onClick={comment}>{t('Comment')}</MenuItem>}{!desk.master && <MenuItem icon={<PanelsTopLeft />} onClick={() => setPanel('animation')}>{t('Animation')}</MenuItem>}<MenuItem icon={<SlidersHorizontal />} onClick={() => setPanel('format')}>{t('Size, place and description')}</MenuItem></> : <><hr /><MenuItem icon={<FileImage />} onClick={() => void pickPicture()}>{t('Picture')}</MenuItem><MenuItem icon={<Film />} onClick={() => void pickMedia()}>{t('Sound or video')}</MenuItem><MenuItem icon={<Paintbrush />} onClick={() => setPanel('design')}>{t('Background and theme')}</MenuItem></>}</Floating>}
      {voice && <Recorder onClose={() => setVoice(false)} onDone={(b) => { setVoice(false); void putMedia(b); }} />}
      {link && <LinkDialog desk={desk} onClose={() => setLink(false)} />}
      {asking && <TakeStart deck={desk.deck} here={desk.s?.id ?? null} onClose={() => setAsking(false)} onStart={(take, from) => { setAsking(false); setShowing({ from, take }); }} />}
      {choosing && <Suspense fallback={null}><OwnShows desk={desk} onClose={() => { setChoosing(false); back(); }} onPlay={(id) => { setChoosing(false); present(null, id); }} onPrint={printShow} onSave={(id) => void makePptx(undefined, id)} onFilm={(own) => { setChoosing(false); setFilming({ own }); }} /></Suspense>}
      {filming && <FilmStart slides={filming.own ? onlyShow(show, filming.own).slides : desk.slides} onClose={() => setFilming(null)} onStart={(film) => { const { own } = filming; setFilming(null); setShowing({ from: own ? null : filmed(desk.slides)[0]?.id ?? null, own, film }); }} />}
      {reel && <FilmDone reel={reel} name={meta.title} owner={user.id} onClose={() => setReel(null)} />}
      {taken && <TakeDone deck={desk.deck} file={file} parts={taken} onClose={() => setTaken(null)} onPlay={() => present(taken[0]?.slide ?? null)} />}
      {showing && <Show deck={desk.deck} file={file} from={showing.from} own={showing.own} take={showing.take} film={showing.film} onClose={(last) => { setShowing(null); void showing.take?.end().then((l) => { if (l.length) setTaken(l); }); void showing.film?.end().then((r) => { if (r) setReel(r); }); if (last !== desk.s?.id && desk.slides.some((x) => x.id === last)) desk.go(last); setTimeout(back); }} />}
      {paper && <Printed show={part ? onlyShow(show, part) : show} file={file} paper={paper} />}
    </div>
  );
}
const typing = (e: EventTarget) => !!(e as Element).closest?.('input, textarea, select, [contenteditable=true]');
const pack = (o: { clip: { items?: Slide['items'] }; text: string }) => `<div ${MARK}="${encodeURIComponent(JSON.stringify(o.clip))}">${(o.clip.items ?? []).map((i) => (i.kind === 'diagram' ? `<p>${drawnHtml(wordDiagramOf(cleanDiagram(i)), Math.min(620, i.w), (Math.min(620, i.w) * i.h) / i.w, i.alt)}</p>` : i.kind === 'chart' ? `<p>${chartHtml(i, Math.min(620, i.w), Math.min(620, i.w) * i.h / i.w, i.alt)}</p>` : '')).join('')}${o.text.replace(/&/g, '&amp;').replace(/</g, '&lt;').split('\n').map((l) => `<p>${l}</p>`).join('')}</div>`;

function useOthers(session: DocSession): Other[] {
  const [list, setList] = useState<Other[]>([]);
  useEffect(() => {
    const f = () => setList([...session.awareness.getStates()].flatMap(([id, x]) => { const at = x.at as { slide?: unknown; items?: unknown } | undefined, u = x.user as { name?: unknown; color?: unknown } | undefined; return id === session.doc.clientID || typeof at?.slide !== 'string' ? [] : [{ slide: at.slide, items: Array.isArray(at.items) ? at.items.slice(0, 50).map(String) : [], name: String(u?.name ?? '').slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(String(u?.color)) ? String(u!.color) : '#1f4d8f' }]; }));
    f(); session.awareness.on('change', f); return () => session.awareness.off('change', f);
  }, [session]);
  return list;
}

function Thumbs({ desk, show, others, onKey }: { desk: SlideDesk; show: Presentation; others: Other[]; onKey: (e: KeyboardEvent) => boolean }) {
  const list = useRef<HTMLUListElement>(null), [drop, setDrop] = useState<number | null>(null), [menu, setMenu] = useState<Spot | null>(null), now = desk.s?.id, chosen = desk.chosen, W = 168;
  useEffect(() => { list.current?.querySelector(`[data-slide="${now}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [now]);
  const key = (e: KeyboardEvent) => {
    if (onKey(e)) return; const ctrl = e.ctrlKey || e.metaKey, take = (f: () => void) => { e.preventDefault(); f(); }, by = ({ ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 } as Record<string, 1 | -1>)[e.key], all = desk.slides;
    if (by) return take(() => { if (ctrl || e.altKey) { if (desk.editable) desk.shiftSlides(by); } else if (e.shiftKey) { const n = all[desk.index + by]; if (n) { const has = desk.picked.includes(n.id); desk.picked = has ? desk.picked.slice(0, -1) : [...desk.picked, n.id]; desk.tell(); } } else desk.step(by); });
    if (e.key === 'Home') return take(() => desk.go(all[0]!.id)); if (e.key === 'End') return take(() => desk.go(all.at(-1)!.id)); if (ctrl && e.key.toLowerCase() === 'a') return take(() => { desk.picked = all.map((s) => s.id); desk.tell(); });
    if (!desk.editable) return; if (e.key === 'Delete' || e.key === 'Backspace') return take(() => desk.removeSlides()); if (ctrl && e.key.toLowerCase() === 'd') return take(() => desk.duplicateSlides()); if (e.key === 'Enter') return take(() => desk.addSlide(desk.s?.layout === 'title' ? 'content' : desk.s?.layout ?? 'content'));
  };
  const press = (e: React.PointerEvent, s: Slide) => {
    if (e.button !== 0) return; list.current!.focus({ preventScroll: true }); const how = e.ctrlKey || e.metaKey ? 'add' : e.shiftKey ? 'until' : 'only'; if (how !== 'only' || !chosen.includes(s.id)) desk.go(s.id, how); if (e.pointerType === 'touch') { desk.go(s.id); return; } let at: number | null = null;
    follow(e, 1, (_x, _y, m) => { if (!desk.editable || how !== 'only') return; const flat = getComputedStyle(list.current!).flexDirection === 'row', boxes = [...list.current!.querySelectorAll('[data-slide]')].map((x) => x.getBoundingClientRect()); at = boxes.filter((b) => (flat ? m.clientX > b.left + b.width / 2 : m.clientY > b.top + b.height / 2)).length; setDrop(at); const r = list.current!.getBoundingClientRect(); list.current!.scrollBy(0, m.clientY < r.top + 30 ? -16 : m.clientY > r.bottom - 30 ? 16 : 0); }, (moved) => { setDrop(null); if (moved && at !== null) desk.dropSlides(at); else if (how === 'only') desk.go(s.id); });
  };
  const hidden = desk.slides.filter((s) => chosen.includes(s.id)).every((s) => s.hidden), n = chosen.length;
  return (
    <div className="thumbs">
      <ul ref={list} role="listbox" tabIndex={0} aria-multiselectable="true" aria-label={t('Slides')} aria-activedescendant={now && `slide-${now}`} onKeyDown={key} onContextMenu={(e) => { if (!desk.editable) return; e.preventDefault(); const id = (e.target as Element).closest<HTMLElement>('[data-slide]')?.dataset.slide; if (id && !chosen.includes(id)) desk.go(id); setMenu({ x: e.clientX, y: e.clientY }); }}>
        {show.slides.map((s, i) => { const here = others.filter((o) => o.slide === s.id); return (
          <li key={s.id} id={`slide-${s.id}`} data-slide={s.id} role="option" aria-selected={chosen.includes(s.id)} data-now={s.id === now} data-hidden={s.hidden} data-drop={drop === i ? 'before' : drop === show.slides.length && i === drop - 1 ? 'after' : undefined} onPointerDown={(e) => press(e, s)}>
            <span className="sr">{t('Slide {n}', { n: i + 1 })}{slideName(s) && `: ${slideName(s)}`}{s.hidden && `, ${t('skipped')}`}{openTalks(s).length > 0 && `, ${t('{n} comments', { n: openTalks(s).length })}`}</span><span className="n" aria-hidden="true">{i + 1}{s.hidden && <EyeOff />}</span><div aria-hidden="true"><Thumb slide={s} show={show} file={desk.file} w={W} /></div>{openTalks(s).length > 0 && <span className="talks" aria-hidden="true"><MessageSquare />{openTalks(s).length}</span>}{here.length > 0 && <span className="here" aria-hidden="true">{here.slice(0, 3).map((o) => <i key={o.name} title={o.name} style={{ background: o.color }} />)}</span>}
          </li>); })}
      </ul>
      {desk.editable && <Popover label={t('Add a slide')} className="wide-button add-slide" button={<><Plus /><span>{t('Add a slide')}</span></>}>{(close) => <Layouts desk={desk} onPick={(l) => { close(); desk.addSlide(l); }} />}</Popover>}
      {menu && <Floating at={menu} onClose={() => { setMenu(null); list.current?.focus({ preventScroll: true }); }}>
        <MenuItem icon={<Plus />} hint="Ctrl M" onClick={() => desk.addSlide('content')}>{t('New slide')}</MenuItem><MenuItem icon={<Copy />} hint="Ctrl D" onClick={() => desk.duplicateSlides()}>{n > 1 ? t('Duplicate {n} slides', { n }) : t('Duplicate')}</MenuItem><MenuItem icon={hidden ? <Eye /> : <EyeOff />} onClick={() => desk.deck.setSlide(chosen, { hidden: hidden ? undefined : 1 })}>{hidden ? t('Show while presenting') : t('Skip while presenting')}</MenuItem>
        <MenuItem icon={<ArrowUp />} hint="Ctrl ↑" onClick={() => desk.shiftSlides(-1)}>{t('Move up')}</MenuItem><MenuItem icon={<ArrowDown />} hint="Ctrl ↓" onClick={() => desk.shiftSlides(1)}>{t('Move down')}</MenuItem><hr /><MenuItem icon={<Trash2 />} hint="Del" onClick={() => desk.removeSlides()}>{n > 1 ? t('Delete {n} slides', { n }) : t('Delete')}</MenuItem></Floating>}
    </div>
  );
}

const Dictate = lazy(() => import('./Dictate.tsx')), OwnShows = lazy(() => import('./OwnShows.tsx'));
const DictateField = lazy(() => import('../aloud/Field.tsx'));
/** What the speaker sees while presenting. Dictation stays open from slide to slide. */
function Notes({ value, editable, hears, onHears, onChange }: { value: string; editable: boolean; hears: boolean; onHears: (on: boolean) => void; onChange: (s: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  return <div className="notes-side">{hears && editable && <Suspense fallback={null}><DictateField of={box} onClose={() => { onHears(false); box.current?.focus(); }} /></Suspense>}<textarea ref={box} className="notes-box" aria-label={t('Notes for the speaker')} placeholder={editable ? t('Notes for the speaker. Only you see them while presenting.') : t('No notes on this slide.')} readOnly={!editable} value={value} maxLength={50_000} onChange={(e) => onChange(e.target.value)} />{editable && <IconButton label={t('Dictate the notes')} active={hears} onClick={() => onHears(!hears)}><Speech /></IconButton>}</div>;
}

function LinkDialog({ desk, onClose }: { desk: SlideDesk; onClose: () => void }) {
  const e = desk.editor ?? desk.cellWords, [url, setUrl] = useState(() => (e?.getAttributes('link').href as string | undefined) ?? ''), [wrong, setWrong] = useState(''), had = useMemo(() => !!e?.isActive('link'), [e]);
  const save = () => { const href = goodLink(url.trim()); if (!href) { setWrong(t('Write a web address, such as www.example.org, or an email address with mailto:.')); return; } if (e) { if (e.state.selection.empty && !e.isActive('link')) e.chain().focus().insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href } }] }).run(); else e.chain().focus().extendMarkRange('link').setMark('link', { href }).run(); } onClose(); };
  return <Dialog title={t('Link')} onClose={onClose}><form onSubmit={(x) => { x.preventDefault(); save(); }}><Field label={t('Address')} autoFocus value={url} error={wrong} onChange={(x) => { setUrl(x.target.value); setWrong(''); }} /><footer>{had && <Button onClick={() => { e?.chain().focus().extendMarkRange('link').unsetMark('link').run(); onClose(); }}>{t('Remove link')}</Button>}<Button look="primary" type="submit">{t('Save')}</Button></footer></form></Dialog>;
}

/** A menu at the mouse. */
function Floating({ at, onClose, children }: { at: Spot; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [place, setPlace] = useState<{ left: number; top: number } | null>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const el = ref.current!; setPlace({ left: Math.max(8, Math.min(at.x, innerWidth - el.offsetWidth - 8)), top: Math.max(8, Math.min(at.y, innerHeight - el.offsetHeight - 8)) }); requestAnimationFrame(() => el.querySelector<HTMLElement>('button:not(:disabled)')?.focus());
    const out = (e: PointerEvent) => { if (!el.contains(e.target as Node)) close.current(); }, key = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); close.current(); } if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); const l = [...el.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = l.indexOf(document.activeElement as HTMLElement); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length]?.focus(); } };
    addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); };
  }, [at]);
  return <div ref={ref} className="panel menu" role="menu" aria-label={t('More')} style={{ ...(place ?? { left: at.x, top: at.y }), maxHeight: 'calc(100dvh - 16px)', visibility: place ? 'visible' : 'hidden' }} onClick={() => onClose()}>{children}</div>;
}

function VersionView({ content, file }: { content: Presentation; file: string }) { const c = useMemo(() => cleanPresentation(content), [content]); return <div className="version-slides" tabIndex={0} role="region" aria-label={t('Slides')}>{c.slides.map((s) => <Thumb key={s.id} slide={s} show={c} file={file} w={250} />)}</div>; }

/** The slides on paper: one on a page, with notes below, or six on a page. */
function Printed({ show, file, paper }: { show: Presentation; file: string; paper: Paper }) {
  const { w, h } = show.size, page = paper === 'slides' ? `${w}px ${h}px` : 'A4', wide = paper === 'notes' ? 660 : 320;
  return <div className={`print-area print-${paper}`}><style>{`@page { size: ${page}; margin: ${paper === 'slides' ? 0 : '14mm'}; }`}</style>{show.slides.filter((s) => !s.hidden || paper !== 'slides').map((s, n) => <section key={s.id}><SlideView slide={s} show={show} file={file} scale={paper === 'slides' ? 1 : wide / w} />{paper !== 'slides' && <small>{n + 1}</small>}{paper === 'notes' && <p>{s.notes}</p>}</section>)}</div>;
}
