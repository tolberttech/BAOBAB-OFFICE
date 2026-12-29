/** What lies behind or around the text of every page: a word such as “Draft”, and a border. */
import type { Meta, Node } from './index.ts';

export const PAGE_BORDERS = ['none', 'single', 'thick', 'double', 'dashed', 'dotted'] as const;
export type PageBorder = (typeof PAGE_BORDERS)[number];
/** How far the border is from the edge of the paper, and how wide its line is, in millimetres. */
export const BORDER_AT = 8.5, BORDER_WIDE: Record<PageBorder, number> = { none: 0, single: 0.35, thick: 1, double: 1, dashed: 0.5, dotted: 0.6 };
/** The size of the word on a text area of this size, in millimetres: across the page, or from corner to corner. */
export function watermarkSize(text: string, wide: number, high: number, flat: boolean): { w: number; h: number } { const n = Math.max(3, [...text].length) * 0.46, room = flat ? Math.min(wide, high * 4) : Math.min(wide, high) * Math.SQRT2, h = Math.min(60, flat ? room / n : room / (n + 1)); return { w: Math.round(n * h * 10) / 10, h: Math.round(h * 10) / 10 }; }
/** How many lines high the first letter of a paragraph is, or null. */
export const dropOf = (n: Node): number | null => { const d = n.attrs?.drop; return n.type === 'paragraph' && typeof d === 'number' && d >= 2 && d <= 5 ? Math.round(d) : null; };
/** The letter that stands large, with the marks before it, such as an opening quote. */
export const FIRST_LETTER = /^[\p{Ps}\p{Pi}\p{Po}]*[\p{L}\p{N}]\p{M}*/u;
const escaped = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** Both as a drawing of the whole page, or null when there is nothing. `cut` leaves out that much at each side: top, right, bottom, left. */
export function sheetSvg(meta: Meta, [w, h]: [number, number], margins: [number, number, number, number], cut: [number, number, number, number] = [0, 0, 0, 0]): string | null {
  const text = meta.watermark.trim(), b = meta.pageBorder; if (!text && b === 'none') return null; const [mt, mr, mb, ml] = margins, wide = Math.max(20, w - ml - mr), high = Math.max(20, h - mt - mb), x = ml + wide / 2, y = mt + high / 2, size = watermarkSize(text, wide, high, meta.watermarkFlat), line = BORDER_WIDE[b], c = meta.pageBorderColor;
  const rect = (at: number, thick: number, more = '') => `<rect x="${at}" y="${at}" width="${w - at * 2}" height="${h - at * 2}" fill="none" stroke="${c}" stroke-width="${thick}"${more}/>`, frame = b === 'none' ? '' : b === 'double' ? rect(BORDER_AT, 0.3) + rect(BORDER_AT + 0.9, 0.3) : rect(BORDER_AT, line, b === 'dashed' ? ' stroke-dasharray="2.4 1.6"' : b === 'dotted' ? ' stroke-dasharray="0 1.4" stroke-linecap="round"' : '');
  const word = text ? `<text x="${x}" y="${y}"${meta.watermarkFlat ? '' : ` transform="rotate(-45 ${x} ${y})"`} dy="0.33em" text-anchor="middle" textLength="${size.w}" lengthAdjust="spacingAndGlyphs" font-family="Carlito, Calibri, Arial, sans-serif" font-size="${size.h / 1.05}" fill="${meta.watermarkColor}" fill-opacity="0.5">${escaped(text)}</text>` : '';
  const [ct, cr, cb, cl] = cut; return `<svg xmlns="http://www.w3.org/2000/svg" width="${w - cl - cr}mm" height="${h - ct - cb}mm" viewBox="${cl} ${ct} ${w - cl - cr} ${h - ct - cb}">${frame}${word}</svg>`;
}
