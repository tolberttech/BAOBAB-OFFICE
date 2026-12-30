/**
 * The live, shared presentation. Slides and the things on them are kept by id with a sorting key, never by position,
 * so two people can move, add and change them at the same time, also without a connection, and nothing is doubled or lost.
 */
import * as Y from 'yjs';
import { chained, movedRuns, without, type Runs } from '@baobab/sheets/runs';
import type { Style } from '@baobab/sheets';
import { cleanShows, MAX_SHOWS, cleanCell, cleanDesign, movedParas, type CellPara, type CellStyle, cleanItem, cleanMaster, cleanPresentation, cleanSize, cleanSlide, cleanTalk, cleanTheme, isOwn, MAX_DESIGNS, MAX_OWN, partsOfPage, type Design, type OwnLayout, joinAt, layoutBack, layoutItems, isEmptyText, MAX_COLS, MAX_ITEMS, MAX_ROWS, MAX_SLIDES, newId, newSlide, type Item, type Join, type Layout, type Para, type Presentation, type Said, type ShapeItem, type Slide, type TableItem, type Theme } from './model.ts';
import type { Line } from './skins.ts';

/** Which lines of an area are meant. */
export type Edges = 'all' | 'outer' | 'inner' | 'top' | 'bottom' | 'left' | 'right';
import { allMasters, backed, designOf, following, layoutFrom, MASTER_PAGES, masterId, masterOf, moved, ownLayouts, pageOf, plainMaster, showOf, type MasterPage } from './masters.ts';
import { loosen, settle } from './lines.ts';
import { inOrder, readItem, writeText } from './text.ts';

type Map = Y.Map<any>;
export const LOCAL = Symbol('changed here');

/** A sorting key between two others. The random end keeps two people from making the same one. */
export function between(a: string | null, b: string | null): string {
  if (a !== null && b !== null && a >= b) b = null;
  const digit = (s: string | null, i: number, missing: number) => (s !== null && i < s.length ? s.charCodeAt(i) - 97 : missing);
  let out = '';
  for (let i = 0, open = b === null; ; i++) {
    const lo = digit(a, i, 0), hi = open ? 26 : digit(b, i, 0), mid = (lo + hi) >> 1;
    if (mid > lo) return out + String.fromCharCode(97 + mid) + String.fromCharCode(98 + Math.floor(Math.random() * 25));
    out += String.fromCharCode(97 + lo);
    if (hi > lo) open = true;
  }
}
/** Keys for many things at once, all after `a` and before `b`. */
function keys(n: number, a: string | null = null, b: string | null = null): string[] { const out: string[] = []; for (let i = 0; i < n; i++) out.push(a = between(a, b)); return out; }

function itemMap(i: Item, k: string): Map {
  const m: Map = new Y.Map();
  m.set('k', k);
  for (const [p, v] of Object.entries(i)) if (v !== undefined && !['id', 'text', 'cols', 'rows', 'joins', 'styles', 'route'].includes(p)) m.set(p, v);
  if (i.kind === 'shape') { const f = new Y.XmlFragment(); writeText(f, i.text); m.set('text', f); }
  if (i.kind === 'table') {
    const cols: Map = new Y.Map(), rows: Map = new Y.Map(), cells: Map = new Y.Map(), cid = i.cols.map(newId), rid = i.rows.map(newId), ck = keys(cid.length), rk = keys(rid.length);
    i.cols.forEach((w, n) => cols.set(cid[n]!, { k: ck[n], w })); i.rows.forEach((r, n) => { rows.set(rid[n]!, { k: rk[n], h: r.h }); r.cells.forEach((c, j) => { if (c) cells.set(`${rid[n]}:${cid[j]}`, c); }); });
    // Joined cells are kept as separate notes from the first cell to the last, so that two people can join cells at the same time.
    for (const [a, b, c, d] of i.joins ?? []) m.set(`j:${rid[a]}:${cid[b]}`, `${rid[c]}:${cid[d]}`);
    for (const [k, v] of Object.entries(i.styles ?? {})) { const [r, c] = k.split(':').map(Number); if (rid[r!] && cid[c!]) m.set(`s:${rid[r!]}:${cid[c!]}`, v); }
    m.set('cols', cols); m.set('rows', rows); m.set('cells', cells);
  }
  return m;
}
/** Copies of things with names of their own. Lines between them stay between them. */
function renamed(list: (Omit<Item, 'id'> & { id?: string })[]): Item[] {
  const to = new globalThis.Map(list.map((i) => [i.id ?? '', newId()]));
  // A group is copied as a group of its own; a thing that comes without the others is in none.
  const groups = new globalThis.Map(list.flatMap((i) => (i.group && list.some((o) => o !== i && o.group === i.group) ? [[i.group, newId()] as const] : [])));
  return list.map((i) => { const x = { ...i, id: i.id ? to.get(i.id)! : newId() } as Item, group = i.group && groups.get(i.group); if (group) x.group = group; else delete x.group; if (x.kind === 'line' && i.id) for (const k of ['from', 'to'] as const) { const on = x[k] && to.get(x[k].id); if (on) x[k] = { ...x[k]!, id: on }; else delete x[k]; } return x; });
}
function slideMap(s: Slide, k: string): Map {
  const m: Map = new Y.Map(), items: Map = new Y.Map(), ks = keys(s.items.length);
  m.set('k', k); m.set('layout', s.layout);
  for (const p of ['name', 'design', 'bg', 'blend', 'plain', 'hidden', 'transition', 'wait', 'beats'] as const) if (s[p]) m.set(p, s[p]);
  m.set('notes', new Y.Text(s.notes)); m.set('items', items);
  s.items.forEach((i, n) => items.set(i.id, itemMap(i, ks[n]!)));
  // Each comment stands by itself, so that two people can write one at the same moment.
  for (const { id, ...x } of s.talk ?? []) m.set(`c:${id}`, x);
  return m;
}

/** Writes a whole presentation into a shared document. */
export function fillDeck(doc: Y.Doc, content: Presentation, origin: unknown = LOCAL) {
  const c = cleanPresentation(content);
  doc.transact(() => {
    const meta = doc.getMap('meta'), slides = doc.getMap('slides');
    meta.set('title', c.meta.title); if (c.meta.loop) meta.set('loop', 1); else meta.delete('loop'); meta.set('size', c.size); meta.set('theme', c.theme);
    for (const id of [...slides.keys()]) slides.delete(id);
    const ks = keys(c.slides.length), seen = new Set<string>();
    c.slides.forEach((s, n) => { const id = seen.has(s.id) ? newId() : s.id; seen.add(id); slides.set(id, slideMap(s, ks[n]!)); });
    const masters = allMasters(c), own = keys(masters.length); masters.forEach((s, n) => slides.set(s.id, slideMap(s, s.name ? own[n]! : 'a')));
    for (const k of [...meta.keys()]) if (k.startsWith('design:')) meta.delete(k); const dk = keys(c.designs?.length ?? 0); (c.designs ?? []).forEach((d, n) => meta.set(`design:${d.id}`, { name: d.name, theme: d.theme, k: dk[n] }));
    for (const k of [...meta.keys()]) if (k.startsWith('show:')) meta.delete(k); const wk = keys(c.shows?.length ?? 0); (c.shows ?? []).forEach((w, n) => meta.set(`show:${w.id}`, { name: w.name, slides: w.slides, k: wk[n] }));
  }, origin);
}

export class Deck {
  readonly doc: Y.Doc; readonly undoer: Y.UndoManager; version = 0;
  private slides: Map; private meta: Map; private cache = new globalThis.Map<string, Slide>(); private now: Presentation | null = null; private listeners = new Set<() => void>();
  private onSlides = (events: Y.YEvent<any>[]) => { for (const e of events) { const id = e.path[0]; if (typeof id === 'string') this.cache.delete(id); else for (const k of (e as Y.YMapEvent<any>).keysChanged ?? []) this.cache.delete(String(k)); } this.changed(); };
  private onMeta = (e: Y.YMapEvent<any>) => { if (e.keysChanged.has('size')) this.cache.clear(); this.changed(); };
  private changed = () => { this.now = null; this.version++; for (const f of this.listeners) f(); };

  /** `typing` is the origin the text editor gives its changes, so that they can be undone here too. */
  constructor(doc: Y.Doc, typing: unknown[] = []) {
    this.doc = doc; this.slides = doc.getMap('slides'); this.meta = doc.getMap('meta');
    this.slides.observeDeep(this.onSlides); this.meta.observe(this.onMeta);
    this.undoer = new Y.UndoManager([this.slides, this.meta], { trackedOrigins: new Set([LOCAL, ...typing]), captureTimeout: 500 });
  }
  destroy() { this.slides.unobserveDeep(this.onSlides); this.meta.unobserve(this.onMeta); this.undoer.destroy(); this.listeners.clear(); }
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  /** One step for undo, whatever happens inside. */
  run<T>(f: () => T): T { this.undoer.stopCapturing(); return this.doc.transact(f, LOCAL); }

  /** The presentation as it is now. A slide that did not change is the same object as before. */
  read = (): Presentation => {
    if (this.now) return this.now;
    const slides: Slide[] = [], masters: Slide[] = [];
    for (const [id, m] of inOrder(this.slides)) {
      if (!(m instanceof Y.Map) || slides.length >= MAX_SLIDES) continue;
      let s = this.cache.get(id);
      if (!s) {
        const raw: Record<string, unknown> = { id }; for (const [k, v] of m.entries()) if (!(v instanceof Y.AbstractType)) raw[k] = v;
        const notes = m.get('notes'), items = m.get('items');
        s = { ...cleanSlide({ ...raw, items: [], notes: notes instanceof Y.Text ? notes.toString() : '', talk: Object.entries(raw).flatMap(([k, v]) => (k.startsWith('c:') && v && typeof v === 'object' ? [{ ...v, id: k.slice(2) }] : [])) }), items: settle(items instanceof Y.Map ? inOrder(items).slice(0, MAX_ITEMS).map(([i, x]) => (x instanceof Y.Map ? readItem(i, x) : null)).filter((x): x is Item => x !== null) : [], cleanSize(this.meta.get('size'))) };
        if (pageOf(id)) s = cleanMaster(s); this.cache.set(id, s);
      }
      if (pageOf(id)) masters.push(s); else slides.push(s);
    }
    const title = this.meta.get('title'), of = (d: string) => { const l = masters.filter((s) => partsOfPage(s.id)![0] === d); return l.length ? { masters: [...MASTER_PAGES.flatMap((k) => l.filter((s) => pageOf(s.id) === k)), ...l.filter((s) => s.name)] } : {}; };
    const designs = [...this.meta.entries()].filter(([k, v]) => k.startsWith('design:') && v && typeof v === 'object').sort(([a, x], [b, y]) => (`${x.k} ${a}` < `${y.k} ${b}` ? -1 : 1)).slice(0, MAX_DESIGNS).map(([k, v]): Design => { const d = cleanDesign({ ...v, id: k.slice(7) }); return { ...d, ...of(d.id) }; });
    const shows = cleanShows([...this.meta.entries()].filter(([k, v]) => k.startsWith('show:') && v && typeof v === 'object').sort(([a, x], [b, y]) => (`${x.k} ${a}` < `${y.k} ${b}` ? -1 : 1)).map(([k, v]) => ({ ...v, id: k.slice(5) })), slides);
    return this.now = { meta: { title: typeof title === 'string' && title.trim() ? title.slice(0, 200) : 'Untitled presentation', ...(this.meta.get('loop') ? { loop: 1 as const } : {}) }, size: cleanSize(this.meta.get('size')), theme: cleanTheme(this.meta.get('theme')), slides, ...of(''), ...(designs.length ? { designs } : {}), ...(shows.length ? { shows } : {}) };
  };
  slide(id: string): Slide | undefined { const p = this.read(); return (pageOf(id) ? allMasters(p) : p.slides).find((s) => s.id === id); }
  /** The presentation as this slide or master page sees it, with the theme and the masters of its design. */
  seenBy(id: string | null): Presentation { return showOf(this.read(), id ? this.slide(id) ?? { id } : undefined); }

  private s(id: string): Map | undefined { const m = this.slides.get(id); return m instanceof Y.Map ? m : undefined; }
  private items(id: string): Map | undefined { const m = this.s(id)?.get('items'); return m instanceof Y.Map ? m : undefined; }
  item(slide: string, id: string): Map | undefined { const m = this.items(slide)?.get(id); return m instanceof Y.Map ? m : undefined; }
  words(slide: string, id: string): Y.XmlFragment | undefined { const f = this.item(slide, id)?.get('text'); return f instanceof Y.XmlFragment ? f : undefined; }

  // ---- Slides ----------------------------------------------------------------------------------------------------------

  /** The key for a place in the list: after `after`, or first. */
  private spot(m: Map, after: string | null, without: Set<string> = new Set()): [string | null, string | null] {
    const list = inOrder(m).filter(([id]) => !without.has(id) && !pageOf(id)), i = after === null ? -1 : list.findIndex(([id]) => id === after), key = (n: number) => { const v = list[n]?.[1]; return v === undefined ? null : String((v instanceof Y.Map ? v.get('k') : v.k) ?? ''); };
    const a = i < 0 ? null : key(i); let end = i + 1; while (a !== null && end < list.length && key(end) === a) end++;
    // Two people can have made the same key at the same moment. Those behind get new ones, and what comes now goes before them.
    const b = key(end); if (end === i + 1) return [a, b]; const room = between(a, b); keys(end - i - 1, room, b).forEach((k, n) => { const [id, v] = list[i + 1 + n]!; if (v instanceof Y.Map) v.set('k', k); else m.set(id, { ...v, k }); }); return [a, room];
  }
  addSlide(layout: Layout, after: string | null): string { const { size, theme, masters, design } = this.seenBy(after), s = { ...newSlide(layout, size, theme, masters), ...(design ? { design } : {}) }; return this.insertSlides([s], after)[0] ?? ''; }
  insertSlides(list: Slide[], after: string | null): string[] {
    const p = this.read(), fresh = list.slice(0, Math.max(0, MAX_SLIDES - this.slides.size)).map((s) => cleanSlide({ ...s, id: newId(), items: renamed(s.items), talk: undefined, design: designOf(p, s.design).design }));
    this.run(() => { const [a, b] = this.spot(this.slides, after), ks = keys(fresh.length, a, b); fresh.forEach((s, n) => this.slides.set(s.id, slideMap(s, ks[n]!))); });
    return fresh.map((s) => s.id);
  }
  duplicateSlides(ids: string[]): string[] { const all = this.read().slides.filter((s) => ids.includes(s.id)); return all.length ? this.insertSlides(all, all.at(-1)!.id) : []; }
  removeSlides(ids: string[]) { this.run(() => { for (const id of ids) this.slides.delete(id); }); }
  moveSlides(ids: string[], after: string | null) {
    const moving = this.read().slides.filter((s) => ids.includes(s.id)), gone = new Set(ids); if (after !== null && gone.has(after)) return;
    this.run(() => { const [a, b] = this.spot(this.slides, after, gone), ks = keys(moving.length, a, b); moving.forEach((s, n) => this.s(s.id)?.set('k', ks[n])); });
  }
  setSlide(ids: string[], part: Partial<Pick<Slide, 'bg' | 'blend' | 'plain' | 'hidden' | 'transition' | 'wait' | 'beats'>>) {
    // Slides with the background of a master page take its new one.
    const page = ids.length === 1 && pageOf(ids[0]!), more = page && ('bg' in part || 'blend' in part) ? backed(this.seenBy(ids[0]!), page) : [], ground = Object.fromEntries(Object.entries(part).filter(([k]) => k === 'bg' || k === 'blend'));
    this.run(() => { this.put(ids, part); if (more.length) this.put(more, ground); });
  }
  private put(ids: string[], part: object) { for (const id of ids) { const m = this.s(id); if (m) for (const [k, v] of Object.entries(part)) if (v && v !== 'none') m.set(k, v); else m.delete(k); } }
  setNotes(id: string, text: string) {
    const n = this.s(id)?.get('notes'); if (!(n instanceof Y.Text)) return;
    // Only what differs is written, so that someone else's typing in the same notes stays.
    const old = n.toString(); let a = 0, b = 0; while (a < old.length && a < text.length && old[a] === text[a]) a++; while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
    this.doc.transact(() => { if (old.length - a - b) n.delete(a, old.length - a - b); if (text.length - a - b) n.insert(a, text.slice(a, text.length - b)); }, LOCAL);
  }
  /** Parts with the same role move to their new place, filled ones without a place stay, empty ones go. */
  setLayout(id: string, layout: Layout) {
    const s = this.slide(id), m = this.s(id), items = this.items(id); if (!s || !m || !items) return;
    const { size, theme, masters } = this.seenBy(id), left = [...s.items];
    this.run(() => {
      m.set('layout', layout); const bg = layoutBack(layout, theme, masters); if (bg) { m.set('bg', bg); m.delete('blend'); } else if (s.bg === layoutBack(s.layout, theme, masters)) m.delete('bg');
      for (const p of layoutItems(layout, size, masters)) {
        const at = left.findIndex((i) => i.role === p.role || (p.role === 'body' && i.role === 'subtitle') || (p.role === 'subtitle' && i.role === 'body')), old = at < 0 ? undefined : left.splice(at, 1)[0];
        if (!old) { items.set(newId(), itemMap({ ...p, id: '' } as Item, between(this.top(items), null))); continue; }
        const o = items.get(old.id) as Map, q = p as Partial<ShapeItem>; for (const k of ['x', 'y', 'w', 'h', 'role'] as const) o.set(k, p[k]);
        for (const k of ['v', 'size', ...(masters ? ['color', 'font', 'bold'] as const : [])] as const) if (old.kind === 'shape') { if (q[k] === undefined) o.delete(k); else o.set(k, q[k]); }
      }
      for (const i of left) if (i.role && (i.kind === 'shape' ? isEmptyText(i.text) : i.kind === 'picture' && !i.asset)) items.delete(i.id);
    });
  }
  setLoop(on: boolean) { this.run(() => { if (on) this.meta.set('loop', 1); else this.meta.delete('loop'); }); }
  /** Keeps an own show; without an id it is a new one. */
  saveShow(id: string | null, name: string, slides: string[]): string | null {
    const all = this.read().shows ?? [], old = id ? this.meta.get(`show:${id}`) : undefined; if (!old && all.length >= MAX_SHOWS) return null;
    const to = old ? id! : newId(), last = all.length ? String(this.meta.get(`show:${all.at(-1)!.id}`)?.k ?? 'a') : null; this.run(() => this.meta.set(`show:${to}`, { name: name.trim().slice(0, 80), slides, k: old?.k ?? between(last, null) })); return to;
  }
  removeShow(id: string) { this.run(() => this.meta.delete(`show:${id}`)); }
  setTheme(theme: Theme, design = '') { const k = `design:${design}`, d = this.meta.get(k); if (design && !d) return; this.run(() => { if (design) this.meta.set(k, { ...d, theme: cleanTheme(theme) }); else this.meta.set('theme', cleanTheme(theme)); }); }

  // ---- Designs -----------------------------------------------------------------------------------------------------------

  /** Another design for some slides. It begins as a copy of the one they have, so nothing looks different until it is changed. */
  addDesign(name: string, ids: string[]): string | null {
    const p = this.read(), from = this.seenBy(ids[0] ?? null), id = newId(); if ((p.designs?.length ?? 0) >= MAX_DESIGNS) return null; const last = p.designs?.length ? String(this.meta.get(`design:${p.designs.at(-1)!.id}`)?.k ?? 'a') : null;
    this.run(() => { this.meta.set(`design:${id}`, { name: name.trim().slice(0, 80) || 'Design', theme: from.theme, k: between(last, null) }); for (const m of from.masters ?? []) this.slides.set(masterId(pageOf(m.id)!, id), slideMap({ ...m, items: renamed(m.items) }, String(this.s(m.id)?.get('k') ?? 'a'))); this.setDesign(ids, id); });
    return id;
  }
  setDesign(ids: string[], to: string) {
    const p = this.read(), goal = to || undefined;
    this.run(() => { for (const id of ids) { const s = this.slide(id), m = this.s(id); if (!s || !m || pageOf(id) || showOf(p, s).design === goal) continue; const x = moved(p, s, to); m.set('layout', x.layout); if (x.ground) this.put([id], x.ground); this.change(id, x.items); if (goal) m.set('design', goal); else m.delete('design'); } });
  }
  nameDesign(id: string, name: string) { const d = this.meta.get(`design:${id}`), n = name.trim().slice(0, 80); if (d && n) this.run(() => this.meta.set(`design:${id}`, { ...d, name: n })); }
  /** Takes a design away. Its slides get the main one. */
  removeDesign(id: string) { const p = this.read(), d = p.designs?.find((x) => x.id === id); if (d) this.run(() => { this.setDesign(p.slides.filter((s) => s.design === id).map((s) => s.id), ''); for (const m of d.masters ?? []) this.slides.delete(m.id); this.meta.delete(`design:${id}`); }); }
  setSize(size: { w: number; h: number }) {
    const old = this.read().size, fx = size.w / old.w, fy = size.h / old.h, f = Math.min(fx, fy);
    this.run(() => {
      this.meta.set('size', cleanSize(size));
      for (const s of [...this.read().slides, ...allMasters(this.read())]) for (const i of s.items) {
        // Pictures and shapes keep their proportions; places for words take the new width.
        const m = this.item(s.id, i.id); if (!m) continue;
        const wide = i.role && i.kind === 'shape', w = i.w * (wide ? fx : f), h = i.h * (wide ? fy : f); m.set('w', w); m.set('h', h); m.set('x', (i.x + i.w / 2) * fx - w / 2); m.set('y', (i.y + i.h / 2) * fy - h / 2);
      }
    });
  }
  /** Goes back to an earlier state, as a change that can be undone. */
  replace(content: Presentation) { this.undoer.stopCapturing(); fillDeck(this.doc, content); }

  // ---- Things on a slide -------------------------------------------------------------------------------------------------

  private top(items: Map): string | null { const last = inOrder(items).at(-1)?.[1]; return last instanceof Y.Map ? String(last.get('k')) : null; }
  addItems(slide: string, list: Omit<Item, 'id'>[]): string[] {
    const items = this.items(slide); if (!items) return [];
    const fresh = renamed(list.slice(0, Math.max(0, MAX_ITEMS - items.size))).map(cleanItem).filter((i): i is Item => i !== null);
    this.run(() => { const ks = keys(fresh.length, this.top(items)); fresh.forEach((i, n) => items.set(i.id, itemMap(i, ks[n]!))); });
    return fresh.map((i) => i.id);
  }
  /** Changes some properties; `undefined` takes one away. */
  setItems(slide: string, parts: Record<string, object>) {
    const all = loosen(this.slide(slide)?.items ?? [], parts), page = pageOf(slide), p = this.seenBy(slide);
    const more = page ? Object.entries(parts).flatMap(([id, part]) => { const was = this.slide(slide)?.items.find((i) => i.id === id); return was ? following(p, page, was, part as Record<string, unknown>) : []; }) : [];
    this.run(() => { this.change(slide, all); for (const x of more) this.change(x.slide, { [x.id]: x.part }); });
  }
  private change(slide: string, all: Record<string, object>) {
    { for (const [id, part] of Object.entries(all)) { const m = this.item(slide, id); if (m) for (const [k, v] of Object.entries(part)) if (v === undefined || v === null || v === false || k === 'route') m.delete(k); else m.set(k, v); } }
  }
  removeItems(slide: string, ids: string[]) { const items = this.items(slide); if (!items) return;
    // Lines that hung on something that goes keep the place they have now.
    const left = (this.slide(slide)?.items ?? []).filter((i) => i.kind === 'line' && !ids.includes(i.id) && [i.from, i.to].some((h) => h && ids.includes(h.id)));
    this.run(() => { for (const i of left) { const m = items.get(i.id) as Map; for (const k of ['x', 'y', 'w', 'h', 'rot', 'flipH', 'flipV'] as const) if (i[k] === undefined) m.delete(k); else m.set(k, i[k]); if (i.kind === 'line') for (const k of ['from', 'to'] as const) if (i[k] && ids.includes(i[k].id)) m.delete(k); } for (const id of ids) items.delete(id); });
  }

  // ---- Master pages ------------------------------------------------------------------------------------------------------

  /** Makes a master page that can be changed. Until something is, it looks like it did. */
  openMaster(k: MasterPage, design = ''): string { const id = masterId(k, design); if (isOwn(k)) return id; const { size, theme, masters } = designOf(this.read(), design); if (!this.s(id)) this.doc.transact(() => this.slides.set(id, slideMap(plainMaster(k, size, theme, masters, design), 'a')), 'master'); return id; }
  /** Makes a layout of a slide or of another layout. */
  addLayout(from: Slide, name: string): OwnLayout | null {
    const p = showOf(this.read(), from), all = ownLayouts(p); if (all.length >= MAX_OWN) return null; const id: OwnLayout = `own-${newId()}`, last = all.length ? String(this.s(masterId(all.at(-1)!, p.design))?.get('k') ?? 'a') : null;
    const page = cleanMaster({ ...layoutFrom(from, id, name.trim().slice(0, 80) || 'Layout', p.design) }); this.run(() => this.slides.set(page.id, slideMap({ ...page, items: renamed(page.items) }, between(last, null)))); return id;
  }
  nameLayout(l: OwnLayout, name: string, design = '') { const m = this.s(masterId(l, design)), n = name.trim().slice(0, 80); if (m && n) this.run(() => m.set('name', n)); }
  /** Takes away a layout that no slide has, and says whether it did. */
  removeLayout(l: OwnLayout, design = ''): boolean { const p = this.read(); if (p.slides.some((s) => s.layout === l && (showOf(p, s).design ?? '') === design)) return false; this.run(() => this.slides.delete(masterId(l, design))); return true; }
  /** Gives a layout its usual places back, also on the slides that followed it. */
  resetMaster(k: MasterPage, design = '') {
    const p = designOf(this.read(), design), m = masterOf(p, k); if (!m || isOwn(k)) return; const plain = plainMaster(k, p.size, p.theme, k === 'all' ? undefined : p.masters, design), grounds = backed(p, k), keys = ['x', 'y', 'w', 'h', 'rot', 'size', 'color', 'font', 'bold', 'v', 'fill', 'blend', 'clear', 'line', 'lineW', 'dash', 'pad', 'shadow', 'art'];
    const more = m.items.flatMap((i) => { const to = plain.items.find((x) => x.role && x.role === i.role) as unknown as Record<string, unknown> | undefined; return to ? following(p, k, i, Object.fromEntries(keys.map((x) => [x, to[x]]))) : []; });
    this.run(() => { for (const x of more) this.change(x.slide, { [x.id]: x.part }); this.put(grounds.filter((id) => id !== m.id), { bg: plain.bg, blend: plain.blend }); this.slides.delete(m.id); });
  }

  // ---- Comments ----------------------------------------------------------------------------------------------------------

  /** Adds a comment to a slide or to a thing on it, or an answer to a comment. */
  say(slide: string, said: Omit<Said, 'id' | 'at'>): string | null { const m = this.s(slide), [x] = cleanTalk([{ ...said, to: undefined, id: newId(), at: Math.max(Date.now(), (this.slide(slide)?.talk?.at(-1)?.at ?? 0) + 1) }]) ?? []; if (!m || !x) return null; const { id, ...rest } = x; this.run(() => m.set(`c:${id}`, said.to ? { ...rest, to: said.to } : rest)); return id; }
  finishTalk(slide: string, id: string, done: boolean) { const m = this.s(slide), x = m?.get(`c:${id}`); if (m && x) { const { done: _was, ...rest } = x; this.run(() => m.set(`c:${id}`, done ? { ...rest, done: 1 } : rest)); } }
  removeTalk(slide: string, ids: string[]) { const m = this.s(slide); if (m) this.run(() => { for (const id of ids) m.delete(`c:${id}`); }); }

  setText(slide: string, id: string, change: (p: Para[]) => Para[]) {
    const f = this.words(slide, id), i = this.slide(slide)?.items.find((x) => x.id === id), page = pageOf(slide); if (!f || i?.kind !== 'shape') return; const text = change(i.text);
    this.run(() => {
      writeText(f, text); if (!page || !i.role) return;
      // The paragraphs of slides follow those of their layout, as long as they were the same.
      const was = i.text[0] as Record<string, unknown> | undefined, now = text[0] as Record<string, unknown> | undefined;
      for (const k of ['align', 'list', 'line', 'before', 'after']) if (was?.[k] !== now?.[k]) for (const s of this.read().slides) if (s.layout === page) for (const x of s.items) if (x.role === i.role) for (const e of this.words(s.id, x.id)?.toArray() ?? []) if (e instanceof Y.XmlElement && e.getAttribute(k) === was?.[k]) { if (now?.[k] === undefined) e.removeAttribute(k); else (e as Y.XmlElement<any>).setAttribute(k, now[k]); }
    });
  }
  arrange(slide: string, ids: string[], where: 'front' | 'back' | 'forward' | 'backward' | /** All of them right under the highest one. */ 'together') {
    const items = this.items(slide), all = this.slide(slide)?.items.map((i) => i.id); if (!items || !all) return;
    const chosen = all.filter((i) => ids.includes(i)), rest = all.filter((i) => !ids.includes(i)); if (!chosen.length) return;
    const edge = where === 'forward' || where === 'together' ? all.indexOf(chosen.at(-1)!) : all.indexOf(chosen[0]!), under = rest.filter((i) => all.indexOf(i) < edge).length;
    const n = where === 'front' ? rest.length : where === 'back' ? 0 : where === 'forward' ? Math.min(rest.length, under + 1) : where === 'together' ? under : Math.max(0, under - 1);
    this.run(() => { const [a, b] = this.spot(items, n ? rest[n - 1]! : null, new Set(chosen)), ks = keys(chosen.length, a, b); chosen.forEach((id, k) => (items.get(id) as Map).set('k', ks[k])); });
  }

  /** Things that belong together from now on, one right above the other. */
  group(slide: string, ids: string[]): string | null { const l = this.slide(slide)?.items.filter((i) => ids.includes(i.id) && !i.fixed) ?? []; if (l.length < 2) return null; const group = newId(); this.run(() => { this.setItems(slide, Object.fromEntries(l.map((i) => [i.id, { group }]))); this.arrange(slide, l.map((i) => i.id), 'together'); }); return group; }

  // ---- Tables ------------------------------------------------------------------------------------------------------------

  /** `runs` are the words that look different, when the person saw to them. Without them they move with their words. */
  setCell(slide: string, id: string, r: number, c: number, text: string, own?: { runs: Runs | undefined; paras?: CellStyle['paras'] }) {
    const m = this.item(slide, id), row = m && inOrder(m.get('rows'))[r]?.[0], col = m && inOrder(m.get('cols'))[c]?.[0]; if (!m || !row || !col) return;
    const cells = m.get('cells') as Map, key = `${row}:${col}`; const was: string = cells.get(key) ?? '', { runs, paras, ...rest }: CellStyle = m.get(`s:${key}`) ?? {}, next = own ? own.runs : movedRuns({ runs } as Style, was, text), lines = own ? own.paras : movedParas(paras, was, text), looks = JSON.stringify([next, lines]) !== JSON.stringify([runs, paras]);
    if (was !== text || looks) this.run(() => { if (text) cells.set(key, text); else cells.delete(key); if (looks) { const x = cleanCell({ ...rest, runs: next, paras: lines }); if (Object.keys(x).length) m.set(`s:${key}`, x); else m.delete(`s:${key}`); } });
  }
  /** Joined cells that are touched come in whole. */
  whole(i: TableItem, [r1, c1, r2, c2]: Join): Join {
    for (let more = true; more;) { more = false; for (const j of i.joins ?? []) if (r1 <= j[2] && r2 >= j[0] && c1 <= j[3] && c2 >= j[1] && (j[0] < r1 || j[1] < c1 || j[2] > r2 || j[3] > c2)) { r1 = Math.min(r1, j[0]); c1 = Math.min(c1, j[1]); r2 = Math.max(r2, j[2]); c2 = Math.max(c2, j[3]); more = true; } }
    return [r1, c1, r2, c2];
  }
  /** Gives the cells of an area a look of their own. A key without a value goes back to the theme. */
  styleCells(slide: string, id: string, [r1, c1, r2, c2]: Join, part: { [K in keyof CellStyle]?: CellStyle[K] | undefined }) {
    const m = this.item(slide, id); if (!m) return; const rid = inOrder(m.get('rows')).map(([x]) => x).slice(r1, r2 + 1), cid = inOrder(m.get('cols')).map(([x]) => x).slice(c1, c2 + 1);
    this.run(() => { for (const r of rid) for (const c of cid) { const k = `s:${r}:${c}`, was: CellStyle = m.get(k) ?? {}, next = cleanCell({ ...was, runs: without(was.runs, Object.keys(part)), ...('align' in part ? { paras: was.paras?.map(([n, { align: _, ...x }]) => [n, x]) } : {}), ...part }); if (Object.keys(next).length) m.set(k, next); else m.delete(k); } });
  }
  /** Makes the paragraphs of an area of cells a list, or moves them in and out. */
  paraCells(slide: string, id: string, [r1, c1, r2, c2]: Join, change: (p: CellPara) => CellPara) {
    const m = this.item(slide, id); if (!m) return; const rid = inOrder(m.get('rows')).map(([x]) => x).slice(r1, r2 + 1), cid = inOrder(m.get('cols')).map(([x]) => x).slice(c1, c2 + 1), cells = m.get('cells') as Map;
    this.run(() => { for (const r of rid) for (const c of cid) { const k = `${r}:${c}`, text: string = cells.get(k) ?? ''; if (!text) continue; const was: CellStyle = m.get(`s:${k}`) ?? {}, now = new Map(was.paras), next = cleanCell({ ...was, paras: text.split('\n').map((x, n) => [n, x ? change(now.get(n) ?? {}) : now.get(n) ?? {}]) }); if (Object.keys(next).length) m.set(`s:${k}`, next); else m.delete(`s:${k}`); } });
  }
  /** Lines of an area of cells. Without a line they are those of the ready-made look again. The cells around are changed too, because they share their lines. */
  edgeCells(slide: string, id: string, [r1, c1, r2, c2]: Join, where: Edges, line: Line | 'none' | undefined) {
    const m = this.item(slide, id); if (!m) return; const rid = inOrder(m.get('rows')).map(([x]) => x), cid = inOrder(m.get('cols')).map(([x]) => x), parts = new Map<string, CellStyle>();
    const out = where === 'all' || where === 'outer', inside = where === 'all' || where === 'inner', set = (r: number, c: number, side: 'et' | 'er' | 'eb' | 'el') => { if (rid[r] && cid[c]) { const k = `s:${rid[r]}:${cid[c]}`; parts.set(k, { ...parts.get(k), [side]: line }); } };
    for (let c = c1; c <= c2; c++) for (let r = r1; r <= r2 + 1; r++) if (r === r1 ? out || where === 'top' : r > r2 ? out || where === 'bottom' : inside) { set(r, c, 'et'); set(r - 1, c, 'eb'); }
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2 + 1; c++) if (c === c1 ? out || where === 'left' : c > c2 ? out || where === 'right' : inside) { set(r, c, 'el'); set(r, c - 1, 'er'); }
    this.run(() => { for (const [k, part] of parts) { const next = cleanCell({ ...m.get(k), ...part }); if (Object.keys(next).length) m.set(k, next); else m.delete(k); } });
  }
  /** What a cell becomes when it is joined with the next one, or nothing when the table ends there. */
  reach(i: TableItem, r: number, c: number, way: 'right' | 'down'): Join | null {
    const [r1, c1, r0, c0] = joinAt(i, r, c) ?? [r, c, r, c]; let r2 = r0, c2 = c0; if (way === 'right') c2++; else r2++;
    if (r2 >= i.rows.length || c2 >= i.cols.length) return null;
    return this.whole(i, [r1, c1, r2, c2]);
  }
  join(slide: string, id: string, r: number, c: number, way: 'right' | 'down'): boolean {
    const m = this.item(slide, id), i = this.slide(slide)?.items.find((x) => x.id === id), q = i?.kind === 'table' ? this.reach(i, r, c, way) : null; if (!m || i?.kind !== 'table' || !q) return false;
    const rid = inOrder(m.get('rows')).map(([x]) => x), cid = inOrder(m.get('cols')).map(([x]) => x), cells = m.get('cells') as Map, said: { text: string; runs: Runs | undefined; paras: CellStyle['paras'] }[] = [], first = `${rid[q[0]]}:${cid[q[1]]}`;
    this.run(() => {
      for (const j of i.joins ?? []) if (j[0] >= q[0] && j[2] <= q[2] && j[1] >= q[1] && j[3] <= q[3]) m.delete(`j:${rid[j[0]]}:${cid[j[1]]}`);
      for (let y = q[0]; y <= q[2]; y++) for (let x = q[1]; x <= q[3]; x++) { const k = `${rid[y]}:${cid[x]}`, v = cells.get(k); if (v) { const own = m.get(`s:${k}`) as CellStyle | undefined; said.push({ text: v, runs: own?.runs, paras: own?.paras }); if (k !== first) cells.delete(k); } }
      if (said.length) { cells.set(first, said.map((x) => x.text).join('\n')); const x = cleanCell({ ...m.get(`s:${first}`), runs: chained(said, '\n'), paras: said.flatMap((x, n) => { const from = said.slice(0, n).reduce((k, y) => k + y.text.split('\n').length, 0); return (x.paras ?? []).map(([k, p]) => [k + from, p]); }) }); if (Object.keys(x).length) m.set(`s:${first}`, x); else m.delete(`s:${first}`); } m.set(`j:${first}`, `${rid[q[2]]}:${cid[q[3]]}`);
    }); return true;
  }
  split(slide: string, id: string, r: number, c: number) { const m = this.item(slide, id), i = this.slide(slide)?.items.find((x) => x.id === id), j = i?.kind === 'table' && joinAt(i, r, c); if (m && j) this.run(() => m.delete(`j:${inOrder(m.get('rows'))[j[0]]![0]}:${inOrder(m.get('cols'))[j[1]]![0]}`)); }
  /** Adds a row or column after number `at`, or before the first with -1. */
  addLine(slide: string, id: string, axis: 'rows' | 'cols', at: number) {
    const m = this.item(slide, id), i = this.slide(slide)?.items.find((x) => x.id === id); if (!m || i?.kind !== 'table') return;
    const lines = m.get(axis) as Map, list = inOrder(lines); if (list.length >= (axis === 'rows' ? MAX_ROWS : MAX_COLS)) return;
    this.run(() => {
      const [a, b] = this.spot(lines, at < 0 ? null : list[at]?.[0] ?? null), k = between(a, b), id = newId(), like = list[Math.max(0, at)]?.[0];
      // A new line looks like the one it was made from, but a heading is not repeated.
      if (!(axis === 'rows' && i.head && at <= 0)) for (const [key, v] of [...m.entries()]) { const p = key.split(':'); if (p[0] === 's' && p[axis === 'rows' ? 1 : 2] === like) m.set(axis === 'rows' ? `s:${id}:${p[2]}` : `s:${p[1]}:${id}`, v); }
      if (axis === 'rows') { const h = i.rows[Math.max(0, at)]?.h ?? 40; lines.set(id, { k, h }); m.set('h', i.h + h); }
      // The table keeps its width, and the columns share it.
      else { const w = i.w / (list.length + 1), f = (i.w - w) / i.w; for (const [c, v] of list) lines.set(c, { ...v, w: v.w * f }); lines.set(id, { k, w }); }
    });
  }
  removeLine(slide: string, id: string, axis: 'rows' | 'cols', at: number) {
    const m = this.item(slide, id), i = this.slide(slide)?.items.find((x) => x.id === id); if (!m || i?.kind !== 'table') return;
    const lines = m.get(axis) as Map, list = inOrder(lines), gone = list[at]?.[0]; if (!gone || list.length < 2) return;
    this.run(() => {
      // A joined cell gets smaller by the line that goes. Its words move to its new first cell.
      const cells = m.get('cells') as Map, rid = inOrder(m.get('rows')).map(([r]) => r), cid = inOrder(m.get('cols')).map(([c]) => c);
      for (const [r1, c1, r2, c2] of i.joins ?? []) {
        const [a, b] = axis === 'rows' ? [r1, r2] : [c1, c2]; if (at !== a && at !== b) continue; m.delete(`j:${rid[r1]}:${cid[c1]}`); if (a === b) continue;
        const to = axis === 'rows' ? [at === a ? r1 + 1 : r1, c1, at === b ? r2 - 1 : r2, c2] as const : [r1, at === a ? c1 + 1 : c1, r2, at === b ? c2 - 1 : c2] as const, first = `${rid[to[0]]}:${cid[to[1]]}`, last = `${rid[to[2]]}:${cid[to[3]]}`;
        if (at === a) { const said = cells.get(`${rid[r1]}:${cid[c1]}`); if (said) cells.set(first, said); const look = m.get(`s:${rid[r1]}:${cid[c1]}`); if (look) m.set(`s:${first}`, look); else m.delete(`s:${first}`); } if (first !== last) m.set(`j:${first}`, last);
      }
      lines.delete(gone); for (const k of [...cells.keys()]) if (k.split(':')[axis === 'rows' ? 0 : 1] === gone) cells.delete(k); for (const k of [...m.keys()]) { const p = k.split(':'); if (p[0] === 's' && p[axis === 'rows' ? 1 : 2] === gone) m.delete(k); }
      if (axis === 'rows') m.set('h', i.h - i.rows[at]!.h); else { const f = i.w / (i.w - i.cols[at]!); for (const [c, v] of list) if (c !== gone) lines.set(c, { ...v, w: v.w * f }); }
    });
  }
  /** Gives a table a new size, or one of its columns a new width. */
  setTable(slide: string, id: string, part: Partial<Pick<TableItem, 'x' | 'y' | 'w' | 'h'>> & { cols?: number[]; rows?: number[] }) {
    const m = this.item(slide, id); if (!m) return;
    this.run(() => {
      const { cols, rows, ...box } = part; for (const [k, v] of Object.entries(box)) m.set(k, v);
      if (cols) inOrder(m.get('cols')).forEach(([c, v], n) => cols[n] !== undefined && (m.get('cols') as Map).set(c, { ...v, w: cols[n] }));
      if (rows) inOrder(m.get('rows')).forEach(([r, v], n) => rows[n] !== undefined && (m.get('rows') as Map).set(r, { ...v, h: rows[n] }));
    });
  }
}
/** Reads a shared document once, without listening to it. */
export function readDeck(doc: Y.Doc): Presentation { const d = new Deck(doc); try { return structuredClone(d.read()); } finally { d.destroy(); } }
