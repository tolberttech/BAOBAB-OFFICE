import './look.css';
import { Waypoints, Shapes, FoldHorizontal, FoldVertical, Lock, LockKeyhole, LockOpen, Speech, Rows3, Image as ImageIcon, Sheet as SheetIcon, ExternalLink, Link, MessageSquarePlus, MessageSquareText, Table2, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ClipboardPaste, Copy, Download, EyeOff, FileSpreadsheet, FileText, History, MoveHorizontal, MoveVertical, Palette, Plus, Printer, Scissors, SquareFunction, Trash2, X, ChartColumn, ChevronUp, Eye, Pencil } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { isTimeline, readersOf, readsOf, aroundThings, movedThings, sizedThings, Book, colName, fillDoc, inside, linkAt, parseRange, placesIn, rangeName, said, show as plainShow, wayAt, type Rect, type Shape, type SheetView, type Workbook } from '@baobab/sheets';
import { ApiError, messageOf, request, type User } from '../api.ts';
import { createSpreadsheet } from '../documents.ts';
import { FileBar, ImportNotes, OpenFile, ReadingNotice, saveOriginal, Splash, Versions } from '../Frame.tsx';
import { t } from '../i18n.ts';
import { useDictateKey } from '../aloud/key.ts';
import type { DocSession, SessionState } from '../session.ts';
import { colorOf, download, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';
import { withPassword, type Seal } from '../actions.ts';
import { ChartView, KIND_NAMES } from './Chart.tsx';
import { Desk } from './desk.ts';
import { PaperDialog, PrintPages } from './Paper.tsx';
import { box, Grid, type Mark, type Pane } from './Grid.tsx';
import { fontOf, forgetWidths, heightOf, widthOf } from './measure.ts';
import { ChartPanel, FilterMenu, FindBar, FunctionsPanel, Preview, RulesPanel, SizeDialog } from './Panels.tsx';
import { TextBox } from './TextBox.tsx';
import { Incoming } from './Incoming.tsx';
import { NamesPanel } from './Names.tsx';
import { NotesPanel } from './Notes.tsx';
import { makePivot, pivotHere, PivotPanel, showBehind } from './Pivot.tsx';
import { Toolbar } from './Toolbar.tsx';
import { SlicerView } from './Slicers.tsx';
import { TimelineView } from './Timeline.tsx';
import { fetchWords, isRod, putShape, ShapePanel } from './Shapes.tsx';
import { Choosing } from '../ui/Choosing.tsx';
import { OnSheet, pull, overlaps, scaled, ShapeLayer } from './OnSheet.tsx';
import { choosePicture, pictureBytes, PicturePanel, PictureView, putPicture } from './Pictures.tsx';
import { TableDialog, TablePanel } from './Tables.tsx';
import { AheadDialog, DuplicatesDialog, EntryDialog, LinkDialog, LockDialog, SeekDialog, SparkDialog, SplitDialog, TextsDialog, type Tool } from './Tools.tsx';
const show = (v: number, nf?: string) => said(plainShow(v, nf), v, nf);

const FollowPanel = lazy(() => import('./Follow.tsx').then((m) => ({ default: m.FollowPanel }))), MistakesPanel = lazy(() => import('./Follow.tsx').then((m) => ({ default: m.MistakesPanel })));
const BestDialog = lazy(() => import('./Best.tsx')), TogetherDialog = lazy(() => import('./Together.tsx').then((m) => ({ default: m.TogetherDialog }))), WhatIfDialog = lazy(() => import('./WhatIf.tsx').then((m) => ({ default: m.WhatIfDialog }))), ScenarioDialog = lazy(() => import('./WhatIf.tsx').then((m) => ({ default: m.ScenarioDialog }))), Dictate = lazy(() => import('./Dictate.tsx'));
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** For the places a formula names, in the order they appear. */
const PLACES = ['#1b63d1', '#b3321f', '#1d7a46', '#8a4fc4', '#a86500', '#0f7a87', '#c2307c'];

async function rescue(session: DocSession, title: string, user: User) {
  const book = new Book(session.doc, { still: true }), content = book.toWorkbook(), assets = await pictureBytes(book, session.file);
  book.destroy(); return `/s/${await createSpreadsheet({ ...content, meta: { title } }, { assets, owner: user.name })}`;
}
export default function Sheets({ file, user }: { file: string; user: User }) {
  return <OpenFile file={file} rescue={(s, title) => rescue(s, title, user)}>{(session, state) => <Loaded session={session} state={state} user={user} />}</OpenFile>;
}
function Loaded({ session, state, user }: { session: DocSession; state: SessionState; user: User }) {
  const [desk, setDesk] = useState<Desk | null>(null);
  useEffect(() => {
    const book = new Book(session.doc), d = new Desk(book, { say: (text) => toast(text) });
    book.wideOf = (text, st) => widthOf(text, fontOf(st)); book.heightOf = (s, r, cols) => heightOf(book, s, r, cols); book.remeasure();
    // Letters are measured again when a font arrives late.
    let on = true; const fonts = () => { if (on) { forgetWidths(); book.remeasure(); } }; document.fonts.addEventListener('loadingdone', fonts);
    setDesk(d);
    return () => { on = false; document.fonts.removeEventListener('loadingdone', fonts); d.destroy(); book.destroy(); setDesk(null); };
  }, [session]);
  return desk ? <Workspace desk={desk} session={session} state={state} user={user} /> : <Splash />;
}

/** Ctrl+Shift with a digit gives the look of a number, as in Excel. 7 draws a border. */
const SHIFTED: Record<string, string> = { 1: '#,##0.00', 2: 'hh:mm', 3: 'dd/mm/yyyy', 5: '0%', 6: '0.00E+00', 7: '' };
type Panel = 'chart' | 'rules' | 'functions' | 'versions' | 'pivot' | 'notes' | 'names' | 'table' | 'picture' | 'shape' | 'follow' | 'mistakes' | null;
interface Spot { x: number; y: number }

function Workspace({ desk, session, state, user }: { desk: Desk; session: DocSession; state: SessionState; user: User }) {
  const { book } = desk, { file } = session, { meta, role, info } = state, editable = role !== 'viewer';
  useSyncExternalStore(book.subscribe, book.snapshot); useSyncExternalStore(desk.subscribe, desk.snapshot);
  desk.editable = editable;
  const [panel, setPanel] = useState<Panel>(null), [writing, setWriting] = useState(false), [find, setFind] = useState(false), [hears, setHears] = useState(false), [zoom, setZoom] = useState(1), [making, setMaking] = useState(false), [menu, setMenu] = useState<Spot | null>(null), [filter, setFilter] = useState<{ c: number; at: Spot } | null>(null), [list, setList] = useState<Spot | null>(null), [dialog, setDialog] = useState<Tool | 'rows' | 'cols' | 'paper' | null>(null), [printing, setPrinting] = useState(false), [allSheets, setAllSheets] = useState(false), focus = useRef<HTMLDivElement>(null), leaving = useRef(false), asValues = useRef(false);
  const s = desk.s, others = useOthers(session, desk, book.version);
  useEffect(() => { document.title = `${meta.title} · Baobab Sheets`; }, [meta.title]);
  /** Back to the cells. While a dialog is still open nothing behind it can be chosen, so then it is done just after. */
  const back = useCallback(() => { const go = () => focus.current?.focus({ preventScroll: true }); go(); if (document.activeElement !== focus.current) requestAnimationFrame(go); }, []);
  useDictateKey(editable ? () => setHears((x) => !x) : null);
  // When a text box closes, the keyboard belongs to the sheet again.
  const was = useRef(!!desk.typing);
  useLayoutEffect(() => { if (was.current && !desk.typing) back(); was.current = !!desk.typing; });
  // The same after a dialog, once it is off the page.
  useEffect(() => { if (!dialog) back(); }, [back, !!s, dialog]);
  const { sel } = desk, here = s && { sheet: s.id, a: s.key(sel.a.r, sel.a.c), e: s.key(sel.e.r, sel.e.c) };
  useEffect(() => { session.awareness.setLocalState({ user: { name: user.name, color: colorOf(user.id) }, ...(here ? { at: here } : {}) }); }, [session, user, here?.sheet, here?.a, here?.e]);
  useEffect(() => { const on = () => flushSync(() => setPrinting(true)), off = () => setPrinting(false); addEventListener('beforeprint', on); addEventListener('afterprint', off); return () => { removeEventListener('beforeprint', on); removeEventListener('afterprint', off); }; }, []);
  // A file someone else is still filling can open before it has a sheet.
  if (!s) return <Splash />;

  const copy = async (cut: boolean) => {
    const c = desk.copy(cut); if (!c) return;
    try { await navigator.clipboard.write([new ClipboardItem({ 'text/plain': new Blob([c.text], { type: 'text/plain' }), 'text/html': new Blob([c.html], { type: 'text/html' }) })]); } catch { /* Paste inside Baobab still works; other programs need Ctrl+C, which the browser always allows. */ }
  };
  const paste = async (only: 'all' | 'values' | 'look' = 'all') => {
    if (desk.clip) { desk.paste(desk.clip.text, '', only); return; }
    try { desk.paste(await navigator.clipboard.readText(), '', only); } catch { toast(t('The browser does not allow this button to read the clipboard. Press Ctrl+V instead.')); }
  };
  const makeXlsx = async (seal: Seal = (b) => b) => {
    setMaking(true);
    try { const { exportXlsx } = await import('@baobab/sheets/xlsx'); download(new Blob([await seal(exportXlsx(book, { results: true, assets: await pictureBytes(book, file) })) as Uint8Array<ArrayBuffer>], { type: XLSX }), `${meta.title}.xlsx`); } catch (e) { toast(messageOf(e), { error: true }); } finally { setMaking(false); }
  };
  const makeCsv = () => download(new Blob([book.csv(s, true)], { type: 'text/csv;charset=utf-8' }), book.shown.length > 1 ? `${meta.title} – ${s.name}.csv` : `${meta.title}.csv`);
  const makePdf = async (/** One sheet instead of all. */ only?: string, seal: Seal = (b) => b) => {
    setMaking(true);
    try {
      if (!(await session.whenSaved(state.connected ? 8000 : 0))) throw new ApiError(0, 'offline', t('Making a PDF needs a connection. You can also use Print and choose “Save as PDF”.'));
      download(new Blob([await seal(new Uint8Array(await (await request('GET', `/files/${file}/export?format=pdf${only ? `&sheet=${only}` : ''}`)).arrayBuffer())) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), `${meta.title}.pdf`);
    } catch (e) { toast(messageOf(e), { error: true, action: { label: t('Print'), run: () => print() } }); } finally { setMaking(false); }
  };
  const addChart = () => {
    if (!desk.alone()) return;
    const q = desk.q.r1 === desk.q.r2 && desk.q.c1 === desk.q.c2 ? book.region(s, sel.r, sel.c) : book.trim(s, desk.q);
    if (q.r1 === q.r2 && q.c1 === q.c2) { toast(t('Choose cells with names and numbers first.')); return; }
    let id = ''; const at = Math.min(s.cols.length, q.c2 + 2);
    if (desk.run(() => { id = book.setChart(s, { kind: 'column', title: '', q, x: s.lefts[at]!, y: s.tops[Math.max(0, q.r1)]!, w: 480, h: 300 }); })) {
      desk.pickChart(id); setPanel('chart');
      reveal();
    }
  };
  // The panel takes room from the sheet, so bring the whole chart or picture into what is left.
  const reveal = () => {
      const near = () => { const el = document.querySelector('.on-sheet.on')?.getBoundingClientRect(), g = document.querySelector('.sheet-area .grid'), b = g?.getBoundingClientRect(); if (el && b) g!.scrollBy(Math.max(0, Math.min(el.right + 24 - b.right, el.left - b.left - 60)), Math.max(0, Math.min(el.bottom + 24 - b.bottom, el.top - b.top - 40))); return !!el; };
      // What is out of sight is not drawn, so the sheet first goes to about the right place.
      setTimeout(() => { if (near()) return; const id = desk.chart, on = desk.s, x = on && [...book.charts(on), ...book.picturesOf(on), ...book.shapesOf(on), ...book.slicersOf(on)].find((o) => o.id === id); if (!x) return; document.querySelector('.sheet-area .grid')?.scrollTo(Math.max(0, x.x - 20) * zoom, Math.max(0, x.y - 20) * zoom); setTimeout(near, 80); }, 60);
  };
  const picture = async (blob?: Blob) => { const id = blob ? await putPicture(desk, file, blob) : await choosePicture(desk, file); if (id) { setPanel('picture'); reveal(); } };
  const [wordsIn, setWordsOf] = useState<string | null>(null); useEffect(() => { const timer = setTimeout(() => void fetchWords().catch(() => {}), 1500); return () => clearTimeout(timer); }, []);
  const comment = () => { setWriting(true); setPanel('notes'); };
  const pivot = () => { if (!pivotHere(desk) && !desk.alone()) return; if (pivotHere(desk) || makePivot(desk)) setPanel('pivot'); };
  const toggle = (p: Panel) => setPanel(panel === p ? null : p);
  const key = (e: KeyboardEvent) => {
    // Some keyboards write signs such as € or ₦ with AltGr or Option, which browsers also report as Ctrl or Alt.
    const k = e.key, letterKey = k.length === 1 && (e.getModifierState('AltGraph') || (e.altKey && !e.ctrlKey && k > '~')), ctrl = (e.ctrlKey || e.metaKey) && !letterKey, { q } = desk, take = (f: () => void) => { e.preventDefault(); f(); };
    if (k !== 'Tab') leaving.current = false;
    const arrow = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[k];
    if (desk.chart) {
      const button = book.slicersOf(s).find((x) => x.id === desk.chart); if (button && editable && (k === 'Delete' || k === 'Backspace')) { take(() => { desk.run(() => book.removeSlicer(button.id)); desk.pickChart(null); }); return; }
      if (button && editable && arrow && !ctrl) { take(() => desk.run(() => book.updateSlicer(button.id, e.shiftKey ? { w: Math.max(120, button.w + arrow[1] * 10), h: Math.max(80, button.h + arrow[0] * 10) } : { x: Math.max(0, button.x + arrow[1] * 10), y: Math.max(0, button.y + arrow[0] * 10) }))); return; }
      const many = desk.things, ids = many.map((x) => x.id); if (many.length && editable && ctrl && !e.altKey && k.toLowerCase() === 'g') return take(() => (e.shiftKey ? desk.free() : desk.join()));
      if (many.length > 1 && editable && !ctrl) {
        if (k === 'Delete' || k === 'Backspace') { take(() => { desk.run(() => book.removeThings(s, ids)); desk.pickChart(null); }); return; }
        if (arrow) { const wide = aroundThings(many).w || 1; take(() => desk.run(() => book.setThings(s, e.shiftKey ? sizedThings(many, (wide + (arrow[1] || arrow[0]) * 10) / wide) : movedThings(many, arrow[1] * 10, arrow[0] * 10)))); return; }
      }
      const form = many.length > 1 ? undefined : book.shapesOf(s).find((x) => x.id === desk.chart);
      if (form && editable && !ctrl) {
        if (k === 'Delete' || k === 'Backspace') { take(() => { desk.run(() => book.removeShape(form.id)); desk.pickChart(null); }); return; }
        if (k === 'Enter' || k === 'F2') { take(() => { if (form.way) setPanel('shape'); else if (desk.run(() => book.allow(s))) setWordsOf(form.id); }); return; }
        if (arrow) { take(() => desk.run(() => book.updateShape(form.id, e.shiftKey ? resized(form, Math.max(16, form.w + arrow[1] * 10), Math.max(16, form.h + arrow[0] * 10)) : { x: Math.max(0, form.x + arrow[1] * 10), y: Math.max(0, form.y + arrow[0] * 10) }))); return; }
      }
      const c = book.charts(s).find((x) => x.id === desk.chart) ?? book.picturesOf(s).find((x) => x.id === desk.chart), seen = c && 'asset' in c;
      if (k === 'Delete' || k === 'Backspace') { if (!editable) return; take(() => { desk.run(() => (seen ? book.removePicture(desk.chart!) : book.removeChart(s, desk.chart!))); desk.pickChart(null); }); return; }
      if (k === 'Escape') { leaving.current = true; take(() => desk.pickChart(null)); return; }
      if (c && seen && arrow && !ctrl && editable) { take(() => desk.run(() => book.updatePicture(c.id, e.shiftKey ? scaled(c, c.w + (arrow[1] || arrow[0]) * 10) : { x: Math.max(0, c.x + arrow[1] * 10), y: Math.max(0, c.y + arrow[0] * 10) }))); return; }
      if (c && arrow && !ctrl && editable) { take(() => desk.run(() => book.updateChart(s, c.id, e.shiftKey ? { w: Math.max(160, c.w + arrow[1] * 10), h: Math.max(120, c.h + arrow[0] * 10) } : { x: Math.max(0, c.x + arrow[1] * 10), y: Math.max(0, c.y + arrow[0] * 10) }))); return; }
    }
    if (arrow && !e.altKey) return take(() => desk.move(arrow[0], arrow[1], { extend: e.shiftKey, jump: ctrl }));
    if (k === 'Enter') return take(() => desk.advance(e.shiftKey ? -1 : 1, 0));
    if (k === 'Tab') { if (leaving.current) return; return take(() => desk.advance(0, e.shiftKey ? -1 : 1)); }
    // After Escape, Tab goes on to the next part of the screen, so the sheet never holds on to the keyboard.
    if (k === 'Escape') { leaving.current = true; if (desk.clip || desk.more.length) { desk.clip = null; desk.let(); } return; }
    if (k === 'F8' && e.shiftKey) return take(() => desk.keep());
    if (k === 'Home') return take(() => { const r = ctrl ? s.frozen.rows : sel.r, c = s.frozen.cols; if (e.shiftKey) desk.extend(ctrl ? 0 : desk.sel.e.r, 0); else desk.select(r, c < s.cols.length ? c : 0); });
    if (k === 'End' && ctrl) return take(() => { const r = Math.max(0, s.used.r), c = Math.max(0, s.used.c); if (e.shiftKey) desk.extend(r, c); else desk.select(r, c); });
    if (k === 'PageDown' || k === 'PageUp') return take(() => {
      if (ctrl) { const list = book.shown, i = list.indexOf(s) + (k === 'PageDown' ? 1 : -1); if (list[i]) desk.show(list[i]!.id); return; }
      const h = (focus.current!.parentElement!.clientHeight / zoom - 60) * (k === 'PageDown' ? 1 : -1), from = e.shiftKey ? desk.sel.e : sel, y = s.tops[from.r]! + h; let r = from.r; while (h > 0 ? r < s.rows.length - 1 && s.tops[r]! < y : r > 0 && s.tops[r]! > y) r += h > 0 ? 1 : -1;
      if (e.shiftKey) desk.extend(r, desk.sel.e.c); else desk.select(r, sel.c);
    });
    if (k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) return take(() => { const b = document.getElementById(`cell-${sel.r}-${sel.c}`)?.getBoundingClientRect(); setMenu({ x: b?.left ?? 200, y: b?.bottom ?? 200 }); });
    if (ctrl && !e.altKey) {
      const letter = k.toLowerCase();
      if (letter === 'a') return take(() => desk.selectAll()); if (letter === 'p' && !e.shiftKey) return take(() => setDialog('paper')); if (letter === 'f' || letter === 'h') return take(() => setFind(true));
      // Digits by their key, because with Shift every keyboard writes another sign there.
      const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1];
      if ((e.shiftKey && digit === '8') || k === '*') return take(() => desk.selectAll()); if (k === '`' || e.code === 'Backquote') return take(() => desk.showFormulas()); if (k === 'Backspace') return take(() => desk.back());
      if (k === '[') return take(() => toggle('follow'));
      if (letter === 'g') return take(() => { const box = document.querySelector<HTMLInputElement>('.name-box'); box?.focus(); box?.select(); });
      if (letter === 's') return take(() => toast(state.connected ? t('Baobab saves as you type.') : t('Saved on this device. It is sent when you are online again.')));
      if (k === ' ') return take(() => desk.selectCols(q.c1, q.c2)); if (letter === 'v') { asValues.current = e.shiftKey; return; }
      if (!editable) return;
      if (letter === 'z') return take(() => (e.shiftKey ? desk.redo() : desk.undo())); if (letter === 'y') return take(() => desk.redo());
      const st = book.style(s, sel.r, sel.c), flip = ({ b: 'b', i: 'i', u: 'u', 5: 's' } as Record<string, 'b' | 'i' | 'u' | 's'>)[letter]; if (flip) return take(() => desk.format({ [flip]: st[flip] ? undefined : 1 }));
      if (letter === 'd') return take(() => desk.fill('down')); if (letter === 'r' && !e.shiftKey) return take(() => desk.fill('right'));
      if (e.shiftKey && digit && SHIFTED[digit] !== undefined) return take(() => (digit === '7' ? desk.each((q) => book.borders(s, book.trim(s, q).r2 < q.r2 && (desk.wholeCols || desk.wholeRows) ? book.trim(s, q) : q, 'outer')) : desk.format({ nf: SHIFTED[digit] })));
      if (letter === 'l' && e.shiftKey) return take(() => desk.toggleFilter());
      if (k === ':' || (k === ';' && e.shiftKey)) return take(() => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); desk.begin(`${two(d.getHours())}:${two(d.getMinutes())}`); });
      if (k === '"' || k === "'") return take(() => desk.fromAbove(e.shiftKey));
      if (k === ';') return take(() => { const d = new Date(), two = (n: number) => String(n).padStart(2, '0'); desk.begin(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`); });
      return;
    }
    if (k === ' ' && e.shiftKey) return take(() => desk.selectRows(q.r1, q.r2));
    if (!editable) return;
    if (e.altKey && e.shiftKey && !ctrl && (k === 'ArrowRight' || k === 'ArrowLeft') && editable) return take(() => desk.group(k === 'ArrowRight' ? 1 : -1));
    if (ctrl && e.altKey) { const axis = desk.wholeCols ? 'cols' : 'rows'; if (e.code === 'Equal' || k === '+') return take(() => desk.insert(axis)); if (e.code === 'Minus' || k === '-') return take(() => desk.remove(axis)); if (e.code === 'Digit9') return take(() => desk.hide('rows')); if (e.code === 'Digit0') return take(() => desk.hide('cols')); }
    if (e.altKey && k === '=') return take(() => desk.total()); if (e.altKey && k === 'F1') return take(addChart); if (e.shiftKey && k === 'F3') return take(() => setPanel('functions'));
    if (e.altKey && k === 'ArrowDown' && book.listAt(s, sel.r, sel.c)) return take(() => { const b = document.getElementById(`cell-${sel.r}-${sel.c}`)?.getBoundingClientRect(); if (b) setList({ x: b.left, y: b.bottom }); });
    if (k === 'F2' && e.shiftKey) return take(comment);
    if (k === 'F2') return take(() => { desk.begin(); desk.settle(); });
    if (k === 'Delete' || k === 'Backspace') return take(() => { if (k === 'Backspace') desk.begin(''); else desk.clear(); });
    // The letter itself is not handled here: the text box opens in time to receive it, which also works for input methods.
    if ((k.length === 1 && (!e.altKey || letterKey)) || k === 'Process' || k === 'Unidentified') { if (sel.r < s.rows.length) flushSync(() => desk.begin('')); }
  };

  const marks: Mark[] = [...others.filter((o) => o.sheet === s.id)];
  const followed = desk.typing ?? (desk.formulas && book.isFormula(s, sel.r, sel.c) ? { sheet: s.id, text: book.input(s, sel.r, sel.c) } : null);
  if (followed?.text.startsWith('=')) {
    const y = followed; let i = 0; const seen = new Map<string, string>();
    for (const p of placesIn(y.text.slice(1))) { const on = p.sheet === undefined ? y.sheet : book.places.sheetByName(p.sheet), id = `${on}!${p.text}`, color = seen.get(id) ?? PLACES[i++ % PLACES.length]!, q = parseRange(p.text); seen.set(id, color); if (on === s.id && q && q.r1 < s.rows.length && q.c1 < s.cols.length) marks.push({ q: { ...q, r2: Math.min(q.r2, s.rows.length - 1), c2: Math.min(q.c2, s.cols.length - 1) }, color }); }
  }
  // While a formula is followed, its cells wear the colours of the panel, and arrows go from them to it and on from there.
  const trace = panel === 'follow' && !desk.typing && sel.r < s.rows.length && sel.c < s.cols.length ? { from: readsOf(book, s, sel.r, sel.c).map((x, i) => ({ ...x, color: PLACES[i % PLACES.length]! })), to: readersOf(book, s, sel.r, sel.c) } : null;
  if (trace && !followed) for (const x of trace.from) if (x.sheet === s) marks.push({ q: x.q, color: x.color });
  const cut = desk.marked; if (cut?.sheet === s.id) marks.push({ q: cut.q, color: '#1d7a46', dashed: true });
  const cells = <CellMenu desk={desk} s={s} onCopy={(c) => void copy(c)} onPaste={(o) => void paste(o)} onSize={setDialog} onComment={comment} onFollow={() => setPanel('follow')} />, y = desk.typing;
  const Asked = dialog && dialog !== 'rows' && dialog !== 'cols' && dialog !== 'paper' ? { entry: EntryDialog, link: LinkDialog, spark: SparkDialog, duplicates: DuplicatesDialog, split: SplitDialog, seek: SeekDialog, table: TableDialog, lock: LockDialog, texts: TextsDialog, ahead: AheadDialog, best: BestDialog, whatif: WhatIfDialog, scenarios: ScenarioDialog, together: TogetherDialog }[dialog] : null;
  const over = (p: Pane) => <>
    {trace && <Arrows s={s} at={sel} from={trace.from.filter((x) => x.sheet === s)} to={trace.to.filter((x) => x.sheet === s).slice(0, 40)} />}
    {s.paper.rowBreaks?.map((r) => (r < s.rows.length && r >= p.r1 && r <= p.r2 + 1 ? <i key={`r${r}`} className="page-line" style={{ top: s.tops[r]!, left: 0, width: s.lefts[s.cols.length]! }} /> : null))}{s.paper.colBreaks?.map((c) => (c < s.cols.length && c >= p.c1 && c <= p.c2 + 1 ? <i key={`c${c}`} className="page-line up" style={{ left: s.lefts[c]!, top: 0, height: s.tops[s.rows.length]! }} /> : null))}
    {book.charts(s).filter((c) => overlaps(s, p, c)).map((c) => <OnSheet key={c.id} desk={desk} item={c} name={t('Change the chart {name}', { name: c.title || t(KIND_NAMES[c.kind]) })} least={[160, 120]} zoom={zoom} onLive={pull(c.id)} onOpen={() => setPanel('chart')} onChange={(x) => book.updateChart(s, c.id, x)} onFocusBack={back}>{(w, h) => <ChartView book={book} on={c.on} q={c.q} chart={c} w={w} h={h} />}</OnSheet>)}
    {book.picturesOf(s).filter((c) => overlaps(s, p, c)).map((c) => <OnSheet key={c.id} desk={desk} item={c} name={c.alt ? t('Change the picture {name}', { name: c.alt }) : t('Change the picture')} ratio zoom={zoom} onLive={pull(c.id)} onOpen={() => setPanel('picture')} onChange={(x) => book.updatePicture(c.id, x)} onFocusBack={back}>{() => <PictureView file={file} p={c} />}</OnSheet>)}
    <ShapeLayer desk={desk} s={s} p={p} zoom={zoom} writing={wordsIn} onWrite={setWordsOf} onPanel={() => setPanel('shape')} onFocusBack={back} />
    {book.slicersOf(s).filter((c) => overlaps(s, p, c)).map((c) => <OnSheet key={c.id} desk={desk} item={c} least={isTimeline(c) ? [220, 130] : [120, 80]} zoom={zoom} onChange={(x) => book.updateSlicer(c.id, x)} onFocusBack={back}>{() => (isTimeline(c) ? <TimelineView desk={desk} x={c} /> : <SlicerView desk={desk} s={s} x={c} />)}</OnSheet>)}
    {y && y.where === 'cell' && y.sheet === s.id && inside(p, y.r, y.c) && <TextBox desk={desk} where="cell" style={editorBox(desk, s, y.r, y.c, p)} />}
  </>;
  return (
    <div className="writer sheets">
      <FileBar session={session} state={state} user={user} usual="Untitled spreadsheet" making={making} downloads={<>
        <MenuItem icon={<FileSpreadsheet />} onClick={() => void makeXlsx()}>{t('Excel spreadsheet (.xlsx)')}</MenuItem><MenuItem icon={<LockKeyhole />} onClick={() => void withPassword({ name: t('Excel spreadsheet (.xlsx)'), save: makeXlsx }, (seal) => makePdf(undefined, seal))}>{t('Locked with a password…')}</MenuItem><MenuItem icon={<Download />} onClick={() => void makePdf()}>{t('PDF')}</MenuItem><MenuItem icon={<FileText />} onClick={makeCsv}>{t('This sheet as text (.csv)')}</MenuItem><MenuItem icon={<Printer />} onClick={() => setDialog('paper')} hint="Ctrl P">{t('Print and paper…')}</MenuItem>
        {info?.original && <MenuItem icon={<FileText />} onClick={() => saveOriginal(file, info)}>{t('The file it was imported from')}</MenuItem>}</>} />
      {editable ? <Toolbar desk={desk} onShape={(n, box) => { const id = putShape(desk, n, box); if (id) { if (isRod(n)) { setPanel('shape'); back(); } else setTimeout(() => setWordsOf(id)); reveal(); } }} onPicture={() => void picture()} onChart={addChart} onTable={() => (book.tableAt(s, sel.r, sel.c) ? setPanel('table') : desk.alone() && setDialog('table'))} onPivot={pivot} onComment={comment} onNames={() => setPanel('names')} onFollow={() => setPanel('follow')} onMistakes={() => setPanel('mistakes')} onRules={() => setPanel('rules')} onTool={(x) => { if (['entry', 'link', 'lock'].includes(x) || desk.alone()) setDialog(x); }} onFind={() => setFind(true)} cells={cells} /> : <ReadingNotice info={info} />}
      <ImportNotes file={file} /><Incoming file={file} book={book} s={s} editable={editable} connected={state.connected} />
      <div className="formula-bar"><NameBox desk={desk} onDone={back} /><SquareFunction aria-hidden="true" /><TextBox desk={desk} where="bar" shown={book.inputSaid(s, sel.r, sel.c)} /></div>
      <div className="desk">
        <div className="sheet-area" onDragOver={(e) => { if (editable && e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={(e) => { const f = [...e.dataTransfer.files].find((x) => x.type.startsWith('image/')); if (!f || !editable) return; e.preventDefault(); e.stopPropagation(); void picture(f); }}>
          {hears && editable && <Suspense fallback={null}><Dictate desk={desk} onClose={() => { setHears(false); if (desk.finish()) back(); }} /></Suspense>}
          {find && <FindBar desk={desk} onClose={() => { setFind(false); back(); }} />}{desk.choosing && <Choosing n={desk.things.length} onDone={() => { desk.choose(false); back(); }} />}
          <Grid desk={desk} book={book} s={s} zoom={zoom} marks={marks} focus={focus} over={over} label={t('{name}, cells. Press Escape and then Tab to leave.', { name: s.name })} onKey={key} onMenu={(mx, my) => setMenu({ x: mx, y: my })} onFilter={(c, b) => setFilter({ c, at: { x: b.left, y: b.bottom } })} onList={(b) => setList({ x: b.left - 100, y: b.bottom })}
            onCopy={(e, c) => { const o = desk.copy(c); if (!o) return; e.preventDefault(); e.clipboardData.setData('text/plain', o.text); e.clipboardData.setData('text/html', o.html); }} onPaste={(e) => { e.preventDefault(); const seen = [...e.clipboardData.files].find((f) => f.type.startsWith('image/')); if (seen && editable && !e.clipboardData.getData('text/plain')) { void picture(seen); return; } desk.paste(e.clipboardData.getData('text/plain'), e.clipboardData.getData('text/html'), asValues.current ? 'values' : 'all'); asValues.current = false; }} />
          <Tabs desk={desk} s={s} onLock={() => setDialog('lock')} />
        </div>
        {panel && <aside className="panel-side"><header><h2>{{ chart: t('Chart'), rules: t('Colour rules'), functions: t('Functions'), versions: t('Versions'), pivot: t('Pivot table'), notes: t('Comments'), names: t('Names'), table: t('Table'), picture: t('Picture'), shape: t('Shape'), follow: t('Follow the formula'), mistakes: t('Look for mistakes') }[panel]}</h2><IconButton label={t('Close')} onClick={() => setPanel(null)}><X /></IconButton></header>
          {panel === 'chart' && <ChartPanel desk={desk} />}{panel === 'picture' && <PicturePanel desk={desk} file={file} />}{panel === 'shape' && <ShapePanel desk={desk} />}{panel === 'rules' && <RulesPanel desk={desk} />}{panel === 'functions' && <FunctionsPanel desk={desk} />}
          <Suspense fallback={null}>{panel === 'follow' && <FollowPanel desk={desk} colors={PLACES} />}{panel === 'mistakes' && <MistakesPanel desk={desk} />}</Suspense>
          {panel === 'pivot' && <PivotPanel desk={desk} onButtons={reveal} />}{panel === 'table' && <TablePanel desk={desk} onButtons={reveal} onMake={() => setDialog('table')} />}{panel === 'names' && <NamesPanel desk={desk} />}{panel === 'notes' && <NotesPanel desk={desk} user={user} owner={role === 'owner'} writing={writing} onWriting={setWriting} />}
          {panel === 'versions' && <Versions<Workbook> session={session} editable={editable} connected={state.connected} preview={(c) => <Preview content={c} />} restore={(c) => fillDoc(session.doc, c)} />}
        </aside>}
        <nav className="rail" aria-label={t('Panels')}>
          <IconButton label={t('Chart')} active={panel === 'chart'} onClick={() => toggle('chart')}><ChartColumn /></IconButton><IconButton label={t('Pictures')} active={panel === 'picture'} onClick={() => toggle('picture')}><ImageIcon /></IconButton><IconButton label={t('Shapes')} active={panel === 'shape'} onClick={() => toggle('shape')}><Shapes /></IconButton><IconButton label={t('Tables')} active={panel === 'table'} onClick={() => toggle('table')}><SheetIcon /></IconButton><IconButton label={t('Pivot table')} active={panel === 'pivot'} onClick={() => toggle('pivot')}><Table2 /></IconButton><IconButton label={t('Comments')} active={panel === 'notes'} onClick={() => toggle('notes')}><MessageSquareText /></IconButton><IconButton label={t('Colour rules')} active={panel === 'rules'} onClick={() => toggle('rules')}><Palette /></IconButton>
          <IconButton label={t('Functions')} active={panel === 'functions'} onClick={() => toggle('functions')}><SquareFunction /></IconButton><IconButton label={t('Versions')} active={panel === 'versions'} onClick={() => toggle('versions')}><History /></IconButton>{editable && <IconButton label={t('Dictate')} active={hears} onMouseDown={(e) => e.preventDefault()} onClick={() => setHears(!hears)}><Speech /></IconButton>}
        </nav>
      </div>
      <Status desk={desk} s={s} zoom={zoom} onZoom={setZoom} />
      {menu && <Floating at={menu} label={t('Cells')} menu onClose={() => { setMenu(null); back(); }}>{cells}</Floating>}
      {filter && <Floating at={filter.at} label={t('Filter')} onClose={() => { setFilter(null); back(); }}><FilterMenu desk={desk} c={filter.c} onButtons={reveal} onClose={() => { setFilter(null); back(); }} /></Floating>}
      {list && <Floating at={list} label={t('Choices')} menu onClose={() => { setList(null); back(); }}>{(book.listAt(s, sel.r, sel.c) ?? []).map((x) => <MenuItem key={x} onClick={() => desk.run(() => book.type(s, sel.r, sel.c, x))}>{x}</MenuItem>)}</Floating>}
      {Asked && <Suspense fallback={null}><Asked desk={desk} onClose={() => { setDialog(null); back(); }} /></Suspense>}{(dialog === 'rows' || dialog === 'cols') && <SizeDialog desk={desk} axis={dialog} onClose={() => { setDialog(null); back(); }} />}
      {dialog === 'paper' && <PaperDialog desk={desk} file={file} title={meta.title} all={allSheets} onAll={setAllSheets} making={making} onPdf={() => void makePdf(allSheets ? undefined : s.id)} onClose={() => { setDialog(null); back(); }} />}
      {printing && <div className="print-area"><PrintPages desk={desk} sheets={allSheets ? book.order.filter((x) => !x.hiddenSheet) : [s]} file={file} title={meta.title} /></div>}
    </div>
  );
}

/** The text box grows with its text, over the cells beside and below. */
function editorBox(desk: Desk, s: SheetView, r: number, c: number, p: Pane): CSSProperties {
  const m = desk.book.mergeAt(s, r, c), b = box(s, m ?? { r1: r, r2: r, c1: c, c2: c }) as { left: number; top: number; width: number; height: number }, st = desk.book.style(s, r, c);
  return { left: b.left, top: b.top, minWidth: b.width + 1, minHeight: b.height + 1, maxWidth: Math.max(b.width + 1, Math.min(640, p.dx + p.x + p.w - b.left)), maxHeight: Math.max(b.height + 1, p.dy + p.y + p.h - b.top), fontSize: `${st.size ?? 11}pt`, fontWeight: st.b ? 700 : 400 };
}

/** Arrows from the cells a formula reads to its own cell, and from there to the formulas that read it. */
function Arrows({ s, at, from, to }: { s: SheetView; at: { r: number; c: number }; from: { q: Rect; color: string }[]; to: { r: number; c: number }[] }) {
  type P = [number, number]; const middle = (q: Rect): P => [(s.lefts[q.c1]! + s.lefts[Math.min(q.c2, s.cols.length - 1) + 1]!) / 2, (s.tops[q.r1]! + s.tops[Math.min(q.r2, s.rows.length - 1) + 1]!) / 2], one = (r: number, c: number) => middle({ r1: r, c1: c, r2: r, c2: c }), here = one(at.r, at.c);
  // The arrow ends beside the number, not on it.
  const line = (a: P, b: P, color: string, key: string) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 4) return null; const u: P = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], e: P = [b[0] - u[0] * 8, b[1] - u[1] * 8], h = [1, -1].map((k) => `${e[0] - u[0] * 9 + u[1] * 4.5 * k},${e[1] - u[1] * 9 - u[0] * 4.5 * k}`); return <g key={key} fill={color} stroke={color}><line x1={a[0]} y1={a[1]} x2={e[0] - u[0] * 7} y2={e[1] - u[1] * 7} /><circle cx={a[0]} cy={a[1]} r="3" /><polygon points={`${e[0]},${e[1]} ${h.join(' ')}`} /></g>; };
  return <svg className="trace" aria-hidden="true">{from.map((x, i) => line(middle(x.q), here, x.color, `f${i}`))}{to.map((x, i) => line(here, one(x.r, x.c), '#475569', `t${i}`))}</svg>;
}
/** Another size for a shape or a line. */
const resized = (x: Shape, w: number, h: number) => ({ w, h, ...(x.way ? { way: wayAt(x.way, w, h) } : {}) });
function useOthers(session: DocSession, desk: Desk, version: number): (Mark & { sheet: string })[] {
  const [, again] = useState(0);
  useEffect(() => { const f = () => again((n) => n + 1); session.awareness.on('change', f); return () => session.awareness.off('change', f); }, [session]);
  return useMemo(() => [...session.awareness.getStates()].flatMap(([id, x]) => {
    if (id === session.doc.clientID) return [];
    const at = x.at as { sheet?: unknown; a?: unknown; e?: unknown } | undefined, u = x.user as { name?: unknown; color?: unknown } | undefined, s = desk.book.sheet(typeof at?.sheet === 'string' ? at.sheet : null), q = s && desk.book.whereIs(s, `${String(at!.a)}|${String(at!.e)}`);
    return s && q ? [{ sheet: s.id, q, name: String(u?.name ?? '').slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(String(u?.color)) ? String(u!.color) : '#1f4d8f' }] : [];
  }), [session.awareness.getStates(), [...session.awareness.getStates().values()].map((x) => JSON.stringify(x)).join(), version]);
}

function NameBox({ desk, onDone }: { desk: Desk; onDone: () => void }) {
  const { q, sel } = desk, s = desk.s!, m = desk.book.mergeAt(s, sel.r, sel.c), now = m && rangeName(m) === rangeName(q) ? rangeName({ ...m, r2: m.r1, c2: m.c1 }) : desk.wholeCols ? `${colName(q.c1)}:${colName(q.c2)}` : desk.wholeRows ? `${q.r1 + 1}:${q.r2 + 1}` : desk.several ? desk.place : rangeName(q), [text, setText] = useState<string | null>(null);
  return <><datalist id="sheet-names">{[...desk.book.namesOf().filter((n) => n.at), ...desk.book.tables].map((n) => <option key={n.name} value={n.name} />)}</datalist><input className="name-box" list="sheet-names" aria-label={t('Place. Type one to go there, or a name for the chosen cells')} value={text ?? now} spellCheck={false} onFocus={(e) => { setText(now); const el = e.target; requestAnimationFrame(() => { if (document.activeElement === el) el.select(); }); }} onBlur={() => setText(null)} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (desk.goTo(e.currentTarget.value.trim())) onDone(); } if (e.key === 'Escape') onDone(); }} /></>;
}

function CellMenu({ desk, s, onCopy, onPaste, onSize, onComment, onFollow }: { desk: Desk; s: SheetView; onFollow: () => void; onComment: () => void; onCopy: (cut: boolean) => void; onPaste: (only: 'all' | 'values' | 'look') => void; onSize: (what: Tool | 'rows' | 'cols') => void }) {
  const { q } = desk, sum = (axis: 'rows' | 'cols') => desk.lines(axis).reduce((n, [a, b]) => n + b - a + 1, 0), rows = sum('rows'), cols = sum('cols'), many = (one: string, more: string, n: number) => (n === 1 ? t(one) : t(more, { n }));
  const hidden = (axis: 'rows' | 'cols') => { const [a, b, e] = axis === 'rows' ? [q.r1, q.r2, s.tops] : [q.c1, q.c2, s.lefts]; for (let i = Math.max(0, a - 1); i <= Math.min(e.length - 2, b + 1); i++) if (desk.book.line(s, axis === 'rows' ? 'rowInfo' : 'colInfo', i).hidden) return true; return false; };
  const unhide = (axis: 'rows' | 'cols') => { const [a, b, n] = axis === 'rows' ? [q.r1, q.r2, s.rows.length] : [q.c1, q.c2, s.cols.length]; let i = a, j = b; const is = (k: number) => k >= 0 && k < n && !!desk.book.line(s, axis === 'rows' ? 'rowInfo' : 'colInfo', k).hidden; while (is(i - 1)) i--; while (is(j + 1)) j++; desk.run(() => desk.book.hide(s, axis, i, j, false)); };
  const Item = MenuItem, follow = <Item icon={<Waypoints />} hint="Ctrl [" onClick={onFollow}>{t('Where this number comes from')}</Item>;
  if (!desk.editable) return <><Item icon={<Copy />} hint="Ctrl C" onClick={() => onCopy(false)}>{t('Copy')}</Item>{follow}</>;
  return <>
    <Item icon={<Scissors />} hint="Ctrl X" onClick={() => onCopy(true)}>{t('Cut')}</Item><Item icon={<Copy />} hint="Ctrl C" onClick={() => onCopy(false)}>{t('Copy')}</Item><Item icon={<ClipboardPaste />} hint="Ctrl V" onClick={() => onPaste('all')}>{t('Paste')}</Item>
    <Item hint="Ctrl Shift V" onClick={() => onPaste('values')}>{t('Paste values only')}</Item>{desk.clip && <Item onClick={() => onPaste('look')}>{t('Paste formatting only')}</Item>}<hr />
    {!desk.wholeCols && <><Item icon={<ArrowUp />} onClick={() => desk.insert('rows')}>{many('Insert a row above', 'Insert {n} rows above', rows)}</Item><Item icon={<ArrowDown />} onClick={() => desk.insert('rows', true)}>{many('Insert a row below', 'Insert {n} rows below', rows)}</Item></>}
    {!desk.wholeRows && <><Item icon={<ArrowLeft />} onClick={() => desk.insert('cols')}>{many('Insert a column left', 'Insert {n} columns left', cols)}</Item><Item icon={<ArrowRight />} onClick={() => desk.insert('cols', true)}>{many('Insert a column right', 'Insert {n} columns right', cols)}</Item></>}<hr />
    {!desk.wholeCols && <Item icon={<Trash2 />} onClick={() => desk.remove('rows')}>{many('Delete the row', 'Delete {n} rows', rows)}</Item>}{!desk.wholeRows && <Item icon={<Trash2 />} onClick={() => desk.remove('cols')}>{many('Delete the column', 'Delete {n} columns', cols)}</Item>}
    {!desk.wholeCols && <Item icon={<FoldVertical />} hint="Alt Shift →" onClick={() => desk.group(1, 'rows')}>{many('Group the row', 'Group {n} rows', rows)}</Item>}{!desk.wholeRows && <Item icon={<FoldHorizontal />} onClick={() => desk.group(1, 'cols')}>{many('Group the column', 'Group {n} columns', cols)}</Item>}{(['rows', 'cols'] as const).map((axis) => s.groups[axis].some((g) => (axis === 'rows' ? !desk.wholeCols && g.from <= q.r2 && g.to >= q.r1 : !desk.wholeRows && g.from <= q.c2 && g.to >= q.c1)) && <Item key={axis} onClick={() => desk.group(-1, axis)}>{axis === 'rows' ? t('Take rows out of the group') : t('Take columns out of the group')}</Item>)}<hr />
    {follow}{desk.book.behind(s, desk.sel.r, desk.sel.c) && <Item icon={<Rows3 />} onClick={() => showBehind(desk)}>{t('Show the rows behind this number')}</Item>}
    {linkAt(desk.book, s, desk.sel.r, desk.sel.c) && <Item icon={<ExternalLink />} onClick={() => desk.openLink(linkAt(desk.book, s, desk.sel.r, desk.sel.c)!)}>{t('Open the link')}</Item>}<Item icon={<Link />} onClick={() => onSize('link')}>{t('Link')}</Item>
    <Item icon={<MessageSquarePlus />} hint="Shift F2" onClick={onComment}>{t('Comment')}</Item>
    <Item hint="Del" onClick={() => desk.clear()}>{t('Clear the contents')}</Item><hr />
    {!desk.wholeCols && <Item icon={<MoveVertical />} onClick={() => onSize('rows')}>{t('Row height…')}</Item>}{!desk.wholeRows && <Item icon={<MoveHorizontal />} onClick={() => onSize('cols')}>{t('Column width…')}</Item>}
    {!desk.wholeCols && q.r1 > 0 && <Item icon={<Printer />} onClick={() => desk.run(() => desk.book.breakAt(s, 'rows', q.r1))}>{s.paper.rowBreaks?.includes(q.r1) ? t('No new page at this row') : t('New page from this row')}</Item>}{!desk.wholeRows && q.c1 > 0 && <Item icon={<Printer />} onClick={() => desk.run(() => desk.book.breakAt(s, 'cols', q.c1))}>{s.paper.colBreaks?.includes(q.c1) ? t('No new page at this column') : t('New page from this column')}</Item>}
    {!desk.wholeCols && <Item icon={<EyeOff />} onClick={() => desk.eachLine('rows', (a, b) => desk.book.hide(s, 'rows', a, b, true))}>{many('Hide the row', 'Hide {n} rows', rows)}</Item>}{!desk.wholeRows && <Item icon={<EyeOff />} onClick={() => desk.eachLine('cols', (a, b) => desk.book.hide(s, 'cols', a, b, true))}>{many('Hide the column', 'Hide {n} columns', cols)}</Item>}
    {hidden('rows') && <Item icon={<Eye />} onClick={() => unhide('rows')}>{t('Show hidden rows here')}</Item>}{hidden('cols') && <Item icon={<Eye />} onClick={() => unhide('cols')}>{t('Show hidden columns here')}</Item>}
  </>;
}

/** A panel at a point of the screen. As a menu it closes after a choice and is walked through with the arrow keys. */
function Floating({ at, label, menu, onClose, children }: { at: Spot; label: string; menu?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [place, setPlace] = useState<CSSProperties>({ left: at.x, top: at.y, visibility: 'hidden' }), close = useRef(onClose); close.current = onClose;
  useLayoutEffect(() => { const el = ref.current!, w = el.offsetWidth, h = Math.min(el.scrollHeight + 2, innerHeight - 16); setPlace({ left: Math.max(8, Math.min(at.x, innerWidth - w - 8)), top: Math.max(8, Math.min(at.y, innerHeight - h - 8)), maxHeight: innerHeight - 16 }); if (menu) requestAnimationFrame(() => el.querySelector<HTMLElement>('button:not(:disabled)')?.focus()); }, [at, menu]);
  useEffect(() => { const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as globalThis.Node)) close.current(); }; addEventListener('pointerdown', outside, true); return () => removeEventListener('pointerdown', outside, true); }, []);
  return <div ref={ref} className={menu ? 'panel menu' : 'panel'} role={menu ? 'menu' : 'dialog'} aria-label={label} style={place} onClick={menu ? () => onClose() : undefined} onContextMenu={(e) => e.preventDefault()} onKeyDown={(e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    if (menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const items = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled)')], i = items.indexOf(document.activeElement as HTMLElement); items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
  }}>{children}</div>;
}

function Tabs({ desk, s, onLock }: { desk: Desk; s: SheetView; onLock: () => void }) {
  const { book } = desk, [naming, setNaming] = useState<string | null>(null), hidden = book.order.filter((x) => x.hiddenSheet), i = book.shown.indexOf(s), done = (name: string) => { const x = book.sheet(naming); setNaming(null); if (x && name.trim() !== x.name) desk.run(() => book.rename(x, name)); };
  const step = (by: -1 | 1) => { const target = book.shown[i + by]; while (target && Math.sign(book.order.indexOf(target) - book.order.indexOf(s)) === by) book.moveSheet(s, by); };
  return (
    <div className="tab-bar">
      <div className="tabs" role="tablist" aria-label={t('Sheets')} onKeyDown={(e) => { const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, next = book.shown[i + by]; if (by && next && !naming) { e.preventDefault(); desk.show(next.id); requestAnimationFrame(() => document.getElementById(`tab-${next.id}`)?.focus()); } }}>
        {book.shown.map((x) => <button key={x.id} id={`tab-${x.id}`} type="button" role="tab" aria-selected={x === s} tabIndex={x === s ? 0 : -1} style={x.color ? { boxShadow: `inset 0 -3px ${x.color}` } : undefined} onPointerDown={(e) => { if (desk.typing) e.preventDefault(); }} onClick={() => desk.show(x.id)} onDoubleClick={() => { if (desk.editable) setNaming(x.id); }}>{x.protect && <Lock className="tab-lock" role="img" aria-hidden={false} aria-label={t('Locked')} />}{x.name}</button>)}
      </div>
      {naming && <input className="sheet-name" autoFocus defaultValue={book.sheet(naming)?.name} maxLength={31} aria-label={t('Name of the sheet')} onFocus={(e) => e.target.select()} onBlur={(e) => done(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setNaming(null); }} />}
      {desk.editable && <><IconButton label={t('Add a sheet')} onClick={() => desk.run(() => desk.show(book.addSheet()))}><Plus /></IconButton>
        <Popover menu label={t('This sheet')} button={<ChevronUp />}>{() => <>
          <MenuItem icon={<Pencil />} onClick={() => setNaming(s.id)}>{t('Rename')}</MenuItem><MenuItem icon={<Copy />} onClick={() => desk.run(() => desk.show(book.copySheet(s)))}>{t('Make a copy')}</MenuItem>
          <MenuItem icon={<ArrowLeft />} disabled={i <= 0} onClick={() => desk.run(() => step(-1))}>{t('Move left')}</MenuItem><MenuItem icon={<ArrowRight />} disabled={i >= book.shown.length - 1} onClick={() => desk.run(() => step(1))}>{t('Move right')}</MenuItem>
          <MenuItem icon={s.protect ? <LockOpen /> : <Lock />} onClick={onLock}>{s.protect ? t('Unlock, or change what is locked') : t('Lock this sheet')}</MenuItem>
          <MenuItem icon={<EyeOff />} disabled={book.shown.length < 2} onClick={() => desk.run(() => book.hideSheet(s, true))}>{t('Hide')}</MenuItem>{hidden.map((x) => <MenuItem key={x.id} icon={<Eye />} onClick={() => desk.run(() => { book.hideSheet(x, false); desk.show(x.id); })}>{t('Show {name}', { name: x.name })}</MenuItem>)}
          <MenuItem icon={<Trash2 />} disabled={book.shown.length < 2} onClick={() => { const { name } = s; if (desk.run(() => book.dropSheet(s))) toast(t('“{name}” was deleted.', { name }), { action: { label: t('Undo'), run: () => desk.undo() } }); }}>{t('Delete')}</MenuItem></>}</Popover></>}
    </div>
  );
}

function Status({ desk, s, zoom, onZoom }: { desk: Desk; s: SheetView; zoom: number; onZoom: (z: number) => void }) {
  const sums = useMemo(() => desk.sums(), [desk.book.version, s, desk.place]), why = desk.typing ? null : desk.book.explain(s, desk.sel.r, desk.sel.c), from = why || desk.typing ? null : desk.book.filledFrom(s, desk.sel.r, desk.sel.c), out = s.filteredOut.size;
  return <footer className="status">{why ? <span className="why-text" role="status">{t(why)}</span> : from ? <span role="status">{t('Filled in by the formula in {place}', { place: `${colName(from.c)}${from.r + 1}` })}</span> : out > 0 && <span>{out === 1 ? t('1 row is hidden by the filter') : t('{n} rows are hidden by the filter', { n: out })}</span>}{desk.adding ? <span role="status">{t('Choose more: arrows move, Shift and arrows choose, Shift F8 for another area, Escape ends.')}</span> : desk.several && <span role="status">{t('{n} areas', { n: desk.qs.length })}</span>}<span className="space" />
    {sums && sums.count > 1 && <>{sums.numbers > 1 && <><span>{t('Sum: {n}', { n: show(sums.sum, sums.nf).text })}</span><span>{t('Average: {n}', { n: show(sums.sum / sums.numbers, sums.nf ?? '#,##0.##########').text.replace(/\.$/, '') })}</span></>}<span>{t('Count: {n}', { n: sums.count })}</span></>}
    <label>{t('Zoom')} <select value={zoom} onChange={(e) => onZoom(Number(e.target.value))}>{[0.5, 0.75, 0.9, 1, 1.25, 1.5, 2].map((z) => <option key={z} value={z}>{Math.round(z * 100)}%</option>)}</select></label></footer>;
}
