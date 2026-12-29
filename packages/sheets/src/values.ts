/** Values inside formulas, Excel's date numbers, and reading what people type. */
import SSF from 'ssf';
import { type Scalar } from './model.ts';

export type ErrorCode = '#DIV/0!' | '#N/A' | '#NAME?' | '#NULL!' | '#NUM!' | '#REF!' | '#VALUE!' | '#CYCLE!' | '#SPILL!';
/** An error as a value. Being an object, it cannot be confused with text that looks the same. */
export class FormulaError { readonly code: ErrorCode; constructor(code: ErrorCode) { this.code = code; } }
const errors = new Map<string, FormulaError>();
export const err = (code: ErrorCode): FormulaError => { let e = errors.get(code); if (!e) errors.set(code, e = new FormulaError(code)); return e; };
export const ERROR_CODES: ErrorCode[] = ['#DIV/0!', '#N/A', '#NAME?', '#NULL!', '#NUM!', '#REF!', '#VALUE!'];
export type Value = Scalar | null | FormulaError;
export const isError = (v: unknown): v is FormulaError => v instanceof FormulaError;

// ---- Dates: days since 30 December 1899, with Excel's invented 29 February 1900 -------------------------------------

const DAY = 86_400_000, EPOCH = Date.UTC(1899, 11, 30);
export function serial(y: number, m: number, d: number): number {
  const date = new Date(0); date.setUTCFullYear(y, m - 1, d);
  const n = Math.round((date.getTime() - EPOCH) / DAY);
  return n < 61 ? n - 1 : n;
}
export function fromSerial(n: number): { y: number; m: number; d: number; day: number } {
  const whole = Math.floor(n);
  if (whole === 60) return { y: 1900, m: 2, d: 29, day: 3 };
  if (whole === 0) return { y: 1900, m: 1, d: 0, day: 6 };
  const t = new Date(EPOCH + (whole < 60 ? whole + 1 : whole) * DAY);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), day: whole < 60 ? (whole + 6) % 7 : t.getUTCDay() };
}
export const nowSerial = (now = new Date()) => serial(now.getFullYear(), now.getMonth() + 1, now.getDate()) + (now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds()) / 86_400;

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const real = (y: number, m: number, d: number): number | null => { if (y < 100) y += y < 30 ? 2000 : 1900; if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > new Date(Date.UTC(y, m, 0)).getUTCDate()) return null; return serial(y, m, d); };
/** Whether 3/4 means 3 April. Follows the device, as most of the world outside the United States writes the day first. */
export const dayFirst = (() => { try { const p = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric' }).formatToParts(new Date()); return p.findIndex((x) => x.type === 'day') < p.findIndex((x) => x.type === 'month'); } catch { return true; } })();

function parseDate(s: string, first: boolean): { n: number; nf: string } | null {
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s), n: number | null;
  if (m) { n = real(+m[1]!, +m[2]!, +m[3]!); return n === null ? null : { n, nf: 'yyyy-mm-dd' }; }
  m = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/.exec(s);
  if (m) { n = first ? real(+m[4]!, +m[3]!, +m[1]!) : real(+m[4]!, +m[1]!, +m[3]!); return n === null ? null : { n, nf: first ? 'dd/mm/yyyy' : 'mm/dd/yyyy' }; }
  m = /^(\d{1,2})[ -]([a-z]{3,9})\.?(?:[ ,-]+(\d{4}|\d{2}))?$/i.exec(s);
  const word = m ?? /^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/i.exec(s);
  if (word) {
    const [day, name] = m ? [word[1]!, word[2]!] : [word[2]!, word[1]!], month = MONTHS.findIndex((x) => name.toLowerCase().startsWith(x)) + 1;
    if (!month || !['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'][month - 1]!.startsWith(name.toLowerCase())) return null;
    n = real(word[3] ? +word[3] : new Date().getFullYear(), month, +day);
    return n === null ? null : { n, nf: word[3] ? 'd mmm yyyy' : 'd mmm' };
  }
  return null;
}
function parseTime(s: string): { n: number; nf: string } | null {
  const m = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d)(?:\.\d+)?)?(?:\s*([ap])m?)?$/i.exec(s);
  if (!m) return null;
  let h = +m[1]!;
  if (m[4]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0); }
  return { n: (h * 3600 + +m[2]! * 60 + +(m[3] ?? 0)) / 86_400, nf: m[4] ? 'h:mm AM/PM' : h > 23 ? (m[3] ? '[h]:mm:ss' : '[h]:mm') : m[3] ? 'hh:mm:ss' : 'hh:mm' };
}
/** Currencies people may type next to a number. Longer ones come first, so that GH₵ is not read as ₵. */
export const CURRENCIES: { sign: string; code: string; name: string; after?: boolean; decimals: number }[] = [
  { sign: 'GH₵', code: 'GHS', name: 'Ghanaian cedi', decimals: 2 }, { sign: 'KSh', code: 'KES', name: 'Kenyan shilling', decimals: 2 }, { sign: 'TSh', code: 'TZS', name: 'Tanzanian shilling', decimals: 0 }, { sign: 'USh', code: 'UGX', name: 'Ugandan shilling', decimals: 0 },
  { sign: 'FCFA', code: 'XOF', name: 'CFA franc', after: true, decimals: 0 }, { sign: 'Nfk', code: 'ERN', name: 'Eritrean nakfa', decimals: 2 }, { sign: 'FRw', code: 'RWF', name: 'Rwandan franc', decimals: 0 }, { sign: 'L$', code: 'LRD', name: 'Liberian dollar', decimals: 2 }, { sign: 'Le', code: 'SLE', name: 'Sierra Leonean leone', decimals: 2 },
  { sign: 'E£', code: 'EGP', name: 'Egyptian pound', decimals: 2 }, { sign: 'Br', code: 'ETB', name: 'Ethiopian birr', decimals: 2 }, { sign: 'DH', code: 'MAD', name: 'Moroccan dirham', after: true, decimals: 2 }, { sign: 'ZK', code: 'ZMW', name: 'Zambian kwacha', decimals: 2 },
  { sign: '₦', code: 'NGN', name: 'Nigerian naira', decimals: 2 }, { sign: 'R', code: 'ZAR', name: 'South African rand', decimals: 2 }, { sign: '$', code: 'USD', name: 'US dollar', decimals: 2 }, { sign: '€', code: 'EUR', name: 'Euro', decimals: 2 }, { sign: '£', code: 'GBP', name: 'British pound', decimals: 2 },
];
export function currencyFormat(c: { sign: string; after?: boolean; decimals: number }, decimals = c.decimals): string {
  const n = `#,##0${decimals ? `.${'0'.repeat(decimals)}` : ''}`, sign = c.sign === '$' ? '$' : `"${c.sign}"`, plain = c.after ? `${n} ${sign}` : `${sign}${n}`;
  return `${plain};-${plain}`;
}
const NUMBER = /^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d*)?(?:e[+-]?\d{1,3})?$/i;
/** A number written plainly or with thousands separators, or null. */
export function plainNumber(s: string): number | null {
  if (!/\d/.test(s) || !NUMBER.test(s)) return null;
  const n = Number(s.replaceAll(',', ''));
  return Number.isFinite(n) ? n : null;
}
/** What a person meant by some text: a number, date, time, amount of money, TRUE or FALSE, or simply text. `nf` is a fitting number format. */
export function readInput(text: string, first = dayFirst): { v: Scalar; nf?: string } {
  if (text.startsWith("'")) return { v: text.slice(1) };
  const s = text.trim();
  if (!s) return { v: text };
  if (/^(true|false)$/i.test(s)) return { v: s.toLowerCase() === 'true' };
  const n = readNumber(s, first);
  return n ? { v: n.n, ...(n.nf ? { nf: n.nf } : {}) } : { v: text };
}
export function readNumber(s: string, first = dayFirst): { n: number; nf?: string } | null {
  const plain = plainNumber(s);
  if (plain !== null) return { n: plain, ...(s.includes(',') ? { nf: s.includes('.') ? '#,##0.00' : '#,##0' } : {}) };
  if (!/\d/.test(s)) return null;
  if (s.endsWith('%')) { const p = plainNumber(s.slice(0, -1).trim()); return p === null ? null : { n: Number((p / 100).toPrecision(15)), nf: s.includes('.') ? '0.00%' : '0%' }; }
  const sign = /^([+-])/.exec(s)?.[1] ?? '', rest = sign ? s.slice(1).trim() : s;
  for (const c of CURRENCIES) for (const at of ['start', 'end'] as const) if (at === 'start' ? rest.startsWith(c.sign) : rest.endsWith(c.sign)) {
    const amount = (at === 'start' ? rest.slice(c.sign.length) : rest.slice(0, -c.sign.length)).trim(), p = /^[\d.]/.test(amount) ? plainNumber(amount) : null;
    if (p !== null) return { n: sign === '-' ? -p : p, nf: currencyFormat(c, amount.includes('.') ? 2 : 0) };
  }
  const date = parseDate(s, first) ?? parseTime(s);
  if (date) return date;
  const both = /^(.+?)[ T](\d{1,2}:\d.*)$/.exec(s), d = both && parseDate(both[1]!, first), t = both && parseTime(both[2]!);
  return d && t ? { n: d.n + t.n, nf: `${d.nf} hh:mm` } : null;
}

// ---- Showing values --------------------------------------------------------------------------------------------------

/** Up to 15 meaningful digits, which hides the noise of binary arithmetic: 0.1+0.2 is 0.3. */
export const numberText = (n: number): string => { const x = Number(n.toPrecision(15)); return Math.abs(x) >= 1e21 || (x !== 0 && Math.abs(x) < 1e-9) ? x.toExponential().toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2') : String(x); };
export const valueText = (v: Value): string => (v === null ? '' : typeof v === 'number' ? numberText(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : isError(v) ? v.code : v);
export const isDateFormat = (nf: string | undefined): boolean => { try { return !!nf && SSF.is_date(nf); } catch { return false; } };

const COLOURS: Record<string, string> = { red: '#c00000', blue: '#0000ff', green: '#008000', black: '#000000', magenta: '#c000c0', cyan: '#007c8a', yellow: '#8a6d00', white: '#ffffff' };
export interface Shown { text: string; color?: string }
/** The text of a value in a number format, and the colour the format asks for. */
export function show(v: Value, nf?: string): Shown {
  if (v === null || isError(v) || typeof v === 'boolean' || !nf || nf === 'General') return { text: typeof v === 'number' ? general(v) : valueText(v) };
  if (typeof v === 'string' && !nf.includes('@')) return { text: v };
  try {
    const text = SSF.format(nf.replace(/(?<=[dmy])\.(?=[dmy])/gi, '"."'), v), found = /\[(red|blue|green|black|magenta|cyan|yellow|white)\]/i.exec(section(nf, v))?.[1];
    return { text, ...(found ? { color: COLOURS[found.toLowerCase()]! } : {}) };
  } catch { return { text: isDateFormat(nf) ? '#####' : valueText(v) }; }
}
function section(nf: string, v: Value): string {
  const parts = nf.match(/(?:"[^"]*"|\\.|[^;])+/g) ?? [nf];
  return typeof v !== 'number' ? parts[3] ?? '' : v < 0 && parts[1] ? parts[1] : v === 0 && parts[2] ? parts[2] : parts[0]!;
}
const general = (n: number) => { const t = numberText(n); return t.replace(/[-.]/g, '').length <= 11 ? t : SSF.format('General', Number(n.toPrecision(15))); };
