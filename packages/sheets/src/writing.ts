/**
 * How a person writes numbers and dates. A file always keeps them in one way, 1234.5 and =SUM(A1,2.5), so that everybody can share it.
 * Someone who writes 1 234,5 and =SUM(A1;2,5) sees and types that instead: the words are changed only on their way to and from the screen.
 */
import { isDateFormat, readNumber, type Shown, type Value } from './values.ts';

export interface Writing { /** 1 234,5 instead of 1,234.5 */ comma: boolean; /** The language of the names of months and days. */ lang: string }
let now: Writing = { comma: false, lang: 'en' };
export const setWriting = (w: Writing) => { now = w; };
export const writing = () => now;

// ---- Months and days ---------------------------------------------------------------------------------------------------------------
type Names = { long: string[]; short: string[]; days: string[]; shortDays: string[] };
const made = new Map<string, Names>();
function names(lang: string): Names {
  let n = made.get(lang); if (n) return n; const list = (o: Intl.DateTimeFormatOptions, count: number, at: (i: number) => number) => { const f = new Intl.DateTimeFormat(lang, { ...o, timeZone: 'UTC' }); return Array.from({ length: count }, (_, i) => f.format(at(i))); };
  const month = (i: number) => Date.UTC(2023, i, 15), day = (i: number) => Date.UTC(2023, 0, 1 + i); made.set(lang, n = { long: list({ month: 'long' }, 12, month), short: list({ month: 'short' }, 12, month), days: list({ weekday: 'long' }, 7, day), shortDays: list({ weekday: 'short' }, 7, day) }); return n;
}
const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f.]/g, '').toLowerCase();
const DATE_WORD = /[A-Z][a-z]{2,8}/g;
/** The names of months and days in a date, in the person's language. */
function dateWords(text: string, nf: string, lang: string): string {
  const en = names('en'), own = names(lang), may = /mmmm/i.test(nf);
  return text.replace(DATE_WORD, (w) => { let i = en.long.indexOf(w); if (i >= 0) return i === 4 && !may ? own.short[4]! : own.long[i]!; i = en.short.indexOf(w); if (i >= 0) return own.short[i]!; i = en.days.indexOf(w); if (i >= 0) return own.days[i]!; i = en.shortDays.indexOf(w); return i >= 0 ? own.shortDays[i]! : w; });
}
/** 3 mars 2026 and 3 févr. become 3 Mar 2026 and 3 Feb, which are read as dates. */
function readMonth(text: string, lang: string): string {
  const m = /^(\d{1,2})(?:er|\.)?[ -](\p{L}{3,12})\.?([ -]+\d{2,4})?((?:[ T]\d{1,2}:\d.*)?)$/u.exec(text.trim()); if (!m) return text;
  const own = names(lang), w = flat(m[2]!), fits = own.long.map((x, i) => (flat(x).startsWith(w) || flat(own.short[i]!) === w ? i : -1)).filter((i) => i >= 0); return fits.length === 1 ? `${m[1]} ${names('en').long[fits[0]!]!.slice(0, 3)}${m[3] ? ` ${m[3].trim().replace(/^-+/, '')}` : ''}${m[4]}` : text;
}

// ---- What is shown -----------------------------------------------------------------------------------------------------------------
/** A narrow space that does not break, as in 1 234 567. */
const GAP = '\u202f';
/** Changes the signs of a shown number. */
export const numberSigns = (text: string, w = now): string => (w.comma ? text.replace(/\d[\d,]*(?:\.\d*)?|\.\d+/g, (x) => x.replaceAll(',', GAP).replace('.', ',')) : text);
/** What was made by show(), in the person's own writing. */
export function said(shown: Shown, v: Value, nf?: string, w = now): Shown {
  if (typeof v !== 'number' || (!w.comma && w.lang === 'en')) return shown;
  if (isDateFormat(nf)) return w.lang === 'en' ? shown : { ...shown, text: dateWords(shown.text, nf!, w.lang) };
  return w.comma ? { ...shown, text: numberSigns(shown.text, w) } : shown;
}

// ---- What is typed -----------------------------------------------------------------------------------------------------------------
/** Goes through a formula, leaving texts, names, places and columns of tables as they are. */
function each(source: string, number: RegExp, change: (piece: string, inBraces: boolean) => string): string {
  let out = '', i = 0; const open: string[] = [];
  while (i < source.length) {
    const rest = source.slice(i), ch = rest[0]!; let m = /^(?:"(?:[^"]|"")*"?|'(?:[^']|'')*'?|[\p{L}_$][\p{L}\p{N}_.$]*)/u.exec(rest);
    if (m) { out += m[0]; i += m[0].length; continue; }
    if (ch === '[') { let depth = 0, k = 0; for (; k < rest.length; k++) { if (rest[k] === "'") k++; else if (rest[k] === '[') depth++; else if (rest[k] === ']' && !--depth) { k++; break; } } out += rest.slice(0, k); i += Math.min(k, rest.length); continue; }
    if ((m = number.exec(rest))) { out += change(m[0], false); i += m[0].length; if ((m = /^[eE][+-]?\d+/.exec(source.slice(i)))) { out += m[0]; i += m[0].length; } continue; }
    if (ch === '(' || ch === '{') open.push(ch); else if (ch === ')' || ch === '}') open.pop();
    out += /[,;\\]/.test(ch) ? change(ch, open.at(-1) === '{') : ch; i++;
  }
  return out;
}
const formulaOut = (f: string) => each(f, /^(?:\d+\.\d*|\.\d+|\d+)/, (x, braces) => (x === ',' ? (braces ? '\\' : ';') : /\d/.test(x) ? x.replace('.', ',') : x));
const formulaIn = (f: string) => each(f, /^(?:\d+[,.]\d+|\d+)/, (x, braces) => (x === '\\' && braces ? ',' : x === ';' && !braces ? ',' : /\d/.test(x) ? x.replace(',', '.') : x));

/** What the formula bar shows, in the person's own writing. `number` when the cell holds a number. */
export const inputOut = (text: string, number: boolean, w = now): string => (!w.comma ? text : text.startsWith('=') ? `=${formulaOut(text.slice(1))}` : number ? text.replace('.', ',') : text);
/** A limit or value of a rule, which is kept as it would be typed. */
export const limitOut = <T extends string | undefined>(text: T): T | string => (text === undefined ? text : inputOut(text, /^[^\p{L}]*$/u.test(text) && !!readNumber(text)));
/** What a person typed, in the way a file keeps it. */
export function inputIn(text: string, w = now): string {
  if (text.startsWith("'")) return text;
  if (text.startsWith('=')) return w.comma && text.length > 1 ? `=${formulaIn(text.slice(1))}` : text;
  if (w.lang !== 'en') { const d = readMonth(text, w.lang); if (d !== text) return d; }
  if (!w.comma) return text;
  // One number, perhaps with a sign, a currency or % around it.
  const m = /^([^\d,]*?)((?:\d|,\d)(?:[\d., \u00a0\u202f']*\d|,)?,?)([^\d]*)$/.exec(text.trim()); if (!m) return text;
  const n = m[2]!, spaced = /^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:,\d*)?$/.test(n), dotted = /^\d{1,3}(?:\.\d{3})+,\d*$/.test(n); if (!spaced && !dotted && !/^\d*,\d*$/.test(n)) return text;
  const kept = `${m[1]}${n.replace(/[. \u00a0\u202f]/g, '_').replace(',', '.').replaceAll('_', ',')}${m[3]}`; return readNumber(kept) ? kept : text;
}
