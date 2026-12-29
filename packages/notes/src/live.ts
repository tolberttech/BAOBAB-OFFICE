/** The live, shared notebook. Sections and pages are kept by id with a sorting key; the text of a page is a fragment of its own inside its entry, which the editor writes. */
import * as Y from 'yjs';
import type { Node } from '@baobab/docs';
import { between, entries, map, order, spot, type Entry, type Map } from '@baobab/plans/keys';
import { bodyOf, fillBody, newBody } from './body.ts';
import { blank, cleanShape, COLORS, family, MAX_PAGES, MAX_SECTIONS, newId, type Color, type Notebook, type Page, type PageInfo, type Shape } from './model.ts';

export const HERE = Symbol('changed here');
const PLAIN = ['section', 'title', 'level', 'star', 'paper', 'made', 'by'] as const;
const parts = (p: PageInfo): Record<string, unknown> => Object.fromEntries(PLAIN.map((k) => [k, p[k]])), plain = ([id, m]: Entry): Record<string, unknown> => ({ id, ...Object.fromEntries(PLAIN.map((k) => [k, m.get(k)])) });
const maps = (doc: Y.Doc) => ({ sections: doc.getMap('sections') as Map, pages: doc.getMap('pages') as Map, book: doc.getMap('book') as Y.Map<unknown> });

/** Everything but the text of the pages. */
export function readShape(doc: Y.Doc): Shape { const { sections, pages, book } = maps(doc); return cleanShape({ meta: { title: doc.getMap('meta').get('title') }, color: book.get('color'), sections: order(entries(sections)).map(([id, m]) => ({ id, name: m.get('name'), color: m.get('color') })), pages: order(entries(pages)).map(plain) }); }
const textOf = (m: unknown): Y.XmlFragment | null => { const b = m instanceof Y.Map ? m.get('body') : null; return b instanceof Y.XmlFragment ? b : null; };
export function readNotebook(doc: Y.Doc): Notebook { const { pages } = maps(doc), shape = readShape(doc); return { ...shape, pages: shape.pages.map((p) => { const b = textOf(pages.get(p.id)), d = b && bodyOf(b); return { ...p, doc: d?.content?.length ? d : blank() }; }) }; }

/** Makes the shared notebook say what `n` says: for a new one, and to go back to a version. A page that is there already keeps its place in memory, so that whoever reads it stays on it. */
export function fillNotebook(doc: Y.Doc, n: Notebook, origin: unknown = HERE) {
  doc.transact(() => {
    const { sections, pages, book } = maps(doc); doc.getMap('meta').set('title', n.meta.title); book.set('color', n.color); for (const k of [...sections.keys()]) sections.delete(k); const wanted = new Set(n.pages.map((p) => p.id)); for (const k of [...pages.keys()]) if (!wanted.has(k)) pages.delete(k);
    const keys: string[] = []; for (let i = 0; i < Math.max(n.sections.length, n.pages.length); i++) keys.push(between(keys.at(-1) ?? null, null)); n.sections.forEach((s, i) => sections.set(s.id, map({ name: s.name, color: s.color }, keys[i]!)));
    n.pages.forEach((p, i) => { const m = pages.get(p.id), b = textOf(m); if (m instanceof Y.Map && b) { for (const [k, v] of Object.entries(parts(p))) m.set(k, v); m.set('k', keys[i]!); if (JSON.stringify(bodyOf(b)) !== JSON.stringify(p.doc)) fillBody(b, p.doc, true); } else { const made = map(parts(p), keys[i]!); made.set('body', newBody(p.doc, true)); pages.set(p.id, made); } });
  }, origin);
}

export class LiveNotebook {
  readonly doc: Y.Doc; readonly undo: Y.UndoManager; private now: Shape | null = null; private listeners = new Set<() => void>(); private sections: Map; private pages: Map; private book: Y.Map<unknown>;
  constructor(doc: Y.Doc) { this.doc = doc; const m = maps(doc); this.sections = m.sections; this.pages = m.pages; this.book = m.book; this.undo = new Y.UndoManager([m.sections, m.pages, m.book], { trackedOrigins: new Set([HERE]), captureTimeout: 700 }); m.sections.observeDeep(this.changed); m.pages.observeDeep(this.turned); m.book.observe(this.changed); doc.getMap('meta').observe(this.changed); }
  private changed = () => { this.now = null; for (const f of this.listeners) f(); };
  /** Typing in a page is no change of the notebook's shape. */
  private turned = (all: Y.YEvent<any>[]) => { if (all.some((e) => e.path.length < 2)) this.changed(); };
  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  read = (): Shape => (this.now ??= readShape(this.doc));
  /** Everything, with the text of all pages. */
  whole = (): Notebook => readNotebook(this.doc);
  destroy() { this.undo.destroy(); this.sections.unobserveDeep(this.changed); this.pages.unobserveDeep(this.turned); this.book.unobserve(this.changed); this.doc.getMap('meta').unobserve(this.changed); }
  /** The shared text of a page, for the editor. */
  body(id: string): Y.XmlFragment | null { return textOf(this.pages.get(id)); }
  private run(f: () => void, typing = false) { if (!typing) this.undo.stopCapturing(); this.doc.transact(f, HERE); if (!typing) this.undo.stopCapturing(); }
  private at(id: string): Map | null { const m = this.pages.get(id); return m instanceof Y.Map ? m : null; }
  private all = () => order(entries(this.pages));

  paint(color: Color) { this.run(() => this.book.set('color', color)); }
  addSection(name: string): string { const all = order(entries(this.sections)); if (all.length >= MAX_SECTIONS) throw new Error(`A notebook can have ${MAX_SECTIONS} sections.`); const id = newId(), used = this.read().sections.map((s) => s.color), color = COLORS.find((c) => !used.includes(c)) ?? COLORS[all.length % COLORS.length]!; this.run(() => { this.keepFirst(); this.sections.set(id, map({ name: name.slice(0, 100), color }, spot(order(entries(this.sections)), Infinity))); }); return id; }
  /** An empty notebook shows a section that is not written down yet. */
  private keepFirst() { if (!entries(this.sections).length) { const s = this.read().sections[0]!; this.sections.set(s.id, map({ name: s.name, color: s.color }, spot([], -1))); } }
  setSection(id: string, part: Partial<{ name: string; color: Color }>) { this.run(() => { this.keepFirst(); const m = this.sections.get(id); if (m instanceof Y.Map) for (const [k, v] of Object.entries(part)) m.set(k, typeof v === 'string' ? v.slice(0, 100) : v); }); }
  moveSection(id: string, to: number) { const m = this.sections.get(id); if (m instanceof Y.Map) this.run(() => m.set('k', spot(order(entries(this.sections).filter(([x]) => x !== id)), to - 1))); }
  /** The section with all its pages. The last section stays. */
  removeSection(id: string) { const { sections, pages } = this.read(); if (sections.length < 2) return; this.run(() => { for (const p of pages) if (p.section === id) this.pages.delete(p.id); this.sections.delete(id); }); }

  /** A new page behind another one and the pages below it, or at the end of its section. */
  addPage(p: Partial<Omit<Page, 'id'>> & { section: string; doc?: Node }, after: string | null = null): string {
    if (this.pages.size >= MAX_PAGES) throw new Error(`A notebook can have ${MAX_PAGES} pages.`); const id = newId(), m = map(parts({ title: '', level: 0, star: false, paper: 'plain', made: new Date().toISOString(), by: '', ...p, id }), '');
    this.run(() => { this.keepFirst(); m.set('k', this.key(p.section, after ? family(this.read().pages, after).at(-1)?.id ?? null : null)); m.set('body', newBody(p.doc ?? blank())); this.pages.set(id, m); }); return id;
  }
  /** The key behind a page, or at the end of a section. */
  private key(section: string, after: string | null, not: Set<string> = new Set()): string { const all = this.all().filter(([x]) => !not.has(x)), end = after ?? this.read().pages.filter((q) => q.section === section && !not.has(q.id)).at(-1)?.id; return spot(all, end ? all.findIndex(([x]) => x === end) : all.length - 1); }
  change(id: string, part: Partial<Pick<PageInfo, 'title' | 'star' | 'paper'>>, typing = false) { const m = this.at(id); if (m) this.run(() => { for (const [k, v] of Object.entries(part)) if (m.get(k) !== v) m.set(k, v); }, typing); }
  /** With the pages below it, to a section: before another page, or at the end. */
  movePage(id: string, section: string, before: string | null) {
    const group = family(this.read().pages, id), ids = new Set(group.map((p) => p.id)); if (!group.length || (before && ids.has(before))) return; const rest = this.all().filter(([x]) => !ids.has(x)), base = group[0]!.level, level = before ? this.read().pages.find((p) => p.id === before)?.level ?? 0 : 0;
    this.run(() => { let at = before ? rest.findIndex(([x]) => x === before) - 1 : (() => { const last = this.read().pages.filter((p) => p.section === section && !ids.has(p.id)).at(-1)?.id; return last ? rest.findIndex(([x]) => x === last) : rest.length - 1; })(); for (const p of group) { const m = this.at(p.id)!; m.set('k', spot(rest, at)); m.set('section', section); m.set('level', Math.min(2, p.level - base + level)); rest.splice(++at, 0, [p.id, m]); } });
  }
  /** One place up or down among the pages it stands next to. */
  shift(id: string, by: 1 | -1) { const pages = this.read().pages, group = family(pages, id), me = group[0]; if (!me) return; const mine = pages.filter((p) => p.section === me.section && !group.includes(p)), next = pages.filter((p) => p.section === me.section), i = next.indexOf(me); if (by < 0) { let j = i - 1; while (j > 0 && next[j]!.level > me.level) j--; if (j >= 0) this.movePage(id, me.section, next[j]!.id); } else { const f = next[i + group.length]; if (!f) return; const past = family(mine, f.id).at(-1)!, to = mine[mine.indexOf(past) + 1]; this.movePage(id, me.section, to?.id ?? null); this.level(id, me.level); } }
  /** Below the page before it, or out again, with its own pages. */
  indent(id: string, by: 1 | -1) { const me = this.read().pages.find((p) => p.id === id); if (me) this.level(id, me.level + by); }
  private level(id: string, to: number) { const pages = this.read().pages, group = family(pages, id), me = group[0]; if (!me) return; const mine = pages.filter((p) => p.section === me.section), over = mine[mine.indexOf(me) - 1], level = Math.max(0, Math.min(2, to, over ? over.level + 1 : 0)); if (level === me.level) return; this.run(() => { for (const p of group) this.at(p.id)?.set('level', Math.max(0, Math.min(2, p.level + level - me.level))); }); }
  removePage(id: string) { const group = family(this.read().pages, id); this.run(() => { for (const p of group) this.pages.delete(p.id); }); }
  copyPage(id: string, title: string): string | null { const p = this.read().pages.find((x) => x.id === id), b = this.body(id); return p && b ? this.addPage({ ...p, title: title.slice(0, 200), star: false, made: new Date().toISOString(), doc: bodyOf(b) }, id) : null; }
  /** What was drawn by hand, by the picture it became, so that it can be drawn on later. */
  drawing(asset: string): string | null { const s = this.doc.getMap('drawings').get(asset); return typeof s === 'string' ? s : null; }
  keepDrawing(asset: string, strokes: string, instead?: string) { this.doc.transact(() => { const d = this.doc.getMap('drawings'); if (strokes.length < 400_000) d.set(asset, strokes); if (instead && instead !== asset && !this.whole().pages.some((p) => JSON.stringify(p.doc).includes(instead))) d.delete(instead); }); }
}
