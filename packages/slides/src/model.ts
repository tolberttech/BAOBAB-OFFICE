/**
 * The Baobab presentation: a plain description used for versions, templates and file conversion. The live, shared form is in deck.ts.
 * Places and sizes are in units of 1/96 inch, so a wide slide is 1280 by 720. Text sizes are in points.
 */
import { SKINS, skinCell, type Line, type Skin } from './skins.ts';
import { DIAGRAMS, type DiagramForm } from './diagram.ts';
import { cleanLook, type ChartLook } from '@baobab/sheets/look';
import { cleanParas, movedParas, type TextPara } from '@baobab/sheets/paras';
export { movedParas };
import { cleanRuns, partsOfText, type Runs } from '@baobab/sheets/runs';
import { cleanGrid, type ChartGrid } from '@baobab/sheets/gridchart';
export { cleanGrid, type ChartGrid };
import { cleanActing, STILL, type Acting } from './acts.ts';
import { settle, SIDES, type Axes, type Side } from './lines.ts';
import { BENDS, type Art } from './art.ts';
import { cleanAt, SHAPES, type ShapeName, cleanFont, isAssetId, safeLink } from '@baobab/docs';

export type Slot = 'dk1' | 'lt1' | 'dk2' | 'lt2' | 'a1' | 'a2' | 'a3' | 'a4' | 'a5' | 'a6';
/** A colour is "#rrggbb", or the name of a colour of the theme, which then changes with the theme. */
export type Color = Slot | `#${string}`;
export const SLOTS: Slot[] = ['dk1', 'lt1', 'dk2', 'lt2', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
export type Decor = 'none' | 'bar' | 'band' | 'stripes';
export interface Theme { id: string; name: string; colors: Record<Slot, string>; head: string; body: string; /** The usual background. */ bg: Slot; decor: Decor; headBold?: 1 }

export interface Run { text: string; b?: 1; i?: 1; u?: 1; s?: 1; /** Small letters above (1) or below (-1) the line. */ up?: 1 | -1; color?: Color; size?: number; font?: string; link?: string }
export type Align = 'left' | 'center' | 'right' | 'justify';
export interface Para { runs: Run[]; align?: Align; level?: number; list?: 'bullet' | 'number'; line?: number; before?: number; after?: number }

export { SHAPES, type ShapeName } from '@baobab/docs';
/** What a part of a layout is for. Changing the layout moves the parts with the same role. */
export const ROLES = ['title', 'subtitle', 'body', 'body2', 'caption', 'picture'] as const;
export type Role = (typeof ROLES)[number];
export const CHART_KINDS = ['column', 'bar', 'line', 'area', 'pie', 'doughnut', 'scatter', 'radar', 'waterfall', 'funnel', 'histogram', 'box', 'treemap', 'sunburst'] as const;
export type ChartKind = (typeof CHART_KINDS)[number];

interface Box extends Acting { id: string; x: number; y: number; w: number; h: number; /** Degrees, clockwise. */ rot?: number; flipH?: 1; flipV?: 1; role?: Role; /** What it shows, for people who cannot see it. */ alt?: string; /** Part of the background: it stays where it is until someone sets it free. */ fixed?: 1; /** Things with the same name here belong together: one click chooses all of them. */ group?: string }
/** A colour that slowly becomes another one. `dir` is where to, in degrees: 0 is to the right, 90 is down. */
export interface Blend { to: Color; dir: number }
/** `far` is how far the shadow falls, `dir` where to, in degrees as seen on the slide, `clear` how much shows through. */
export interface Shadow { blur: number; far: number; dir: number; color: Color; clear: number }
export const SHADOWS = { soft: { blur: 14, far: 4, dir: 90, color: '#000000', clear: 65 }, far: { blur: 26, far: 14, dir: 90, color: '#000000', clear: 68 }, hard: { blur: 0, far: 8, dir: 45, color: '#000000', clear: 70 } } as const satisfies Record<string, Shadow>;
export interface Words { text: Para[]; v?: 'top' | 'middle' | 'bottom'; /** The usual look of the words, where a run says nothing else. */ size?: number; color?: Color; font?: string; /** 0 takes away the boldness a theme gives. */ bold?: 0 | 1; /** Decorative lettering. */ art?: Art }
export interface ShapeItem extends Box, Words { kind: 'shape'; shape: ShapeName; /** An outline drawn by hand, on a grid of 10000 by 10000. */ path?: string; fill?: Color; blend?: Blend; shadow?: Shadow; /** How much shows through, 0 to 100. */ clear?: number; line?: Color; lineW?: number; dash?: 1; /** The space inside the edges. */ pad?: [number, number]; /** Writes the number of the slide or the day by itself, or is the line of words at the bottom. */ auto?: 'number' | 'date' | 'footer' }
export interface Hold { id: string; side: Side; /** A place of its own on the outline, from 0 to 1 around it, instead of the middle of that side. */ at?: number }
export interface LineItem extends Box { kind: 'line'; line: Color; lineW: number; dash?: 1; start?: 1; end?: 1; /** Corners or a curve instead of a straight line. */ bend?: 'elbow' | 'curve'; axes?: Axes; /** The things it hangs on. */ from?: Hold; to?: Hold; /** One with corners goes around the other things on the slide too. */ around?: 1; /** Its corners when it goes around something. They are worked out, not kept. */ route?: [number, number][] }
/** `crop` is the part cut off at the left, top, right and bottom, from 0 to 1. Without an asset it is a place that waits for a picture. */
export interface PictureItem extends Box { kind: 'picture'; asset: string; crop?: [number, number, number, number]; shadow?: Shadow; media?: Media; /** What is said in a video, as WebVTT. */ captions?: string }
/** A sound or a video behind a picture. The picture is what shows before it plays, on paper, and wherever nothing can play. */
export interface Media { asset: string; sound?: 1; /** Starts by itself. */ auto?: 1; loop?: 1; mute?: 1; /** Goes on over the next slides. Only for sounds. */ on?: 1; /** Seconds left out at the beginning and at the end. */ from?: number; cut?: number; /** How long the whole of it is, in seconds. */ len?: number; /** Belongs to a recording of the whole show. */ said?: 1 }
/** `joins` are cells that became one: the first and last row and column of each. The words are in the first cell. */
export type Join = [r1: number, c1: number, r2: number, c2: number];
/** What a paragraph in a cell has by itself. */
export type CellPara = TextPara;
/** What one cell of a table has by itself. What is not said comes from the theme. `fill: 'none'` lets the slide show through. */
export interface CellStyle { fill?: Color | 'none'; color?: Color; b?: 0 | 1; i?: 1; u?: 1; s?: 1; size?: number; font?: string; align?: Exclude<Align, 'left'>; v?: 'top' | 'bottom'; /** Lines of its own: above, at the right, under it, at the left. */ et?: Line | 'none'; er?: Line | 'none'; eb?: Line | 'none'; el?: Line | 'none'; /** Words in it that look different from the rest. */ runs?: Runs; /** Paragraphs that are in a list, moved in or aligned by themselves, by their number from 0. */ paras?: [number, CellPara][] }
export interface TableItem extends Box { /** By row and column, such as "0:2". */ styles?: Record<string, CellStyle>; kind: 'table'; cols: number[]; rows: { h: number; cells: string[] }[]; joins?: Join[]; head?: 1; size?: number; /** The ready-made look, and its colour. */ skin?: Exclude<Skin, 'bands'>; tint?: Slot; /** The last row adds up. */ last?: 1; /** The first column stands out. */ side?: 1; /** Rows are not shaded by turns. */ flat?: 1 }
export interface ChartItem extends Box, ChartLook { kind: 'chart'; chart: ChartKind; title: string; grid: ChartGrid }
/** A diagram that draws itself from a list: see diagram.ts. Points are lines, and a tab sets one under the line before it. */
export interface DiagramItem extends Box { kind: 'diagram'; form: DiagramForm; words: string; tint?: Color; /** Each point in the next colour of the theme. */ mixed?: 1; /** Light boxes with a coloured edge. */ soft?: 1 }
export type Item = ShapeItem | LineItem | PictureItem | TableItem | ChartItem | DiagramItem;

export const LAYOUTS = ['title', 'content', 'two', 'section', 'picture', 'titleOnly', 'quote', 'blank'] as const;
export type OwnLayout = `own-${string}`;
export type Layout = (typeof LAYOUTS)[number] | OwnLayout;
/** Layouts that people made. Their places are those of their master page, which also has their name. */
export const isOwn = (l: unknown): l is OwnLayout => typeof l === 'string' && /^own-[\w-]{1,40}$/.test(l);
export const MAX_SHOWS = 50, MAX_OWN = 60, MAX_DESIGNS = 20;
/** The design and the page that an id of a master page stands for. */
export function partsOfPage(id: string): [design: string, page: string] | null { const m = /^(?:in-([a-z0-9]{1,12})-)?master-(.+)$/.exec(id); return m ? [m[1] ?? '', m[2]!] : null; }
const pageIn = (masters: Slide[] | undefined, k: string) => masters?.find((s) => partsOfPage(s.id)?.[1] === k);
export const LAYOUT_NAMES: Record<(typeof LAYOUTS)[number], string> = { title: 'Title slide', content: 'Title and text', two: 'Two columns', section: 'New section', picture: 'Text and picture', titleOnly: 'Title only', quote: 'Big words', blank: 'Blank' };
export const TRANSITIONS = ['none', 'fade', 'push', 'wipe', 'cover', 'zoom'] as const;
export type Transition = (typeof TRANSITIONS)[number];
/** `plain` leaves out the decoration of the theme. */
/** A comment on a slide, on a thing on it, or an answer `to` another comment. */
export interface Said { id: string; by: string; name: string; at: number; text: string; item?: string; to?: string; done?: 1 }
export interface Slide { talk?: Said[]; id: string; layout: Layout; /** Only on the master page of an own layout. */ name?: string; /** Which of the other designs it has. Without it, or when that is gone, the main one. */ design?: string; bg?: Color; blend?: Blend; plain?: 1; hidden?: 1; transition?: Transition; /** In a show that runs by itself: how many seconds it stays. */ wait?: number; /** At which second each click comes, when the show was recorded. Without them the clicks share the time. */ beats?: number[]; notes: string; items: Item[] }
/** Another theme with master pages of its own, for some of the slides. */
export interface Design { id: string; name: string; theme: Theme; masters?: Slide[] }
/** A show with only some of the slides, in an order of its own: the short one for the board, the long one for the class. */
export interface OwnShow { id: string; name: string; /** Each slide at most once. Slides that are gone are left out. */ slides: string[] }
export interface Presentation { shows?: OwnShow[]; meta: { title: string; /** After the last slide it begins again. */ loop?: 1 }; size: { w: number; h: number }; theme: Theme; slides: Slide[]; /** Pages with fixed ids that stand behind the slides: see masters.ts. */ masters?: Slide[]; designs?: Design[]; /** Only while looking through the eyes of one design (see `designOf`): which one. Theme and masters are then its own. */ design?: string }

export const WIDE = { w: 1280, h: 720 }, OLD = { w: 960, h: 720 };
export const MAX_SLIDES = 1000, MAX_ITEMS = 500, MAX_ROWS = 100, MAX_COLS = 26;

const theme = (id: string, name: string, colors: string, head: string, body: string, decor: Decor, bg: Slot = 'lt1', headBold?: 1): Theme => ({ id, name, colors: Object.fromEntries(colors.split(' ').map((c, i) => [SLOTS[i]!, `#${c}`])) as Record<Slot, string>, head, body, decor, bg, ...(headBold ? { headBold } : {}) });
export const THEMES: Theme[] = [
  theme('baobab', 'Baobab', '15213a ffffff 0b1a33 eef3f8 1d7a46 1b63d1 f0b429 c05621 5b3fa0 0f6674', 'Calibri', 'Calibri', 'bar', 'lt1', 1),
  theme('savanna', 'Savanna', '33261a fffaf0 5a2e12 f6ead4 a8471c 6b7a1e d9962b 8a3324 2f6b5e 7a5a3a', 'Georgia', 'Calibri', 'band'),
  theme('kente', 'Kente', '1a1a1a ffffff 1f1a17 fbf3dc 9b1c1c 1d6b3f e2a400 1f4d8f 7a2e6b b45309', 'Calibri', 'Calibri', 'stripes', 'lt1', 1),
  theme('coast', 'Coast', '12303b ffffff 0f4c5c e8f4f6 0f7c8c e2703a 2a9d8f f4b860 3d5a80 8a4f7d', 'Cambria', 'Calibri', 'band'),
  theme('night', 'Night', '0c1424 f4f7fb 14233f 24365c 5cc98b 7db4ff ffc94d ff9b72 c3a6ff 62d0dc', 'Calibri', 'Calibri', 'none', 'dk1', 1),
  theme('plain', 'Plain', '000000 ffffff 262626 f2f2f2 1b63d1 c05621 5b6472 d99a00 1d7a46 97266d', 'Arial', 'Arial', 'none'),
];

// ---- Colours ---------------------------------------------------------------------------------------------------------

export const hexOf = (c: Color, t: Theme): string => (c.startsWith('#') ? c : t.colors[c as Slot] ?? '#000000');
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number]; return (x + 0.05) / (y + 0.05); };
/** Dark or light words, whichever can be read better on this colour. */
export const inkOn = (hex: string, t: Theme): Slot => (contrast(t.colors.dk1, hex) >= contrast(t.colors.lt1, hex) ? 'dk1' : 'lt1');
export const backOf = (s: Pick<Slide, 'bg'>, t: Theme): Color => s.bg ?? t.bg;
/** The colour halfway between two, to judge how words read on a blend. */
const midway = (a: string, b: string) => `#${[1, 3, 5].map((i) => Math.round((parseInt(a.slice(i, i + 2), 16) + parseInt(b.slice(i, i + 2), 16)) / 2).toString(16).padStart(2, '0')).join('')}`;
const mixed = (c: Color, blend: Blend | undefined, t: Theme) => (blend ? midway(hexOf(c, t), hexOf(blend.to, t)) : hexOf(c, t));
/** The colour of the slide as one, also when it changes from one side to the other. */
export const groundOf = (s: Pick<Slide, 'bg' | 'blend'>, t: Theme) => mixed(backOf(s, t), s.blend, t);
/** What words of a thing stand on: its own colour, or that of the slide. */
export const underOf = (i: Pick<ShapeItem, 'fill' | 'blend' | 'clear'>, s: Pick<Slide, 'bg' | 'blend'>, t: Theme) => (i.fill && !((i.clear ?? 0) > 50) ? mixed(i.fill, i.blend, t) : groundOf(s, t));

// ---- The look of words: used by the editor, the show and the file export ----------------------------------------------

export const BASE_SIZE = 18, /** How far a level goes in, and how far the words of a list stand from their mark. */ INDENT = 36, HANG = 27, LINE = 1.2;
const BY_LEVEL = [1, 0.86, 0.75, 0.7, 0.7];
const ROLE_SIZE: Record<Role, number> = { title: 36, subtitle: 24, body: 24, body2: 24, caption: 16, picture: 18 };
export interface Look { font: string; size: number; color: Color; b: boolean; /** Space above a paragraph, in points. */ before: number }
/** The look of words that say nothing about it themselves. */
export function usual(item: Pick<ShapeItem, 'role' | 'size' | 'color' | 'font' | 'bold' | 'fill' | 'blend' | 'clear'>, level: number, slide: Pick<Slide, 'bg' | 'blend'>, t: Theme): Look {
  const head = item.role === 'title', back = underOf(item, slide, t);
  return { font: item.font ?? (head ? t.head : t.body), size: Math.round((item.size ?? (item.role ? ROLE_SIZE[item.role] : BASE_SIZE)) * (BY_LEVEL[level] ?? 0.7)), color: item.color ?? (head && contrast(t.colors.dk2, back) >= 4.5 ? 'dk2' : inkOn(back, t)), b: item.bold === undefined ? head && !!t.headBold : !!item.bold, before: item.role === 'body' || item.role === 'body2' ? (level ? 4 : 9) : 0 };
}

// ---- Layouts ---------------------------------------------------------------------------------------------------------

type Place = { role: Role; box: [number, number, number, number]; v?: Words['v']; align?: Align; size?: number; list?: 'bullet' };
const TITLE: Place = { role: 'title', box: [70, 44, 1140, 92], v: 'middle' };
const PLACES: Record<(typeof LAYOUTS)[number], Place[]> = {
  title: [{ role: 'title', box: [110, 190, 1060, 170], v: 'bottom', size: 48 }, { role: 'subtitle', box: [110, 380, 1060, 100], v: 'top' }],
  content: [TITLE, { role: 'body', box: [70, 160, 1140, 470], list: 'bullet' }],
  two: [TITLE, { role: 'body', box: [70, 160, 550, 470], size: 22, list: 'bullet' }, { role: 'body2', box: [660, 160, 550, 470], size: 22, list: 'bullet' }],
  section: [{ role: 'title', box: [110, 220, 1060, 140], v: 'bottom', size: 40 }, { role: 'subtitle', box: [110, 380, 1060, 90], v: 'top' }],
  picture: [TITLE, { role: 'body', box: [70, 160, 540, 470], size: 22, list: 'bullet' }, { role: 'picture', box: [660, 160, 550, 470] }],
  titleOnly: [TITLE], quote: [{ role: 'title', box: [150, 170, 980, 280], v: 'middle', align: 'center', size: 44 }, { role: 'subtitle', box: [150, 470, 980, 70], v: 'top', align: 'center', size: 22 }],
  blank: [],
};
/** Title slides and sections stand out by their dark background. */
export const layoutBack = (l: Layout, t: Theme, masters?: Slide[]): Color | undefined => pageIn(masters, l)?.bg ?? ((l === 'title' || l === 'section') && t.bg !== 'dk1' ? 'dk2' : pageIn(masters, 'all')?.bg);
export function layoutItems(l: Layout, size: { w: number; h: number }, masters?: Slide[]): Omit<ShapeItem | PictureItem, 'id'>[] {
  const own = pageIn(masters, l);
  if (own) return own.items.filter((i): i is ShapeItem | PictureItem => !!i.role && (i.kind === 'shape' || i.kind === 'picture')).map(({ id: _, ...i }) => (i.kind === 'shape' ? { ...i, text: [{ ...i.text[0], runs: [] }] } : ({ ...i, asset: '', media: undefined } as object)) as Omit<ShapeItem | PictureItem, 'id'>);
  const fx = size.w / WIDE.w, fy = size.h / WIDE.h;
  return (isOwn(l) ? [] : PLACES[l]).map(({ role, box: [x, y, w, h], v, align, size: pt, list }) => {
    const at = { role, x: Math.round(x * fx), y: Math.round(y * fy), w: Math.round(w * fx), h: Math.round(h * fy) };
    return role === 'picture' ? { kind: 'picture', ...at, asset: '' } : { kind: 'shape', shape: 'rect', ...at, text: [{ runs: [], ...(align ? { align } : {}), ...(list ? { list } : {}) }], v: v ?? 'top', ...(pt ? { size: pt } : {}) };
  });
}
/** Shapes the theme draws behind every slide. */
export function decoration(t: Theme, s: Pick<Slide, 'layout' | 'plain'>, { w, h }: { w: number; h: number }): { x: number; y: number; w: number; h: number; fill: Slot }[] {
  if (s.plain) return [];
  const big = s.layout === 'title' || s.layout === 'section';
  if (t.decor === 'bar') return big ? [{ x: 0, y: 0, w: 18, h, fill: 'a3' }] : [{ x: 0, y: 0, w: 10, h, fill: 'a1' }];
  if (t.decor === 'band') return [{ x: 0, y: h - (big ? 26 : 14), w, h: big ? 26 : 14, fill: 'a1' }];
  if (t.decor === 'stripes') return Array.from({ length: 16 }, (_, i) => ({ x: Math.round((i * w) / 16), y: h - (big ? 34 : 16), w: Math.ceil(w / 16), h: big ? 34 : 16, fill: (['a3', 'a1', 'dk1', 'a2'] as Slot[])[i % 4]! }));
  return [];
}

// ---- Making things ---------------------------------------------------------------------------------------------------

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => 'abcdefghijklmnopqrstuvwxyz012345'[b % 32]).join('');
export const words = (text: string, more: Omit<Para, 'runs'> = {}): Para[] => text.split('\n').map((x) => ({ runs: x ? [{ text: x }] : [], ...more }));
export const newSlide = (layout: Layout, size: { w: number; h: number }, t: Theme, masters?: Slide[]): Slide => { const bg = layoutBack(layout, t, masters), from = [layout, 'all'].map((k) => pageIn(masters, k)).find((s) => s?.bg), blend = from?.bg === bg ? from?.blend : undefined; return { id: newId(), layout, notes: '', items: layoutItems(layout, size, masters).map((i) => ({ ...i, id: newId() }) as Item), ...(bg ? { bg } : {}), ...(blend ? { blend } : {}) }; };
export const emptyPresentation = (title = 'Untitled presentation'): Presentation => ({ meta: { title }, size: { ...WIDE }, theme: THEMES[0]!, slides: [newSlide('title', WIDE, THEMES[0]!)] });
export const isEmptyText = (p: Para[]) => p.every((x) => x.runs.every((r) => !r.text));
export const plain = (p: Para[]) => p.map((x) => x.runs.map((r) => r.text).join('')).join('\n');
/** The name of a slide: its title, or its first words. */
export function slideName(s: Slide): string {
  const texts = s.items.filter((i): i is ShapeItem => i.kind === 'shape' && !isEmptyText(i.text));
  return plain((texts.find((i) => i.role === 'title') ?? texts[0])?.text ?? []).replace(/\s+/g, ' ').trim().slice(0, 100);
}
/** How the cells of a table look: the heading in the first colour of the theme, every second row lightly filled. */
export interface CellLook { fill?: Color; color: Color; b: boolean; i: boolean; u: boolean; s: boolean; size: number; font: string; align: Align; v: 'top' | 'middle' | 'bottom' }
export function cellLook(i: Pick<TableItem, 'head' | 'styles' | 'size' | 'skin' | 'tint' | 'last' | 'side' | 'flat'> & { rows?: unknown[] }, r: number, c: number, s: Pick<Slide, 'bg' | 'blend'>, t: Theme): CellLook {
  const x = i.styles?.[`${r}:${c}`] ?? {}, u = skinCell(i, r, c, s, t), fill = x.fill === 'none' ? undefined : x.fill ?? u.fill;
  // Words nobody gave a colour stay readable on every filling.
  return { ...(fill ? { fill } : {}), color: x.color ?? (x.fill ? inkOn(fill ? hexOf(fill, t) : groundOf(s, t), t) : u.color), b: x.b === undefined ? u.b : !!x.b, i: !!x.i, u: !!x.u, s: !!x.s, size: x.size ?? i.size ?? 16, font: x.font ?? t.body, align: x.align ?? 'left', v: x.v ?? 'middle' };
}
/** What the letters of a cell look like when nobody said otherwise, for the parts that differ. */
export const letterLook = (l: CellLook) => ({ b: l.b ? 1 : undefined, i: l.i ? 1 : undefined, u: l.u ? 1 : undefined, s: l.s ? 1 : undefined, color: l.color, size: l.size, font: l.font }) as const;
/** The words of a cell by paragraphs, each part with its whole look. */
export function cellParas(text: string, style: CellStyle | undefined, l: CellLook): Para[] {
  const own = new Map(style?.paras), para = (n: number): Para => ({ ...own.get(n), runs: [] }), out: Para[] = [para(0)];
  for (const p of partsOfText(style ?? {}, text) ?? [{ text, look: {} }]) p.text.split('\n').forEach((x, n) => {
    if (n) out.push(para(out.length)); if (!x) return; const { b = +l.b, i = +l.i, u = +l.u, s = +l.s, up, color, size, font, link } = p.look;
    out.at(-1)!.runs.push({ text: x, ...(b ? { b: 1 } : {}), ...(i ? { i: 1 } : {}), ...(u ? { u: 1 } : {}), ...(s ? { s: 1 } : {}), ...(up ? { up } : {}), ...(color ? { color: color as Color } : {}), ...(size ? { size } : {}), ...(font ? { font } : {}), ...(link ? { link } : {}) });
  });
  return out;
}
export function itemWords(i: Item): string { return i.kind === 'shape' ? plain(i.text) : i.kind === 'table' ? i.rows.map((r) => r.cells.join(' ')).join('\n') : i.kind === 'diagram' ? i.words.replace(/^[\t ]+/gm, '') : i.kind === 'chart' ? [i.title, ...(i.grid[0] ?? []), ...i.grid.map((r) => r[0])].filter((x) => typeof x === 'string').join(' ') : ''; }

// ---- Values from other people's browsers and files are checked before use ---------------------------------------------

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? v as Raw : {});
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const one = <T extends string>(v: unknown, list: readonly T[]): T | undefined => list.find((x) => x === v);
export const cleanColor = (v: unknown): Color | undefined => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() as Color : one(v, SLOTS));
/** Leaves out keys without a value, so equal things look equal. */
const tidy = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o; };
const flag = (v: unknown) => (v ? 1 as const : undefined);

const cleanBlend = (v: unknown): Blend | undefined => { const o = obj(v), to = cleanColor(o.to); return to && { to, dir: ((Math.round(num(o.dir, -3600, 3600, 0)) % 360) + 360) % 360 }; };
const cleanArt = (v: unknown): Art | undefined => {
  const o = obj(v), to = cleanColor(o.to), edge = cleanColor(o.edge), glow = cleanColor(o.glow), bend = one(o.bend, BENDS);
  return to || edge || glow || bend ? { ...(to ? { to, dir: ((Math.round(num(o.dir, -3600, 3600, 0)) % 360) + 360) % 360 } : {}), ...(edge ? { edge, edgeW: num(o.edgeW, 0.25, 20, 1) } : {}), ...(glow ? { glow, glowR: num(o.glowR, 1, 60, 8) } : {}), ...(bend ? { bend } : {}) } : undefined;
};
const cleanShadow = (v: unknown): Shadow | undefined => (v && typeof v === 'object' ? (({ blur, far, dir, color, clear }: Raw) => ({ blur: num(blur, 0, 200, 10), far: num(far, 0, 200, 4), dir: ((num(dir, -3600, 3600, 90) % 360) + 360) % 360, color: cleanColor(color) ?? '#000000', clear: num(clear, 0, 100, 65) }))(obj(v)) : undefined);
const cleanLine = (v: unknown): Line | 'none' | undefined => { if (v === 'none') return v; const o = obj(v), color = cleanColor(o.color), clear = Math.round(num(o.clear, 0, 100, 0)); return color && { color, w: num(o.w, 0.25, 20, 1), ...(clear ? { clear } : {}), ...(o.dash === 'dash' || o.dash === 'dot' ? { dash: o.dash } : {}) }; };
export function cleanCell(v: unknown): CellStyle {
  const o = obj(v); return tidy({ fill: o.fill === 'none' ? 'none' as const : cleanColor(o.fill), color: cleanColor(o.color), b: o.b === 0 || o.b === 1 ? o.b as 0 | 1 : undefined, i: flag(o.i), u: flag(o.u), s: flag(o.s), size: typeof o.size === 'number' ? num(o.size, 4, 100, 16) : undefined, font: cleanFont(o.font) ?? undefined, align: one(o.align, ['center', 'right', 'justify'] as const), v: one(o.v, ['top', 'bottom'] as const), et: cleanLine(o.et), er: cleanLine(o.er), eb: cleanLine(o.eb), el: cleanLine(o.el), runs: cleanRuns(o.runs, true), paras: cleanParas(o.paras) }) as CellStyle;
}
const cleanCells = (v: unknown, rows: number, cols: number): Record<string, CellStyle> | undefined => {
  const o = obj(v), out: Record<string, CellStyle> = {}; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const k = `${r}:${c}`; if (!Object.hasOwn(o, k)) continue; const x = cleanCell(o[k]); if (Object.keys(x).length) out[k] = x; } return Object.keys(out).length ? out : undefined;
};
/** Joined cells that fit the table and do not run into each other. */
const cleanJoins = (v: unknown, rows: number, cols: number): Join[] | undefined => {
  const out: Join[] = []; for (const j of (Array.isArray(v) ? v : []).slice(0, 500)) if (Array.isArray(j) && j.length === 4 && j.every((n) => Number.isInteger(n) && n >= 0)) { const [a, b, c, d] = j as Join; if (c < a || d < b || c >= rows || d >= cols || (a === c && b === d) || out.some((o) => a <= o[2] && c >= o[0] && b <= o[3] && d >= o[1])) continue; out.push([a, b, c, d]); }
  return out.length ? out : undefined;
};
/** The joined cell a cell is part of. */
export const joinAt = (i: Pick<TableItem, 'joins'>, r: number, c: number): Join | undefined => i.joins?.find((j) => r >= j[0] && r <= j[2] && c >= j[1] && c <= j[3]);
const ID = /^[\w-]{1,64}$/;
const cleanHold = (v: unknown): Hold | undefined => { const o = obj(v), side = SIDES.find((s) => s === o.side); return typeof o.id === 'string' && ID.test(o.id) && side !== undefined ? { id: o.id, side, ...(cleanAt(o.at) === undefined ? {} : { at: cleanAt(o.at)! }) } : undefined; };
export function cleanRun(raw: unknown): Run {
  const r = obj(raw);
  return tidy({ text: str(r.text, 100_000), b: flag(r.b), i: flag(r.i), u: flag(r.u), s: flag(r.s), up: r.up === 1 || r.up === -1 ? r.up : undefined, color: cleanColor(r.color), size: typeof r.size === 'number' ? num(r.size, 4, 400, 18) : undefined, font: cleanFont(r.font) ?? undefined, link: safeLink(r.link) ?? undefined }) as Run;
}
/** Neighbours that look the same become one run, and a line break belongs to the words before it. The same words are then always written the same way. */
function joined(runs: Run[]): Run[] {
  const out: Run[] = []; let lead = '';
  for (const r of runs) {
    let { text } = r; if (!text) continue; const last = out.at(-1);
    if (last) { const n = /^\n*/.exec(text)![0].length; if (n) { last.text += text.slice(0, n); text = text.slice(n); } } else if (/^\n+$/.test(text)) { lead += text; continue; }
    if (!text) continue;
    if (last && (['b', 'i', 'u', 's', 'up', 'color', 'size', 'font', 'link'] as const).every((k) => last[k] === r[k])) last.text += text; else { out.push({ ...r, text: lead + text }); lead = ''; }
  }
  return lead ? [{ text: lead }] : out;
}
export function cleanPara(raw: unknown): Para {
  const p = obj(raw), n = (v: unknown, a: number, b: number) => (typeof v === 'number' && Number.isFinite(v) ? num(v, a, b, 0) : undefined);
  return tidy({ runs: Array.isArray(p.runs) ? joined(p.runs.slice(0, 2000).map(cleanRun)) : [], align: one(p.align, ['left', 'center', 'right', 'justify'] as const), level: Math.round(num(p.level, 0, 4, 0)) || undefined, list: one(p.list, ['bullet', 'number'] as const), line: n(p.line, 0.5, 5), before: n(p.before, 0, 200), after: n(p.after, 0, 200) }) as Para;
}
export const cleanText = (raw: unknown): Para[] => { const p = Array.isArray(raw) ? raw.slice(0, 2000).map(cleanPara) : []; return p.length ? p : [{ runs: [] }]; };
/** Only moves, lines and curves with plain numbers: this text goes into a picture on the page. */
export const cleanPath = (v: unknown) => (typeof v === 'string' && v.length < 200_000 && /^(?:[MLCZ](?: ?-?\d+(?:\.\d+)?)*)+$/.test(v) ? v : undefined);
export function cleanMedia(v: unknown): Media | undefined {
  const m = obj(v); if (!isAssetId(m.asset)) return undefined; const time = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 && x < 360_000 ? Math.round(x * 1000) / 1000 : undefined);
  const sound = flag(m.sound), len = time(m.len), whole = (time(m.from) ?? 0) + (time(m.cut) ?? 0) >= (len ?? Infinity);
  return tidy({ asset: m.asset, sound, auto: flag(m.auto), loop: flag(m.loop), mute: sound ? undefined : flag(m.mute), on: sound && flag(m.on), from: whole ? undefined : time(m.from), cut: whole ? undefined : time(m.cut), len, said: flag(m.said) }) as Media;
}
/** Captions as WebVTT, from a .vtt or an .srt file. Nothing when there is no time in it. */
export function cleanCaptions(v: unknown): string | undefined {
  if (typeof v !== 'string' || v.length > 500_000) return undefined; const text = v.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim(), old = !/^WEBVTT/.test(text);
  const words = old ? `WEBVTT\n\n${text.replace(/(\d\d:\d\d),(\d{3})/g, '$1.$2')}` : text;
  return /\d\d:\d\d\.\d{3}\s+-->\s+(?:\d+:)?\d\d:\d\d\.\d{3}/.test(words) ? words : undefined;
}
/** Every picture, sound and video a slide needs. */
export const assetsOf = (items: readonly Item[]): string[] => [...new Set(items.flatMap((i) => (i.kind === 'picture' ? [i.asset, i.media?.asset ?? ''] : [])).filter(Boolean))];
/** `text`, `cols` and `rows` are read by the caller when they live in a shared document. */
export function cleanItem(raw: unknown): Item | null {
  const r = obj(raw), id = typeof r.id === 'string' && /^[\w-]{1,64}$/.test(r.id) ? r.id : newId(), far = 20_000;
  const box = tidy({ id, x: num(r.x, -far, far, 0), y: num(r.y, -far, far, 0), w: num(r.w, 0, far, 100), h: num(r.h, 0, far, 100), rot: ((num(r.rot, -36_000, 36_000, 0) % 360) + 360) % 360 || undefined, flipH: flag(r.flipH), flipV: flag(r.flipV), role: one(r.role, ROLES), alt: str(r.alt, 1000) || undefined, fixed: flag(r.fixed), group: typeof r.group === 'string' && /^[\w-]{1,64}$/.test(r.group) ? r.group : undefined, ...cleanActing(r) }) as Box, lineW = typeof r.lineW === 'number' ? num(r.lineW, 0, 100, 1) : undefined;
  switch (r.kind) {
    case 'shape': {
      const pad = Array.isArray(r.pad) ? [num(r.pad[0], 0, 500, 10), num(r.pad[1], 0, 500, 5)] as [number, number] : undefined;
      return tidy({ kind: 'shape', ...box, shape: one(r.shape, SHAPES) ?? 'rect', path: cleanPath(r.path), fill: cleanColor(r.fill), blend: r.fill ? cleanBlend(r.blend) : undefined, shadow: cleanShadow(r.shadow), clear: num(r.clear, 0, 100, 0) || undefined, line: cleanColor(r.line), lineW, dash: flag(r.dash), pad, text: cleanText(r.text), v: one(r.v, ['top', 'middle', 'bottom'] as const), size: typeof r.size === 'number' ? num(r.size, 4, 400, 18) : undefined, color: cleanColor(r.color), font: cleanFont(r.font) ?? undefined, bold: r.bold === 0 || r.bold === 1 ? r.bold : undefined, art: cleanArt(r.art), auto: one(r.auto, ['number', 'date', 'footer'] as const) }) as ShapeItem;
    }
    case 'line': return tidy({ kind: 'line', ...box, line: cleanColor(r.line) ?? 'dk1', lineW: lineW || 2, dash: flag(r.dash), start: flag(r.start), end: flag(r.end), bend: one(r.bend, ['elbow', 'curve'] as const), axes: r.bend ? one(r.axes, ['hh', 'vv', 'hv', 'vh'] as const) : undefined, from: cleanHold(r.from), to: cleanHold(r.to), around: r.bend === 'elbow' ? flag(r.around) : undefined }) as LineItem;
    case 'picture': {
      const c = Array.isArray(r.crop) ? r.crop.map((v) => num(v, 0, 0.99, 0)) : [], ok = c.length === 4 && c[0]! + c[2]! < 1 && c[1]! + c[3]! < 1 && c.some((v) => v > 0);
      return tidy({ kind: 'picture', ...box, asset: isAssetId(r.asset) ? r.asset : '', crop: ok ? c as [number, number, number, number] : undefined, shadow: cleanShadow(r.shadow), media: r.asset ? cleanMedia(r.media) : undefined, captions: r.media ? cleanCaptions(r.captions) : undefined }) as PictureItem;
    }
    case 'table': {
      const cols = (Array.isArray(r.cols) ? r.cols : []).slice(0, MAX_COLS).map((v) => num(v, 10, far, 100)), rows = (Array.isArray(r.rows) ? r.rows : []).slice(0, MAX_ROWS).map((v) => { const o = obj(v), cells = Array.isArray(o.cells) ? o.cells : []; return { h: num(o.h, 5, far, 40), cells: cols.map((_, i) => str(cells[i], 10_000)) }; });
      return cols.length && rows.length ? tidy({ kind: 'table', ...box, cols, rows, joins: cleanJoins(r.joins, rows.length, cols.length), styles: cleanCells(r.styles, rows.length, cols.length), head: flag(r.head), size: typeof r.size === 'number' ? num(r.size, 4, 100, 16) : undefined, skin: one(r.skin, SKINS.filter((k): k is Exclude<Skin, 'bands'> => k !== 'bands')), tint: one(r.tint, SLOTS), last: flag(r.last), side: flag(r.side), flat: flag(r.flat) }) as TableItem : null;
    }
    case 'chart': return tidy({ kind: 'chart', ...box, chart: one(r.chart, CHART_KINDS) ?? 'column', title: str(r.title, 300), ...cleanLook(r), grid: cleanGrid(r.grid) }) as ChartItem;
    case 'diagram': return tidy({ kind: 'diagram', ...box, rot: undefined, flipH: undefined, flipV: undefined, form: one(r.form, DIAGRAMS) ?? 'boxes', words: str(r.words, 10_000).replace(/[^\S\n\t ]/g, ' '), tint: cleanColor(r.tint), mixed: flag(r.mixed), soft: flag(r.soft) }) as DiagramItem;
    default: return null;
  }
}
export function cleanTheme(raw: unknown): Theme {
  const r = obj(raw), known = THEMES.find((t) => t.id === r.id), base = known ?? THEMES[0]!, c = obj(r.colors);
  if (known) return known;
  return { id: 'own', name: str(r.name, 80) || 'Own colours', colors: Object.fromEntries(SLOTS.map((s) => { const v = cleanColor(c[s]); return [s, v?.startsWith('#') ? v : base.colors[s]]; })) as Record<Slot, string>, head: cleanFont(r.head) ?? base.head, body: cleanFont(r.body) ?? base.body, bg: one(r.bg, SLOTS) ?? 'lt1', decor: 'none', ...(r.headBold ? { headBold: 1 as const } : {}) };
}
/** Comments in the order in which they were made; answers to one that is gone go too. */
export function cleanTalk(raw: unknown): Said[] | undefined {
  const seen = new Set<string>(), all = (Array.isArray(raw) ? raw : []).slice(0, 2000).map((v): Said | null => { const r = obj(v), text = str(r.text, 10_000).trim(); return text ? tidy({ id: typeof r.id === 'string' && ID.test(r.id) ? r.id : newId(), by: str(r.by, 64), name: str(r.name, 80), at: num(r.at, 0, 1e14, 0), text, item: typeof r.item === 'string' && ID.test(r.item) ? r.item : undefined, to: typeof r.to === 'string' ? r.to : undefined, done: flag(r.done) }) : null; }).filter((x): x is Said => !!x && !seen.has(x.id) && !!seen.add(x.id)).sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const out = all.filter((x) => !x.to || all.some((y) => y.id === x.to && !y.to)); return out.length ? out : undefined;
}
/** Comments with the answers to them. */
export const threadsOf = (s: Pick<Slide, 'talk'>): Said[][] => (s.talk ?? []).filter((x) => !x.to).map((x) => [x, ...s.talk!.filter((y) => y.to === x.id)]);
const cleanBeats = (v: unknown): number[] | undefined => { let last = 0; return Array.isArray(v) && v.length ? v.slice(0, 1000).map((n) => (last = Math.max(last, Math.round(num(n, 0, 3600, last) * 10) / 10))) : undefined; };
const DESIGN = /^[a-z0-9]{1,12}$/;
export function cleanSlide(raw: unknown): Slide {
  const r = obj(raw);
  return tidy({ id: typeof r.id === 'string' && /^[\w-]{1,64}$/.test(r.id) ? r.id : newId(), layout: isOwn(r.layout) ? r.layout : one(r.layout, LAYOUTS) ?? 'blank', name: typeof r.id === 'string' && isOwn(partsOfPage(r.id)?.[1]) ? str(r.name, 80).trim() || undefined : undefined, design: typeof r.design === 'string' && DESIGN.test(r.design) ? r.design : undefined, bg: cleanColor(r.bg), blend: cleanBlend(r.blend), plain: flag(r.plain), hidden: flag(r.hidden), transition: one(r.transition, TRANSITIONS.slice(1)), wait: typeof r.wait === 'number' && r.wait > 0 ? Math.round(num(r.wait, 0.5, 3600, 5) * 10) / 10 : undefined, beats: r.wait ? cleanBeats(r.beats) : undefined, notes: str(r.notes, 50_000), items: settle((Array.isArray(r.items) ? r.items : []).slice(0, MAX_ITEMS).map(cleanItem).filter((i): i is Item => i !== null)), talk: cleanTalk(r.talk) }) as Slide;
}
export const cleanSize = (raw: unknown) => { const r = obj(raw); return { w: Math.round(num(r.w, 200, 6000, WIDE.w)), h: Math.round(num(r.h, 200, 6000, WIDE.h)) }; };
/** A master page is a slide without notes, comments and movement. */
export const cleanMaster = (raw: unknown): Slide => { const { id, layout, name, bg, blend, plain, items } = cleanSlide(raw), key = partsOfPage(id)?.[1] ?? '', l = LAYOUTS.find((x) => x === key) ?? (isOwn(key) ? key : key === 'all' ? 'blank' : layout); return tidy({ id, layout: l, name: isOwn(key) ? name ?? 'Layout' : undefined, bg, blend, plain, notes: '', items: items.map((i) => tidy({ ...i, ...STILL, ...(key === 'all' ? { role: undefined } : {}) }) as Item) }) as Slide; };
export function cleanMasters(raw: unknown, design = ''): Slide[] {
  const all = (Array.isArray(raw) ? raw : []).slice(0, 100), keys = all.map((x) => partsOfPage(String(obj(x).id))?.[1] ?? ''), own = [...new Set(keys.filter(isOwn))].slice(0, MAX_OWN);
  return ['all', ...LAYOUTS, ...own].flatMap((k) => { const n = keys.indexOf(k); return n < 0 ? [] : [cleanMaster({ ...obj(all[n]), id: `${design ? `in-${design}-` : ''}master-${k}` })]; });
}
export const cleanDesign = (raw: unknown): Omit<Design, 'masters'> => { const r = obj(raw); return { id: typeof r.id === 'string' && DESIGN.test(r.id) ? r.id : newId(), name: str(r.name, 80).trim() || 'Design', theme: cleanTheme(r.theme) }; };
function cleanDesigns(raw: unknown): Design[] {
  const had = new Set<string>(); return (Array.isArray(raw) ? raw : []).slice(0, MAX_DESIGNS).flatMap((x) => { const d = cleanDesign(x), masters = cleanMasters(obj(x).masters, d.id); if (had.has(d.id)) return []; had.add(d.id); return [{ ...d, ...(masters.length ? { masters } : {}) }]; });
}
/** Shows with the slides that are really there. Two never have the same name, because PowerPoint finds them by it. */
export function cleanShows(raw: unknown, slides: readonly { id: string }[]): OwnShow[] {
  const there = new Set(slides.map((s) => s.id)), had = new Set<string>(), names = new Set<string>();
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_SHOWS).flatMap((x) => {
    const r = obj(x), id = typeof r.id === 'string' && DESIGN.test(r.id) ? r.id : newId(), base = str(r.name, 80).trim() || 'Show'; if (had.has(id)) return []; had.add(id);
    let name = base; for (let n = 2; names.has(name.toLowerCase()); n++) name = `${base} ${n}`; names.add(name.toLowerCase());
    return [{ id, name, slides: [...new Set(Array.isArray(r.slides) ? r.slides : [])].filter((s): s is string => there.has(s as string)) }];
  });
}
/** The slides of an own show in its order, also those that the whole show skips: someone chose them on purpose. */
export const slidesOfShow = (p: Presentation, id: string | undefined): Slide[] | null => { const w = p.shows?.find((s) => s.id === id); return w ? w.slides.flatMap((s) => p.slides.find((x) => x.id === s) ?? []) : null; };
/** A presentation that is only this show. */
export const onlyShow = (p: Presentation, id: string): Presentation => { const { shows, ...rest } = p; return { ...rest, meta: { ...p.meta, title: `${p.meta.title} - ${shows?.find((s) => s.id === id)?.name ?? ''}`.slice(0, 200) }, slides: (slidesOfShow(p, id) ?? []).map(({ hidden: _, ...s }) => s) }; };
export function cleanPresentation(raw: unknown): Presentation {
  const r = obj(raw), theme = cleanTheme(r.theme), size = cleanSize(r.size), slides = (Array.isArray(r.slides) ? r.slides : []).slice(0, MAX_SLIDES).map(cleanSlide);
  for (const s of slides) if (partsOfPage(s.id)) s.id = newId();
  const masters = cleanMasters(r.masters), designs = cleanDesigns(r.designs); for (const s of slides) if (s.design && !designs.some((d) => d.id === s.design)) delete s.design; const shows = cleanShows(r.shows, slides);
  return { meta: { title: str(obj(r.meta).title, 200).trim() || 'Untitled presentation', ...(obj(r.meta).loop ? { loop: 1 as const } : {}) }, size, theme, slides, ...(masters.length ? { masters } : {}), ...(designs.length ? { designs } : {}), ...(shows.length ? { shows } : {}) };
}
