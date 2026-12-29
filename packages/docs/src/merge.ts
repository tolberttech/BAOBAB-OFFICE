/** Mail merge: one document with fields, and a list of people, make a letter for each of them. */
import { partOf, walk, type Meta, type Node } from './index.ts';

export type Person = Record<string, string>;
const same = (s: string) => s.trim().toLowerCase().replace(/[\s_]+/g, ' ');
export const valueOf = (p: Person, name: string): string | undefined => { const want = same(name), k = Object.keys(p).find((x) => same(x) === want); return k === undefined ? undefined : p[k]; };
export const fieldsOf = (doc: Node): string[] => [...new Map([...walk(doc)].filter((n) => n.type === 'field').flatMap((n) => { const c = choiceOf(n.attrs); return [String(n.attrs?.name ?? ''), ...(c ? [...`${c.yes} ${c.no}`.matchAll(/\{([^{}]{1,100})\}/g)].map((m) => m[1]!) : [])]; }).map((n) => [same(n), n])).values()];

/** What a row of the list must be like. `has`: the words are in it somewhere. */
export const TESTS = ['is', 'not', 'has', 'filled', 'empty', 'more', 'less'] as const;
export type Test = (typeof TESTS)[number];
export interface Condition { name: string; test: Test; value: string }
/** A field that writes `yes` or `no`, whatever its column says. In both, {Name} stands for a column. */
export interface Choice extends Condition { yes: string; no: string }
export const needsValue = (t: Test) => t !== 'filled' && t !== 'empty';
const number = (s: string) => { const x = s.trim().replace(/[\s\u00a0\u202f]/g, '').replace(/,(?=\d{3}(?:\D|$))/g, ''); return /^[+-]?(\d+\.?\d*|\.\d+)%?$/.test(x) ? parseFloat(x) : null; };
export function holds(p: Person, c: Condition): boolean {
  const a = (valueOf(p, c.name) ?? '').trim(), b = c.value.trim(), x = number(a), y = number(b), low = (s: string) => s.normalize('NFC').toLowerCase(), equal = x !== null && y !== null ? x === y : low(a) === low(b);
  switch (c.test) {
    case 'is': return equal; case 'not': return !equal; case 'has': return !!b && low(a).includes(low(b)); case 'filled': return !!a; case 'empty': return !a;
    // Days such as 2026-03-01 compare as words do. A number and a word do not compare.
    default: { if (!a || (x === null) !== (y === null)) return false; const d = x !== null ? x - y! : low(a) < low(b) ? -1 : low(a) > low(b) ? 1 : 0; return c.test === 'more' ? d > 0 : d < 0; }
  }
}
/** Several conditions at once: all of them, or at least one. */
export interface RowPick { how: 'all' | 'any'; list: Condition[] }
export const picks = (p: Person, c: RowPick): boolean => (c.how === 'all' ? c.list.every((x) => holds(p, x)) : c.list.some((x) => holds(p, x)));
/** The condition of a field, or null when it simply shows its column. */
export function choiceOf(attrs: Record<string, any> | undefined): Choice | null {
  const test = attrs?.test as Test; if (!TESTS.includes(test)) return null; const s = (v: unknown, n: number) => String(v ?? '').slice(0, n);
  return { name: s(attrs?.name, 100), test, value: s(attrs?.value, 500), yes: s(attrs?.yes, 5000), no: s(attrs?.no, 5000) };
}
const SIGNS: Record<Test, string> = { is: ' =', not: ' ≠', has: ' ∋', filled: ' ✓', empty: ' ∅', more: ' >', less: ' <' };
/** A field as it stands in the text when no person is chosen. */
export const fieldText = (attrs: Record<string, any> | undefined): string => { const c = choiceOf(attrs); return c ? `«${c.name}${SIGNS[c.test]}${needsValue(c.test) ? ` ${c.value}` : ''}: ${c.yes || '–'} | ${c.no || '–'}»` : `«${String(attrs?.name ?? '')}»`; };
/** The words of a field for one person. */
export function fieldFor(attrs: Record<string, any> | undefined, p: Person): string | undefined {
  const c = choiceOf(attrs); if (!c) return valueOf(p, String(attrs?.name ?? ''));
  return (holds(p, c) ? c.yes : c.no).replace(/\{([^{}]{1,100})\}/g, (all, name: string) => valueOf(p, name) ?? all);
}

/** Reads rows of text as a list of people. The first row holds the names of the columns. */
export function peopleOf(rows: string[][]): { columns: string[]; people: Person[] } {
  const head = rows.findIndex((r) => r.some((c) => c.trim())); if (head < 0) return { columns: [], people: [] };
  const columns = rows[head]!.map((c) => c.trim().slice(0, 100)), kept = columns.map((c, i) => [c, i] as const).filter(([c], i) => c && columns.indexOf(c) === i);
  return { columns: kept.map(([c]) => c), people: rows.slice(head + 1).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(kept.map(([c, i]) => [c, (r[i] ?? '').trim()]))) };
}

function fill(n: Node, person: Person): Node[] {
  if (n.type === 'field') {
    const marks = n.marks?.length ? { marks: n.marks } : {}, lines = (fieldFor(n.attrs, person) ?? '').split(/\r?\n/);
    return lines.flatMap((text, i): Node[] => [...(i ? [{ type: 'hardBreak' }] : []), ...(text ? [{ type: 'text', text, ...marks }] : [])]);
  }
  if (!n.content) return [n];
  const content = n.content.flatMap((c) => fill(c, person)), blank = (c: Node) => !(c.text ?? 'x').trim();
  // A line that held only fields and is now empty, such as a second line of an address, is left out.
  if (n.type === 'paragraph' && content.every(blank) && n.content.some((c) => c.type === 'field')) return [];
  return [{ ...n, content: content.length || n.type === 'paragraph' || n.type === 'heading' ? content : [{ type: 'paragraph' }] }];
}
const quiet = (n: Node): Node => ({ ...n, ...(n.marks ? { marks: n.marks.filter((m) => m.type !== 'comment') } : {}), ...(n.content ? { content: n.content.map(quiet) } : {}) });

export const letterFor = (doc: Node, person: Person): Node => { const [made] = fill(quiet(doc), person); return made!.content!.length ? made! : { type: 'doc', content: [{ type: 'paragraph' }] }; };
/** All letters in one document, each on a new page. Letters with parts of their own need the settings of the last part, `meta`. */
export const merge = (doc: Node, people: Person[], meta?: Meta): Node => ({ type: 'doc', content: people.length ? people.flatMap((p, i) => [...(i ? [meta && doc.content?.some((n) => n.type === 'sectionBreak') ? { type: 'sectionBreak', attrs: { part: partOf(meta), here: false } } : { type: 'pageBreak' }] : []), ...letterFor(doc, p).content!]) : [{ type: 'paragraph' }] });
