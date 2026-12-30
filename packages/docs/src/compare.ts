/** Finds what changed between two documents and writes it down as suggested changes: accepting them all gives the new one, rejecting them all the old one. */
import { plainText, type Mark, type Node } from './index.ts';

const TEXT = new Set(['paragraph', 'heading']), ALONE = new Set(['pageBreak', 'sectionBreak', 'horizontalRule', 'tableOfContents', 'wordIndex', 'codeBlock']);

/** The longest run of equal items in both lists, as pairs of places. */
function common<T>(a: T[], b: T[], same: (x: T, y: T) => number): [number, number][] {
  let start = 0, endA = a.length, endB = b.length; const out: [number, number][] = [], tail: [number, number][] = [];
  while (start < endA && start < endB && same(a[start]!, b[start]!) === 1) { out.push([start, start]); start++; }
  while (endA > start && endB > start && same(a[endA - 1]!, b[endB - 1]!) === 1) tail.push([--endA, --endB]);
  const n = endA - start, m = endB - start, w = m + 1;
  // Two huge texts that share nothing would need too much memory; the middle then counts as replaced.
  if (n && m && n * m < 12_000_000) {
    const best = new Float32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) { const s = same(a[start + i]!, b[start + j]!); best[i * w + j] = Math.max(best[(i + 1) * w + j]!, best[i * w + j + 1]!, s ? s + best[(i + 1) * w + j + 1]! : 0); }
    for (let i = 0, j = 0; i < n && j < m;) { if (best[i * w + j] === best[(i + 1) * w + j]) i++; else if (best[i * w + j] === best[i * w + j + 1]) j++; else out.push([start + i++, start + j++]); }
  }
  return [...out, ...tail.reverse()];
}

import { reshaped, restyled, sign } from './restyle.ts';

const words = (n: Node) => plainText(n).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
function likeness(x: string[], y: string[]): number {
  if (!x.length || !y.length) return 0; const count = new Map<string, number>(); for (const w of x) count.set(w, (count.get(w) ?? 0) + 1);
  let shared = 0; for (const w of y) { const n = count.get(w) ?? 0; if (n) { shared++; count.set(w, n - 1); } } return (2 * shared) / (x.length + y.length);
}

/** A row while the columns of its table are compared: all the cells it had, and all it has now. */
type Row = Node & { old?: Node[]; fresh?: Node[] };
export function compare(before: Node, after: Node, by: { author: string; at: string }): Node {
  const mark = (type: 'insertion' | 'deletion'): Mark => ({ type, attrs: { author: by.author, authorId: null, at: by.at } }), INS = mark('insertion'), DEL = mark('deletion');
  const clean = (n: Node): Node => (n.marks?.some((m) => m.type === 'comment') ? { ...n, marks: n.marks.filter((m) => m.type !== 'comment') } : n);
  const paint = (n: Node, m: Mark): Node => (n.type === 'codeBlock' ? n : n.text !== undefined || !n.content && !ALONE.has(n.type) && !TEXT.has(n.type) ? { ...n, marks: [...(n.marks ?? []).filter((x) => x.type !== 'comment' && x.type !== 'insertion' && x.type !== 'deletion' && x.type !== 'restyled'), m] } : { ...n, ...(n.content ? { content: n.content.map((c) => paint(c, m)) } : {}) });

  /** A paragraph that is new, or goes, together with the end of the one before it. */
  /** The rows of a table that is new or goes, wherever it stands. */
  const rows = (n: Node, key: 'added' | 'gone'): Node => (n.type === 'tableRow' ? { ...n, attrs: { ...n.attrs, added: null, gone: null, [key]: sign(by) } } : TEXT.has(n.type) || !n.content ? n : { ...n, content: n.content.map((c) => rows(c, key)) });
  const wait = (n: Node, key: 'parted' | 'joins'): Node => ({ ...n, attrs: { ...n.attrs, reshaped: null, parted: null, joins: null, [key]: sign(by) } });

  const tokens = (n: Node): Node[] => (n.content ?? []).flatMap((c) => (c.text === undefined ? [clean(c)] : (c.text.match(/[\p{L}\p{N}\p{M}'’]+|\s+|[^\p{L}\p{N}\p{M}\s]/gu) ?? []).map((text) => ({ ...clean(c), text }))));
  const key = (n: Node) => n.text ?? `${n.type}${JSON.stringify(n.attrs ?? {})}`;
  const inline = (a: Node, b: Node): Node => {
    const x = tokens(a), y = tokens(b); let pairs = common(x, y, (p, q) => (key(p) === key(q) ? 1 : 0));
    // Two changes with only a space between them read better as one.
    const runs: [number, number][][] = []; for (const p of pairs) { const last = runs.at(-1)?.at(-1); if (last && last[0] === p[0] - 1 && last[1] === p[1] - 1) runs.at(-1)!.push(p); else runs.push([p]); }
    pairs = runs.filter((r) => r.some(([i]) => /[\p{L}\p{N}]/u.test(x[i]!.text ?? 'x')) || (!r[0]![0] && !r[0]![1]) || (r.at(-1)![0] === x.length - 1 && r.at(-1)![1] === y.length - 1)).flat();
    const out: Node[] = []; let i = 0, j = 0;
    for (const [p, q] of [...pairs, [x.length, y.length] as [number, number]]) { out.push(...x.slice(i, p).map((n) => paint(n, DEL)), ...y.slice(j, q).map((n) => paint(n, INS))); if (q < y.length) out.push(restyled(x[p]!, y[q]!, by)); i = p + 1; j = q + 1; }
    const joined: Node[] = []; for (const n of out) { const last = joined.at(-1); if (n.text !== undefined && last?.text !== undefined && JSON.stringify(last.marks ?? []) === JSON.stringify(n.marks ?? [])) last.text += n.text; else joined.push({ ...n }); }
    const { content: _, ...rest } = reshaped(a, b, by); return { ...rest, ...(joined.length ? { content: joined } : {}) };
  };

  const pair = (a: Node, b: Node): Node | null => {
    if (a.type !== b.type) return TEXT.has(a.type) && TEXT.has(b.type) ? inline(a, b) : null;
    if (TEXT.has(a.type)) return inline(a, b); if (ALONE.has(a.type)) return b;
    if (a.type === 'tableRow') return a.content?.length === b.content?.length ? { ...b, ...((a as Row).old ? { old: (a as Row).old } : {}), content: b.content!.map((c, i) => ({ ...c, content: blocks(a.content![i]!.content ?? [], c.content ?? []) })) } : null;
    if (a.type === 'table' && columns(a) !== columns(b)) return wider(a, b);
    return { ...b, content: blocks(a.content ?? [], b.content ?? []) };
  };
  /** Which columns of two tables belong together, when neither has joined cells. */
  const beside = (a: Node, b: Node): [number, number][] => {
    const of = (t: Node): string[][] | null => { const w = columns(t); return t.content?.every((r) => r.content?.length === w && r.content.every((c) => (Number(c.attrs?.colspan) || 1) === 1 && (Number(c.attrs?.rowspan) || 1) === 1)) ? Array.from({ length: w }, (_, i) => t.content!.flatMap((r) => words(r.content![i]!))) : null; }, x = of(a), y = of(b);
    return x && y ? common(x, y, (p, q) => { const l = p.length && q.length ? likeness(p, q) : 0; return l >= 0.35 ? l : 0; }) : [];
  };
  /** A table that got other columns: its rows are compared by the columns that stayed, and then the others are put back in. */
  const wider = (a: Node, b: Node): Node => {
    const same = beside(a, b), some = (t: Node, side: 0 | 1, name: 'old' | 'fresh') => t.content!.map((r): Row => ({ ...r, content: same.map((p) => r.content![p[side]]!), [name]: r.content! }));
    const waits = (list: Node[] | undefined, i: number, like: Node, m: Mark, key: 'added' | 'gone'): Node => { const c = list?.[i]; return { ...(c ? paint(c, m) : { type: like.type, content: [{ type: 'paragraph' }] }), attrs: { ...c?.attrs, added: null, gone: null, [key]: sign(by) } }; };
    return { ...b, content: blocks(some(a, 0, 'old'), some(b, 1, 'fresh')).map((r) => {
      const { old, fresh, ...row } = r as Row, out: Node[] = []; let i = 0, j = 0;
      for (const [n, [p, q]] of [...same, [columns(a), columns(b)] as [number, number]].entries()) { const like = row.content![Math.min(n, same.length - 1)]!; for (; i < p; i++) out.push(waits(old, i, like, DEL, 'gone')); for (; j < q; j++) out.push(waits(fresh, j, like, INS, 'added')); if (n < same.length) out.push(row.content![n]!); i = p + 1; j = q + 1; }
      return { ...row, content: out };
    }) };
  };
  const columns = (n: Node) => Math.max(0, ...(n.content ?? []).map((r) => (r.content ?? []).reduce((s, c) => s + (Number(c.attrs?.colspan) || 1), 0)));
  const blocks = (a: Node[], b: Node[]): Node[] => {
    interface Item { node: Node; key: string; words: string[] }
    const item = (node: Node): Item => ({ node, key: `${TEXT.has(node.type) ? 'text' : node.type}${plainText(node)}${node.type === 'table' ? columns(node) : ''}`, words: words(node) }), x = a.map(item), y = b.map(item);
    // What stayed exactly the same comes first; only between those places is it worth looking for things that are alike.
    const exact = common(x, y, (p, q) => (p.key === q.key ? 1 : 0)), pairs: [number, number][] = [];
    const alike = (p: Item, q: Item) => { if (p.node.type !== q.node.type && !(TEXT.has(p.node.type) && TEXT.has(q.node.type))) return 0; if (p.node.type === 'tableRow' && p.node.content?.length !== q.node.content?.length || p.node.type === 'table' && columns(p.node) !== columns(q.node) && !beside(p.node, q.node).length) return 0; if (TEXT.has(p.node.type) && (!p.words.length || !q.words.length)) return 0.01; const l = likeness(p.words, q.words); return l >= 0.35 ? l * 0.9 : 0; };
    let u = 0, v = 0; for (const [p, q] of [...exact, [x.length, y.length] as [number, number]]) { pairs.push(...common(x.slice(u, p), y.slice(v, q), alike).map(([i, j]): [number, number] => [i + u, j + v])); if (q < y.length) pairs.push([p, q]); u = p + 1; v = q + 1; }
    const out: Node[] = []; let i = 0, j = 0; const add = (n: Node, m: Mark, key: 'parted' | 'joins') => out.push(TEXT.has(n.type) ? wait(paint(n, m), key) : rows(paint(n, m), key === 'parted' ? 'added' : 'gone'));
    for (const [p, q] of [...pairs, [x.length, y.length] as [number, number]]) {
      for (const d of x.slice(i, p)) if (!ALONE.has(d.node.type)) add(d.node, DEL, 'joins'); for (const n of y.slice(j, q)) add(n.node, INS, 'parted');
      if (q < y.length) out.push(pair(x[p]!.node, y[q]!.node) ?? y[q]!.node); i = p + 1; j = q + 1;
    }
    return out;
  };
  const content = blocks(before.content ?? [], after.content ?? []); return { ...after, content: content.length ? content : [{ type: 'paragraph' }] };
}
