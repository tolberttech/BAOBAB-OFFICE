/**
 * Master pages: what stands on every slide, such as a logo or a number, and how the places of each layout lie and look.
 * They are kept as slides with fixed ids, so everything that works on a slide works on them too.
 */
import { backOf, LAYOUTS, layoutBack, layoutItems, type Item, type Presentation, type ShapeItem, type Slide, type Theme } from './model.ts';

export const MASTER_PAGES = ['all', ...LAYOUTS] as const;
export type MasterPage = (typeof MASTER_PAGES)[number];
export const masterId = (k: MasterPage) => `master-${k}`;
/** Which master page an id belongs to, or nothing for an ordinary slide. */
export const pageOf = (id: string): MasterPage | undefined => (id.startsWith('master-') ? MASTER_PAGES.find((k) => masterId(k) === id) : undefined);
export const masterOf = (p: Pick<Presentation, 'masters'>, k: MasterPage): Slide | undefined => p.masters?.find((s) => s.id === masterId(k));
/** A master page as it is before anyone changed it. */
export function plainMaster(k: MasterPage, size: Presentation['size'], t: Theme, masters?: Slide[]): Slide {
  const all = masters?.find((s) => s.id === masterId('all')), bg = k === 'all' ? undefined : layoutBack(k, t, all && [all]), blend = all?.bg && bg === all.bg ? all.blend : undefined;
  return { id: masterId(k), layout: k === 'all' ? 'blank' : k, notes: '', items: k === 'all' ? [] : layoutItems(k, size).map((i, n) => ({ ...i, id: `${k}${n}` }) as Item), ...(bg ? { bg } : {}), ...(blend ? { blend } : {}) };
}

type Show = Pick<Presentation, 'size' | 'theme'> & Partial<Pick<Presentation, 'slides' | 'masters'>>;
const numbers = new WeakMap<object, Map<string, number>>();
/** The number of a slide in its presentation, from 1. */
function numberOf(show: Show, id: string): number | undefined { if (!show.slides) return undefined; let m = numbers.get(show.slides); if (!m) numbers.set(show.slides, m = new Map(show.slides.map((s, n) => [s.id, n + 1]))); return m.get(id); }
const written = new WeakMap<Item, Map<string, Item>>();
/** A thing that writes its own words: the number of the slide, or the day. The others are given back as they are. */
export function spoken(i: Item, show: Show, slide: Pick<Slide, 'id'>, day: string): Item {
  if (i.kind !== 'shape' || (i.auto !== 'number' && i.auto !== 'date')) return i;
  const words = i.auto === 'date' ? day : String(numberOf(show, slide.id) ?? '#'); let m = written.get(i); if (!m) written.set(i, m = new Map());
  let x = m.get(words); if (!x) { const { runs, ...para } = i.text[0] ?? { runs: [] }, { text: _, ...look } = runs[0] ?? { text: '' }; m.set(words, x = { ...i, text: [{ ...para, runs: [{ ...look, text: words }] }] }); } return x;
}
/** What the master pages put behind the things of a slide. */
export function behind(show: Show, slide: Slide): Item[] {
  if (slide.plain || !show.masters?.length) return []; const page = pageOf(slide.id); if (page === 'all') return [];
  const own = page ? undefined : masterOf(show, slide.layout), all = (page ? slide : own)?.plain ? undefined : masterOf(show, 'all');
  return [...(all?.items ?? []), ...(own?.items ?? [])].filter((i) => !i.role);
}

/** The parts of a place that slides take over from their layout. */
export const FOLLOWS = ['x', 'y', 'w', 'h', 'rot', 'size', 'color', 'font', 'bold', 'v', 'fill', 'blend', 'clear', 'line', 'lineW', 'dash', 'shape', 'pad', 'shadow'] as const;
const same = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.6 : a === b || JSON.stringify(a) === JSON.stringify(b));
/** What changes on the slides when a place on a master page does. Slides that were changed by hand keep their own way. */
export function following(p: Presentation, page: MasterPage, was: Item, part: Record<string, unknown>): { slide: string; id: string; part: Record<string, unknown> }[] {
  if (!was.role || page === 'all') return []; const old = was as unknown as Record<string, unknown>;
  return p.slides.filter((s) => s.layout === page).flatMap((s) => s.items.filter((i) => i.role === was.role && i.kind === was.kind).flatMap((i) => {
    const now = i as unknown as Record<string, unknown>, take = Object.fromEntries(FOLLOWS.filter((k) => k in part && same(now[k], old[k])).map((k) => [k, part[k]]));
    return Object.keys(take).length ? [{ slide: s.id, id: i.id, part: take }] : [];
  }));
}
/** The slides whose background is the one of a master page, so that they take the new one. */
export function backed(p: Presentation, page: MasterPage): string[] {
  const m = masterOf(p, page); if (!m) return []; const is = (s: Slide) => backOf(s, p.theme) === backOf(m, p.theme) && same(s.blend, m.blend);
  return [...p.slides, ...(page === 'all' ? p.masters ?? [] : [])].filter((s) => s.id !== m.id && (page === 'all' || s.layout === page) && is(s)).map((s) => s.id);
}
export type Foot = NonNullable<ShapeItem['auto']>;
/** A number, the day or a line of words at the bottom of every slide. */
export function footItem(kind: Foot, { w, h }: Presentation['size'], words = ''): Omit<ShapeItem, 'id'> {
  const wide = Math.round(w * (kind === 'footer' ? 0.44 : 0.2)), x = kind === 'number' ? w - wide - 60 : kind === 'date' ? 60 : Math.round((w - wide) / 2);
  return { kind: 'shape', shape: 'rect', auto: kind, x, y: h - 60, w: wide, h: 32, v: 'middle', size: 12, text: [{ runs: words ? [{ text: words }] : [], ...(kind === 'number' ? { align: 'right' as const } : kind === 'footer' ? { align: 'center' as const } : {}) }] };
}
export const footOf = (p: Pick<Presentation, 'masters'>, kind: Foot) => masterOf(p, 'all')?.items.find((i): i is ShapeItem => i.kind === 'shape' && i.auto === kind);
/** Leaves out master pages that say nothing new. */
export const changedMasters = (p: Presentation): Slide[] => (p.masters ?? []).filter((m) => { const bare = (s: Slide) => JSON.stringify([s.bg ?? '', s.blend ?? '', s.plain ?? '', s.items.map((i) => { const { id: _, ...x } = i as Item & Record<string, unknown>; return Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)); })]); return bare(m) !== bare(plainMaster(pageOf(m.id)!, p.size, p.theme, p.masters)); });
