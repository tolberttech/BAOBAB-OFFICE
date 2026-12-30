/**
 * Master pages: what stands on every slide, such as a logo or a number, and how the places of each layout lie and look.
 * They are kept as slides with fixed ids, so everything that works on a slide works on them too.
 */
import { backOf, isEmptyText, isOwn, newSlide, LAYOUT_NAMES, LAYOUTS, layoutBack, layoutItems, partsOfPage, type Item, type Layout, type OwnLayout, type Presentation, type Role, type ShapeItem, type Slide, type Theme } from './model.ts';

export const MASTER_PAGES = ['all', ...LAYOUTS] as const;
export type MasterPage = (typeof MASTER_PAGES)[number] | OwnLayout;
export const masterId = (k: MasterPage, design = '') => `${design ? `in-${design}-` : ''}master-${k}`;
/** Which master page an id belongs to, or nothing for an ordinary slide. */
export const pageOf = (id: string): MasterPage | undefined => { const k = partsOfPage(id)?.[1]; return MASTER_PAGES.find((x) => x === k) ?? (isOwn(k) ? k : undefined); };
/** The layouts people made, in the order in which they did. */
export const ownLayouts = (p: Pick<Presentation, 'masters'>): OwnLayout[] => (p.masters ?? []).map((m) => pageOf(m.id)).filter(isOwn);
/** All layouts, and with `all` also the page that stands behind every slide. */
export const layoutsOf = (p: Pick<Presentation, 'masters'>): Layout[] => [...LAYOUTS, ...ownLayouts(p)];
/** The name of a layout. Those that come with Baobab are in English here. */
export const layoutName = (p: Pick<Presentation, 'masters'>, l: Layout): string => (isOwn(l) ? masterOf(p, l)?.name ?? 'Layout' : LAYOUT_NAMES[l]);
export const masterOf = (p: Pick<Presentation, 'masters'>, k: MasterPage): Slide | undefined => p.masters?.find((s) => pageOf(s.id) === k);
/** A master page as it is before anyone changed it. */
export function plainMaster(k: MasterPage, size: Presentation['size'], t: Theme, masters?: Slide[], design = ''): Slide {
  const all = masterOf({ masters: masters ?? [] }, 'all'), bg = k === 'all' ? undefined : layoutBack(k, t, all && [all]), blend = all?.bg && bg === all.bg ? all.blend : undefined;
  return { id: masterId(k, design), layout: k === 'all' ? 'blank' : k, notes: '', items: k === 'all' ? [] : layoutItems(k, size).map((i, n) => ({ ...i, id: `${k}${n}` }) as Item), ...(bg ? { bg } : {}), ...(blend ? { blend } : {}) };
}

type Show = Pick<Presentation, 'size' | 'theme'> & Partial<Pick<Presentation, 'slides' | 'masters' | 'designs' | 'design'>>;
const seen = new WeakMap<object, Map<string, object>>(), whole = new WeakMap<object, object>();
/** The presentation through the eyes of one of its designs: its theme and its master pages stand where those of the main one do. Unknown designs mean the main one. */
export function designOf<T extends Show>(show: T, id: string | undefined): T {
  const p = (whole.get(show) as T | undefined) ?? show, d = id ? p.designs?.find((x) => x.id === id) : undefined; if (!d) return p;
  let m = seen.get(p); if (!m) seen.set(p, m = new Map()); let x = m.get(d.id) as T | undefined; if (!x) { m.set(d.id, x = { ...p, theme: d.theme, masters: d.masters, design: d.id }); if (!d.masters) delete x.masters; whole.set(x, p); } return x;
}
/** The presentation as a slide, or a master page, sees it. */
export const showOf = <T extends Show>(show: T, s: Pick<Slide, 'id' | 'design'> | undefined): T => designOf(show, s && (partsOfPage(s.id)?.[0] ?? s.design));
/** The slides that have the design one looks through. */
const alike = (p: Presentation) => (p.designs ? p.slides.filter((s) => showOf(p, s).design === p.design) : p.slides);
/** The master pages of all designs. */
export const allMasters = (p: Pick<Presentation, 'masters' | 'designs'>): Slide[] => [...(p.masters ?? []), ...(p.designs ?? []).flatMap((d) => d.masters ?? [])];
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
/** Which places a layout can have, each once, and where a new one goes. */
export const PLACE_ROLES = ['title', 'subtitle', 'body', 'body2', 'picture'] as const satisfies readonly Role[];
export function placeItem(role: Role, { w, h }: Presentation['size']): Omit<Item, 'id'> {
  const at = (x: number, y: number, wide: number, high: number) => ({ x: Math.round(x * w), y: Math.round(y * h), w: Math.round(wide * w), h: Math.round(high * h) });
  if (role === 'picture') return { kind: 'picture', role, ...at(0.52, 0.22, 0.43, 0.65), asset: '' } as Omit<Item, 'id'>;
  const box = role === 'title' ? at(0.055, 0.06, 0.89, 0.13) : role === 'subtitle' ? at(0.055, 0.19, 0.89, 0.09) : role === 'body' ? at(0.055, 0.22, 0.43, 0.65) : at(0.52, 0.22, 0.43, 0.65);
  return { kind: 'shape', shape: 'rect', role, ...box, v: role === 'title' ? 'middle' : 'top', text: [{ runs: [], ...(role === 'body' || role === 'body2' ? { list: 'bullet' as const } : {}) }] } as Omit<Item, 'id'>;
}
/** A layout made of a slide or of another layout: places lose their words, and everything else stands behind the slides that use it. */
export function layoutFrom(from: Slide, id: OwnLayout, name: string, design = ''): Slide {
  const had = new Set<Role>(), items = from.items.filter((i) => !i.role || (!had.has(i.role) && had.add(i.role))).map((i): Item => {
    const x = { ...i }; if (!i.role) return x;
    if (i.kind === 'picture') return { ...x, asset: '', crop: undefined, media: undefined, alt: undefined } as unknown as Item;
    const { runs: _r, ...para } = (i as ShapeItem).text.find((p) => !isEmptyText([p])) ?? (i as ShapeItem).text[0] ?? { runs: [] }; return { ...x, text: [{ ...para, runs: [] }] } as unknown as Item;
  });
  return { id: masterId(id, design), layout: id, name, notes: '', items, ...(from.bg ? { bg: from.bg } : {}), ...(from.blend ? { blend: from.blend } : {}), ...(from.plain ? { plain: 1 as const } : {}) };
}
/** What the master pages put behind the things of a slide. */
export function behind(any: Show, slide: Slide): Item[] {
  const show = showOf(any, slide);
  if (slide.plain || !show.masters?.length) return []; const page = pageOf(slide.id); if (page === 'all') return [];
  const own = page ? undefined : masterOf(show, slide.layout), all = (page ? slide : own)?.plain ? undefined : masterOf(show, 'all');
  return [...(all?.items ?? []), ...(own?.items ?? [])].filter((i) => !i.role);
}

/** The parts of a place that slides take over from their layout. */
export const FOLLOWS = ['x', 'y', 'w', 'h', 'rot', 'size', 'color', 'font', 'bold', 'v', 'fill', 'blend', 'clear', 'line', 'lineW', 'dash', 'shape', 'pad', 'shadow', 'art'] as const;
const same = (a: unknown, b: unknown) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.6 : a === b || JSON.stringify(a) === JSON.stringify(b));
/** What changes on the slides when a place on a master page does. Slides that were changed by hand keep their own way. */
export function following(p: Presentation, page: MasterPage, was: Item, part: Record<string, unknown>): { slide: string; id: string; part: Record<string, unknown> }[] {
  if (!was.role || page === 'all') return []; const old = was as unknown as Record<string, unknown>;
  return alike(p).filter((s) => s.layout === page).flatMap((s) => s.items.filter((i) => i.role === was.role && i.kind === was.kind).flatMap((i) => {
    const now = i as unknown as Record<string, unknown>, take = Object.fromEntries(FOLLOWS.filter((k) => k in part && same(now[k], old[k])).map((k) => [k, part[k]]));
    return Object.keys(take).length ? [{ slide: s.id, id: i.id, part: take }] : [];
  }));
}
/** The slides whose background is the one of a master page, so that they take the new one. */
export function backed(p: Presentation, page: MasterPage): string[] {
  const m = masterOf(p, page); if (!m) return []; const is = (s: Slide) => backOf(s, p.theme) === backOf(m, p.theme) && same(s.blend, m.blend);
  return [...alike(p), ...(page === 'all' ? p.masters ?? [] : [])].filter((s) => s.id !== m.id && (page === 'all' || s.layout === page) && is(s)).map((s) => s.id);
}
export type Foot = NonNullable<ShapeItem['auto']>;
/** A number, the day or a line of words at the bottom of every slide. */
export function footItem(kind: Foot, { w, h }: Presentation['size'], words = ''): Omit<ShapeItem, 'id'> {
  const wide = Math.round(w * (kind === 'footer' ? 0.44 : 0.2)), x = kind === 'number' ? w - wide - 60 : kind === 'date' ? 60 : Math.round((w - wide) / 2);
  return { kind: 'shape', shape: 'rect', auto: kind, x, y: h - 60, w: wide, h: 32, v: 'middle', size: 12, text: [{ runs: words ? [{ text: words }] : [], ...(kind === 'number' ? { align: 'right' as const } : kind === 'footer' ? { align: 'center' as const } : {}) }] };
}
export const footOf = (p: Pick<Presentation, 'masters'>, kind: Foot) => masterOf(p, 'all')?.items.find((i): i is ShapeItem => i.kind === 'shape' && i.auto === kind);
/** Leaves out master pages that say nothing new. */
export const changedMasters = (p: Presentation): Slide[] => (p.masters ?? []).filter((m) => { const bare = (s: Slide) => JSON.stringify([s.bg ?? '', s.blend ?? '', s.plain ?? '', s.items.map((i) => { const { id: _, ...x } = i as Item & Record<string, unknown>; return Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)); })]); return isOwn(pageOf(m.id)) || bare(m) !== bare(plainMaster(pageOf(m.id)!, p.size, p.theme, p.masters)); });
/** What a slide has to change to take another design: its places move to those there and its background follows, unless somebody changed them by hand. */
export function moved(p: Presentation, s: Slide, to: string): { layout: Layout; ground?: Pick<Slide, 'bg' | 'blend'>; items: Record<string, Record<string, unknown>> } {
  const old = showOf(p, s), next = designOf(p, to), has = (r: Role) => s.items.some((i) => i.role === r); let layout = s.layout;
  if (isOwn(layout) && !masterOf(next, layout)) { const name = layoutName(old, layout), like = ownLayouts(next).find((l) => layoutName(next, l) === name); layout = like ?? (has('body2') ? 'two' : has('body') ? 'content' : has('title') ? 'titleOnly' : 'blank'); }
  const a = layoutItems(s.layout, p.size, old.masters), b = layoutItems(layout, p.size, next.masters), items: Record<string, Record<string, unknown>> = {};
  for (const i of s.items) { const at = (l: typeof a) => l.find((x) => x.role && x.role === i.role && x.kind === i.kind) as Record<string, unknown> | undefined, was = at(a), now = at(b), own = i as unknown as Record<string, unknown>; if (!was || !now) continue; const part = Object.fromEntries(FOLLOWS.filter((k) => same(own[k], was[k]) && !same(was[k], now[k])).map((k) => [k, now[k]])); if (Object.keys(part).length) items[i.id] = part; }
  const x = newSlide(s.layout, p.size, old.theme, old.masters), y = newSlide(layout, p.size, next.theme, next.masters); return { layout, items, ...(s.bg === x.bg && same(s.blend, x.blend) ? { ground: { bg: y.bg, blend: y.blend } } : {}) };
}
