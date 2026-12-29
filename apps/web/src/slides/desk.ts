/** What is chosen on the screen, and everything that can be done with it. The slides themselves are in the Deck. */
import type { Editor } from '@tiptap/core';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import type * as Y from 'yjs';
import { assetsOf, cleanItem, cleanSlide, Deck, facing, groundOf, holds, inkOn, isEmptyText, layoutItems, MASTER_PAGES, masterId, masterOf, pageOf, plain, plainMaster, usual, words, type Color, type Item, type Layout, type LineItem, type Look, type MasterPage, type Para, type Presentation, type Run, type ShapeItem, type Slide, type TableItem } from '@baobab/slides';
import { align, around, type Line } from './place.ts';

export type RunKey = 'b' | 'i' | 'u' | 's';
/** Things or slides on the clipboard. `file` is where their pictures can be found. */
export interface Clip { file: string; items?: Item[]; slides?: Slide[] }
const MARKS: Record<RunKey, string> = { b: 'bold', i: 'italic', u: 'underline', s: 'strike' };

export class SlideDesk {
  readonly deck: Deck; readonly file: string; editable = false;
  /** The slides chosen on the left; the last one is on the stage. */
  picked: string[] = []; sel: string[] = []; editing: string | null = null; cell: { id: string; r: number; c: number } | null = null; cropping: string | null = null;
  /** Where the person clicked to start writing, so that the cursor goes there. */
  point: { x: number; y: number } | null = null; editor: Editor | null = null;
  private listeners = new Set<() => void>(); private version = 0; private lastIndex = 0; private off: () => void;
  onClaim: (file: string, asset: string) => void = () => {};

  constructor(doc: Y.Doc, file: string) { this.file = file; this.deck = new Deck(doc, [ySyncPluginKey]); this.off = this.deck.subscribe(this.tell); }
  destroy() { this.off(); this.deck.destroy(); this.listeners.clear(); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  snapshot = () => this.version;
  tell = () => { this.version++; for (const f of this.listeners) f(); };

  /** Whether the master pages are on the stage instead of the slides. */
  master = false; private left: string[] = []; private pages: { of: Presentation; list: Slide[] } | null = null;
  get slides() {
    const p = this.deck.read(); if (!this.master) return p.slides;
    if (this.pages?.of !== p) this.pages = { of: p, list: MASTER_PAGES.map((k) => masterOf(p, k) ?? plainMaster(k, p.size, p.theme, p.masters)) }; return this.pages.list;
  }
  enterMasters(page: MasterPage = 'all') { if (!this.editable) return; if (!this.master) this.left = this.picked; this.master = true; this.lastIndex = 0; this.go(masterId(page)); }
  leaveMasters() { if (!this.master) return; this.master = false; this.picked = this.left; this.lastIndex = 0; this.clean(); this.tell(); }
  resetPage(page: MasterPage) { this.clean(); this.deck.resetMaster(page); this.deck.openMaster(page); this.tell(); }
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

  private clean() { this.sel = []; this.editing = null; this.cell = null; this.cropping = null; this.point = null; }
  go(id: string, how: 'only' | 'add' | 'until' = 'only') {
    const all = this.slides.map((s) => s.id);
    if (how === 'add') { const has = this.picked.includes(id); this.picked = has && this.picked.length > 1 ? this.picked.filter((x) => x !== id) : [...this.picked.filter((x) => x !== id), id]; } else if (how === 'until') { const a = all.indexOf(this.s?.id ?? id), b = all.indexOf(id), r = all.slice(Math.min(a, b), Math.max(a, b) + 1); this.picked = a <= b ? r : r.reverse(); } else this.picked = [id];
    // A master page can be changed as soon as it is on the stage.
    if (this.master) { this.picked = [id]; const k = pageOf(id); if (k) this.deck.openMaster(k); }
    this.clean(); this.tell();
  }
  step(by: number) { const s = this.slides[Math.min(this.slides.length - 1, Math.max(0, this.index + by))]; if (s) this.go(s.id); }
  select(ids: string[], add = false) { const next = add ? (ids.every((i) => this.sel.includes(i)) ? this.sel.filter((i) => !ids.includes(i)) : [...new Set([...this.sel, ...ids])]) : ids; this.clean(); this.sel = next; this.tell(); }
  selectAll() { this.select(this.s?.items.filter((i) => !i.fixed).map((i) => i.id) ?? []); }
  /** The next or previous thing, for the Tab key. False when there is none left. */
  cycle(by: 1 | -1): boolean { const l = this.s?.items.filter((i) => !i.fixed) ?? [], i = l.findIndex((x) => x.id === this.sel.at(-1)), n = i < 0 ? (by > 0 ? 0 : l.length - 1) : i + by; if (!l[n]) return false; this.select([l[n]!.id]); return true; }
  /** Letters typed before the editor was there. They are not lost. */
  early = '';
  edit(id: string, point: { x: number; y: number } | null = null) {
    const i = this.s?.items.find((x) => x.id === id); if (!this.editable || !i || (i.kind === 'shape' && (i.auto === 'number' || i.auto === 'date' || (this.master && i.role)))) return;
    this.clean(); this.sel = [id]; if (i.kind === 'shape') { this.editing = id; this.point = point; } else if (i.kind === 'table') this.cell = { id, r: 0, c: 0 }; this.tell();
  }
  editCell(id: string, r: number, c: number) { if (!this.editable) return; this.clean(); this.sel = [id]; this.cell = { id, r, c }; this.tell(); }
  /** Stops writing. The thing stays chosen. */
  done() { const { sel } = this; if (!this.editing && !this.cell && !this.cropping) return; this.clean(); this.sel = sel; this.tell(); }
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
  place(w: number, h: number, corner = false) { const { size } = this.deck.read(), taken = this.s?.items ?? []; let x = corner ? size.w - w - 90 : Math.round((size.w - w) / 2), y = corner ? size.h - h - 60 : Math.round((size.h - h) / 2); while (taken.some((i) => Math.abs(i.x - x) < 4 && Math.abs(i.y - y) < 4) && y + h < size.h + 200) { x += corner ? -w - 24 : 24; y += corner ? 0 : 24; } return { x, y, w, h }; }
  addText(text: Para[] = [{ runs: [] }], w = 480) { return this.add([{ kind: 'shape', shape: 'rect', ...this.place(w, 60), text, v: 'top' } as Omit<ShapeItem, 'id'>], isEmptyText(text)); }
  addTable(rows: number, cols: number, cells?: string[][]) { const { size } = this.deck.read(), w = Math.min(size.w - 140, Math.max(300, cols * 190)), h = rows * 44, id = this.add([{ kind: 'table', ...this.place(w, h), cols: Array.from({ length: cols }, () => w / cols), rows: Array.from({ length: rows }, (_, r) => ({ h: 44, cells: Array.from({ length: cols }, (_, c) => cells?.[r]?.[c] ?? '') })), head: 1 } as Omit<TableItem, 'id'>])[0]; if (id && !cells) this.editCell(id, 0, 0); }
  remove() {
    if (!this.s || !this.sel.length) return; const s = this.s, items = this.items, { size, masters } = this.deck.read(), empty = this.master ? [] : layoutItems(s.layout, size, masters);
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
  get ink(): Color { const { theme } = this.deck.read(); return this.s ? inkOn(groundOf(this.s, theme), theme) : 'dk2'; }
  connect(more: Partial<LineItem> = {}) { const p = this.sel.map((id) => this.items.find((i) => i.id === id)!); if (!this.pair) return; const [a, b] = facing(p[0]!, p[1]!); this.add([{ kind: 'line', x: 0, y: 0, w: 1, h: 1, line: this.ink, lineW: 3, end: 1, ...more, from: { id: p[0]!.id, side: a }, to: { id: p[1]!.id, side: b } } as Omit<LineItem, 'id'>]); }
  align(how: Line) { this.set(align(this.items, how, this.deck.read().size)); }
  flip(k: 'flipH' | 'flipV') { this.set(Object.fromEntries(this.items.map((i) => [i.id, { [k]: i[k] ? undefined : 1 }]))); }

  // ---- The order in which things come in ------------------------------------------------------------------------------------------

  /** Writes the turns anew from a list of groups. */
  private turns(groups: string[][], more: Record<string, object> = {}) { const parts: Record<string, object> = { ...more }; groups.filter((g) => g.length).forEach((g, n) => { for (const id of g) parts[id] = { ...parts[id], turn: n + 1 }; }); this.set(parts); }
  get entering(): Item[][] { const m = new Map<number, Item[]>(); for (const i of this.s?.items ?? []) if (i.enter) m.set(i.turn ?? 1, [...(m.get(i.turn ?? 1) ?? []), i]); return [...m].sort((a, b) => a[0] - b[0]).map(([, l]) => l); }
  enter(how: Item['enter'] | null) {
    const ids = this.sel, groups = this.entering.map((g) => g.map((i) => i.id)), fresh = ids.filter((id) => !groups.flat().includes(id));
    if (how === null || how === undefined) this.turns(groups.map((g) => g.filter((id) => !ids.includes(id))), Object.fromEntries(ids.map((id) => [id, { enter: undefined, turn: undefined, each: undefined }])));
    else this.turns([...groups, ...fresh.map((id) => [id])], Object.fromEntries(ids.map((id) => [id, { enter: how }])));
  }
  moveTurn(id: string, by: 1 | -1) {
    const groups = this.entering.map((g) => g.map((i) => i.id)), at = groups.findIndex((g) => g.includes(id)); if (at < 0) return;
    if (groups[at]!.length > 1) { groups[at] = groups[at]!.filter((x) => x !== id); groups.splice(by < 0 ? at : at + 1, 0, [id]); } else { const to = at + by; if (!groups[to]) return; [groups[at], groups[to]] = [groups[to]!, groups[at]!]; }
    this.turns(groups);
  }
  /** Lets a thing come together with the one before it, or on its own again. */
  together(id: string) { const groups = this.entering.map((g) => g.map((i) => i.id)), at = groups.findIndex((g) => g.includes(id)); if (at < 0) return; if (groups[at]![0] !== id) { groups[at] = groups[at]!.filter((x) => x !== id); groups.splice(at + 1, 0, [id]); } else if (at) groups.splice(at - 1, 2, [...groups[at - 1]!, ...groups[at]!]); this.turns(groups); }

  // ---- The look of words -----------------------------------------------------------------------------------------------------------

  /** How the chosen words look now, for the buttons above. */
  look(): (Look & { i: boolean; u: boolean; s: boolean; para: Partial<Para> }) | null {
    const item = this.textItems[0], s = this.s; if (!item || !s) return null; const { theme } = this.deck.read();
    if (this.editing && this.editor) { const e = this.editor, p = e.getAttributes('paragraph'), l = e.getAttributes('look'), u = usual(item, p.level ?? 0, s, theme); return { ...u, size: l.size ?? u.size, color: l.color ?? u.color, font: l.font ?? u.font, b: u.b || e.isActive('bold'), i: e.isActive('italic'), u: e.isActive('underline'), s: e.isActive('strike'), para: { align: p.align ?? undefined, list: p.list ?? undefined, level: p.level ?? undefined, line: p.line ?? undefined, before: p.before ?? undefined, after: p.after ?? undefined } }; }
    const p = item.text.find((x) => x.runs.length) ?? item.text[0]!, r: Partial<Run> = p.runs[0] ?? {}, u = usual(item, p.level ?? 0, s, theme), { runs: _, ...para } = p;
    return { ...u, size: r.size ?? u.size, color: r.color ?? u.color, font: r.font ?? u.font, b: u.b || !!r.b, i: !!r.i, u: !!r.u, s: !!r.s, para };
  }
  private runs(change: (r: Run) => Run) { const s = this.s; if (s) this.deck.run(() => { for (const i of this.textItems) this.deck.setText(s.id, i.id, (t) => t.map((p) => ({ ...p, runs: p.runs.map(change) }))); }); }
  mark(k: RunKey) {
    const now = this.look(), s = this.s; if (!now || !s) return; const on = !now[k];
    if (this.editing && this.editor && !(k === 'b' && usual(this.textItems[0]!, 0, s, this.deck.read().theme).b)) { this.editor.chain().focus().toggleMark(MARKS[k]).run(); return; }
    if (k === 'b') this.deck.run(() => { this.setAll({ bold: on ? 1 : 0 }, (i) => i.kind === 'shape'); this.runs(({ b: _, ...r }) => r); }); else this.runs(({ [k]: _, ...r }) => (on ? { ...r, [k]: 1 } : r));
  }
  /** Colour, size or font. For a whole shape it is kept once, and for chosen words with those words. */
  dress(part: { color?: Color | null; size?: number | null; font?: string | null }) {
    if (this.editing && this.editor && !this.editor.state.selection.empty) { this.editor.chain().focus().setMark('look', part).run(); return; }
    const [k, v] = Object.entries(part)[0] as ['color' | 'size' | 'font', string | number | null];
    this.deck.run(() => { this.setAll({ [k]: v ?? undefined }, (i) => i.kind === 'shape'); this.runs(({ [k]: _, ...r }) => r); });
    this.editor?.commands.focus();
  }
  grow(by: 1 | -1) { const now = this.look(); if (now) { const steps = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 88, 96, 120, 160, 200], next = by > 0 ? steps.find((x) => x > now.size) : steps.findLast((x) => x < now.size); if (next) this.dress({ size: next }); } }
  para(part: Partial<Record<keyof Omit<Para, 'runs'>, unknown>>) {
    if (this.editing && this.editor) { this.editor.chain().focus().updateAttributes('paragraph', Object.fromEntries(Object.entries(part).map(([k, v]) => [k, v ?? null]))).run(); return; }
    const s = this.s; if (s) this.deck.run(() => { for (const i of this.textItems) this.deck.setText(s.id, i.id, (t) => t.map((p) => ({ ...p, ...part }) as Para)); });
  }
  indent(by: 1 | -1) { const now = this.look(); if (now) this.para({ level: Math.min(4, Math.max(0, (now.para.level ?? 0) + by)) || undefined }); }

  // ---- The clipboard ----------------------------------------------------------------------------------------------------------------

  copyItems(cut: boolean): { clip: Clip; text: string } | null { const items = this.items; if (!items.length) return null; const text = items.map((i) => (i.kind === 'shape' ? plain(i.text) : i.kind === 'table' ? i.rows.map((r) => r.cells.join('\t')).join('\n') : '')).filter(Boolean).join('\n'), clip = { file: this.file, items: structuredClone(items) }; if (cut && this.s) { this.deck.removeItems(this.s.id, this.sel); this.select([]); } return { clip, text }; }
  copySlides(cut: boolean): { clip: Clip; text: string } | null { const l = this.slides.filter((s) => this.chosen.includes(s.id)); if (!l.length) return null; const clip = { file: this.file, slides: structuredClone(l) }; if (cut) this.removeSlides(); return { clip, text: l.map((s) => s.items.map((i) => (i.kind === 'shape' ? plain(i.text) : '')).filter(Boolean).join('\n')).join('\n\n') }; }
  /** Puts what was copied in place. It may come from another file, or from someone else's program, so it is checked first. */
  paste(raw: unknown): boolean {
    const c = raw as Partial<Clip> | null; if (!c || typeof c !== 'object') return false; const file = typeof c.file === 'string' ? c.file : '', claim = (l: Item[]) => { for (const a of assetsOf(l)) this.onClaim(file, a); };
    if (Array.isArray(c.slides)) { if (this.master) return false; const l = c.slides.slice(0, 200).map(cleanSlide); if (!l.length) return false; for (const s of l) claim(s.items); this.picked = this.deck.insertSlides(l, this.chosen.at(-1) ?? null); this.clean(); this.tell(); return true; }
    if (!Array.isArray(c.items) || !this.s) return false; const list = c.items.slice(0, 500).map(cleanItem).filter((i): i is Item => i !== null); if (!list.length) return false; claim(list); if (this.master) for (const i of list) delete i.role;
    // On the slide it came from, a copy moves aside so that it can be seen.
    const same = list.some((i) => this.s!.items.some((x) => Math.abs(x.x - i.x) < 1 && Math.abs(x.y - i.y) < 1 && x.kind === i.kind && x.w === i.w)), d = same ? 24 : 0, b = around(list), { size } = this.deck.read(), dx = b.x + d > size.w - 20 ? -b.x : d, dy = b.y + d > size.h - 20 ? -b.y : d;
    this.add(list.map((i) => ({ ...i, role: undefined, x: i.x + dx, y: i.y + dy }))); return true;
  }
  pasteText(text: string) {
    const clean = text.replace(/\r\n?/g, '\n').replace(/\n+$/, ''); if (!clean.trim()) return; const rows = clean.split('\n').map((r) => r.split('\t'));
    if (rows.length > 1 && rows[0]!.length > 1 && rows.every((r) => r.length === rows[0]!.length)) this.addTable(Math.min(100, rows.length), Math.min(26, rows[0]!.length), rows); else this.addText(words(clean), Math.min(900, 60 + Math.max(...clean.split('\n').map((l) => l.length)) * 13));
  }
}
