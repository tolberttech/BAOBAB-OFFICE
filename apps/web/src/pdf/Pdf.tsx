/** Reading and changing PDF files: pages, words, drawings, signatures, notes and forms. All of it works without a connection. */
import './look.css';
import { ArrowDown, ArrowUp, CalendarDays, Check, CopyPlus, EyeOff, FileOutput, FilePlus2, Highlighter, ImagePlus, LoaderCircle, Minus, MousePointer2, PanelLeft, Pencil, Plus, Redo2, RotateCcw, RotateCw, Save, ScanText, Search, Signature, StickyNote, Trash2, Type, Undo2, Volume2, X } from 'lucide-react';
import { TextLayer } from 'pdfjs-dist';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as Press, type ReactNode } from 'react';
import { sha256Hex } from '@baobab/docs';
import { pickFile } from '../actions.ts';
import type { PdfLock } from './lock.ts';
import { messageOf } from '../api.ts';
import { preparePicture } from '../assets.ts';
import { locale, t } from '../i18n.ts';
import { Button, Dialog, Field, IconButton, Popover, toast } from '../ui/kit.tsx';
import { LINE, linePath, spot, takePages, TICK, writePdf, type Mark, type PageOf, type Work } from './edit.ts';
import { blackOn, blackOut, isBlack, linesIn, placesOf } from './black.ts';
import type { Unseen } from './clean.ts';
import type { Reader } from '../ocr.ts';
import { draw, openPdf, type PDFDocumentProxy, type PDFPageProxy } from './read.ts';
import { pdfReader } from './aloud.ts';
import { ReadDialog } from '../ReadWords.tsx';
import { asPng, SignDialog } from './Sign.tsx';

const AloudBar = lazy(() => import('../aloud/Bar.tsx'));

type Tool = 'choose' | 'text' | 'ink' | 'light' | 'note' | 'black';
type Viewport = ReturnType<PDFPageProxy['getViewport']>;
interface Widget { name: string; type: 'text' | 'long' | 'check' | 'radio' | 'list'; rect: number[]; value: string; options: { exportValue: string; displayValue: string }[]; button: string; locked: boolean; max: number }
interface Sources { bytes: Uint8Array[]; docs: PDFDocumentProxy[] }
const COLORS = ['#0b1a33', '#1b4fb0', '#b3261e', '#16633a'], LIGHTS = ['#ffe066', '#9be7a8', '#9ad0ff', '#ffb3c7'], FONT = 'Helvetica, "Liberation Sans", Arial, sans-serif';
const pagesOf = (d: PDFDocumentProxy, src: number): PageOf[] => Array.from({ length: d.numPages }, (_, n) => ({ id: crypto.randomUUID(), src, n, turn: 0, marks: [] }));
let ruler: CanvasRenderingContext2D | null = null;
function measure(text: string, size: number, bold?: boolean): { w: number; h: number } { ruler ??= document.createElement('canvas').getContext('2d')!; ruler.font = `${bold ? '700 ' : ''}${size}px ${FONT}`; const lines = text.split('\n'); return { w: Math.max(size, ...lines.map((l) => ruler!.measureText(l).width)) + 1, h: lines.length * size * LINE }; }

export function PdfDesk({ bytes, name, editable, by, onSave: give, onTake: hand, onDirty, more }: { bytes: Uint8Array; name: string; editable: boolean; by: string; onSave?: (b: Uint8Array) => Promise<void>; /** Chosen pages become a file of their own. */ onTake?: (b: Uint8Array, what: 'pages' | 'black') => Promise<void>; /** Told when there are changes that are not saved. */ onDirty?: (yes: boolean) => void; more?: ReactNode }) {
  const [src, setSrc] = useState<Sources | null>(null), [problem, setProblem] = useState(''), [asking, setAsking] = useState<{ wrong: boolean; answer: (s: string | null) => void } | null>(null), [locked, setLocked] = useState(false);
  /** A file with a password is changed without it, and gets its lock back before it leaves this screen. */
  const lock = useRef<PdfLock | null>(null), pass = useRef(''), [guard, setGuard] = useState<{ owner: boolean } | null>(null), sealed = async (b: Uint8Array) => (lock.current ? (await import('./lock.ts')).lockAgain(b, lock.current) : b), onSave = give && (async (b: Uint8Array) => give(await sealed(b))), onTake = hand && (async (b: Uint8Array, what: 'pages' | 'black') => hand(await sealed(b), what));
  const [past, setPast] = useState<{ list: Work[]; at: number }>({ list: [{ pages: [], values: {} }], at: 0 }), [saved, setSaved] = useState(0), work = past.list[past.at]!, [saving, setSaving] = useState(false), fresh = useRef(bytes), [data, setData] = useState(bytes); useEffect(() => setData(bytes), [bytes]);
  const [tool, setTool] = useState<Tool>('choose'), [held, setHeld] = useState<string | null>(null), [writing, setWriting] = useState<string | null>(null), [color, setColor] = useState(COLORS[0]!), [light, setLight] = useState(LIGHTS[0]!), [signing, setSigning] = useState(false), [sure, setSure] = useState(false), [reading, setReading] = useState(false), pictures = useRef(new Map<string, Uint8Array>()), urls = useRef(new Map<string, string>());
  const [zoom, setZoom] = useState<number | null>(null), [side, setSide] = useState(innerWidth > 900), [picked, setPicked] = useState<Set<string>>(new Set()), [now, setNow] = useState(0), [finding, setFinding] = useState(false), [aloud, setAloud] = useState(false), [query, setQuery] = useState(''), [hits, setHits] = useState<number[]>([]), area = useRef<HTMLDivElement>(null), [wide, setWide] = useState(800), root = useRef<HTMLDivElement>(null);
  /** Typing in one field is one step to undo. */
  const field = useRef('');
  const can = editable && !locked, dirty = past.at !== saved, blacks = work.pages.reduce((n, p) => n + p.marks.filter(isBlack).length, 0);

  const ask = useCallback((wrong: boolean) => { setLocked(true); return new Promise<string | null>((answer) => setAsking({ wrong, answer: (s) => { pass.current = s ?? ''; setAsking(null); answer(s); } })); }, []);
  useEffect(() => {
    let gone = false; if (data === fresh.current && src) return; fresh.current = data; let doc: PDFDocumentProxy | null = null;
    openPdf(data, ask).then(async (d) => {
      doc = d; if (gone) { void d.loadingTask.destroy(); return; } let inside = data;
      if (((await d.getMetadata().catch(() => null))?.info as { EncryptFilterName?: string } | undefined)?.EncryptFilterName) {
        lock.current = null; const u = editable ? await import('./lock.ts').then((m) => m.unlockPdf(data, pass.current)).catch(() => null) : null; if (gone) return; if (u?.may) { inside = u.bytes; lock.current = u.lock; } setGuard(u?.may ? { owner: u.owner } : null); setLocked(!u?.may);
      } else if (data === bytes) { lock.current = null; setGuard(null); setLocked(false); }
      if (gone) return; setSrc({ bytes: [inside], docs: [d] }); setPast({ list: [{ pages: pagesOf(d, 0), values: {} }], at: 0 }); setSaved(0); setPicked(new Set()); setProblem(''); }, (e) => { if (!gone) setProblem(/password|destroyed/i.test(messageOf(e)) ? t('This PDF needs a password to open.') : t('This PDF is damaged and could not be opened.')); });
    return () => { gone = true; void doc?.loadingTask.destroy(); };
    // eslint-disable-next-line
  }, [data, ask]);
  useEffect(() => { const el = area.current; if (!el) return; const o = new ResizeObserver(() => setWide(el.clientWidth)); o.observe(el); return () => o.disconnect(); }, [!!src]);
  useEffect(() => { onDirty?.(dirty); }, [dirty]);
  useEffect(() => { if (!dirty) return; const f = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, [dirty]);
  useEffect(() => () => { for (const u of urls.current.values()) URL.revokeObjectURL(u); }, []);

  /** `quiet` changes the present state without a step that can be undone, for typing and dragging. */
  const change = useCallback((f: (w: Work) => Work, quiet = false) => setPast((p) => { const next = f(p.list[p.at]!); if (next === p.list[p.at]) return p; if (quiet) return { ...p, list: p.list.map((w, n) => (n === p.at ? next : w)) }; const list = [...p.list.slice(0, p.at + 1), next]; return { list, at: list.length - 1 }; }), []);
  const onPage = useCallback((id: string, f: (m: Mark[]) => Mark[], quiet = false) => change((w) => ({ ...w, pages: w.pages.map((p) => (p.id === id ? { ...p, marks: f(p.marks) } : p)) }), quiet), [change]);
  const step = (by: number) => { setWriting(null); setHeld(null); setPast((p) => ({ ...p, at: Math.max(0, Math.min(p.list.length - 1, p.at + by)) })); };
  const views = useRef(new Map<string, { el: HTMLElement; view: Viewport }>());
  /** Puts something in the middle of what is on the screen, chosen, so that it can be moved with the mouse or the arrow keys. */
  const place = (make: (at: { x: number; y: number; angle: number }) => Mark, w: number, h: number) => {
    const box = area.current!.getBoundingClientRect(), page = work.pages[now], v = page && views.current.get(page.id); if (!v) return; const r = v.el.getBoundingClientRect(), s = v.view.scale;
    const x = Math.max(4, Math.min(r.width - w * s - 4, box.left + box.width / 2 - r.left - (w * s) / 2)), y = Math.max(4, Math.min(r.height - h * s - 4, box.top + box.height / 2 - r.top - (h * s) / 2)), [px, py] = v.view.convertToPdfPoint(x, y) as [number, number], m = make({ x: px, y: py, angle: v.view.rotation });
    onPage(page.id, (all) => [...all, m]); setTool('choose'); setHeld(m.id); root.current?.querySelector<HTMLElement>('.pdf-area')?.focus({ preventScroll: true });
  };
  const url = (asset: string) => { const known = urls.current.get(asset); if (known) return known; const b = pictures.current.get(asset); if (!b) return ''; const u = URL.createObjectURL(new Blob([b as Uint8Array<ArrayBuffer>])); urls.current.set(asset, u); return u; };
  const putPicture = async (b: Uint8Array, wide: number) => { const id = await sha256Hex(b), map = await createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>])), w = Math.min(wide, map.width), h = (w * map.height) / map.width; pictures.current.set(id, b); place((at) => ({ ...at, id: crypto.randomUUID(), w, h, kind: 'picture', asset: id }), w, h); };
  const text = (words: string, size = 12) => { const { w, h } = measure(words, size); place((at) => ({ ...at, id: crypto.randomUUID(), w, h, kind: 'text', text: words, size, color }), w, h); };

  const means = () => ({ sources: src!.bytes, pictures: pictures.current, words: asPng });
  /** With black places the result is a file of its own: the old one stays as it is, and so do its versions. */
  const black = async () => { if (!onTake || saving || !src) return; setSure(false); setSaving(true); const at = past.at; try { const all = tidy(work); await onTake(await blackOut(await writePdf(all, means()), all.pages), 'black'); setSaved(at); } catch (e) { toast(messageOf(e), { error: true }); } finally { setSaving(false); } };
  const blackAll = async () => { if (!src) return; setSaving(true); try { const found = new Map<string, Mark[]>(); for (const p of work.pages) { const m = await placesOf(await src.docs[p.src]!.getPage(p.n + 1), p.turn, query); if (m.length) found.set(p.id, m); } const n = [...found.values()].flat().length; if (n) change((w) => ({ ...w, pages: w.pages.map((p) => (found.has(p.id) ? { ...p, marks: [...p.marks, ...found.get(p.id)!] } : p)) })); toast(n ? t('{n} places are black now. Look through the pages: words in pictures are not found.', { n }) : t('Not found'), n ? {} : { error: true }); } catch (e) { toast(messageOf(e), { error: true }); } finally { setSaving(false); } };
  const save = async () => { if (!onSave || saving || !src) return; if (blacks) { if (onTake) setSure(true); return; } setWriting(null); field.current = ''; setSaving(true); const at = past.at; try { const out = await writePdf(tidy(work), means()); await onSave(out); setSaved(at); toast(t('Saved. The PDF as it was is kept among its versions.')); } catch (e) { toast(messageOf(e), { error: true }); } finally { setSaving(false); } };
  /** Pages without words are read, and get the words behind their picture, where nobody sees them but every search finds them. */
  const readPages = async (reader: Reader, tell: (part: number) => void, stopped: () => boolean) => {
    const bare: PageOf[] = []; for (const p of work.pages) { const c = await (await src!.docs[p.src]!.getPage(p.n + 1)).getTextContent(); if (c.items.reduce((n, i) => n + ('str' in i ? i.str.trim().length : 0), 0) < 20) bare.push(p); }
    if (!bare.length) { toast(t('Every page has words that can be found already.')); setReading(false); return; } const found = new Map<string, Unseen[]>();
    for (const [i, p] of bare.entries()) {
      tell(i / bare.length); const page = await src!.docs[p.src]!.getPage(p.n + 1), one = page.getViewport({ scale: 1 }), v = page.getViewport({ scale: Math.min(300 / 72, Math.sqrt(16_000_000 / (one.width * one.height))), rotation: turned(page, p.turn) }), canvas = document.createElement('canvas');
      await (await draw(page, canvas, v.scale, p.turn, false)).promise; const got = await reader.read(canvas); canvas.width = canvas.height = 0; if (stopped()) return;
      if (got.words.length) found.set(p.id, got.words.map((w) => { const [x, y] = v.convertToPdfPoint(w.x, w.base) as [number, number]; return { text: w.room ? `${w.text} ` : w.text, x, y, angle: v.rotation, size: w.h / v.scale, width: (w.room || w.w) / v.scale }; }));
    }
    if (!found.size) { toast(t('No words were found.'), { error: true }); setReading(false); return; }
    const all = tidy(work), out = await writePdf({ ...all, pages: all.pages.map((p) => (found.has(p.id) ? { ...p, words: found.get(p.id)! } : p)) }, means()); if (stopped()) return; await onSave!(out); setData(out); setReading(false); toast(found.size === 1 ? t('The words of 1 page can be found and copied now.') : t('The words of {n} pages can be found and copied now.', { n: found.size }));
  };
  const addPdf = async () => { try { const f = await pickFile('.pdf'); if (!f) return; const b = new Uint8Array(await f.arrayBuffer()), d = await openPdf(b, async () => null), n = src!.docs.length; setSrc({ bytes: [...src!.bytes, b], docs: [...src!.docs, d] }); change((w) => ({ ...w, pages: [...w.pages.slice(0, now + 1), ...pagesOf(d, n), ...w.pages.slice(now + 1)] })); toast(t('Added after page {n}.', { n: now + 1 })); } catch (e) { toast(/password|destroyed/i.test(messageOf(e)) ? t('This PDF is protected with a password, so its pages cannot be added.') : t('This PDF is damaged and could not be opened.'), { error: true }); } };
  const takeOff = async () => { if (!onSave || saving) return; const was = lock.current; setSaving(true); const at = past.at; try { const out = await writePdf(tidy(work), means()); lock.current = null; await onSave(out); setGuard(null); setSaved(at); toast(t('Saved without a password. Everybody who gets this PDF can open it now.')); } catch (e) { lock.current = was; toast(messageOf(e), { error: true }); } finally { setSaving(false); } };
  const some = picked.size ? picked : new Set([work.pages[now]?.id ?? '']);
  const turn = (by: number) => change((w) => ({ ...w, pages: w.pages.map((p) => (some.has(p.id) ? { ...p, turn: p.turn + by } : p)) }));
  const removePages = () => { if (work.pages.length <= some.size) { toast(t('A PDF needs at least one page.'), { error: true }); return; } change((w) => ({ ...w, pages: w.pages.filter((p) => !some.has(p.id)) })); setPicked(new Set()); };
  const double = () => change((w) => ({ ...w, pages: w.pages.flatMap((p) => (some.has(p.id) ? [p, { ...p, id: crypto.randomUUID(), marks: p.marks.map((m) => ({ ...m, id: crypto.randomUUID() })) }] : [p])) }));
  const shift = (ids: Set<string>, to: number) => change((w) => { const moving = w.pages.filter((p) => ids.has(p.id)), rest = w.pages.filter((p) => !ids.has(p.id)), before = w.pages.slice(0, to).filter((p) => !ids.has(p.id)).length; return { ...w, pages: [...rest.slice(0, before), ...moving, ...rest.slice(before)] }; });
  const nudge = (by: number) => { const at = work.pages.map((p, n) => (some.has(p.id) ? n : -1)).filter((n) => n >= 0); if (by < 0 ? at[0]! > 0 : at.at(-1)! < work.pages.length - 1) { shift(some, by < 0 ? at[0]! - 1 : at.at(-1)! + 2); } };
  const take = async () => { if (!onTake || !src) return; try { const all = tidy(work), pages = all.pages.filter((p) => some.has(p.id)), out = await takePages(all, some, means()); await onTake(pages.some((p) => p.marks.some(isBlack)) ? await blackOut(out, pages) : out, 'pages'); setPicked(new Set()); } catch (e) { toast(messageOf(e), { error: true }); } };
  const jump = (n: number) => { const p = work.pages[n]; if (p) { views.current.get(p.id)?.el.scrollIntoView({ block: 'start' }); setNow(n); } };

  // Finding words: page by page, so a long file does not freeze the screen.
  useEffect(() => {
    const q = query.trim().toLowerCase(); if (!src || q.length < 2) { setHits([]); return; } let gone = false;
    const timer = setTimeout(async () => { const found: number[] = []; for (const [n, p] of work.pages.entries()) { const c = await (await src.docs[p.src]!.getPage(p.n + 1)).getTextContent(); if (gone) return; if (c.items.map((i) => ('str' in i ? i.str + (i.hasEOL ? ' ' : '') : '')).join('').toLowerCase().includes(q)) { found.push(n); if (found.length === 1) jump(n); setHits([...found]); } } if (!found.length) setHits([]); }, 250);
    return () => { gone = true; clearTimeout(timer); };
  }, [query, src, work.pages.length]);

  const here = useRef({ pages: work.pages, now }); here.current = { pages: work.pages, now };
  const reader = () => pdfReader({ pages: () => here.current.pages, now: () => here.current.now, view: (id) => views.current.get(id)?.el ?? null, area: area.current!, words: async (p) => { const page = await src!.docs[p.src]!.getPage(p.n + 1); return { items: (await page.getTextContent()).items, height: page.view[3]! }; } });

  const mark = work.pages.flatMap((p) => p.marks.map((m) => ({ page: p, m }))).find((x) => x.m.id === held) ?? null;
  const drop = () => { if (mark) { onPage(mark.page.id, (all) => all.filter((m) => m.id !== held)); setHeld(null); } };
  const key = (e: React.KeyboardEvent) => {
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), typing = (e.target as HTMLElement).matches('input, textarea, select');
    if (ctrl && e.altKey && e.code === 'Space') { e.preventDefault(); setAloud((on) => !on); return; }
    if (ctrl && k === 's') { e.preventDefault(); if (can) void save(); } else if (ctrl && k === 'f') { e.preventDefault(); setFinding(true); setTimeout(() => root.current?.querySelector<HTMLElement>('.pdf-find input')?.focus()); }
    else if (typing) return; else if (can && ctrl && k === 'z') { e.preventDefault(); step(e.shiftKey ? 1 : -1); } else if (can && ctrl && k === 'y') { e.preventDefault(); step(1); }
    else if (ctrl && (k === '=' || k === '+')) { e.preventDefault(); setZoom(Math.min(4, scale * 1.2)); } else if (ctrl && k === '-') { e.preventDefault(); setZoom(Math.max(0.25, scale / 1.2)); } else if (ctrl && k === '0') { e.preventDefault(); setZoom(null); }
    else if (mark && (k === 'delete' || k === 'backspace')) { e.preventDefault(); drop(); } else if (mark && k === 'escape') setHeld(null); else if (k === 'escape') setTool('choose'); else if (mark && k === 'enter' && (mark.m.kind === 'text' || mark.m.kind === 'note')) { e.preventDefault(); setWriting(mark.m.id); }
    else if (mark && k.startsWith('arrow')) { e.preventDefault(); const d = e.shiftKey ? 10 : 1, [x, y] = spot(mark.m, k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0, k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0); onPage(mark.page.id, (all) => all.map((m) => (m.id === held ? { ...m, x, y } : m))); }
  };
  // Saving, finding and undoing also answer when the bar above the PDF was used last.
  useEffect(() => { const f = (e: KeyboardEvent) => { if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && ('sfzy'.includes(e.key.toLowerCase()) || (e.altKey && e.code === 'Space')) && !root.current?.contains(e.target as Node) && !document.querySelector('dialog[open]') && !(e.target as HTMLElement).matches?.('input, textarea')) key(e as unknown as React.KeyboardEvent); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); });
  const [first, setFirst] = useState(612); useEffect(() => { const p = work.pages[0]; if (src && p) void src.docs[p.src]!.getPage(p.n + 1).then((x) => setFirst(x.getViewport({ scale: 1, rotation: (((x.rotate + p.turn) % 360) + 360) % 360 }).width)); }, [src, work.pages[0]?.id, work.pages[0]?.turn]);
  const scale = zoom ?? Math.min(1.6, Math.max(0.2, (wide - (wide < 700 ? 20 : 60)) / first));
  if (problem) return <div className="empty shown"><X /><p>{problem}</p>{more}</div>;
  const tools: [Tool, string, ReactNode][] = [['choose', t('Choose and move'), <MousePointer2 />], ['text', t('Write'), <Type />], ['ink', t('Draw'), <Pencil />], ['light', t('Mark words'), <Highlighter />], ['note', t('Note'), <StickyNote />], ...(onTake ? [['black', t('Black out for good'), <EyeOff />] as [Tool, string, ReactNode]] : [])];
  return (
    <div ref={root} className="pdf" onKeyDown={key}>
      <div className="tools pdf-tools" role="toolbar" aria-label={t('PDF tools')}>
        <IconButton label={t('Pages')} active={side} onClick={() => setSide(!side)}><PanelLeft /></IconButton>
        {can && <><span className="split" />{tools.map(([id, label, icon]) => <IconButton key={id} label={label} active={tool === id} onClick={(e) => { setHeld(null); setTool(id); if (id === 'text' && e.detail === 0) text(t('Text')); }}>{icon}</IconButton>)}
          <span className="split" /><Button look="gold" icon={<Signature />} onClick={() => setSigning(true)}>{t('Sign')}</Button><IconButton label={t('Tick')} onClick={() => place((at) => ({ ...at, id: crypto.randomUUID(), w: 14, h: 14, kind: 'ink', lines: TICK, width: 2, color }), 14, 14)}><Check /></IconButton><IconButton label={t('Today’s date')} onClick={() => text(new Date().toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }))}><CalendarDays /></IconButton><IconButton label={t('Picture')} onClick={async () => { try { const f = await pickFile('image/*'); if (f) { const { bytes: b } = await preparePicture(f); await putPicture(b[0] === 0x89 || b[0] === 0xff ? b : await toPng(b), 200); } } catch (e) { toast(messageOf(e), { error: true }); } }}><ImagePlus /></IconButton>{onSave && !blacks && <IconButton label={t('Read the words in scans')} onClick={() => setReading(true)}><ScanText /></IconButton>}
          <Popover label={tool === 'light' ? t('Color of the marker') : t('Color')} button={<span className="swatch" style={{ background: tool === 'light' ? light : color }} />}>{(close) => <div className="swatches">{(tool === 'light' ? LIGHTS : COLORS).map((c) => <button key={c} type="button" aria-label={({ '#0b1a33': t('Black'), '#1b4fb0': t('Blue'), '#b3261e': t('Red'), '#16633a': t('Green'), '#ffe066': t('Yellow'), '#9be7a8': t('Green'), '#9ad0ff': t('Blue'), '#ffb3c7': t('Pink') } as Record<string, string>)[c]} aria-pressed={(tool === 'light' ? light : color) === c} style={{ background: c }} onClick={() => { if (tool === 'light') setLight(c); else { setColor(c); if (mark && 'color' in mark.m) onPage(mark.page.id, (all) => all.map((m) => (m.id === held ? { ...m, color: c } as Mark : m))); } close(); }} />)}</div>}</Popover>
          {mark?.m.kind === 'text' && <><IconButton label={t('Smaller')} onClick={() => resize(-2)}><Minus /></IconButton><IconButton label={t('Larger')} onClick={() => resize(2)}><Plus /></IconButton></>}{mark && <IconButton label={t('Delete')} onClick={drop}><Trash2 /></IconButton>}
          <span className="split" /><IconButton label={t('Undo')} disabled={past.at === 0} onClick={() => step(-1)}><Undo2 /></IconButton><IconButton label={t('Redo')} disabled={past.at === past.list.length - 1} onClick={() => step(1)}><Redo2 /></IconButton></>}
        <span className="space" /><span className="pdf-at">{t('Page {n} of {m}', { n: Math.min(now + 1, work.pages.length), m: work.pages.length })}</span>
        <IconButton label={t('Find')} active={finding} onClick={() => setFinding(!finding)}><Search /></IconButton><IconButton label={t('Read aloud')} active={aloud} onClick={() => setAloud(!aloud)}><Volume2 /></IconButton><IconButton label={t('Zoom out')} onClick={() => setZoom(Math.max(0.25, scale / 1.2))}><Minus /></IconButton><button type="button" className="icon-button" title={t('Fit the width')} onClick={() => setZoom(null)}>{Math.round(scale * 100)}%</button><IconButton label={t('Zoom in')} onClick={() => setZoom(Math.min(4, scale * 1.2))}><Plus /></IconButton>
        {can && onSave && <Button look="primary" icon={saving ? <LoaderCircle className="spin" /> : <Save />} disabled={!dirty || saving} onClick={() => void save()}>{blacks ? t('Black out and save') : t('Save')}</Button>}
      </div>
      {aloud && src && <Suspense fallback={null}><AloudBar open={reader} onClose={() => { setAloud(false); area.current?.focus({ preventScroll: true }); }} /></Suspense>}
      {finding && <div className="pdf-find"><Search /><input autoFocus aria-label={t('Find in this PDF')} placeholder={t('Find in this PDF')} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') { setFinding(false); setQuery(''); } if (e.key === 'Enter' && hits.length) jump(e.shiftKey ? hits.filter((h) => h < now).at(-1) ?? hits.at(-1)! : hits.find((h) => h > now) ?? hits[0]!); }} /><span role="status">{query.trim().length < 2 ? '' : hits.length === 1 ? t('On 1 page') : hits.length ? t('On {n} pages', { n: hits.length }) : t('Not found')}</span>{can && onTake && query.trim().length > 1 && <Button icon={<EyeOff />} disabled={saving} onClick={() => void blackAll()}>{t('Black out everywhere')}</Button>}<IconButton label={t('Close')} onClick={() => { setFinding(false); setQuery(''); }}><X /></IconButton></div>}
      {locked && editable && src && <p className="notice reading">{t('This PDF is protected. You can read it here, but not change it: that takes the password of its owner.')}</p>}
      {guard && can && src && <p className="notice reading"><span>{t('This PDF is locked with a password, and stays so when you save it.')}</span>{guard.owner && onSave && <Button look="quiet" disabled={saving || blacks > 0} onClick={() => void takeOff()}>{t('Take the password off')}</Button>}</p>}
      <div className="pdf-body">
        {side && src && <aside className="pdf-pages" aria-label={t('Pages')}>
          {can && <div className="page-tools" role="toolbar" aria-label={t('For the chosen pages')}><IconButton label={t('Turn left')} onClick={() => turn(-90)}><RotateCcw /></IconButton><IconButton label={t('Turn right')} onClick={() => turn(90)}><RotateCw /></IconButton><IconButton label={t('Move up')} onClick={() => nudge(-1)}><ArrowUp /></IconButton><IconButton label={t('Move down')} onClick={() => nudge(1)}><ArrowDown /></IconButton><IconButton label={t('Double')} onClick={double}><CopyPlus /></IconButton><IconButton label={t('Add pages from another PDF')} onClick={() => void addPdf()}><FilePlus2 /></IconButton>{onTake && <IconButton label={t('Chosen pages as a new file')} onClick={() => void take()}><FileOutput /></IconButton>}<IconButton label={t('Delete pages')} onClick={removePages}><Trash2 /></IconButton></div>}
          <ul role="listbox" aria-multiselectable="true" aria-label={t('Pages')} tabIndex={0} onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (e.altKey) nudge(e.key === 'ArrowDown' ? 1 : -1); else { const n = Math.max(0, Math.min(work.pages.length - 1, now + (e.key === 'ArrowDown' ? 1 : -1))); jump(n); setPicked(new Set([work.pages[n]!.id])); } } else if (e.key === 'Delete' && can) { e.stopPropagation(); removePages(); } else if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); setPicked(new Set(work.pages.map((p) => p.id))); } }}>
            {work.pages.map((p, n) => <li key={p.id} role="option" aria-selected={picked.has(p.id)} aria-label={t('Page {n}', { n: n + 1 })} className={n === now ? 'now' : ''} draggable={can} onDragStart={(e) => { e.dataTransfer.setData('application/x-baobab-page', p.id); e.dataTransfer.effectAllowed = 'move'; if (!picked.has(p.id)) setPicked(new Set([p.id])); }} onDragOver={(e) => { if (e.dataTransfer.types.includes('application/x-baobab-page')) e.preventDefault(); }} onDrop={(e) => { const id = e.dataTransfer.getData('application/x-baobab-page'); if (!id) return; e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); shift(picked.has(id) ? picked : new Set([id]), e.clientY > r.top + r.height / 2 ? n + 1 : n); }}
              onClick={(e) => { if (e.shiftKey) setPicked(new Set(work.pages.slice(Math.min(now, n), Math.max(now, n) + 1).map((x) => x.id))); else if (e.ctrlKey || e.metaKey) { const next = new Set(picked); if (!next.delete(p.id)) next.add(p.id); setPicked(next); } else { setPicked(new Set([p.id])); jump(n); } }}><SmallPage doc={src.docs[p.src]!} page={p} /><span>{n + 1}</span></li>)}
          </ul></aside>}
        <div ref={area} className={`pdf-area tool-${tool}`} tabIndex={-1} onScroll={() => { const top = area.current!.getBoundingClientRect().top + 80; const n = work.pages.findIndex((p) => (views.current.get(p.id)?.el.getBoundingClientRect().bottom ?? -1) > top); if (n >= 0 && n !== now) setNow(n); }}>
          {!src && <div className="splash" aria-busy="true"><LoaderCircle className="spin" /></div>}
          {src && work.pages.map((p, n) => <PageView key={p.id} doc={src.docs[p.src]!} page={p} n={n} scale={scale} tool={can ? tool : 'choose'} can={can} held={held} writing={writing} values={work.values} light={light} color={color} query={query.trim().toLowerCase()} by={by} url={url}
            seen={(el, view) => { if (el && view) views.current.set(p.id, { el, view }); else views.current.delete(p.id); }} onHold={(id) => { setHeld(id); if (id === null) setWriting(null); }} onWrite={setWriting} onMarks={(f, quiet) => onPage(p.id, f, quiet)} onTool={setTool} onValue={(name, v) => { const same = field.current === `${name} ${past.at}`; field.current = `${name} ${same ? past.at : past.at + 1}`; change((w) => ({ ...w, values: { ...w.values, [name]: v } }), same); }} />)}
          {src && more}
        </div>
      </div>
      {sure && <Dialog title={t('Black out for good?')} onClose={() => setSure(false)}><p>{t('A new file is made, in which nothing is left under the black places. Each page with black on it becomes a picture; its other words can still be found. Bookmarks and hidden details about the file are left out.')}</p><p><b>{t('This file stays as it is, with everything in it. Give away only the new one, and look through it first.')}</b></p><footer><Button onClick={() => setSure(false)}>{t('Cancel')}</Button><Button look="primary" icon={<EyeOff />} onClick={() => void black()}>{t('Make the new file')}</Button></footer></Dialog>}
      {reading && <ReadDialog title={t('Read the words in scans')} about={t('Pages that are only pictures get their words, so that you can search, choose and copy them. They look the same as before. The PDF is saved with them.')} onClose={() => setReading(false)} run={readPages} />}
      {signing && <SignDialog onClose={() => setSigning(false)} onSign={(b) => { setSigning(false); void putPicture(b, 170); }} />}
      {asking && <Dialog title={t('This PDF is protected')} onClose={() => asking.answer(null)}><form onSubmit={(e) => { e.preventDefault(); asking.answer(String(new FormData(e.currentTarget).get('password'))); }}><Field label={t('Password of the PDF')} name="password" type="password" required autoFocus error={asking.wrong ? t('This password is not right.') : undefined} /><footer><Button onClick={() => asking.answer(null)}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Open')}</Button></footer></form></Dialog>}
      <span className="sr" role="status">{name}: {dirty ? t('Changes not saved yet') : t('Saved')}</span>
    </div>
  );
  function resize(by: number) { if (mark?.m.kind !== 'text') return; onPage(mark.page.id, (all) => all.map((m) => { if (m.id !== held || m.kind !== 'text') return m; const size = Math.max(6, Math.min(96, m.size + by)); return { ...m, size, ...measure(m.text, size, m.bold) }; })); }
}
/** Text that stayed empty leaves nothing behind. */
const tidy = (w: Work): Work => ({ ...w, pages: w.pages.map((p) => ({ ...p, marks: p.marks.filter((m) => !((m.kind === 'text' || m.kind === 'note') && !m.text.trim())) })) });
async function toPng(b: Uint8Array): Promise<Uint8Array> { const map = await createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>])), c = document.createElement('canvas'); c.width = map.width; c.height = map.height; c.getContext('2d')!.drawImage(map, 0, 0); return new Uint8Array(await (await new Promise<Blob>((ok) => c.toBlob((x) => ok(x!), 'image/png'))).arrayBuffer()); }

function useNear(ref: React.RefObject<HTMLElement | null>, margin: string) { const [near, setNear] = useState(false); useEffect(() => { const o = new IntersectionObserver(([e]) => setNear(e!.isIntersecting), { rootMargin: margin }); o.observe(ref.current!); return () => o.disconnect(); }, [ref, margin]); return near; }
const turned = (p: PDFPageProxy, turn: number) => (((p.rotate + turn) % 360) + 360) % 360;

function SmallPage({ doc, page }: { doc: PDFDocumentProxy; page: PageOf }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), near = useNear(box, '300px'), [proxy, setProxy] = useState<PDFPageProxy | null>(null);
  useEffect(() => { let gone = false; if (near) void doc.getPage(page.n + 1).then((p) => { if (!gone) setProxy(p); }); return () => { gone = true; }; }, [doc, page.n, near]);
  const v = proxy?.getViewport({ scale: 1, rotation: turned(proxy, page.turn) }), s = v ? Math.min(116 / v.width, 150 / v.height) : 1;
  useEffect(() => { if (!near || !proxy) return; let task: { cancel(): void; promise: Promise<unknown> } | null = null, gone = false; void draw(proxy, canvas.current!, s * Math.min(2, devicePixelRatio), page.turn, false).then((x) => { task = x; if (gone) x.cancel(); x.promise.catch(() => {}); }); return () => { gone = true; task?.cancel(); }; }, [near, proxy, page.turn, s]);
  return <div ref={box} className="small-page" style={{ width: (v?.width ?? 82) * s, height: (v?.height ?? 116) * s }}>{near && <canvas ref={canvas} aria-hidden="true" />}{v && page.marks.length > 0 && <svg aria-hidden="true" width={v.width * s} height={v.height * s} viewBox={`0 0 ${v.width} ${v.height}`}><g transform={`matrix(${v.transform.join(' ')})`}>{page.marks.map((m) => <g key={m.id} transform={`translate(${m.x} ${m.y}) rotate(${m.angle}) scale(1 -1)`}><rect width={m.w} height={m.h} fill={m.kind === 'black' ? '#000' : m.kind === 'light' ? m.color : '#1b63d1'} opacity={m.kind === 'black' ? 1 : 0.4} /></g>)}</g></svg>}</div>;
}

function PageView({ doc, page, n, scale, tool, can, held, writing, values, light, color, query, by, url, seen, onHold, onWrite, onMarks, onTool, onValue }: {
  doc: PDFDocumentProxy; page: PageOf; n: number; scale: number; tool: Tool; can: boolean; held: string | null; writing: string | null; values: Work['values']; light: string; color: string; query: string; by: string; url: (a: string) => string;
  seen: (el: HTMLElement | null, v?: Viewport) => void; onHold: (id: string | null) => void; onWrite: (id: string | null) => void; onMarks: (f: (m: Mark[]) => Mark[], quiet?: boolean) => void; onTool: (x: Tool) => void; onValue: (name: string, v: string | boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), words = useRef<HTMLDivElement>(null), near = useNear(box, '900px'), [proxy, setProxy] = useState<PDFPageProxy | null>(null), [fields, setFields] = useState<Widget[]>([]), [notes, setNotes] = useState<{ id: string; rect: number[]; text: string; by: string }[]>([]), [ink, setInk] = useState<number[] | null>(null), [drag, setDrag] = useState<number[] | null>(null);
  useEffect(() => {
    let gone = false; void doc.getPage(page.n + 1).then((p) => { if (gone) return; setProxy(p); void p.getAnnotations().then((all: { subtype?: string; hidden?: boolean; fieldType?: string; pushButton?: boolean }[]) => {
      if (gone) return; const w = all.filter((a) => a.subtype === 'Widget' && !a.hidden && ['Tx', 'Btn', 'Ch'].includes(a.fieldType ?? '') && !a.pushButton) as unknown as { fieldName: string; fieldType: string; multiLine: boolean; checkBox: boolean; radioButton: boolean; rect: number[]; fieldValue: unknown; options?: Widget['options']; buttonValue?: string; exportValue?: string; readOnly: boolean; maxLen?: number }[];
      // Only the form of the first PDF is kept when files are joined.
      setFields(w.map((a) => ({ name: a.fieldName, type: a.fieldType === 'Ch' ? 'list' : a.radioButton ? 'radio' : a.checkBox ? 'check' : a.multiLine ? 'long' : 'text', rect: a.rect, value: Array.isArray(a.fieldValue) ? String(a.fieldValue[0] ?? '') : String(a.fieldValue ?? ''), options: a.options ?? [], button: String(a.buttonValue ?? a.exportValue ?? ''), locked: a.readOnly || page.src > 0, max: a.maxLen ?? 0 })));
      setNotes((all as unknown as { id: string; subtype: string; rect: number[]; contentsObj?: { str: string }; titleObj?: { str: string } }[]).filter((a) => a.subtype === 'Text' && a.contentsObj?.str).map((a) => ({ id: a.id, rect: a.rect, text: a.contentsObj!.str, by: a.titleObj?.str ?? '' })));
    }); }); return () => { gone = true; };
  }, [doc, page.n, page.src]);
  const v = useMemo(() => proxy?.getViewport({ scale, rotation: turned(proxy, page.turn) }), [proxy, scale, page.turn]);
  useEffect(() => { if (v) seen(box.current, v); return () => seen(null); }, [v]);
  useEffect(() => {
    if (!near || !proxy || !v) return; let task: { cancel(): void; promise: Promise<unknown> } | null = null, gone = false; const layer = words.current!; layer.replaceChildren();
    // Very large pages are drawn a little less sharp instead of not at all.
    const sharp = Math.min(devicePixelRatio, 2.5, Math.sqrt(16_000_000 / (v.width * v.height)));
    void draw(proxy, canvas.current!, scale * sharp, page.turn, true).then((x) => { task = x; if (gone) x.cancel(); x.promise.catch(() => {}); });
    const text = new TextLayer({ textContentSource: proxy.streamTextContent(), container: layer, viewport: v }); void text.render().then(() => { if (gone) return; text.textDivs.forEach((d, i) => { d.dataset.i = String(i); }); layer.dispatchEvent(new Event('ready', { bubbles: true })); }).catch(() => {});
    return () => { gone = true; task?.cancel(); text.cancel(); };
  }, [near, proxy, v, page.turn, scale]);
  useEffect(() => { const layer = words.current; if (!layer) return; const show = () => { for (const s of layer.querySelectorAll('span')) s.classList.toggle('hit', query.length > 1 && !s.querySelector('span') && (s.textContent ?? '').toLowerCase().includes(query)); }; show(); layer.addEventListener('ready', show); return () => layer.removeEventListener('ready', show); }, [query, near]);

  const at = (e: { clientX: number; clientY: number }): [number, number] => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, inPage = (x: number, y: number) => v!.convertToPdfPoint(x, y) as [number, number];
  const lit = (x: number, y: number, w: number, h: number): Mark => { if (tool === 'black') return blackOn(v!, [x, y, x + w, y + h], scale); const [px, py] = inPage(x, y); return { id: crypto.randomUUID(), kind: 'light', x: px, y: py, angle: v!.rotation, w: w / scale, h: h / scale, color: light }; };
  const follow = (move: (e: PointerEvent) => void, stop: (e: PointerEvent) => void) => { const end = (e: PointerEvent) => { removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end); stop(e); }; addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end); };
  const press = (e: Press) => {
    if (!v || !can || e.button !== 0 || (e.target as Element).closest('.mark, textarea, .field-box, .note-box')) return; const [x, y] = at(e);
    if (tool === 'choose') onHold(null);
    else if (tool === 'text' || tool === 'note') {
      e.preventDefault(); const [px, py] = inPage(x, y - (tool === 'text' ? 8 * scale : 0)), id = crypto.randomUUID(), base = { id, x: px, y: py, angle: v.rotation }; onMarks((all) => [...all, tool === 'text' ? { ...base, w: 12, h: 12 * LINE, kind: 'text', text: '', size: 12, color } : { ...base, w: 20, h: 20, kind: 'note', text: '', by }]); onTool('choose'); onHold(id); onWrite(id);
    } else if (tool === 'ink') {
      e.preventDefault(); const l = [x / scale, y / scale]; setInk([...l]);
      follow((m) => { const [a, b] = at(m); if (Math.hypot(a / scale - l.at(-2)!, b / scale - l.at(-1)!) > 1) { l.push(a / scale, b / scale); setInk([...l]); } }, () => { setInk(null); const xs = l.filter((_, i) => i % 2 === 0), ys = l.filter((_, i) => i % 2), x0 = Math.min(...xs), y0 = Math.min(...ys), [px, py] = inPage(x0 * scale, y0 * scale); onMarks((all) => [...all, { id: crypto.randomUUID(), kind: 'ink', x: px, y: py, angle: v.rotation, w: Math.max(4, Math.max(...xs) - x0), h: Math.max(4, Math.max(...ys) - y0), lines: [l.map((c, i) => Math.round((c - (i % 2 ? y0 : x0)) * 100) / 100)], width: 2, color }]); });
    } else {
      // Words are marked line by line. On a scan, where there are no words, the box that was drawn is marked.
      const onWords = !!(e.target as Element).closest('.textLayer span'); getSelection()?.removeAllRanges(); if (!onWords) e.preventDefault();
      follow((m) => { if (!onWords) setDrag([x, y, ...at(m)]); }, (m) => {
        setDrag(null); const [a, b] = at(m), s = getSelection(); let marks: Mark[] = [];
        if (onWords && s && !s.isCollapsed) { marks = linesIn(s.getRangeAt(0), box.current!.getBoundingClientRect()).map((l) => lit(l[0], l[1], l[2] - l[0], l[3] - l[1])); s.removeAllRanges(); }
        else if (!onWords && Math.abs(a - x) > 6 && Math.abs(b - y) > 4) marks = [lit(Math.min(x, a), Math.min(y, b), Math.abs(a - x), Math.abs(b - y))];
        if (marks.length) onMarks((all) => [...all, ...marks]);
      });
    }
  };
  const grab = (e: Press, m: Mark, size: boolean) => {
    if (!can || e.button !== 0 || tool !== 'choose') return; e.stopPropagation(); e.preventDefault(); onHold(m.id); const [x, y] = at(e); let begun = false; const start = inPage(x, y); box.current!.closest<HTMLElement>('.pdf-area')?.focus({ preventScroll: true });
    follow((p) => {
      const [a, b] = at(p); if (!begun && Math.hypot(a - x, b - y) < 3) return; const next = inPage(a, b);
      onMarks((all) => all.map((k) => {
        if (k.id !== m.id) return k; if (!size) return { ...m, x: m.x + next[0] - start[0], y: m.y + next[1] - start[1] };
        const w = Math.max(8, m.w + ((a - x) / scale)), f = w / m.w; if (m.kind === 'light' || m.kind === 'black') return { ...m, w, h: Math.max(6, m.h + (b - y) / scale) }; if (m.kind === 'text') { const s = Math.max(6, Math.min(96, Math.round(m.size * f))); return { ...m, size: s, ...measure(m.text, s, m.bold) }; }
        return m.kind === 'ink' ? { ...m, w, h: m.h * f, lines: m.lines.map((l) => l.map((c) => c * f)), width: m.width * Math.sqrt(f) } : { ...m, w, h: m.h * f };
      }), begun); begun = true;
    }, () => {});
  };
  const boxOf = (r: number[]) => { const [a, b, c, d] = [...v!.convertToViewportPoint(r[0]!, r[1]!), ...v!.convertToViewportPoint(r[2]!, r[3]!)] as [number, number, number, number]; return { left: Math.min(a, c), top: Math.min(b, d), width: Math.abs(a - c), height: Math.abs(b - d) }; };
  const edited = page.marks.find((m) => m.id === writing), spotOf = (m: Mark) => { const [a, b] = v!.convertToViewportPoint(m.x, m.y) as [number, number]; return { left: a, top: b }; };
  return (
    <div ref={box} className="pdf-page" role="group" aria-label={t('Page {n}', { n: n + 1 })} style={{ width: v?.width ?? 612 * scale, height: v?.height ?? 792 * scale, '--total-scale-factor': scale, '--scale-round-x': '1px', '--scale-round-y': '1px' } as React.CSSProperties} onPointerDown={press}>
      {near && <canvas ref={canvas} aria-hidden="true" />}<div ref={words} className="textLayer" />
      {v && fields.map((f, i) => { const style = boxOf(f.rect), off = !can || f.locked, set = values[f.name], common = { key: i, className: 'field-box', style: { ...style, fontSize: Math.max(8, Math.min(12 * scale, style.height * (f.type === 'long' ? 0.4 : 0.62))) }, 'aria-label': f.name, disabled: off } as const, { key: k, ...rest } = common;
        return f.type === 'check' ? <input key={k} {...rest} type="checkbox" checked={typeof set === 'boolean' ? set : !['', 'Off'].includes(f.value)} onChange={(e) => { onValue(f.name, e.target.checked); }} /> : f.type === 'radio' ? <input key={k} {...rest} aria-label={`${f.name}: ${f.button}`} type="radio" name={`${f.name}-${n}`} checked={(set ?? f.value) === f.button} onChange={() => { onValue(f.name, f.button); }} />
          : f.type === 'list' ? <select key={k} {...rest} value={String(set ?? f.options.find((o) => o.exportValue === f.value)?.displayValue ?? '')} onChange={(e) => { onValue(f.name, e.target.value); }}><option value="" />{f.options.map((o) => <option key={o.exportValue} value={o.displayValue}>{o.displayValue}</option>)}</select>
          : f.type === 'long' ? <textarea key={k} {...rest} value={String(set ?? f.value)} onChange={(e) => onValue(f.name, e.target.value)} /> : <input key={k} {...rest} type="text" maxLength={f.max || undefined} value={String(set ?? f.value)} onChange={(e) => onValue(f.name, e.target.value)} />; })}
      {v && <svg className="marks" width={v.width} height={v.height}><g transform={`matrix(${v.transform.join(' ')})`}>
        {page.marks.map((m) => <g key={m.id} className="mark" transform={`translate(${m.x} ${m.y}) rotate(${m.angle}) scale(1 -1)`} onPointerDown={(e) => grab(e, m, false)} onDoubleClick={() => { if (can && (m.kind === 'text' || m.kind === 'note')) onWrite(m.id); }}>
          {m.kind === 'black' ? <rect width={m.w} height={m.h} fill="#000" /> : m.kind === 'light' ? <rect width={m.w} height={m.h} fill={m.color} opacity={0.45} style={{ mixBlendMode: 'multiply' }} /> : m.kind === 'ink' ? m.lines.map((l, i) => <path key={i} d={linePath(l)} fill="none" stroke={m.color} strokeWidth={m.width} strokeLinecap="round" />) : m.kind === 'picture' ? <image href={url(m.asset)} width={m.w} height={m.h} preserveAspectRatio="none" />
            : m.kind === 'text' ? writing !== m.id && <text fontSize={m.size} fill={m.color} fontFamily={FONT} fontWeight={m.bold ? 700 : 400}>{m.text.split('\n').map((l, i) => <tspan key={i} x={0} y={m.size * (0.95 + i * LINE)}>{l || ' '}</tspan>)}</text> : <><rect width={m.w} height={m.h} rx={3} fill="#f0b429" stroke="#8a6100" /><path d="M4 7H16M4 11H16M4 15H11" stroke="#3d2c00" strokeWidth={1.4} fill="none" /><title>{m.text}</title></>}
          <rect className="grip" width={m.w} height={m.h} />{held === m.id && writing !== m.id && <><rect className="held-box" x={-2} y={-2} width={m.w + 4} height={m.h + 4} strokeWidth={1.2 / scale} />{m.kind !== 'note' && <circle className="handle" cx={m.w + 2} cy={m.h + 2} r={5.5 / scale} onPointerDown={(e) => grab(e, m, true)} />}</>}
        </g>)}</g>
        {ink && <path d={linePath(ink.map((c) => c * scale))} fill="none" stroke={color} strokeWidth={2 * scale} strokeLinecap="round" />}{drag && <rect x={Math.min(drag[0]!, drag[2]!)} y={Math.min(drag[1]!, drag[3]!)} width={Math.abs(drag[2]! - drag[0]!)} height={Math.abs(drag[3]! - drag[1]!)} fill={tool === 'black' ? '#000' : light} opacity={0.45} />}</svg>}
      {v && notes.map((a) => <details key={a.id} className="note-box" style={boxOf(a.rect)}><summary aria-label={t('Note by {name}', { name: a.by || '?' })} /><div><b>{a.by}</b><p>{a.text}</p></div></details>)}
      {v && edited?.kind === 'text' && <textarea className="write-here" autoFocus aria-label={t('Text on the page')} value={edited.text} style={{ ...spotOf(edited), width: (edited.w + edited.size * 2) * scale, height: edited.h * scale + 2, fontSize: edited.size * scale, lineHeight: LINE, color: edited.color, fontFamily: FONT }} onChange={(e) => { const text = e.target.value; onMarks((all) => all.map((m) => (m.id === edited.id && m.kind === 'text' ? { ...m, text, ...measure(text, m.size, m.bold) } : m)), true); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onWrite(null); box.current!.closest<HTMLElement>('.pdf-area')?.focus({ preventScroll: true }); } }} onBlur={() => { onWrite(null); if (!edited.text.trim()) onMarks((all) => all.filter((m) => m.id !== edited.id), true); }} />}
      {v && edited?.kind === 'note' && <div className="note-write" style={{ left: Math.min(spotOf(edited).left + 24 * scale, v.width - 230), top: spotOf(edited).top }}><textarea autoFocus aria-label={t('Note')} placeholder={t('Write a note')} value={edited.text} rows={4} onChange={(e) => { const text = e.target.value; onMarks((all) => all.map((m) => (m.id === edited.id && m.kind === 'note' ? { ...m, text } : m)), true); }} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }} onBlur={() => { onWrite(null); if (!edited.text.trim()) onMarks((all) => all.filter((m) => m.id !== edited.id), true); }} /></div>}
    </div>
  );
}
