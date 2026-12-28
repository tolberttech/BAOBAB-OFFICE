/** Mail merge: one document with fields, and a list of people, make a letter for each of them. */
import { partOf, walk, type Meta, type Node } from './index.ts';

export type Person = Record<string, string>;
const same = (s: string) => s.trim().toLowerCase().replace(/[\s_]+/g, ' ');
export const valueOf = (p: Person, name: string): string | undefined => { const want = same(name), k = Object.keys(p).find((x) => same(x) === want); return k === undefined ? undefined : p[k]; };
export const fieldsOf = (doc: Node): string[] => [...new Map([...walk(doc)].filter((n) => n.type === 'field').map((n) => String(n.attrs?.name ?? '')).map((n) => [same(n), n])).values()];

/** Reads rows of text as a list of people. The first row holds the names of the columns. */
export function peopleOf(rows: string[][]): { columns: string[]; people: Person[] } {
  const head = rows.findIndex((r) => r.some((c) => c.trim())); if (head < 0) return { columns: [], people: [] };
  const columns = rows[head]!.map((c) => c.trim().slice(0, 100)), kept = columns.map((c, i) => [c, i] as const).filter(([c], i) => c && columns.indexOf(c) === i);
  return { columns: kept.map(([c]) => c), people: rows.slice(head + 1).filter((r) => r.some((c) => c.trim())).map((r) => Object.fromEntries(kept.map(([c, i]) => [c, (r[i] ?? '').trim()]))) };
}

function fill(n: Node, person: Person): Node[] {
  if (n.type === 'field') {
    const marks = n.marks?.length ? { marks: n.marks } : {}, lines = (valueOf(person, String(n.attrs?.name ?? '')) ?? '').split(/\r?\n/);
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
