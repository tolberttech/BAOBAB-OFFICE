/**
 * Pages while writing. The text stays one text; where a page is full, a gap is laid into it with the foot of that page and the head of the next.
 * The places are worked out by measuring the text without the gaps, so they do not depend on where the gaps were before. A PDF and Word break their
 * lines a little differently, so the end of a page can lie a line away from theirs.
 */
import { Extension, type Editor } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { edgePieces, edgeWords, logoHeight, footZones, otherSide, paperOf, partOf, zonesOf, type Meta, type PartSettings, type Zones } from '@baobab/docs';

/** The picture for headers and footers. `src` is null until it is on this device. */
export interface Logo { src: string | null; height: number }
/** Writes one place of a header. Words are not in the text of the page itself, so they are neither found nor copied with it. */
export function drawEdge(into: HTMLElement, words: string, logo: Logo | null, margin: number) {
  if (!logo || !words.includes('{logo}')) { into.dataset.words = words; return; } into.className = 'with-logo';
  for (const x of edgePieces(words)) if ('text' in x || x.field !== 'logo') { const s = document.createElement('i'); s.dataset.words = 'text' in x ? x.text : `{${x.field}}`; into.append(s); } else if (logo.src) { const img = document.createElement('img'); img.src = logo.src; img.alt = ''; img.draggable = false; img.style.height = `${logoHeight(logo.height, margin / MM)}mm`; into.append(img); }
}
/** What stands at the edges of a page. */
interface Edges { head: Zones; foot: Zones; number: number }
interface Gap { pos: number; kind: 'block' | 'line' | 'row'; before: Edges; after: Edges; /** Height of the text on the page that ends, its margin below, and the margin above on the next, in pixels. */ room: number; foot: number; head: number; logo: Logo | null; /** The height of the page that begins, and its paper. */ sheet: number; paper: string; /** The heading of a table that goes on, to notice when it changes. */ heading?: string; /** How many columns that table has. */ wide?: number }
/** The rows of that heading as they stand in the text. */
const headings = new WeakMap<Gap, HTMLElement[]>();
/** `starts` are the places where the pages after the first begin, `notes` how far down each footnote stands. */
export interface PageInfo { count: number; starts: number[]; notes: { top: number; first: boolean }[]; last: Edges; first: Edges }

const MM = 96 / 25.4, BAND = 22, NOTE = 25, LINE = 14, key = new PluginKey<DecorationSet>('pages'), known = new WeakMap<Editor, PageInfo>();
export const pagesOf = (editor: Editor): PageInfo | null => known.get(editor) ?? null;
/** The page on which a place in the text lies, counted from 1. */
export const pageAt = (info: PageInfo, pos: number) => 1 + info.starts.filter((s) => s <= pos).length;
/** The number that is written on a page. */
export const numberOf = (info: PageInfo, page: number) => page - 1 + info.first.number;

/** Puts the cursor at the top of a page and brings that page into view. */
export function goToPage(editor: Editor, info: PageInfo, page: number) {
  const n = Math.min(info.count, Math.max(1, page)), at = n === 1 ? 0 : info.starts[n - 2]!, { doc } = editor.state; editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(doc.resolve(Math.min(at, doc.content.size)))).setMeta('addToHistory', false)); editor.view.focus();
  const scroll = editor.view.dom.closest('.scroll'), band = editor.view.dom.querySelectorAll('.gap-band')[n - 2]; if (scroll) scroll.scrollTop = n === 1 ? 0 : scroll.scrollTop + (band?.getBoundingClientRect().top ?? 0) - scroll.getBoundingClientRect().top;
}
function draw(g: Gap): HTMLElement {
  const box = document.createElement('div'), all = document.createElement('div'), part = (name: string, height: number, words?: Zones) => {
    const d = document.createElement('div'); d.className = name; d.style.height = `${height}px`; if (words?.some(Boolean)) { const line = document.createElement('div'); line.className = 'edge'; for (const s of words) { const x = document.createElement('span'); drawEdge(x, s, g.logo, height); line.append(x); } d.append(line); } all.append(d);
  };
  box.className = 'page-gap'; box.contentEditable = 'false'; box.setAttribute('aria-hidden', 'true'); part('gap-foot', g.foot, g.before.foot); part('gap-band', BAND); part('gap-head', g.head, g.after.head); (all.lastElementChild as HTMLElement).dataset.paper = g.paper; box.append(all); box.style.setProperty('--sheet', `${g.sheet}px`); box.dataset.room = String(g.room); box.dataset.edge = String(g.foot + BAND + g.head);
  if (g.kind !== 'row') return box; const tr = document.createElement('tr'), td = document.createElement('td'); tr.className = 'page-row'; tr.contentEditable = 'false'; td.colSpan = g.wide ?? 1; /* One more than the table has would make its columns narrower. */ td.append(box); tr.append(td); return tr;
}

/** A row of the heading once more, only to be seen: it is not in the text, cannot be written in, and has no footnotes to count. */
function again(row: HTMLElement): HTMLElement {
  const tr = row.cloneNode(true) as HTMLElement; for (const e of [tr, ...tr.querySelectorAll<HTMLElement>('*')]) { e.removeAttribute('id'); e.removeAttribute('contenteditable'); e.removeAttribute('tabindex'); e.classList.remove('selectedCell', 'ProseMirror-selectednode'); }
  for (const e of tr.querySelectorAll('.footnote, .column-resize-handle, .collaboration-carets__caret, .collaboration-carets__selection, input, button')) e.remove();
  tr.classList.add('page-heading'); tr.contentEditable = 'false'; tr.setAttribute('aria-hidden', 'true'); return tr;
}

export const Pages = Extension.create({
  name: 'pages',
  addProseMirrorPlugins: () => [new Plugin<DecorationSet>({ key, state: { init: () => DecorationSet.empty, apply(tr, old) {
    const gaps = tr.getMeta(key) as Gap[] | undefined; if (gaps) return DecorationSet.create(tr.doc, gaps.flatMap((g, i) => [Decoration.widget(g.pos, () => draw(g), { side: -2, ignoreSelection: true, key: JSON.stringify([i, { ...g, pos: 0 }]) }), ...(headings.get(g) ?? []).map((row, n) => Decoration.widget(g.pos, () => again(row), { side: -1, ignoreSelection: true, stopEvent: () => true, key: JSON.stringify(['heading', i, n, g.heading]) }))]));
    return tr.docChanged ? old.map(tr.mapping, tr.doc) : old;
  } }, props: { decorations(s) { return this.getState(s); } } })],
});

interface Unit { pos: number; /** Where a gap goes that puts this on a new page. */ outer: number; node: PmNode; el: HTMLElement; top: number; bottom: number; margin: number; row: boolean; whole: boolean; /** For a row under the heading of its table: that heading. */ heads?: HTMLElement[]; wide?: number }
const HEAD = 'heading';
const shape = (u: Unit) => { let counts = false, picture = false; if (u.node.type.name === 'paragraph') u.node.forEach((c) => { if (c.type.name === 'counter') counts = true; else if (c.type.name === 'image' || c.type.name === 'chart') picture = true; }); return { counts, picture }; };
/** A heading goes with what follows, a picture with its caption, and a caption with its table. */
const stays = (a: Unit, b: Unit) => a.node.type.name === HEAD || (shape(b).counts ? shape(a).picture && !shape(a).counts : shape(a).counts && b.node.type.name === 'tableRow');

/** Everything that can stand at the top of a page, from top to bottom: paragraphs also inside lists and quotes, rows of tables, pictures. */
function unitsOf(view: EditorView, y: (e: HTMLElement) => { top: number; bottom: number }): Unit[] {
  const out: Unit[] = [], add = (node: PmNode, pos: number, outer: number, row = false, whole = false) => { const el = view.nodeDOM(pos); if (el instanceof HTMLElement) out.push({ pos, outer, node, el, ...y(el), margin: row ? 0 : parseFloat(getComputedStyle(el).marginTop) || 0, row, whole }); };
  const visit = (node: PmNode, pos: number, outer: number) => {
    if (node.type.name === 'table') {
      const heads: HTMLElement[] = []; let until = 0, top = true; node.forEach((r, off, i) => { if (!top || i > 3) return; r.forEach((c) => { if (c.type.name !== 'tableHeader' || i + (Number(c.attrs.rowspan) || 1) > node.childCount) top = false; }); const el = top && r.childCount && view.nodeDOM(pos + 1 + off); if (el instanceof HTMLElement) heads.push(el); else top = false; });
      // Not when a cell reaches from the heading into the rows under it, and not when all of the table is heading.
      let deep = 0; heads.forEach((_, i) => node.child(i).forEach((c) => { deep = Math.max(deep, i + (Number(c.attrs.rowspan) || 1)); })); const use = heads.length && deep <= heads.length && heads.length < node.childCount;
      let wide = 0; node.firstChild?.forEach((c) => { wide += Number(c.attrs.colspan) || 1; });
      node.forEach((r, off, i) => { const at = pos + 1 + off, held = i < until; r.forEach((c) => { until = Math.max(until, i + (Number(c.attrs.rowspan) || 1)); }); if (held && out.length) { const el = view.nodeDOM(at); if (el instanceof HTMLElement) out.at(-1)!.bottom = y(el).bottom; } else { add(r, at, i ? at : outer, i > 0); if (out.at(-1)?.pos === at) out.at(-1)!.wide = wide; if (use && i >= heads.length && out.at(-1)?.pos === at) out.at(-1)!.heads = heads; } }); return;
    }
    // A box stays in one piece, unless it is nearly as high as a page.
    if (node.type.name === 'textBox') { const el = view.nodeDOM(pos); if (el instanceof HTMLElement && el.offsetHeight < 600) { add(node, pos, outer); return; } }
    // A box of lines or colour around a paragraph is not cut in two either.
    if ((node.attrs.frame || node.attrs.fill) && node.isTextblock) { const el = view.nodeDOM(pos); if (el instanceof HTMLElement && el.offsetHeight < 600) { add(node, pos, outer, false, true); return; } }
    if (node.isTextblock || node.isAtom || !node.childCount) add(node, pos, outer); else node.forEach((c, off, i) => visit(c, pos + 1 + off, i ? pos + 1 + off : outer));
  };
  view.state.doc.forEach((n, pos) => visit(n, pos, pos)); return out;
}

export interface Look { meta: Meta; /** Today, as it is written in headers. */ date: string; logo: Logo | null; parts: { settings: PartSettings; here: boolean }[] }
/** Whether this document can be shown in pages: not with columns, which stand below each other on screen. */
export const canPage = (look: Look) => look.parts.every((p) => p.settings.columns < 2);

function plan(view: EditorView, { parts, meta, date, logo }: Look): { gaps: Gap[]; last: Edges; first: Edges; room: number; noteOn: number[] } {
  const dom = view.dom, zoom = zoomOf(dom), base = dom.getBoundingClientRect().top, down = (v: number) => (v - base) / zoom, y = (e: HTMLElement) => { const b = e.getBoundingClientRect(); return { top: down(b.top), bottom: down(b.bottom) }; };
  const units = unitsOf(view, y), marks = [...dom.querySelectorAll('.footnote')].map((e) => down((e.getBoundingClientRect().top + e.getBoundingClientRect().bottom) / 2));
  let part = 0, start = 0, /** Where the text of the page begins; `start` is higher when a heading is repeated above it. */ begins = 0, opened = 0, page = 1; const from = parts[0]!.settings.pageFrom ?? 1, gaps: Gap[] = [], noteOn: number[] = [];
  const sizes = (p: PartSettings) => ({ room: (paperOf(p)[1] - p.marginTop - p.marginBottom) * MM, foot: p.marginBottom * MM, head: p.marginTop * MM });
  const edges = (): Edges => { const p = parts[part]!.settings, number = page - 1 + from, own = page === opened + 1 && p.firstOwn, even = !own && p.evenOwn && number % 2 === 0; const said = (z: Zones) => z.map((s) => edgeWords(s, { page: String(number), title: meta.title, date })) as Zones; return { head: said(zonesOf(own ? p.firstHeader : even ? p.evenHeader : p.header)), foot: said(footZones(own ? p.firstFooter : even ? p.evenFooter : p.footer, own && !p.firstNumber ? 'none' : even ? otherSide(p.pageNumbers) : p.pageNumbers, p.pageTotal)), number }; };
  const first = edges(); let now = first, size = sizes(parts[0]!.settings);
  const fits = (bottom: number) => { const n = marks.filter((m) => m >= start && m < bottom).length; return bottom - start + (n ? n * NOTE + LINE : 0) <= size.room + 0.5; };
  const turn = (pos: number, kind: Gap['kind'], at: number, fresh = false, { heads, wide }: Partial<Unit> = {}) => { for (let n = noteOn.length; n < marks.length && marks[n]! < at; n++) noteOn.push(page); const old = size, before = now; if (fresh) opened = page; page++; now = edges(); size = sizes(parts[part]!.settings); const high = heads ? heads.reduce((h, e) => { const b = y(e); return h + b.bottom - b.top; }, 0) : 0, repeat = heads && high < size.room / 2;
    const gap: Gap = { pos, kind, before, after: now, room: old.room, foot: old.foot, head: size.head, logo, sheet: size.head + size.room + size.foot, paper: paperOf(parts[part]!.settings).join('x'), ...(kind === 'row' ? { wide } : {}), ...(repeat ? { heading: heads.map((e) => e.outerHTML).join('') } : {}) }; if (repeat) headings.set(gap, heads); gaps.push(gap); begins = at; start = at - (repeat ? high : 0); };
  const over = (i: number) => { let j = i; while (j > 0 && stays(units[j - 1]!, units[j]!) && units[j - 1]!.top - units[j - 1]!.margin > begins + 1) j--; const u = units[j]!; turn(u.outer, u.row ? 'row' : 'block', u.top - u.margin, false, u); };
  units.forEach((u, i) => {
    const name = u.node.type.name; if (name === 'pageBreak') { turn(u.pos + u.node.nodeSize, 'block', u.bottom); return; }
    if (name === 'sectionBreak') { part = Math.min(part + 1, parts.length - 1); if (!parts[part]!.here) turn(u.pos + u.node.nodeSize, 'block', u.bottom, true); return; }
    const atTop = () => u.top - u.margin <= begins + 1, aside = u.node.isTextblock ? Math.max(0, ...[...u.el.querySelectorAll<HTMLElement>('.picture:is([data-side=left], [data-side=right])')].map((p) => y(p).bottom)) : 0; if (aside && !fits(aside) && !atTop()) over(i);
    if (fits(u.bottom)) return;
    if (!u.node.isTextblock || !u.node.content.size || u.whole) { if (!atTop()) over(i); return; }
    // A paragraph goes on across the pages, but no line of it stands alone.
    const lines = linesOf(u.el, down); let from0 = 0;
    for (let guard = 0; guard < 500; guard++) {
      const k = lines.findIndex((_, n) => n >= from0 && !fits(n + 1 < lines.length ? lines[n + 1]! : u.bottom)); if (k < 0) return; let cut = k;
      if (lines.length - cut === 1 && cut - 1 > from0) cut--; if (from0 === 0 && cut < 2) cut = 0;
      if (cut <= from0) { if (from0 === 0 && !atTop()) { over(i); continue; } cut = Math.max(k, from0 + 1); if (cut >= lines.length) return; }
      turn(lineStart(view, u, lines[cut]! * zoom + base), 'line', lines[cut]!); from0 = cut;
    }
  });
  // How many pages there are is known only now.
  const pages = String(gaps.length + 1), count = (e: Edges) => { for (const z of [e.head, e.foot]) z.forEach((s, i) => { z[i] = edgeWords(s, { pages }); }); }; for (const g of gaps) { count(g.before); count(g.after); } count(first); count(now);
  while (noteOn.length < marks.length) noteOn.push(page); return { gaps, last: now, first, room: size.room, noteOn };
}
const zoomOf = (dom: HTMLElement) => { const paper = dom.closest<HTMLElement>('.paper'); return paper ? paper.getBoundingClientRect().width / (parseFloat(getComputedStyle(paper).width) || 1) || 1 : 1; };
/** The lines of a paragraph on the screen, without pictures that stand beside it and without the end of a page that lies in it. */
export function linesIn(el: HTMLElement): { top: number; bottom: number }[] {
  const r = document.createRange(); r.selectNodeContents(el); const aside = [...el.querySelectorAll('.picture:is([data-side=left], [data-side=right])')].map((p) => p.getBoundingClientRect()), free = [...el.querySelectorAll('.picture:is([data-side=behind], [data-side=front]), .picture:is([data-side=behind], [data-side=front]) *')].map((p) => p.getBoundingClientRect()), gaps = [...el.querySelectorAll('.page-gap')].map((p) => p.getBoundingClientRect()).filter((g) => g.height > 1), out: { top: number; bottom: number }[] = []; let floor = -Infinity;
  const boxes = [...r.getClientRects()].filter((b) => b.height > 1 && !free.some((f) => Math.abs(b.top - f.top) < 1 && Math.abs(b.left - f.left) < 1 && Math.abs(b.right - f.right) < 1 && Math.abs(b.bottom - f.bottom) < 1) && !aside.some((a) => b.top >= a.top - 1 && b.bottom <= a.bottom + 1 && b.left >= a.left - 1 && b.right <= a.right + 1) && !gaps.some((g) => b.top >= g.top - 1 && b.bottom <= g.bottom + 1)).sort((a, b) => a.top - b.top);
  for (const b of boxes) { if ((b.top + b.bottom) / 2 >= floor) { out.push({ top: b.top, bottom: b.bottom }); floor = b.bottom; } else floor = Math.max(floor, Math.min(b.bottom, floor + 2)); } if (!out.length) { const { top, bottom } = el.getBoundingClientRect(); out.push({ top, bottom }); } return out;
}
/** Where the lines of a paragraph begin, from the top of the text. */
const linesOf = (el: HTMLElement, down: (v: number) => number): number[] => linesIn(el).map((l) => down(l.top));
/** The first place on the line that begins at `top` on the screen. */
function lineStart(view: EditorView, u: Unit, top: number): number {
  let lo = u.pos + 1, hi = u.pos + u.node.nodeSize - 1; while (lo < hi) { const m = (lo + hi) >> 1, c = view.coordsAtPos(m, 1); if ((c.top + c.bottom) / 2 >= top) hi = m; else lo = m + 1; } return lo;
}

/** Keeps the pages up to date while the text, the settings and the pictures in it change. */
export function showPages(editor: Editor, look: () => Look, tell: (info: PageInfo | null) => void): { refresh: () => void; end: () => void } {
  let cost = 0, shape = '', timer = 0, ended = false, was = '', said = ''; const dom = editor.view.dom as HTMLElement, paper = dom.closest<HTMLElement>('.paper')!, narrow = matchMedia('(max-width: 760px)'), scroll = dom.closest<HTMLElement>('.scroll');
  const off = () => { paper.classList.remove('pages'); if (was) { was = ''; editor.view.dispatch(editor.state.tr.setMeta(key, []).setMeta('addToHistory', false)); } if (known.delete(editor)) { said = ''; tell(null); editor.emit('fields', {}); } };
  /** Changes when a line, a paragraph or a footnote comes or goes. */
  const outlineOf = () => { const last = dom.lastElementChild as HTMLElement | null, { $head } = editor.state.selection, near = $head.depth ? editor.view.nodeDOM($head.before(1)) : null; return [dom.children.length, Math.round((last?.offsetTop ?? 0) + (last?.offsetHeight ?? 0)), dom.querySelectorAll('.footnote').length, near instanceof HTMLElement && near.querySelector('.page-gap') ? editor.state.doc.content.size : ''].join(); };
  const run = () => {
    if (ended || editor.isDestroyed || !dom.isConnected || matchMedia('print').matches) return; if (editor.view.composing) { later(); return; } const now = look(), begun = performance.now(); if (narrow.matches || !canPage(now)) { off(); return; }
    // What the person sees stays where it is: the first paragraph in view is held, and the browser does not try the same at the same time.
    const at = scroll?.scrollTop ?? 0, edge = scroll?.getBoundingClientRect().top ?? 0, held = at > 0 ? [...dom.children].find((c) => c.getBoundingClientRect().bottom > edge && !c.classList.contains('page-gap')) : undefined, was0 = held?.getBoundingClientRect().top ?? 0; if (scroll) scroll.style.overflowAnchor = 'none';
    paper.classList.add('pages'); dom.classList.add('measuring'); let p: ReturnType<typeof plan>; try { p = plan(editor.view, now); } finally { dom.classList.remove('measuring'); if (scroll && scroll.scrollTop !== at) scroll.scrollTop = at; }
    const next = JSON.stringify(p.gaps); if (next !== was) { was = next; editor.view.dispatch(editor.state.tr.setMeta(key, p.gaps).setMeta('addToHistory', false)); }
    // The gaps are made exactly as high as the rest of their page needs.
    const zoom = zoomOf(dom), top = dom.getBoundingClientRect().top, boxes = [...dom.querySelectorAll<HTMLElement>('.page-gap')], places = boxes.map((b) => b.getBoundingClientRect()); let start = 0, shift = 0; const ends: number[] = [];
    boxes.forEach((b, i) => { const at0 = (places[i]!.top - top) / zoom + shift, room = Number(b.dataset.room), edge = Number(b.dataset.edge), height = Math.max(edge * 0.6, start + room - at0 + edge), old = places[i]!.height / zoom; ends.push(start + room); if (Math.abs(height - old) > 0.5) b.style.height = `${height}px`; const h = Math.abs(height - old) > 0.5 ? height : old; shift += h - old; start = at0 + h; });
    ends.push(start + p.room); paper.style.setProperty('--text', `${start + p.room}px`);
    if (scroll) { const move = held?.isConnected ? held.getBoundingClientRect().top - was0 : 0; if (Math.abs(move) > 1) scroll.scrollTop += move; void scroll.offsetHeight; scroll.style.overflowAnchor = ''; }
    const per = p.noteOn.map((n) => p.noteOn.filter((m) => m === n).length), notes = p.noteOn.map((n, i) => { const nth = p.noteOn.slice(0, i).filter((m) => m === n).length; return { top: Math.round(ends[n - 1]! - (per[i]! - nth) * NOTE), first: nth === 0 }; });
    const info: PageInfo = { count: p.gaps.length + 1, starts: p.gaps.map((g) => g.pos), notes, last: p.last, first: p.first }, text = JSON.stringify(info); known.set(editor, info); if (text !== said) { said = text; tell(info); editor.emit('fields', {}); }
    shape = outlineOf(); cost = performance.now() - begun;
  };
  // In a long text the work takes a while. Then it waits for a longer pause, and for a much longer one when nothing seems to have moved.
  const wait = (ms: number, f: () => void) => { clearTimeout(timer); timer = window.setTimeout(f, ms); }, later = () => wait(Math.max(120, Math.min(1500, cost * 4)), run), typed = () => { if (cost < 40) later(); else wait(200, () => { if (ended) return; if (outlineOf() === shape) wait(5000, run); else later(); }); }, sized = new ResizeObserver(later); sized.observe(dom); editor.on('update', typed); narrow.addEventListener('change', later); addEventListener('afterprint', later); void document.fonts.ready.then(() => { if (!ended) later(); }); run();
  return { refresh: later, end: () => { ended = true; clearTimeout(timer); sized.disconnect(); editor.off('update', typed); narrow.removeEventListener('change', later); removeEventListener('afterprint', later); if (!editor.isDestroyed) off(); } };
}
export const lookOf = (meta: Meta, breaks: { part: PartSettings; here: boolean }[], date: string, logo: Logo | null = null): Look => ({ meta, date, logo, parts: [...breaks.map((b, i) => ({ settings: b.part, here: i > 0 && breaks[i - 1]!.here })), { settings: partOf(meta), here: breaks.at(-1)?.here ?? false }] });
