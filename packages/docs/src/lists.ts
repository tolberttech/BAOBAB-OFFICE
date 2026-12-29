/** The signs of lists, and headings that count themselves: 1, 1.1, 1.1.1. */
import { walk, type Node } from './index.ts';

export const BULLETS = ['–', '➤', '✓', '■', '○'] as const;
/** The sign of a list without numbers, or null for the usual ones, which change with every step inwards. */
export const bulletOf = (v: unknown): string | null => BULLETS.find((b) => b === v) ?? null;
/** What stands around the number of a list: “1.” when null, “1)” or “(1)”. */
export const CLOSES = [')', '()'] as const;
export const closeOf = (v: unknown): (typeof CLOSES)[number] | null => CLOSES.find((c) => c === v) ?? null;

export const HEADING_NUMBERS = ['none', 'decimal', 'letters', 'roman'] as const;
export type HeadingNumbers = (typeof HEADING_NUMBERS)[number];
export type NumberForm = 'decimal' | 'upperRoman' | 'lowerRoman' | 'upperLetter' | 'lowerLetter';
/** The form of each level. In the first two every number tells those above it as well. */
export const HEADING_FORMS: Record<Exclude<HeadingNumbers, 'none'>, { forms: NumberForm[]; chain: boolean }> = {
  decimal: { forms: ['decimal', 'decimal', 'decimal', 'decimal', 'decimal', 'decimal'], chain: true }, letters: { forms: ['upperLetter', 'decimal', 'decimal', 'decimal', 'decimal', 'decimal'], chain: true }, roman: { forms: ['upperRoman', 'upperLetter', 'decimal', 'lowerLetter', 'lowerRoman', 'decimal'], chain: false },
};
const ROMAN: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
/** After Z comes AA, then BB, as in Word. */
export function numberIn(form: NumberForm, n: number): string { if (form === 'decimal') return String(n); let s = ''; if (/Letter/.test(form)) s = String.fromCharCode(65 + ((n - 1) % 26)).repeat(Math.floor((n - 1) / 26) + 1); else for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; } return /^lower/.test(form) ? s.toLowerCase() : s; }
/** The numbers of headings one after the other. A level that was left out counts as the first of its kind. */
export function headingCounter(style: HeadingNumbers): (level: number, plain?: unknown) => string {
  const counts = [0, 0, 0, 0, 0, 0]; if (style === 'none') return () => ''; const { forms, chain } = HEADING_FORMS[style];
  return (level, plain) => { if (plain) return ''; const i = Math.min(6, Math.max(1, level)) - 1; counts[i]!++; counts.fill(0, i + 1); for (let k = 0; k < i; k++) counts[k] ||= 1; return chain ? forms.slice(0, i + 1).map((f, k) => numberIn(f, counts[k]!)).join('.') : `${numberIn(forms[i]!, counts[i]!)}.`; };
}
export function headingNumbers(doc: Node, style: HeadingNumbers): Map<Node, string> { const out = new Map<Node, string>(), count = headingCounter(style); if (style !== 'none') for (const n of walk(doc)) if (n.type === 'heading') { const s = count(Number(n.attrs?.level) || 1, n.attrs?.plain); if (s) out.set(n, s); } return out; }
