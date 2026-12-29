/** A notebook: sections with pages, and pages below pages. The text of a page is a document as in Writer. Everything that comes from outside passes `cleanNotebook`. */
import type { Node } from '@baobab/docs';
import { COLORS, newId, type Color } from '@baobab/plans';
export { COLORS, newId, type Color };

/** What a paragraph can be marked as. `todo` and `done` are the two sides of one box to tick. */
export const TAGS = ['todo', 'done', 'important', 'question', 'idea', 'remember', 'contact'] as const;
export type Tag = (typeof TAGS)[number];
export const PAPERS = ['plain', 'lines', 'grid', 'dots'] as const;
export type Paper = (typeof PAPERS)[number];
export interface Section { id: string; name: string; color: Color }
export interface PageInfo { id: string; section: string; title: string; /** 0, or how far it stands below the page before it. */ level: 0 | 1 | 2; star: boolean; paper: Paper; /** When it was begun, and by whom. */ made: string; by: string }
export interface Page extends PageInfo { doc: Node }
export interface Shape { meta: { title: string }; color: Color; sections: Section[]; pages: PageInfo[] }
export interface Notebook extends Shape { pages: Page[] }

export const MAX_SECTIONS = 100, MAX_PAGES = 2000;
const ID = /^[\w.~-]{1,64}$/, str = (v: unknown, most: number) => (typeof v === 'string' ? v.replaceAll('\0', '').slice(0, most) : ''), obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}), arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []), one = <T extends string>(all: readonly T[], v: unknown, usual: T): T => all.find((x) => x === v) ?? usual;
export const isTag = (v: unknown): v is Tag => TAGS.some((x) => x === v);
export const blank = (): Node => ({ type: 'doc', content: [{ type: 'paragraph' }] });

export function cleanShape(v: unknown): Shape {
  const o = obj(v), seen = new Set<string>(), fresh = (id: unknown): id is string => { if (typeof id !== 'string' || !ID.test(id) || seen.has(id)) return false; seen.add(id); return true; };
  const sections = arr(o.sections).map(obj).filter((s) => fresh(s.id)).slice(0, MAX_SECTIONS).map((s, i): Section => ({ id: s.id as string, name: str(s.name, 100), color: one(COLORS, s.color, COLORS[i % COLORS.length]!) })); if (!sections.length) sections.push({ id: 'first', name: '', color: 'green' });
  // A page whose section somebody deleted at the same moment is not lost: it stands in the first one.
  const known = new Set(sections.map((s) => s.id)), last = new Map<string, number>(); seen.clear();
  const pages = arr(o.pages).map(obj).filter((p) => fresh(p.id)).slice(0, MAX_PAGES).map((p): PageInfo => { const section = known.has(p.section as string) ? (p.section as string) : sections[0]!.id, level = Math.max(0, Math.min(2, Math.round(Number(p.level) || 0), (last.get(section) ?? -1) + 1)) as 0 | 1 | 2; last.set(section, level); return { id: p.id as string, section, title: str(p.title, 200), level, star: p.star === true, paper: one(PAPERS, p.paper, 'plain'), made: Number.isNaN(Date.parse(str(p.made, 40))) ? '' : str(p.made, 40), by: str(p.by, 100) }; });
  return { meta: { title: str(obj(o.meta).title, 200).trim() || 'Untitled notebook' }, color: one(COLORS, o.color, 'purple'), sections, pages };
}
const cleanDoc = (v: unknown): Node => { const o = obj(v), content = arr(o.content).filter((n) => typeof obj(n).type === 'string') as Node[]; return content.length ? { type: 'doc', content } : blank(); };
export function cleanNotebook(v: unknown): Notebook { const shape = cleanShape(v), docs = new Map(arr(obj(v).pages).map(obj).map((p) => [p.id, p.doc])); return { ...shape, pages: shape.pages.map((p) => ({ ...p, doc: cleanDoc(docs.get(p.id)) })) }; }
/** A page and the pages below it, in their order. */
export function family<T extends PageInfo>(pages: T[], id: string): T[] { const me = pages.find((p) => p.id === id); if (!me) return []; const mine = pages.filter((p) => p.section === me.section), i = mine.indexOf(me); let end = i + 1; while (end < mine.length && mine[end]!.level > me.level) end++; return mine.slice(i, end); }
