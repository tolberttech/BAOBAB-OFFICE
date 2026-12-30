/** What is chosen on the screen, and everything that can be done with it. The slides themselves are in the Deck. */
import type { Editor } from '@tiptap/core';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { raise } from './words.ts';
import type * as Y from 'yjs';
import { cellLook, type Edges, type Line as Edge, type CellLook, type CellPara, type CellStyle, type Join, assetsOf, cleanItem, cleanSlide, Deck, designOf, facing, FIELDS, groundOf, holds, inkOn, isEmptyText, layoutItems, MASTER_PAGES, masterId, masterOf, ownLayouts, pageOf, showOf, plain, plainMaster, turnsOf, usual, words, type Color, type Does, type Enter, type Item, type Layout, type LineItem, type Look, type MasterPage, type OwnLayout, type Para, type Part, type Presentation, type Run, type ShapeItem, type Slide, type Stress, type TableItem, type Turn, type Way } from '@baobab/slides';
import { alignUnits, around, mirrorAll, type Line } from './place.ts';

export type RunKey = 'b' | 'i' | 'u' | 's';
/** Things or slides on the clipboard. `file` is where their pictures can be found. */
export interface Clip { file: string; items?: Item[]; slides?: Slide[] }
const MARKS: Record<RunKey, string> = { b: 'bold', i: 'italic', u: 'underline', s: 'strike' };

interface Order { self: boolean; keys: string[] }
/** A thing and what it does. */
export const keyOf = (p: Part) => `${p.item.id} ${p.does}`;

export class SlideDesk {
  readonly deck: Deck; readonly file: string; editable = false;
  /** The slides chosen on the left; the last one is on the stage. */
  picked: string[] = []; sel: string[] = []; editing: string | null = null; cell: { id: string; r: number; c: number } | null = null; /** The cell at the other end, when several are chosen. */ cellTo: { r: number; c: number } | null = null; cropping: string | null = null; /** A thing whose way is being drawn. */ drawing: string | null = null;
  /** Where the person clicked to start writing, so that the cursor goes there. */
  point: { x: number; y: number } | null = null; editor: Editor | null = null; /** The words of the open cell of a table. */ cellWords: Editor | null = null;
  private listeners = new Set<() => void>(); private version = 0; private lastIndex = 0; private off: () => void;
  onClaim: (file: string, asset: string) => void = () => {};

  constructor(doc: Y.Doc, file: string) { this.file = file; this.deck = new Deck(doc, [ySyncPluginKey]); this.off = this.deck.subscribe(this.tell); }
  destroy() { this.off(); this.deck.destroy(); this.listeners.clear(); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  tell = () => { this.version++; for (const f of this.listeners) f(); };

  /** Whether the master pages are on the stage instead of the slides. */
  master = false; /** Whose master pages those are: one of the other designs, or "" for the main one. */ design = ''; private left: string[] = []; private pages: { of: Presentation; list: Slide[] } | null = null;
  /** The presentation as the slide on the stage sees it, with the theme and the masters of its design. */
  get show(): Presentation { return showOf(this.deck.read(), this.s); }
  get slides() {
    const p = designOf(this.deck.read(), this.master ? this.design : ''); if (!this.master) return p.slides;
    if (this.pages?.of !== p) this.pages = { of: p, list: [...MASTER_PAGES, ...ownLayouts(p)].map((k) => masterOf(p, k) ?? plainMaster(k, p.size, p.theme, p.masters, p.design)) }; return this.pages.list;
  }
  enterMasters(page: MasterPage = 'all', design = this.show.design ?? '') { if (!this.editable) return; if (!this.master) this.left = this.picked; this.master = true; this.design = design; this.lastIndex = 0; this.go(masterId(page, design)); }
  leaveMasters() { if (!this.master) return; this.master = false; this.picked = this.left; this.lastIndex = 0; this.clean(); this.tell(); }
  /** Makes a layout like the slide or the page on the stage, and shows it so that it can be changed. */
  addLayout(name: string): boolean { const s = this.s, p = this.show; if (!s) return false; const id = this.deck.addLayout(pageOf(s.id) === 'all' ? masterOf(p, 'titleOnly') ?? plainMaster('titleOnly', p.size, p.theme, p.masters, p.design) : s, name); if (id) this.enterMasters(id); return !!id; }
  removeLayout(l: OwnLayout): boolean { const at = this.index; if (!this.deck.removeLayout(l, this.design)) return false; this.lastIndex = Math.max(0, at - 1); this.go(this.slides[this.lastIndex]!.id); return true; }
  resetPage(page: MasterPage) { this.clean(); this.deck.resetMaster(page, this.design); this.deck.openMaster(page, this.design); this.tell(); }
  /** The slide on the stage. When somebody deletes it, the one that took its place. */
  get s(): Slide | undefined {
    const all = this.slides, i = all.findIndex((s) => s.id === this.picked.at(-1)); if (i >= 0) { this.lastIndex = i; return all[i]; }
    return all[Math.min(this.lastIndex, all.length - 1)];
  }
  get index() { return Math.max(0, this.slides.findIndex((s) => s.id === this.s?.id)); }
  get chosen(): string[] { const all = this.slides.map((s) => s.id), p = all.filter((id) => this.picked.includes(id)); return p.length ? p : this.s ? [this.s.id] : []; }
  get items(): Item[] { return this.s?.items.filter((i) => this.sel.includes(i.id)) ?? []; }
  get one(): Item | undefined { const i = this.items; return i.length === 1 ? i[0] : undefined; }
  get textItems(): ShapeItem[] { return this.items.filter((i): i is ShapeItem => i.kind === 'shape'); }

  // ---- Choosing ------------------------------------------------------------------------------------------------------------

  private clean() { this.sel = []; this.editing = null; this.cell = null; this.cellTo = null; this.cropping = null; this.drawing = null; this.point = null; }
  go(id: string, how: 'only' | 'add' | 'until' = 'only') {
    this.choosing = false;
    const all = this.slides.map((s) => s.id);
    if (how === 'add') { const has = this.picked.includes(id); this.picked = has && this.picked.length > 1 ? this.picked.filter((x) => x !== id) : [...this.picked.filter((x) => x !== id), id]; } else if (how === 'until') { const a = all.indexOf(this.s?.id ?? id), b = all.indexOf(id), r = all.slice(Math.min(a, b), Math.max(a, b) + 1); this.picked = a <= b ? r : r.reverse(); } else this.picked = [id];
    // A master page can be changed as soon as it is on the stage.
    if (this.master) { this.picked = [id]; const k = pageOf(id); if (k) this.deck.openMaster(k, this.show.design); }
    this.clean(); this.tell();
  }
  step(by: number) { const s = this.slides[Math.min(this.slides.length - 1, Math.max(0, this.index + by))]; if (s) this.go(s.id); }
  /** Every click chooses one more, as with Shift. */
  choosing = false;
  choose(on: boolean) { this.choosing = on; this.tell(); }
  /** All that belong together with these. */
  private whole(ids: string[]): string[] { const all = this.s?.items ?? [], of = (id: string) => all.find((i) => i.id === id)?.group; return [...new Set(ids.flatMap((id) => { const g = of(id); return g ? all.filter((i) => i.group === g && !i.fixed).map((i) => i.id) : [id]; }))]; }
  /** What is chosen, one part for each group and each single thing. */
  get units(): Item[][] { const out = new Map<string, Item[]>(); for (const i of this.items) { const k = i.group && this.whole([i.id]).every((x) => this.sel.includes(x)) ? i.group : i.id; out.set(k, [...(out.get(k) ?? []), i]); } return [...out.values()]; }
  /** Whether one group and nothing else is chosen. */
  get isGroup() { const u = this.units; return u.length === 1 && u[0]!.length > 1; }
  /** One thing by itself, also within a group. */
  only(id: string) { this.clean(); this.sel = [id]; this.tell(); }
  /** A click chooses the group, and another one the thing in it. */
  press(id: string) { const g = this.s?.items.find((i) => i.id === id)?.group; if (g && this.items.some((i) => i.group === g) && (this.isGroup || this.items.length === 1)) this.only(id); else this.select([id]); }
  select(list: string[], add = false) { const ids = this.whole(list), next = add ? (ids.every((i) => this.sel.includes(i)) ? this.sel.filter((i) => !ids.includes(i)) : [...new Set([...this.sel, ...ids])]) : ids; this.clean(); this.sel = next; this.tell(); }
  selectAll() { this.select(this.s?.items.filter((i) => !i.fixed).map((i) => i.id) ?? []); }
  /** The next or previous thing, for the Tab key. False when there is none left. */
  cycle(by: 1 | -1): boolean {
    // A group comes first as a whole, and then its things one by one.
    const seen = new Set<string>(), l = (this.s?.items ?? []).filter((i) => !i.fixed).flatMap((i) => { const all = this.whole([i.id]), first = i.group && all.length > 1 && !seen.has(i.group); if (first) seen.add(i.group!); return first ? [all, [i.id]] : [[i.id]]; }), same = l.findIndex((x) => x.length === this.sel.length && x.every((id) => this.sel.includes(id)));
    const i = same >= 0 ? same : l.findIndex((x) => x.length === 1 && x[0] === this.sel.at(-1)), to = l[i < 0 ? (by > 0 ? 0 : l.length - 1) : i + by]; if (!to) return false; if (to.length > 1) this.select(to); else this.only(to[0]!); return true;
  }
  /** Letters typed before the editor was there. They are not lost. */
  early = '';
  edit(id: string, point: { x: number; y: number } | null = null) {
    const i = this.s?.items.find((x) => x.id === id); if (!this.editable || !i || (i.kind === 'shape' && (i.auto === 'number' || i.auto === 'date' || (this.master && i.role)))) return;
    this.clean(); this.sel = [id]; if (i.kind === 'shape') { this.editing = id; this.point = point; } else if (i.kind === 'table') this.cell = { id, r: 0, c: 0 }; this.tell();
  }
  editCell(id: string, r: number, c: number) { if (!this.editable) return; this.clean(); this.sel = [id]; this.cell = { id, r, c }; this.tell(); }
  /** Several cells are chosen, from the open one to this one. */
  reachTo(r: number, c: number) { const y = this.cell; if (!y || (this.cellTo?.r === r && this.cellTo.c === c)) return; this.cellTo = y.r === r && y.c === c ? null : { r, c }; this.tell(); }
  /** The table whose cells get a look, and which of them: the chosen ones, the open one, or all. */
  get table(): { i: TableItem; area: Join; all: boolean } | null {
    const i = this.one, y = this.cell, z = this.cellTo ?? y; if (i?.kind !== 'table') return null; if (!y || !z || y.id !== i.id) return { i, area: [0, 0, i.rows.length - 1, i.cols.length - 1], all: true };
    return { i, area: this.deck.whole(i, [Math.min(y.r, z.r), Math.min(y.c, z.c), Math.min(i.rows.length - 1, Math.max(y.r, z.r)), Math.min(i.cols.length - 1, Math.max(y.c, z.c))]), all: false };
  }
  get tableLook(): CellLook | null { const x = this.table, s = this.s; return x && s ? cellLook(x.i, x.area[0], x.area[1], s, this.show.theme) : null; }
  /** Some of the words in the open cell, but not all of them: a look is then for these alone. */
  private get letters(): Editor | null { const e = this.cellWords; if (!e || e.isDestroyed || !this.cell || this.cellTo) return null; const { from, to } = e.state.selection, s = e.state.doc.textBetween(from, to), all = e.state.doc.textContent; return s && s.length < all.length ? e : null; }
  /** How the chosen words of a cell look, or the whole cell. */
  get cellLook(): CellLook | null { const l = this.tableLook, e = this.letters; if (!l || !e) return l; const a = e.getAttributes('look'); return { ...l, b: e.isActive('bold'), i: e.isActive('italic'), u: e.isActive('underline'), s: e.isActive('strike'), color: a.color ?? l.color, size: a.size ?? l.size, font: a.font ?? l.font }; }
  /** The open cell, while it is the only one chosen. */
  private get open(): Editor | null { const e = this.cellWords; return e && !e.isDestroyed && this.cell && !this.cellTo ? e : null; }
  /** How the paragraphs of the open cell are, or those of the first chosen cell that has words. */
  get cellPara(): CellPara {
    const x = this.table; if (!x) return {}; const e = this.open; if (e) { const { list, level, align } = e.getAttributes('paragraph'); return { list: list ?? undefined, level: level ?? undefined, align: align ?? undefined } as CellPara; }
    for (let r = x.area[0]; r <= x.area[2]; r++) for (let c = x.area[1]; c <= x.area[3]; c++) { const n = x.i.rows[r]!.cells[c]!.split('\n').findIndex(Boolean); if (n >= 0) return new Map(x.i.styles?.[`${r}:${c}`]?.paras).get(n) ?? {}; } return {};
  }
  /** Lists and steps in are for the paragraphs the cursor is in, or for all of the chosen cells. */
  private cellParas(part: Record<string, unknown>) {
    const e = this.open, x = this.table, s = this.s, set = Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v ?? null])); if (e) { e.chain().focus().updateAttributes('paragraph', set).run(); return; }
    if (x && s) this.deck.paraCells(s.id, x.i.id, x.area, (p) => ({ ...p, ...part }) as CellPara); const w = this.cellWords; if (w && !w.isDestroyed) { const { from, to } = w.state.selection; w.chain().selectAll().updateAttributes('paragraph', set).setTextSelection({ from, to }).run(); }
  }
  /** The words being written follow what is decided for their whole cell. */
  private follow(part: Record<string, unknown>) {
    const e = this.cellWords; if (!e || e.isDestroyed) return; const { from, to } = e.state.selection, c = e.chain().selectAll();
    for (const [k, name] of Object.entries(MARKS)) if (k in part) { if (part[k]) c.setMark(name); else c.unsetMark(name); } for (const k of ['color', 'size', 'font']) if (k in part) c.setMark('look', { [k]: null });
    if ('align' in part) c.updateAttributes('paragraph', { align: null });
    c.setTextSelection({ from, to }).setMeta('addToHistory', false).run();
  }
  clearCells() { this.styleCells({ fill: undefined, color: undefined, b: undefined, i: undefined, u: undefined, s: undefined, size: undefined, font: undefined, align: undefined, v: undefined }); this.edge('all', undefined); }
  /** Lines for the chosen cells. */
  edge(where: Edges, line: Edge | 'none' | undefined) { const x = this.table, s = this.s; if (x && s) this.deck.edgeCells(s.id, x.i.id, x.area, where, line); }
  /** A look for the chosen cells. The size of a whole table is kept once, so that new rows have it too. */
  styleCells(part: { [K in keyof CellStyle]?: CellStyle[K] | undefined }) {
    const x = this.table, s = this.s; if (!x || !s) return;
    this.deck.run(() => { if (x.all && part.size) { this.deck.setItems(s.id, { [x.i.id]: { size: part.size } }); part = { ...part, size: undefined }; } this.deck.styleCells(s.id, x.i.id, x.area, part); });
    const l = this.tableLook; this.follow({ ...part, ...('b' in part && l ? { b: l.b } : {}) });
  }
  /** Stops writing. The thing stays chosen. */
  done() { const { sel } = this; if (!this.editing && !this.cell && !this.cropping && !this.drawing) return; this.clean(); this.sel = sel; this.tell(); }
  /** The next line drawn on the slide is the way this thing goes. */
  drawWay(id: string) { this.clean(); this.sel = [id]; this.drawing = id; this.tell(); }
  drawn(way: number[]) { const id = this.drawing; this.done(); if (id && way.length > 1) { this.sel = [id]; this.act('go', 'free', { goWay: way, goTo: undefined }); } }
  crop(id: string | null) { const { sel } = this; this.clean(); this.sel = id ? [id] : sel; this.cropping = id; this.tell(); }

  // ---- Slides -------------------------------------------------------------------------------------------------------------------

  undo() { this.deck.undoer.undo(); } redo() { this.deck.undoer.redo(); }
  addSlide(layout: Layout) { if (this.master) this.leaveMasters(); const id = this.deck.addSlide(layout, this.s?.id ?? null); if (id) this.go(id); }
  duplicateSlides() { if (this.master) return; const ids = this.deck.duplicateSlides(this.chosen); if (ids.length) { this.picked = ids; this.clean(); this.tell(); } }
  removeSlides() { if (this.master) return; const ids = this.chosen; this.lastIndex = Math.max(0, Math.min(...ids.map((id) => this.slides.findIndex((s) => s.id === id)))); this.picked = []; this.clean(); this.deck.removeSlides(ids); this.tell(); }
  /** Moves the chosen slides one place, or to where they are dropped. */
  shiftSlides(by: 1 | -1) { if (this.master) return; const all = this.slides.map((s) => s.id), p = this.chosen, rest = all.filter((x) => !p.includes(x)), at = rest.filter((x) => all.indexOf(x) < all.indexOf(p[0]!)).length + by; if (at < 0 || at > rest.length) return; this.deck.moveSlides(p, at ? rest[at - 1]! : null); }
  dropSlides(before: number) { const all = this.slides.map((s) => s.id), p = this.chosen, after = all.slice(0, before).filter((x) => !p.includes(x)).at(-1) ?? null; this.deck.moveSlides(p, after); }

  // ---- Things -------------------------------------------------------------------------------------------------------------------

  set(parts: Record<string, object>) { if (this.s && Object.keys(parts).length) this.deck.setItems(this.s.id, parts); }
  /** The same change for everything chosen. */
  setAll(part: object, only: (i: Item) => boolean = () => true) { this.set(Object.fromEntries(this.items.filter(only).map((i) => [i.id, part]))); }
  add(list: Omit<Item, 'id'>[], edit = false): string[] { if (!this.s) return []; const ids = this.deck.addItems(this.s.id, list); this.select(ids); if (edit && ids[0]) this.edit(ids[0]); return ids; }
  /** A new thing in the middle of the slide, a little lower when something is there already. */
  place(w: number, h: number, corner = false) { const { size } = this.show, taken = this.s?.items ?? []; let x = corner ? size.w - w - 90 : Math.round((size.w - w) / 2), y = corner ? size.h - h - 60 : Math.round((size.h - h) / 2); while (taken.some((i) => Math.abs(i.x - x) < 4 && Math.abs(i.y - y) < 4) && y + h < size.h + 200) { x += corner ? -w - 24 : 24; y += corner ? 0 : 24; } return { x, y, w, h }; }
  addText(text: Para[] = [{ runs: [] }], w = 480) { return this.add([{ kind: 'shape', shape: 'rect', ...this.place(w, 60), text, v: 'top' } as Omit<ShapeItem, 'id'>], isEmptyText(text)); }
  addTable(rows: number, cols: number, cells?: string[][]) { const { size } = this.show, w = Math.min(size.w - 140, Math.max(300, cols * 190)), h = rows * 44, id = this.add([{ kind: 'table', ...this.place(w, h), cols: Array.from({ length: cols }, () => w / cols), rows: Array.from({ length: rows }, (_, r) => ({ h: 44, cells: Array.from({ length: cols }, (_, c) => cells?.[r]?.[c] ?? '') })), head: 1 } as Omit<TableItem, 'id'>])[0]; if (id && !cells) this.editCell(id, 0, 0); }
  remove() {
    if (!this.s || !this.sel.length) return; const s = this.s, items = this.items, { size, masters } = this.show, empty = this.master ? [] : layoutItems(s.layout, size, masters);
    // The first deletion empties a place of the layout and the second takes it away, as in PowerPoint.
    const full = items.filter((i) => i.role && (i.kind === 'shape' ? !isEmptyText(i.text) : i.kind === 'picture' && i.asset) && empty.some((e) => e.role === i.role));
    this.deck.run(() => { for (const i of full) if (i.kind === 'shape') this.deck.setText(s.id, i.id, (t) => [{ ...t[0]!, runs: [] }]); else this.deck.setItems(s.id, { [i.id]: { asset: '', crop: undefined } }); this.deck.removeItems(s.id, items.filter((i) => !full.includes(i)).map((i) => i.id)); });
    this.select(full.map((i) => i.id));
  }
  duplicate() { const l = this.items; if (l.length) this.add(l.map((i) => ({ ...i, role: undefined, x: i.x + 24, y: i.y + 24 }))); }
  arrange(where: 'front' | 'back' | 'forward' | 'backward') { if (this.s) this.deck.arrange(this.s.id, this.sel, where); }
  /** Two chosen things, and a line that stays between them. */
  get pair(): [Item, Item] | null { const l = this.items.filter(holds); return l.length === 2 && this.items.length === 2 ? [l[0]!, l[1]!] : null; }
  /** A colour that can be seen on this slide. */
  get ink(): Color { const { theme } = this.show; return this.s ? inkOn(groundOf(this.s, theme), theme) : 'dk2'; }
  connect(more: Partial<LineItem> = {}) { const p = this.sel.map((id) => this.items.find((i) => i.id === id)!); if (!this.pair) return; const [a, b] = facing(p[0]!, p[1]!); this.add([{ kind: 'line', x: 0, y: 0, w: 1, h: 1, line: this.ink, lineW: 3, end: 1, ...more, from: { id: p[0]!.id, side: a }, to: { id: p[1]!.id, side: b } } as Omit<LineItem, 'id'>]); }
  align(how: Line) { this.set(alignUnits(this.units, how, this.show.size)); }
  /** Makes one of what is chosen: from now on a click chooses all of it. */
  group() { this.choosing = false; if (this.s && this.units.length > 1 && this.deck.group(this.s.id, this.sel)) this.select(this.sel); }
  ungroup() { const l = this.items.filter((i) => i.group); if (l.length) this.set(Object.fromEntries(l.map((i) => [i.id, { group: undefined }]))); }
  flip(k: 'flipH' | 'flipV') { if (this.isGroup) this.set(mirrorAll(this.items, k)); else this.set(Object.fromEntries(this.items.map((i) => [i.id, { [k]: i[k] ? undefined : 1 }]))); }

  // ---- The order in which things come in ------------------------------------------------------------------------------------------

  /** What happens, in its order. A thing that comes in and later goes away stands here twice. */
  get turns(): Turn[] { return turnsOf({ items: this.s?.items ?? [] }); }
  private get order(): Order[] { return this.turns.map((t) => ({ self: t.self, keys: t.parts.map((p) => keyOf(p)) })); }
  /** Writes the turns anew. */
  private write(order: Order[], more: Record<string, object> = {}) { const parts: Record<string, object> = { ...more }; order.filter((g) => g.keys.length).forEach((g, n) => { for (const k of g.keys) { const [id, does] = k.split(' ') as [string, Does], [, turn, self] = FIELDS[does]; parts[id] = { ...parts[id], [turn]: n + 1, [self]: g.self ? 1 : undefined }; } }); this.set(parts); }
  act(does: Does, how: Enter | Stress | Way | null, more: object = {}) {
    const ids = this.sel, keys = ids.map((id) => `${id} ${does}`), order = this.order, there = order.flatMap((g) => g.keys);
    if (!how) this.write(order.map((g) => ({ ...g, keys: g.keys.filter((k) => !keys.includes(k)) })), Object.fromEntries(ids.map((id) => [id, { ...Object.fromEntries(FIELDS[does].map((f) => [f, undefined])), ...(does === 'in' ? { each: undefined } : does === 'go' ? { goTo: undefined, goWay: undefined } : {}) }])));
    else this.write([...order, ...this.units.map((u) => ({ self: false, keys: u.map((i) => `${i.id} ${does}`).filter((k) => !there.includes(k)) }))], Object.fromEntries(ids.map((id) => [id, { [FIELDS[does][0]]: how, ...more }])));
  }
  moveTurn(key: string, by: 1 | -1) {
    const order = this.order, at = order.findIndex((g) => g.keys.includes(key)); if (at < 0) return;
    if (order[at]!.keys.length > 1) { order[at] = { ...order[at]!, keys: order[at]!.keys.filter((x) => x !== key) }; order.splice(by < 0 ? at : at + 1, 0, { self: false, keys: [key] }); } else { const to = at + by; if (!order[to]) return; [order[at], order[to]] = [order[to]!, order[at]!]; }
    this.write(order);
  }
  /** Lets a thing move together with the one before it, or on its own again. */
  together(key: string) { const order = this.order, at = order.findIndex((g) => g.keys.includes(key)); if (at < 0) return; if (order[at]!.keys[0] !== key) { order[at] = { ...order[at]!, keys: order[at]!.keys.filter((x) => x !== key) }; order.splice(at + 1, 0, { self: false, keys: [key] }); } else if (at) order.splice(at - 1, 2, { self: order[at - 1]!.self, keys: [...order[at - 1]!.keys, ...order[at]!.keys] }); this.write(order); }
  /** Whether a turn waits for a click, or follows by itself. */
  alone(key: string) { this.write(this.order.map((g) => (g.keys.includes(key) ? { ...g, self: !g.self } : g))); }

  // ---- The look of words -----------------------------------------------------------------------------------------------------------

  /** How the chosen words look now, for the buttons above. */
  look(): (Look & { i: boolean; u: boolean; s: boolean; para: Partial<Para> }) | null {
    const item = this.textItems[0], s = this.s; if (!item || !s) return null; const { theme } = this.show;
    if (this.editing && this.editor) { const e = this.editor, p = e.getAttributes('paragraph'), l = e.getAttributes('look'), u = usual(item, p.level ?? 0, s, theme); return { ...u, size: l.size ?? u.size, color: l.color ?? u.color, font: l.font ?? u.font, b: u.b || e.isActive('bold'), i: e.isActive('italic'), u: e.isActive('underline'), s: e.isActive('strike'), para: { align: p.align ?? undefined, list: p.list ?? undefined, level: p.level ?? undefined, line: p.line ?? undefined, before: p.before ?? undefined, after: p.after ?? undefined } }; }
    const p = item.text.find((x) => x.runs.length) ?? item.text[0]!, r: Partial<Run> = p.runs[0] ?? {}, u = usual(item, p.level ?? 0, s, theme), { runs: _, ...para } = p;
    return { ...u, size: r.size ?? u.size, color: r.color ?? u.color, font: r.font ?? u.font, b: u.b || !!r.b, i: !!r.i, u: !!r.u, s: !!r.s, para };
  }
  private runs(change: (r: Run) => Run) { const s = this.s; if (s) this.deck.run(() => { for (const i of this.textItems) this.deck.setText(s.id, i.id, (t) => t.map((p) => ({ ...p, runs: p.runs.map(change) }))); }); }
  mark(k: RunKey) {
    const some = this.letters; if (some) { some.chain().focus().toggleMark(MARKS[k]).run(); return; }
    const cell = this.tableLook; if (cell) { this.styleCells(k === 'b' ? { b: cell.b ? 0 : 1 } : { [k]: cell[k] ? undefined : 1 }); return; }
    const now = this.look(), s = this.s; if (!now || !s) return; const on = !now[k];
    if (this.editing && this.editor && !(k === 'b' && usual(this.textItems[0]!, 0, s, this.show.theme).b)) { this.editor.chain().focus().toggleMark(MARKS[k]).run(); return; }
    if (k === 'b') this.deck.run(() => { this.setAll({ bold: on ? 1 : 0 }, (i) => i.kind === 'shape'); this.runs(({ b: _, ...r }) => r); }); else this.runs(({ [k]: _, ...r }) => (on ? { ...r, [k]: 1 } : r));
  }
  /** The editor whose words are being changed now. */
  private get writing(): Editor | null { const e = this.open ?? (this.editing ? this.editor : null); return e && !e.isDestroyed ? e : null; }
  /** Whether the chosen words stand above (1) or below (-1) the line. */
  get raised(): 1 | -1 | undefined { const e = this.writing; return e ? e.getAttributes('raised').up : this.textItems[0]?.text.find((p) => p.runs.length)?.runs[0]?.up; }
  /** False for whole cells of a table: there it is only for chosen letters. */
  raise(up: 1 | -1): boolean {
    const e = this.writing; if (e) { raise(e, up); return true; } if (this.table) return false; const on = this.raised !== up; this.runs(({ up: _, ...r }) => (on ? { ...r, up } : r)); return true;
  }
  /** Colour, size or font. For a whole shape it is kept once, and for chosen words with those words. */
  dress(part: { color?: Color | null; size?: number | null; font?: string | null }) {
    const some = this.letters; if (some) { some.chain().focus().setMark('look', part).run(); return; }
    if (this.table) { this.styleCells(Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v ?? undefined]))); return; }
    if (this.editing && this.editor && !this.editor.state.selection.empty) { this.editor.chain().focus().setMark('look', part).run(); return; }
    const [k, v] = Object.entries(part)[0] as ['color' | 'size' | 'font', string | number | null];
    this.deck.run(() => { this.setAll({ [k]: v ?? undefined }, (i) => i.kind === 'shape'); this.runs(({ [k]: _, ...r }) => r); });
    this.editor?.commands.focus();
  }
  grow(by: 1 | -1) { const now = this.cellLook ?? this.look(); if (now) { const steps = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 88, 96, 120, 160, 200], next = by > 0 ? steps.find((x) => x > now.size) : steps.findLast((x) => x < now.size); if (next) this.dress({ size: next }); } }
  para(part: Partial<Record<keyof Omit<Para, 'runs'>, unknown>>) {
    if (this.table) {
      const { align, list, level } = part, own = { ...('list' in part ? { list } : {}), ...('level' in part ? { level } : {}) }, e = this.open, sel = e?.state.selection, some = !!e && !!sel && e.state.doc.childCount > 1 && (sel.$from.index(0) > 0 || sel.$to.index(0) < e.state.doc.childCount - 1);
      if (Object.keys(own).length) this.cellParas(own); if (!('align' in part)) return;
      // One paragraph of several is aligned by itself, and otherwise the whole cell.
      if (some) this.cellParas({ align: align ?? (this.tableLook!.align === 'left' ? undefined : 'left') }); else this.styleCells({ align: align as CellStyle['align'] }); return;
    }
    if (this.editing && this.editor) { this.editor.chain().focus().updateAttributes('paragraph', Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v ?? null]))).run(); return; }
    const s = this.s; if (s) this.deck.run(() => { for (const i of this.textItems) this.deck.setText(s.id, i.id, (t) => t.map((p) => ({ ...p, ...part }) as Para)); });
  }
  indent(by: 1 | -1) { if (this.table) { this.para({ level: Math.min(4, Math.max(0, (this.cellPara.level ?? 0) + by)) || undefined }); return; } const now = this.look(); if (now) this.para({ level: Math.min(4, Math.max(0, (now.para.level ?? 0) + by)) || undefined }); }

  // ---- The clipboard ----------------------------------------------------------------------------------------------------------------

  copyItems(cut: boolean): { clip: Clip; text: string } | null { const items = this.items; if (!items.length) return null; const text = items.map((i) => (i.kind === 'shape' ? plain(i.text) : i.kind === 'table' ? i.rows.map((r) => r.cells.join('\t')).join('\n') : '')).filter(Boolean).join('\n'), clip = { file: this.file, items: structuredClone(items) }; if (cut && this.s) { this.deck.removeItems(this.s.id, this.sel); this.select([]); } return { clip, text }; }
  copySlides(cut: boolean): { clip: Clip; text: string } | null { const l = this.slides.filter((s) => this.chosen.includes(s.id)); if (!l.length) return null; const clip = { file: this.file, slides: structuredClone(l) }; if (cut) this.removeSlides(); return { clip, text: l.map((s) => s.items.map((i) => (i.kind === 'shape' ? plain(i.text) : '')).filter(Boolean).join('\n')).join('\n\n') }; }
  /** Puts what was copied in place. It may come from another file, or from someone else's program, so it is checked first. */
  paste(raw: unknown): boolean {
    const c = raw as Partial<Clip> | null; if (!c || typeof c !== 'object') return false; const file = typeof c.file === 'string' ? c.file : '', claim = (l: Item[]) => { for (const a of assetsOf(l)) this.onClaim(file, a); };
    if (Array.isArray(c.slides)) { if (this.master) return false; const l = c.slides.slice(0, 200).map(cleanSlide); if (!l.length) return false; for (const s of l) claim(s.items); this.picked = this.deck.insertSlides(l, this.chosen.at(-1) ?? null); this.clean(); this.tell(); return true; }
    if (!Array.isArray(c.items) || !this.s) return false; const list = c.items.slice(0, 500).map(cleanItem).filter((i): i is Item => i !== null); if (!list.length) return false; claim(list); if (this.master) for (const i of list) delete i.role;
    // On the slide it came from, a copy moves aside so that it can be seen.
    const same = list.some((i) => this.s!.items.some((x) => Math.abs(x.x - i.x) < 1 && Math.abs(x.y - i.y) < 1 && x.kind === i.kind && x.w === i.w)), d = same ? 24 : 0, b = around(list), { size } = this.show, dx = b.x + d > size.w - 20 ? -b.x : d, dy = b.y + d > size.h - 20 ? -b.y : d;
    this.add(list.map((i) => ({ ...i, role: undefined, x: i.x + dx, y: i.y + dy }))); return true;
  }
  pasteText(text: string) {
    const clean = text.replace(/\r\n?/g, '\n').replace(/\n+$/, ''); if (!clean.trim()) return; const rows = clean.split('\n').map((r) => r.split('\t'));
    if (rows.length > 1 && rows[0]!.length > 1 && rows.every((r) => r.length === rows[0]!.length)) this.addTable(Math.min(100, rows.length), Math.min(26, rows[0]!.length), rows); else this.addText(words(clean), Math.min(900, 60 + Math.max(...clean.split('\n').map((l) => l.length)) * 13));
  }
}
