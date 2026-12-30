/** How a sheet lies on paper: the settings, and which cells come on which page. Used by the preview, by printing and by Excel files. No drawing and no state. */
import * as Y from 'yjs';
import { isAssetId } from '@baobab/docs';
import type { Rect } from './model.ts';

/** Millimetres, upright. */
export const PAPERS = { A3: [297, 420], A4: [210, 297], A5: [148, 210], Letter: [215.9, 279.4], Legal: [215.9, 355.6] } as const;
export type PaperSize = keyof typeof PAPERS;
export type Margins = [top: number, right: number, bottom: number, left: number];
/** Millimetres. The usual ones are those Baobab has always written into Excel files. */
export const MARGINS: Record<'usual' | 'narrow' | 'wide', Margins> = { usual: [15.24, 12.7, 15.24, 12.7], narrow: [12, 6.4, 12, 6.4], wide: [25.4, 25.4, 25.4, 25.4] };
export type Zones = [left: string, middle: string, right: string];
/** A picture in the header or footer. `h` is its height in millimetres and `r` its width divided by its height. */
export interface PaperLogo { asset: string; h: number; r: number; at: 0 | 1 | 2; foot?: 1; /** Only on the first page. */ first?: 1; alt?: string }
export interface SheetPaper {
  /** A4 when it is missing. */ size?: PaperSize; /** The way the sheet needs when it is missing. */ turn?: 'upright' | 'side'; margins?: 'narrow' | 'wide' | Margins;
  /** As wide as one page when it is missing. */ fit?: 'page' | 'none' | 'pages'; /** At most so many pages, when they are counted. Without `tall` as many down as it needs. */ wide?: number; tall?: number; /** Percent, when nothing is fitted. */ scale?: number;
  /** Only these cells, such as A1:D20. */ area?: string; /** Rows and columns that stand again on every page: 1:2, A:A. */ rows?: string; cols?: string;
  /** Lines between the cells, the numbers and letters beside them, and in the middle of the page. */ grid?: 1; heads?: 1; middle?: 1;
  header?: Zones; footer?: Zones; /** The first page has others, or none. */ first?: 1; firstHeader?: Zones; firstFooter?: Zones; logo?: PaperLogo; /** Rows and columns that begin a new page, counted from 0. */ rowBreaks?: number[]; colBreaks?: number[];
  /** Pages with an even number, the left ones of a book, have others too. */ even?: 1; evenHeader?: Zones; evenFooter?: Zones;
}
export const PX = 96 / 25.4;
/** What stands for something in a header or footer. */
export const PAGE_WORDS = ['page', 'pages', 'date', 'file', 'sheet'] as const;

const zones = (v: unknown): Zones | undefined => { if (!Array.isArray(v)) return undefined; const z = [0, 1, 2].map((i) => (typeof v[i] === 'string' ? v[i].replace(/\s*\n\s*/g, ' ').slice(0, 200) : '')) as Zones; return z.some((x) => x.trim()) ? z : undefined; };
const logoOf = (v: unknown): PaperLogo | undefined => { const l = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, n = (x: unknown, min: number, max: number) => (typeof x === 'number' && x >= min && x <= max ? Math.round(x * 1000) / 1000 : undefined), h = n(l.h, 3, 72), r = n(l.r, 0.02, 50); return isAssetId(l.asset) && h && r ? { asset: l.asset, h, r, at: l.at === 1 || l.at === 2 ? l.at : 0, ...(l.foot === 1 ? { foot: 1 } : {}), ...(l.first === 1 ? { first: 1 } : {}), ...(typeof l.alt === 'string' && l.alt ? { alt: l.alt.slice(0, 500) } : {}) } : undefined; };
const breaks = (v: unknown): number[] | undefined => { const l = Array.isArray(v) ? [...new Set(v.filter((n): n is number => Number.isInteger(n) && n > 0))].sort((a, b) => a - b).slice(0, 1000) : []; return l.length ? l : undefined; };
/** Settings come from other people's browsers and from files, so every part is checked. */
export function cleanPaper(raw: unknown): SheetPaper {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>, m = r.margins, own = Array.isArray(m) && m.length === 4 && m.every((n) => typeof n === 'number' && n >= 0 && n <= 100) ? (m as number[]).map((n) => Math.round(n * 100) / 100) as Margins : undefined, count = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= 500 ? v : undefined), text = (v: unknown, form: RegExp) => (typeof v === 'string' && form.test(v) ? v : undefined);
  const out: SheetPaper = {
    size: typeof r.size === 'string' && r.size !== 'A4' && Object.hasOwn(PAPERS, r.size) ? r.size as PaperSize : undefined, turn: r.turn === 'upright' || r.turn === 'side' ? r.turn : undefined, margins: m === 'narrow' || m === 'wide' ? m : own?.some((n, i) => Math.abs(n - MARGINS.usual[i]!) > 0.02) ? own : undefined,
    fit: r.fit === 'page' || r.fit === 'none' || r.fit === 'pages' ? r.fit : undefined, wide: r.fit === 'pages' ? count(r.wide) ?? 1 : undefined, tall: r.fit === 'pages' ? count(r.tall) : undefined, scale: r.fit === 'none' && typeof r.scale === 'number' && r.scale >= 10 && r.scale <= 400 && Math.round(r.scale) !== 100 ? Math.round(r.scale) : undefined,
    area: text(r.area, /^[A-Z]{1,3}\d+(:[A-Z]{1,3}\d+)?$/), rows: text(r.rows, /^\d+:\d+$/), cols: text(r.cols, /^[A-Z]{1,3}:[A-Z]{1,3}$/), grid: r.grid === 1 ? 1 : undefined, heads: r.heads === 1 ? 1 : undefined, middle: r.middle === 1 ? 1 : undefined,
    header: zones(r.header), footer: zones(r.footer), first: r.first === 1 ? 1 : undefined, even: r.even === 1 ? 1 : undefined, evenHeader: r.even === 1 ? zones(r.evenHeader) : undefined, evenFooter: r.even === 1 ? zones(r.evenFooter) : undefined, firstHeader: r.first === 1 ? zones(r.firstHeader) : undefined, firstFooter: r.first === 1 ? zones(r.firstFooter) : undefined, logo: logoOf(r.logo), rowBreaks: breaks(r.rowBreaks), colBreaks: breaks(r.colBreaks),
  };
  for (const k of Object.keys(out) as (keyof SheetPaper)[]) if (out[k] === undefined) delete out[k]; return out;
}

/** What stands at the top or bottom of a page. */
export const zonesOn = (p: SheetPaper, foot: boolean, first: boolean, /** The number of the page can be divided by two: a left page of a book. */ even = false): Zones | undefined => (p.first && first ? (foot ? p.firstFooter : p.firstHeader) : p.even && even ? (foot ? p.evenFooter : p.evenHeader) : foot ? p.footer : p.header);
/** How far headers and footers stand from the edge, and how high a line of them is. */
export const EDGE = 7.62, EDGE_LINE = 4.4;
/** The margins with room for a picture in the header or footer, and for the words under it. */
export function marginsOf(p: SheetPaper): Margins {
  const m = [...(Array.isArray(p.margins) ? p.margins : MARGINS[p.margins ?? 'usual'])] as Margins, l = p.logo; if (!l) return m;
  const i = l.foot ? 2 : 0, words = [[true, false], [false, false], [false, true]].some(([first, even]) => zonesOn(p, !!l.foot, first!, even)?.[l.at].trim()); m[i] = Math.max(m[i], Math.round((EDGE + l.h + (words ? EDGE_LINE : 0) + 2) * 100) / 100); return m;
}

/** From 0, both ends counted. */
export type Span = [from: number, to: number];
export interface PaperPage { rows: Span; cols: Span; /** Repeated before them on this page. */ topRows: Span | null; sideCols: Span | null }
export interface PaperLayout { /** Pixels. */ w: number; h: number; margins: Margins; side: boolean; scale: number; pages: PaperPage[]; /** Room for the numbers and letters beside the cells. */ heads: { w: number; h: number }; /** The first rows and columns of the pages after the first. */ rowStarts: number[]; colStarts: number[] }
/** More pages than anybody prints by accident. */
export const MAX_PAGES = 1000;

/** Cuts lines of these sizes into pieces that fit. `extra` is the room something repeated takes on a page that begins at a line. */
function cut(edges: Float64Array, [from, to]: Span, room: number, forced: readonly number[], extra: (start: number) => number): Span[] {
  const out: Span[] = [], must = new Set(forced); let start = from;
  const seen = (a: number, b: number) => edges[b + 1]! > edges[a]!;
  for (let i = from; i <= to; i++) if (i > start && (must.has(i) || edges[i + 1]! - edges[start]! + extra(start) > room + 0.5) && seen(i, i)) { if (seen(start, i - 1)) out.push([start, i - 1]); start = i; }
  if (seen(start, to) || !out.length) out.push([start, to]); return out;
}
/** Which cells come on which page. `used` is what there is to print, and `s` tells where the lines between rows and columns are, in pixels. */
export function layOut(s: { lefts: Float64Array; tops: Float64Array }, p: SheetPaper, used: Rect, titles: { rows: Span | null; cols: Span | null } = { rows: null, cols: null }): PaperLayout {
  const [short, long] = PAPERS[p.size ?? 'A4'].map((n) => n * PX) as [number, number], margins = marginsOf(p).map((n) => n * PX) as Margins, wide = s.lefts[used.c2 + 1]! - s.lefts[used.c1]!, high = s.tops[used.r2 + 1]! - s.tops[used.r1]!;
  const heads = p.heads ? { w: 12 + 8 * String(used.r2 + 1).length, h: 20 } : { w: 0, h: 0 }, side = p.turn ? p.turn === 'side' : wide + heads.w > (short - margins[1] - margins[3]) * (p.fit === 'pages' ? p.wide ?? 1 : 1) + 1, w = side ? long : short, h = side ? short : long, roomW = Math.max(40, w - margins[1] - margins[3]), roomH = Math.max(40, h - margins[0] - margins[2]);
  // What is repeated takes room only on the pages that come after it.
  const repeat = (edges: Float64Array, t: Span | null) => (start: number) => (t && start > t[1] ? edges[t[1] + 1]! - edges[t[0]]! : 0), repW = repeat(s.lefts, titles.cols), repH = repeat(s.tops, titles.rows), all = { rows: [used.r1, used.r2] as Span, cols: [used.c1, used.c2] as Span };
  const across = (k: number) => cut(s.lefts, all.cols, Math.max(20, roomW / k - heads.w), p.colBreaks ?? [], repW), down = (k: number) => cut(s.tops, all.rows, Math.max(20, roomH / k - heads.h), p.rowBreaks ?? [], repH);
  /** The largest size in whole percent with which it takes no more pages than wanted. Pages begun by hand are never given up for that. */
  const counted = () => { const most = [Math.max(p.wide ?? 1, cut(s.lefts, all.cols, Infinity, p.colBreaks ?? [], repW).length), p.tall ? Math.max(p.tall, cut(s.tops, all.rows, Infinity, p.rowBreaks ?? [], repH).length) : Infinity] as const, fits = (k: number) => across(k / 100).length <= most[0] && (most[1] === Infinity || down(k / 100).length <= most[1]); let lo = 10, hi = 100; while (lo < hi) { const k = Math.ceil((lo + hi) / 2); if (fits(k)) lo = k; else hi = k - 1; } return lo / 100; };
  // Pages that somebody begins by hand are fitted one by one.
  const widest = Math.max(1, ...cut(s.lefts, all.cols, Infinity, p.colBreaks ?? [], repW).map(([a, b]) => s.lefts[b + 1]! - s.lefts[a]! + repW(a))), scale = p.fit === 'none' ? (p.scale ?? 100) / 100 : p.fit === 'pages' ? counted() : Math.max(0.1, Math.min(1, roomW / ((p.fit === 'page' ? wide + repW(used.c1) : widest) + heads.w), p.fit === 'page' ? roomH / (high + repH(used.r1) + heads.h) : 1));
  const whole = p.fit === 'page', cols = whole ? [all.cols] : across(scale), rows = whole ? [all.rows] : down(scale);
  // Down first and then across, as Excel does.
  const pages = cols.slice(0, MAX_PAGES).flatMap((c) => rows.slice(0, Math.ceil(MAX_PAGES / cols.length)).map((r): PaperPage => ({ rows: r, cols: c, topRows: repH(r[0]) ? titles.rows : null, sideCols: repW(c[0]) ? titles.cols : null })));
  return { w, h, margins, side, scale, pages, heads, rowStarts: rows.slice(1).map((r) => r[0]), colStarts: cols.slice(1).map((c) => c[0]) };
}

// ---- Headers and footers in Excel files ---------------------------------------------------------------------------------
const CODES: Record<(typeof PAGE_WORDS)[number], string> = { page: '&P', pages: '&N', date: '&D', file: '&F', sheet: '&A' };
/** `picture` is where a picture stands above the words. `drawn` is for a program that leaves such pictures out and shrinks the words together with the cells: they get their size back, and an empty line keeps the place of the picture free. */
export function zonesOut(z: Zones, { picture, drawn }: { picture?: number | undefined; drawn?: { scale: number; at?: number | undefined; h?: number; foot?: boolean; /** The place of the picture, also on pages without it. */ zone?: number } | undefined } = {}): string {
  // The size comes before the name of the font, or numbers at the beginning of the words would be taken for a part of it.
  const size = (pt: number) => `&${Math.max(1, Math.min(409, Math.round(pt / drawn!.scale)))}`;
  return z.map((x, i) => {
    if (!x.trim() && picture !== i) return ''; // Words beside the picture take their line out of its height.
    const high = !drawn?.h ? 0 : drawn.zone !== undefined && drawn.zone !== i ? drawn.h - EDGE_LINE : drawn.h, room = high > 0.5 ? size(((high / 25.4) * 72) / 1.22) : '', above = room && (drawn!.at === i || drawn!.foot);
    return `&${'LCR'[i]}${picture === i ? `&G${x.trim() ? '\n' : ''}` : ''}${drawn ? `${above ? `${room}\n` : ''}${size(10)}&"Calibri,Regular"` : ''}${x.replaceAll('&', '&&').replace(/\{(page|pages|date|file|sheet)\}/g, (_m, k: (typeof PAGE_WORDS)[number]) => CODES[k])}${room && !above ? `\n${room} ` : ''}`;
  }).join('');
}
/** The pictures in headers and footers, with the names of their sheets. */
export function logosOf(doc: Y.Doc): { sheet: string; paper: SheetPaper & { logo: PaperLogo } }[] {
  return [...doc.getMap('sheets').values()].flatMap((y) => { const set = y instanceof Y.Map ? (y.get('set') as unknown) : null, name = set instanceof Y.Map ? (set.get('name') as unknown) : null, { logo, ...paper } = cleanPaper(set instanceof Y.Map ? set.get('paper') : null); return logo && typeof name === 'string' ? [{ sheet: name, paper: { ...paper, logo } }] : []; });
}
/** `lost` when it had something Baobab does not know. `pictures` are the zones that show one. */
export function zonesIn(text: string): { zones: Zones; lost: boolean; pictures?: number[] } {
  const z: Zones = ['', '', '']; const pictures: number[] = []; let at = 1, lost = false;
  for (const m of text.matchAll(/&([LCRPNDFA&])|&"([^"]*)"|&(\d{1,3})|&K(?:[0-9A-Fa-f]{6}|\d\d[+-]\d{3})|&(.)|([^&]+)/gs)) {
    const code = m[1]; if (m[5] !== undefined) z[at] += m[5]; else if (code === '&') z[at] += '&'; else if (code && 'LCR'.includes(code)) at = 'LCR'.indexOf(code); else if (code) z[at] += `{${PAGE_WORDS.find((k) => CODES[k] === `&${code}`)}}`; else if (m[4] === 'G') pictures.push(at); else lost ||= !!m[4] && 'TZ'.includes(m[4]);
  }
  return { zones: z.map((x) => x.replace(/\s*\n\s*/g, ' ').trim().slice(0, 200)) as Zones, lost, ...(pictures.length ? { pictures } : {}) };
}
