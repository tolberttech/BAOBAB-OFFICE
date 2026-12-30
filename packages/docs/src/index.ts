/** The Baobab document model: shared by the editor, the server and the file converters. */

import { HEADING_NUMBERS, headingNumbers, type HeadingNumbers } from './lists.ts';
import { equationText } from './math.ts';
export * from './textbox.ts';
export * from './captions.ts';
export * from './sheet.ts';
export * from './frame.ts';
export * from './lists.ts';
export * from './picture.ts';
export * from './shapes.ts';
export * from './wires.ts';
export * from './route.ts';
import { PAGE_BORDERS, type PageBorder } from './sheet.ts';
import { cleanLabel, shownIn } from './captions.ts';
export * from './math.ts';
import { cleanEntry, entryText } from './entries.ts';
export * from './entries.ts';
export * from './parts.ts';
export * from './edges.ts';
export * from './wordindex.ts';
import { CITE_STYLES, type CiteStyle } from './cite.ts';

export interface Mark { type: string; attrs?: Record<string, any> }
export interface Node { type: string; attrs?: Record<string, any>; content?: Node[]; text?: string; marks?: Mark[] }

export type PageSize = 'A4' | 'Letter';
export type PageNumbers = 'none' | 'left' | 'center' | 'right';

/** Everything about a document that is not its body. Stored key by key in a shared map, so two people can change different settings at once. */
export interface Meta {
  title: string;
  pageSize: PageSize;
  landscape: boolean;
  /** Millimetres. */
  marginTop: number; marginRight: number; marginBottom: number; marginLeft: number;
  header: string;
  footer: string;
  pageNumbers: PageNumbers;
  /** “1 / 12” instead of “1”. */
  pageTotal: boolean;
  /** The number of the first page of a part, or null when it goes on from the part before. */
  pageFrom: number | null;
  /** The first page has its own header and footer: a cover, often with neither. */
  firstOwn: boolean; firstHeader: string; firstFooter: string; firstNumber: boolean;
  /** So have the left pages of something printed on both sides. Their page numbers stand on the other side. */
  evenOwn: boolean; evenHeader: string; evenFooter: string;
  /** The look of all headers and footers, and a line between them and the text. */
  edgeBold: boolean; edgeItalic: boolean; edgeSize: number; edgeColor: string; edgeLine: boolean;
  /** A picture for headers and footers, such as a logo. It stands where they say {logo}. Its height is in millimetres. */
  logo: string | null; logoHeight: number;
  /** A word behind the text of every page, from corner to corner or level, and a line around every page. */
  watermark: string; watermarkFlat: boolean; watermarkColor: string; /** A picture in place of the word, how wide it is as a part of the text in percent, and whether it is faded. */ watermarkPicture: string | null; watermarkWide: number; watermarkPale: boolean; pageBorder: PageBorder; pageBorderColor: string;
  /** Headings count themselves. */
  headingNumbers: HeadingNumbers;
  /** New changes are recorded as suggestions until someone accepts them. */
  tracking: boolean;
  /** The text is finished: only its form fields can be filled in. */
  fillOnly: boolean;
  /** Numbers beside the lines, beginning again on every page or counted through. */
  lineNumbers: 'none' | 'page' | 'all';
  /** Only every so many lines says its number. */
  lineEvery: number;
  /** Newspaper columns. */
  columns: number;
  citationStyle: CiteStyle;
  font: string;
  /** Points. */
  fontSize: number;
}

export const DEFAULT_META: Meta = {
  title: 'Untitled document', pageSize: 'A4', landscape: false,
  marginTop: 25.4, marginRight: 25.4, marginBottom: 25.4, marginLeft: 25.4,
  header: '', footer: '', pageNumbers: 'none', pageTotal: false, pageFrom: null, firstOwn: false, firstHeader: '', firstFooter: '', firstNumber: false, evenOwn: false, evenHeader: '', evenFooter: '', edgeBold: false, edgeItalic: false, edgeSize: 9, edgeColor: '#4a5568', edgeLine: false, logo: null, logoHeight: 15, watermark: '', watermarkFlat: false, watermarkColor: '#c0c0c0', watermarkPicture: null, watermarkWide: 80, watermarkPale: true, pageBorder: 'none', pageBorderColor: '#14305c', headingNumbers: 'none', lineNumbers: 'none', lineEvery: 1, tracking: false, fillOnly: false, columns: 1, citationStyle: 'apa', font: 'Calibri', fontSize: 11,
};

/** A comment, or a reply when `parent` is set. The commented text carries a `comment` mark with the same id. */
export interface Comment { id: string; author: string; authorId?: string; text: string; at: string; parent?: string; resolved?: boolean; /** In a notebook: the page it belongs to. */ page?: string }

export interface DocumentContent { doc: Node; meta: Meta; comments: Comment[] }

export const PAGE_MM: Record<PageSize, [number, number]> = { A4: [210, 297], Letter: [215.9, 279.4] };

export interface HeadingStyle { size: number; color: string; before: number; after: number; italic?: boolean }
/** Used by both the editor's stylesheet and the DOCX styles, so a heading looks the same in both. */
export const HEADINGS: HeadingStyle[] = [
  { size: 20, color: '#14305c', before: 18, after: 6 },
  { size: 16, color: '#14305c', before: 14, after: 4 },
  { size: 13, color: '#1f4d8f', before: 12, after: 4 },
  { size: 12, color: '#1f4d8f', before: 10, after: 2 },
  { size: 11, color: '#1f4d8f', before: 10, after: 2 },
  { size: 11, color: '#4a5568', before: 10, after: 2, italic: true },
];
/** Space after a normal paragraph (points) and line height (multiple), unless the paragraph says otherwise. */
export const PARAGRAPH = { after: 8, line: 1.15 };

/** The names the collaborative document uses for its parts. */
export const Y_BODY = 'body', Y_META = 'meta', Y_COMMENTS = 'comments';

export const emptyDoc = (): Node => ({ type: 'doc', content: [{ type: 'paragraph' }] });

const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const colorOf = (v: unknown, usual: string) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : usual);
const str = (v: unknown, max: number, fallback: string) => (typeof v === 'string' ? v.slice(0, max) : fallback);

/** Settings arrive from other people's browsers and imported files, so every value is checked before use. */
export function cleanMeta(raw: Record<string, unknown>): Meta {
  const d = DEFAULT_META;
  return {
    title: str(raw.title, 200, d.title).trim() || d.title,
    pageSize: raw.pageSize === 'Letter' ? 'Letter' : 'A4',
    landscape: raw.landscape === true,
    marginTop: num(raw.marginTop, 0, 100, d.marginTop), marginRight: num(raw.marginRight, 0, 80, d.marginRight),
    marginBottom: num(raw.marginBottom, 0, 100, d.marginBottom), marginLeft: num(raw.marginLeft, 0, 80, d.marginLeft),
    header: str(raw.header, 500, ''), footer: str(raw.footer, 500, ''),
    pageNumbers: (['none', 'left', 'center', 'right'] as const).find((p) => p === raw.pageNumbers) ?? 'none',
    pageTotal: raw.pageTotal === true, pageFrom: typeof raw.pageFrom === 'number' ? Math.round(num(raw.pageFrom, 0, 9999, 1)) : null,
    firstOwn: raw.firstOwn === true, firstHeader: str(raw.firstHeader, 500, ''), firstFooter: str(raw.firstFooter, 500, ''), firstNumber: raw.firstNumber === true,
    evenOwn: raw.evenOwn === true, evenHeader: str(raw.evenHeader, 500, ''), evenFooter: str(raw.evenFooter, 500, ''),
    edgeBold: raw.edgeBold === true, edgeItalic: raw.edgeItalic === true, edgeSize: num(raw.edgeSize, 6, 36, d.edgeSize), edgeColor: colorOf(raw.edgeColor, d.edgeColor), edgeLine: raw.edgeLine === true, logo: isAssetId(raw.logo) ? raw.logo : null, logoHeight: num(raw.logoHeight, 3, 80, d.logoHeight),
    watermark: str(raw.watermark, 60, '').replace(/\s+/g, ' '), watermarkFlat: raw.watermarkFlat === true, watermarkColor: colorOf(raw.watermarkColor, d.watermarkColor), watermarkPicture: isAssetId(raw.watermarkPicture) ? raw.watermarkPicture : null, watermarkWide: num(raw.watermarkWide, 10, 200, d.watermarkWide), watermarkPale: raw.watermarkPale !== false, pageBorder: PAGE_BORDERS.find((b) => b === raw.pageBorder) ?? 'none', pageBorderColor: colorOf(raw.pageBorderColor, d.pageBorderColor),
    headingNumbers: HEADING_NUMBERS.find((s) => s === raw.headingNumbers) ?? 'none', lineNumbers: raw.lineNumbers === 'page' || raw.lineNumbers === 'all' ? raw.lineNumbers : 'none', lineEvery: Math.round(num(raw.lineEvery, 1, 100, 1)), tracking: raw.tracking === true, fillOnly: raw.fillOnly === true, columns: Math.round(num(raw.columns, 1, 3, 1)), citationStyle: CITE_STYLES.find((s) => s === raw.citationStyle) ?? 'apa',
    font: cleanFont(raw.font) ?? d.font,
    fontSize: num(raw.fontSize, 6, 72, d.fontSize),
  };
}

export const cleanFont = (v: unknown): string | null => (typeof v === 'string' && /^[\p{L}\p{N} _-]{1,60}$/u.test(v) ? v : null);

export function* walk(node: Node): Generator<Node> {
  yield node;
  for (const child of node.content ?? []) yield* walk(child);
}

const BLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'tableRow', 'pageBreak', 'sectionBreak', 'horizontalRule', 'tableOfContents', 'wordIndex']);
/** A diagram is kept in the place of a chart; what it is kept as begins with its form. */
export const isDiagram = (data: unknown): data is string => typeof data === 'string' && data.startsWith('{"form":');
/** The words of a chart: its title, its series and its points. Those of a diagram are its list. */
export function chartWords(data: unknown): string {
  let c: { title?: unknown; grid?: unknown; words?: unknown } | null = null; try { c = typeof data === 'string' && data.length < 1_000_000 ? JSON.parse(data) : null; } catch { /* Then it has no words. */ }
  if (isDiagram(data)) return typeof c?.words === 'string' ? c.words.replace(/\s+/g, ' ').trim().slice(0, 5000) : '';
  const rows = (Array.isArray(c?.grid) ? c.grid : []).filter(Array.isArray) as unknown[][]; return [c?.title, ...(rows[0] ?? []), ...rows.slice(1).map((r) => r[0])].filter((s): s is string => typeof s === 'string' && !!s.trim()).join(' ').slice(0, 5000);
}
/** The words of a document, for search and previews. */
export function plainText(node: Node): string {
  // Pieces, joined at the end: looking at the end of one growing text again and again makes long documents slow.
  const out: string[] = [], add = (s: string) => { if (s) out.push(s); }; let shown: Map<Node, string> | undefined;
  const visit = (n: Node) => {
    // Words someone suggested taking out no longer count.
    if (n.marks?.some((m) => m.type === 'deletion')) return;
    if (n.text) add(n.text);
    else if (n.type === 'equation') add(equationText(n.attrs?.source));
    else if (n.type === 'chart') { const words = chartWords(n.attrs?.data); if (words) add(` ${words} `); }
    else if (n.type === 'entry') add(entryText(cleanEntry(n.attrs)));
    else if (n.type === 'field') add(fieldText(n.attrs));
    // Numbers and references are known only within a whole document.
    else if (n.type === 'counter' || n.type === 'crossRef') add(node.type === 'doc' ? (shown ??= shownIn(node)).get(n) ?? '' : n.type === 'counter' ? cleanLabel(n.attrs?.label) : '');
    else if (n.type === 'hardBreak') add('\n');
    n.content?.forEach(visit);
    if (BLOCKS.has(n.type) && !out.at(-1)?.endsWith('\n')) add('\n');
  };
  visit(node);
  return out.join('').trim();
}

export interface OutlineItem { level: number; text: string; /** Its number, when headings count themselves. */ number?: string }
export const outline = (doc: Node, style: HeadingNumbers = 'none'): OutlineItem[] => { const numbers = headingNumbers(doc, style); return [...walk(doc)].filter((n) => n.type === 'heading').map((n) => ({ level: Number(n.attrs?.level) || 1, text: plainText(n), ...(numbers.has(n) ? { number: numbers.get(n)! } : {}) })).filter((h) => h.text); };

/** The pictures a document uses. Each is named by the SHA-256 of its bytes. */
export const assetsOf = (doc: Node, meta?: Partial<Pick<Meta, 'logo' | 'watermarkPicture'>>): string[] => [...new Set([...[...walk(doc)].filter((n) => n.type === 'image').map((n) => n.attrs?.asset), meta?.logo, meta?.watermarkPicture].filter(isAssetId))];
export const isAssetId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

/** Links in documents may only open the web, mail or phone. Anything else (javascript:, file:) is dropped. */
export function safeLink(href: unknown): string | null {
  if (typeof href !== 'string') return null;
  const clean = href.trim();
  return /^(https?:\/\/|mailto:|tel:)/i.test(clean) ? clean : null;
}

export { compare } from './compare.ts';
export { EDGES, ROWS, reshaped, shapeBefore, shapeKey, shapeOf, sign, signed, styleBefore, styleKey, styleMarks, STYLE_MARKS, type Shape, type Signed } from './restyle.ts';
export { CITE_STYLES, cited, cleanSource, readBibtex, SOURCE_KINDS, sourcesOf, type Cited, type CiteStyle, type Run, type Source, type SourceKind } from './cite.ts';
import { fieldText } from './merge.ts';
export { choiceOf, fieldFor, fieldsOf, fieldText, holds, picks, type RowPick, letterFor, merge, needsValue, peopleOf, TESTS, valueOf, type Choice, type Condition, type Person, type Test } from './merge.ts';
export { addressFrom, ENVELOPES, LABELS, linesFor, onSheets, wrongSheet, type LabelSheet } from './labels.ts';

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];
/** Reads the type from the bytes themselves; a file's name or declared type is not trusted. */
export function imageType(b: Uint8Array): ImageType | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}
/** Sounds and videos a browser can play, with the ending their files have. */
export const MEDIA_TYPES = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/ogg': 'ogv', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/ogg': 'ogg' } as const;
export type MediaType = keyof typeof MEDIA_TYPES;
/** Like `imageType`, for sound and video. A recording of only sound in a WebM file is still called a video here: its header does not say so early enough. */
export function mediaType(b: Uint8Array): MediaType | null {
  const word = (at: number, n = 4) => String.fromCharCode(...b.subarray(at, at + n));
  if (word(4) === 'ftyp') { const brand = word(8); return /^(avif|avis|heic|heix|hevc|heif|mif1|msf1|crx )$/.test(brand) ? null : /^M4[AB] $/.test(brand) ? 'audio/mp4' : brand === 'qt  ' ? 'video/quicktime' : 'video/mp4'; }
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return word(0, 64).includes('webm') ? 'video/webm' : null;
  if (word(0) === 'RIFF' && word(8) === 'WAVE') return 'audio/wav';
  if (word(0) === 'OggS') return word(28, 7).includes('theora') ? 'video/ogg' : 'audio/ogg';
  if (word(0, 3) === 'ID3') return 'audio/mpeg';
  // A sound without a label starts with eleven set bits, then its version and the number of its layer.
  return b[0] === 0xff && (b[1]! & 0xe0) === 0xe0 && (b[1]! & 0x18) !== 0x08 && (b[1]! & 0x06) === 0x02 && (b[2]! & 0xf0) !== 0xf0 && (b[2]! & 0x0c) !== 0x0c ? 'audio/mpeg' : null;
}
/** Width and height in pixels from the file header, or null when it cannot be read. */
export function imageSize(b: Uint8Array): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), type = imageType(b);
  try {
    if (type === 'image/png') return [v.getUint32(16), v.getUint32(20)];
    if (type === 'image/gif') return [v.getUint16(6, true), v.getUint16(8, true)];
    if (type === 'image/jpeg') {
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1]!;
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
        i += m === 0xff ? 1 : (m >= 0xd0 && m <= 0xd9) || m === 1 ? 2 : 2 + v.getUint16(i + 2);
      }
    }
    if (type === 'image/webp') {
      const kind = String.fromCharCode(...b.slice(12, 16));
      if (kind === 'VP8X') return [1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(27, true) & 0xffffff)];
      if (kind === 'VP8 ') return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
      if (kind === 'VP8L') { const n = v.getUint32(21, true); return [1 + (n & 0x3fff), 1 + ((n >> 14) & 0x3fff)]; }
    }
  } catch { /* cut-off file */ }
  return null;
}
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
