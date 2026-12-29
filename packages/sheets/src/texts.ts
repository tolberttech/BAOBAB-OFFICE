/**
 * Text that a formula makes out of numbers and dates, as with & or TEXT, and numbers a formula reads out of text.
 * How that is written belongs to the file and not to the reader: the text is a value that other formulas use, so it must be the same for everybody.
 */
import SSF from 'ssf';
import { inputIn, said, type Writing } from './writing.ts';
import { isDateFormat, numberText, readNumber, valueText, type Value } from './values.ts';

/** `point` is 1,234.5 and March, `comma` is 1 234,5 and March, `fr` is 1 234,5 and mars. */
export type Texts = 'point' | 'comma' | 'fr';
export const TEXTS: Record<Texts, Writing> = { point: { comma: false, lang: 'en' }, comma: { comma: true, lang: 'en' }, fr: { comma: true, lang: 'fr' } };
export const cleanTexts = (v: unknown): Texts => (v === 'comma' || v === 'fr' ? v : 'point');
let now = TEXTS.point;
/** Works something out the way one file writes. */
export function writingAs<T>(w: Texts, f: () => T): T { const before = now; now = TEXTS[w]; try { return f(); } finally { now = before; } }

export const textOf = (v: Value): string => (typeof v === 'number' && now.comma ? numberText(v).replace('.', ',') : valueText(v));
export const readText = (s: string) => (now === TEXTS.point ? readNumber(s) : readNumber(inputIn(s.trim(), now), true));
/** 1,234.5 made by the program itself, in the way of the file. */
export const written = (s: string): string => (now.comma ? s.replaceAll(',', '\u202f').replace('.', ',') : s);

/** The # and 0 of one number. #,##0 and 0.00 are the English way and stay; # ##0,00 becomes #,##0.00. */
function plainNumbers(n: string): string {
  if (n.includes('.') || /^#(?:,##)*,##0$/.test(n)) return n;
  return n.replace(/[ \u00a0\u202f]/g, '_').replace(',', '.').replaceAll('_', ',');
}
/** People who write with a comma also write formats that way: # ##0,00 and, in French, jj/mm/aaaa. Formats in the English way go on working. */
function plainFormat(nf: string): string {
  if (!now.comma) return nf;
  return nf.replace(/"[^"]*"|\\.|\[[^\]]*\]|[^"\\[]+/g, (x) => {
    if (/^["\\[]/.test(x)) return x;
    if (now.lang === 'fr') x = /standard/i.test(x) ? x.replace(/standard/gi, 'General') : /general/i.test(x) ? x : x.replace(/j/gi, 'd').replace(/a{4}|a{2}/gi, (y) => 'y'.repeat(y.length));
    return x.replace(/[#0?](?:[#0?., \u00a0\u202f]*[#0?])?/g, plainNumbers);
  });
}
export function formatted(v: number | string, nf: string): string {
  const f = plainFormat(nf).slice(0, 255), text = SSF.format(f, v);
  return typeof v === 'number' ? said({ text }, v, isDateFormat(f) ? f : undefined, now).text : text;
}
