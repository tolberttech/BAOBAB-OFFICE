/** Suggested changes: while they are recorded, deleted words stay in the text crossed out, and new words and words with a new look are marked, each with its author. */
import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import { Slice, type Mark as PmMark, type Node, type Schema } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { removeColumn, removeRow, TableMap } from '@tiptap/pm/tables';
import { AddMarkStep, AttrStep, Mapping, RemoveMarkStep, ReplaceAroundStep, ReplaceStep } from '@tiptap/pm/transform';
import { shapeBefore, shapeKey, shapeOf, sign, signed, styleBefore, styleKey, STYLE_MARKS, type Shape } from '@baobab/docs';
import { colorNumber } from './color.ts';

export type Kind = 'insertion' | 'deletion' | 'restyled';
/** One thing that can be accepted or rejected: words, something about the paragraph that starts at `from`, or a whole table row or column with the words in it. A column has a part for each of its cells. */
interface Part { from: number; to: number; kind: Kind; edge?: 'reshaped' | 'parted' | 'joins' | 'row' | 'column' }
export interface Author { id: string; name: string }
export interface Change { from: number; to: number; kind: Kind; author: string; authorId: string | null; at: string; /** ¶ stands for the end of a paragraph. */ text: string; parts: Part[]; /** What is different about the look of the words: a mark or attribute, and whether it was taken away. */ look?: { name: string; off: boolean }[] }

const suggestion = (name: Kind, tag: string, more: Record<string, object> = {}) => Mark.create({
  name, inclusive: false,
  addAttributes: () => ({
    ...more,
    author: { default: '', parseHTML: (e) => e.getAttribute('data-author') ?? '', renderHTML: (a) => ({ 'data-author': a.author, title: a.author }) },
    authorId: { default: null, parseHTML: (e) => e.getAttribute('data-by'), renderHTML: (a) => ({ 'data-by': a.authorId }) },
    at: { default: '', parseHTML: (e) => e.getAttribute('data-at') ?? '', renderHTML: (a) => ({ 'data-at': a.at }) },
  }),
  parseHTML: () => [{ tag: `${tag}[data-author]`, priority: 60 }],
  renderHTML: ({ HTMLAttributes, mark }) => [tag, mergeAttributes(HTMLAttributes, { class: `change change-${colorNumber(String(mark.attrs.authorId ?? mark.attrs.author))}` }), 0],
});
export const Insertion = suggestion('insertion', 'ins'), Deletion = suggestion('deletion', 'del');
/** Words with a new look. The one they had is kept, so that it can come back. */
export const Restyled = suggestion('restyled', 'span', { before: { default: '[]', parseHTML: (e: HTMLElement) => styleKey(styleBefore(e.getAttribute('data-before'))), renderHTML: (a: { before: string }) => ({ 'data-before': a.before }) } });

const isLeaf = (n: Node) => n.isInline && (n.isText || n.isLeaf);
const markOf = (n: Node, kind: Kind) => n.marks.find((m) => m.type.name === kind);
const allows = (parent: Node | null, schema: Schema) => !!parent?.type.allowsMarkType(schema.marks.insertion!);

/** Every inline piece between two places, with where it starts and ends. */
function pieces(doc: Node, from: number, to: number) {
  const out: { from: number; to: number; node: Node; parent: Node | null }[] = [];
  doc.nodesBetween(from, to, (n, pos, parent) => { if (!isLeaf(n)) return true; const a = Math.max(from, pos), b = Math.min(to, pos + n.nodeSize); if (b > a) out.push({ from: a, to: b, node: n, parent }); return false; });
  return out;
}

const SHAPED = new Set(['paragraph', 'heading']), HOLDERS = new Set(['listItem', 'taskItem', 'bulletList', 'orderedList', 'taskList', 'blockquote']);
const cell = (n: Node) => n.type.name === 'tableCell' || n.type.name === 'tableHeader';
/** The table rows that lie wholly between two places. A table inside a row goes along with it. */
function rowsIn(doc: Node, from: number, to: number): { pos: number; node: Node }[] { const out: { pos: number; node: Node }[] = []; doc.nodesBetween(Math.max(0, from), Math.min(to, doc.content.size), (n, pos) => { if (n.type.name !== 'tableRow') return !n.isTextblock; if (pos >= from && pos + n.nodeSize <= to) { out.push({ pos, node: n }); return false; } return true; }); return out; }
/** Takes a row out for good. The last one takes the table along. */
function dropRow(tr: Transaction, pos: number): void {
  const $r = tr.doc.resolve(pos), table = $r.parent; if (table.type.name !== 'table') return;
  if (table.childCount > 1) { removeRow(tr, { map: TableMap.get(table), table, tableStart: $r.start() } as Parameters<typeof removeRow>[1], $r.index()); return; }
  const $t = tr.doc.resolve($r.before()); if ($t.parent.canReplace($t.index(), $t.index() + 1)) tr.delete($r.before(), $r.after()); else tr.replaceWith($r.before(), $r.after(), tr.doc.type.schema.nodes.paragraph!.create());
}
type Sided = Parameters<typeof removeColumn>[1];
/** Takes out the column that begins with the cell at `pos`. The last one takes the table along. */
function dropColumn(tr: Transaction, pos: number): void {
  const $c = tr.doc.resolve(pos), table = $c.node(-1), start = $c.start(-1); if (table?.type.name !== 'table') return; const map = TableMap.get(table);
  if (map.width > 1) { removeColumn(tr, { map, table, tableStart: start } as Sided, map.findCell(pos - start).left); return; }
  const $t = tr.doc.resolve(start - 1); if ($t.parent.canReplace($t.index(), $t.index() + 1)) tr.delete(start - 1, $c.after(-1)); else tr.replaceWith(start - 1, $c.after(-1), tr.doc.type.schema.nodes.paragraph!.create());
}
/** The cells that begin in one column and are no wider than it, from the top. */
function cellsOf(table: Node, map: TableMap, col: number): { pos: number; node: Node }[] {
  const out: { pos: number; node: Node }[] = []; for (let r = 0; r < map.height; r++) { const pos = map.map[r * map.width + col]!, node = table.nodeAt(pos); if (node && node.attrs.colspan === 1 && (!r || map.map[(r - 1) * map.width + col] !== pos)) out.push({ pos, node }); } return out;
}
/** Tables that became wider or narrower, with the columns that are new or gone. Splitting and joining cells never does that. */
function columnsMoved(before: Node, after: Node, mapping: Mapping): { table: number; now: number; cols: number[]; grown: boolean }[] {
  const out: { table: number; now: number; cols: number[]; grown: boolean }[] = [], back = mapping.invert();
  before.descendants((was, table) => {
    if (was.type.name !== 'table') return !was.isTextblock; const r = mapping.mapResult(table, 1), is = r.deletedAfter ? null : after.nodeAt(r.pos); if (is?.type.name !== 'table' || is.eq(was)) return true;
    const a = TableMap.get(was), b = TableMap.get(is), by = b.width - a.width; if (!by || a.height !== b.height) return true;
    const [node, map, at, m] = by > 0 ? [is, b, r.pos, back] as const : [was, a, table, mapping] as const, cols: number[] = [];
    for (let c = 0; c < map.width; c++) { const cells = cellsOf(node, map, c); if (cells.length && cells.every((x) => m.mapResult(at + 1 + x.pos, 1).deletedAfter)) cols.push(c); }
    if (cols.length === Math.abs(by)) out.push({ table, now: r.pos, cols, grown: by > 0 }); return true;
  });
  return out;
}
/** Every paragraph and heading that touches a place in the text, with where it starts. */
function shaped(doc: Node, from = 0, to = doc.content.size): { pos: number; node: Node }[] { const out: { pos: number; node: Node }[] = []; doc.nodesBetween(from, to, (n, pos) => { if (n.isTextblock) { if (SHAPED.has(n.type.name)) out.push({ pos, node: n }); return false; } return true; }); return out; }
/** The paragraph right before the one at `pos`, if the two can become one: never across a table, a picture or a page break. */
function ahead(doc: Node, pos: number): { pos: number; node: Node } | null {
  let $p = doc.resolve(pos); while (!$p.nodeBefore) { if (!$p.depth || !HOLDERS.has($p.parent.type.name)) return null; $p = doc.resolve($p.before()); }
  let node: Node = $p.nodeBefore, at = $p.pos - node.nodeSize; while (HOLDERS.has(node.type.name) && node.lastChild) { at += node.nodeSize - 1 - node.lastChild.nodeSize; node = node.lastChild; }
  return SHAPED.has(node.type.name) ? { pos: at, node } : null;
}
/** Joins the paragraph at `pos` with the one before it. An empty one simply goes, so that the other keeps its form. */
function join(tr: Transaction, pos: number, mine?: Author & { at: string }): void {
  const node = tr.doc.nodeAt(pos), before = node && SHAPED.has(node.type.name) ? ahead(tr.doc, pos) : null; if (!node) return;
  // With nothing to join it with, as at the beginning or behind a table, an empty paragraph goes together with a list around it.
  if (!before) { let $p = tr.doc.resolve(pos), size = node.nodeSize; if (node.content.size) return; while ($p.depth && $p.parent.childCount === 1 && HOLDERS.has($p.parent.type.name)) { size = $p.parent.nodeSize; $p = tr.doc.resolve($p.before()); } if ($p.parent.childCount > 1 && $p.parent.canReplace($p.index(), $p.index() + 1)) tr.delete($p.pos, $p.pos + size); return; }
  const $b = tr.doc.resolve(before.pos);
  if (!before.node.content.size && node.content.size && $b.parent.childCount > 1 && $b.parent.canReplace($b.index(), $b.index() + 1)) {
    for (const k of ['parted', 'joins']) tr.setNodeAttribute(pos, k, before.node.attrs[k]);
    // New words that take the place of an empty paragraph that was there: its form is the first one.
    if (mine && node.children.every((c) => markOf(c, 'insertion')?.attrs.authorId === mine.id)) { const was = shapeBefore(before.node.attrs.reshaped) ?? shapeOf(before.node.type.name, before.node.attrs); tr.setNodeAttribute(pos, 'reshaped', shapeKey(was) === shapeKey(shapeOf(node.type.name, node.attrs)) ? null : sign({ author: mine.name, authorId: mine.id, at: mine.at }, was)); }
    tr.delete(before.pos, before.pos + before.node.nodeSize);
  } else tr.delete(before.pos + before.node.nodeSize - 1, pos + 1);
}

/** What else the first transaction asked for. */
function carry(tr: Transaction, next: Transaction): Transaction { for (const [k, v] of Object.entries((tr as unknown as { meta: Record<string, unknown> }).meta)) next.setMeta(k, v); if (tr.scrolledIntoView) next.scrollIntoView(); return next.setTime(tr.time); }
const looks = (n: Node) => n.marks.map((m) => ({ type: m.type.name, attrs: m.attrs })), stamp = (now: Date) => `${now.toISOString().slice(0, 16)}:00.000Z`;

/** A new look for words that are there. Their first look is kept until someone decides, also when it changes several times; coming back to it takes the mark away. */
function restyle(state: EditorState, tr: Transaction, me: Author, now: Date): Transaction | null {
  const steps = tr.steps.filter((s): s is AddMarkStep | RemoveMarkStep => s instanceof AddMarkStep || s instanceof RemoveMarkStep); if (!steps.length || steps.length < tr.steps.length) return null;
  const { schema } = state, next = state.tr; for (const s of steps) next.step(s);
  const after = next.doc, from = Math.min(...steps.map((s) => s.from)), to = Math.max(...steps.map((s) => s.to));
  for (const old of pieces(state.doc, from, to)) for (const p of pieces(after, old.from, old.to)) {
    const was = styleKey(looks(old.node)), is = styleKey(looks(p.node)); if (was === is || (markOf(old.node, 'insertion')?.attrs.authorId === me.id)) continue;
    const kept = markOf(old.node, 'restyled'), before = kept ? styleKey(styleBefore(kept.attrs.before)) : was;
    if (before === is) next.removeMark(p.from, p.to, schema.marks.restyled!); else next.addMark(p.from, p.to, schema.marks.restyled!.create({ author: me.name, authorId: me.id, at: stamp(now), before }));
  }
  if (tr.storedMarksSet) next.setStoredMarks(tr.storedMarks); return carry(tr, next);
}
const LOOKS: Record<string, string> = { bold: 'Bold', italic: 'Italic', underline: 'Underline', strike: 'Strikethrough', subscript: 'Subscript', superscript: 'Superscript', code: 'Code', highlight: 'Highlight', color: 'Text colour', backgroundColor: 'Highlight', fontFamily: 'Font', fontSize: 'Size', lineHeight: 'Line spacing' };
/** What is different between two looks. */
function lookChange(before: ReturnType<typeof styleBefore>, now: ReturnType<typeof styleBefore>): { name: string; off: boolean }[] {
  const flat = (l: typeof before) => new Map(l.flatMap((m): [string, string][] => (m.type === 'textStyle' ? Object.entries(m.attrs ?? {}).map(([k, v]) => [k, String(v)]) : [[m.type, String(m.attrs?.color ?? '')]]))), a = flat(before), b = flat(now);
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).map((k) => ({ name: LOOKS[k] ?? k, off: !b.has(k) }));
}

/** Paragraphs that got another form: their first one is kept until someone decides, and coming back to it takes the note away. */
function reshape(state: EditorState, next: Transaction, me: Author, now: Date): boolean {
  let found = false; const seen = new Set<number>();
  for (const { pos, node } of shaped(state.doc)) {
    const r = next.mapping.mapResult(pos + 1, 1); if (r.deletedAcross) continue; const $p = next.doc.resolve(r.pos), n = $p.parent; if (!$p.depth || !SHAPED.has(n.type.name) || seen.has($p.before())) continue; seen.add($p.before());
    const was = shapeOf(node.type.name, node.attrs), is = shapeKey(shapeOf(n.type.name, n.attrs)), kept = node.attrs.reshaped as string | null, before = shapeBefore(kept) ?? was, mine = signed(node.attrs.parted)?.authorId === me.id && node.children.every((c) => markOf(c, 'insertion')?.attrs.authorId === me.id);
    const want: Record<string, unknown> = { reshaped: shapeKey(before) === is || mine && !kept ? null : shapeKey(was) === is ? kept : sign({ author: me.name, authorId: me.id, at: stamp(now) }, before) };
    // Of a paragraph that was split, the first half keeps what is noted about the border before it.
    const $first = next.doc.resolve(next.mapping.map(pos + 1, -1)); if ($first.depth && $first.before() === $p.before()) Object.assign(want, { parted: node.attrs.parted, joins: node.attrs.joins }); else if ($first.depth && SHAPED.has($first.parent.type.name)) for (const k of ['parted', 'joins']) if ($first.parent.attrs[k] !== node.attrs[k]) next.setNodeAttribute($first.before(), k, node.attrs[k]);
    if (want.reshaped && want.reshaped !== kept) found = true; for (const k of Object.keys(want)) if (n.attrs[k] !== want[k]) { next.setNodeAttribute($p.before(), k, want[k]); found = true; }
  }
  return found;
}
/** Deleting over paragraphs sometimes brings an open paragraph without words along, only to hold what is left. */
const hollow = (s: Slice) => { if (!s.openStart && !s.openEnd) return false; let n = s.content; while (n.childCount === 1 && !n.firstChild!.isTextblock && !n.firstChild!.isLeaf) n = n.firstChild!.content; return n.childCount === 1 && n.firstChild!.isTextblock && !n.firstChild!.content.size; };
/** Paragraphs that came in between two places of the new text. */
const arrived = (doc: Node, from: number, to: number) => shaped(doc, Math.max(0, from), Math.min(to, doc.content.size)).filter((b) => b.pos + 1 > from && b.pos + 1 <= to);
/** A paragraph split without tracking leaves its notes with the first half. */
export function unmark(tr: Transaction): Transaction { tr.steps.slice().forEach((s, i) => { if (!(s instanceof ReplaceStep) || !s.slice.size) return; const rest = tr.mapping.slice(i + 1); for (const b of arrived(tr.doc, rest.map(s.from, -1), rest.map(s.from + s.slice.size, 1))) for (const k of ['parted', 'joins']) if (b.node.attrs[k]) tr.setNodeAttribute(b.pos, k, null); }); return tr; }

/** Deleting table rows, or a whole table: they stay, crossed out, until someone decides. One's own new rows really go. */
function rowsGone(state: EditorState, tr: Transaction, me: Author, now: Date): Transaction | null {
  const found = new Map<number, Node>();
  tr.steps.forEach((s, i) => {
    if (!(s instanceof ReplaceStep) || s.slice.size || s.to <= s.from) return; const $a = tr.docs[i]!.resolve(s.from), $b = tr.docs[i]!.resolve(s.to); if ($a.depth !== $b.depth || $a.parent !== $b.parent || $a.textOffset || $b.textOffset) return;
    for (let k = $a.index(); k < $b.index(); k++) if (!['table', 'tableRow'].includes($a.parent.child(k).type.name)) return;
    const back = new Mapping(tr.mapping.maps.slice(0, i).reverse().map((m) => m.invert())); for (const r of rowsIn(state.doc, back.map(s.from, 1), back.map(s.to, -1))) found.set(r.pos, r.node);
  });
  if (!found.size || [...found.values()].every((n) => signed(n.attrs.added)?.authorId === me.id)) return null;
  const next = state.tr; cross(next, found, me, stamp(now));
  next.setSelection(TextSelection.near(next.doc.resolve(Math.min(next.mapping.map(state.selection.from), next.doc.content.size)))); return carry(tr, next);
}
/** Crosses out the words between two places. One's own new ones really go. */
function strike(next: Transaction, from: number, to: number, me: Author, at: string): void {
  const { schema } = next.doc.type; for (const p of pieces(next.doc, from, to).reverse()) if (markOf(p.node, 'insertion')?.attrs.authorId === me.id && !markOf(p.node, 'deletion')) next.delete(p.from, p.to); else if (!markOf(p.node, 'deletion') && allows(p.parent, schema)) next.addMark(p.from, p.to, schema.marks.deletion!.create({ author: me.name, authorId: me.id, at }));
}
/** Crosses out rows, given by where they were in the text that `next` started from. */
function cross(next: Transaction, rows: Map<number, Node>, me: Author, at: string): void {
  for (const [pos, n] of [...rows].sort(([a], [b]) => b - a)) {
    const here = next.mapping.map(pos); if (signed(n.attrs.added)?.authorId === me.id) { dropRow(next, here); continue; }
    strike(next, here, here + next.doc.nodeAt(here)!.nodeSize, me, at);
    if (!n.attrs.gone) next.setNodeAttribute(here, 'gone', sign({ author: me.name, authorId: me.id, at }));
  }
}

/** Deleting table columns: they stay, crossed out, until someone decides. One's own new ones really go. */
function columnsGone(state: EditorState, tr: Transaction, me: Author, now: Date): Transaction | null {
  if (!tr.steps.some((s) => s instanceof ReplaceStep && s.to > s.from && !s.slice.size)) return null; const moved = columnsMoved(state.doc, tr.doc, tr.mapping).filter((m) => !m.grown); if (!moved.length) return null;
  const next = state.tr, at = stamp(now), own = (c: { node: Node }) => signed(c.node.attrs.added)?.authorId === me.id; let some = false;
  for (const { table, cols } of moved) {
    const node = state.doc.nodeAt(table)!, map = TableMap.get(node);
    for (const c of [...cols].reverse()) {
      const cells = cellsOf(node, map, c); if (cells.every(own)) { dropColumn(next, next.mapping.map(table + 1 + cells[0]!.pos)); continue; } some = true;
      for (const x of [...cells].reverse()) { const here = next.mapping.map(table + 1 + x.pos); strike(next, here, here + next.doc.nodeAt(here)!.nodeSize, me, at); if (!x.node.attrs.gone) next.setNodeAttribute(here, 'gone', sign({ author: me.name, authorId: me.id, at })); }
    }
  }
  if (!some) return null; next.setSelection(TextSelection.near(next.doc.resolve(Math.min(next.mapping.map(state.selection.from), next.doc.content.size)))); return carry(tr, next);
}
/** Notes the columns that came in. */
function columnsNew(state: EditorState, next: Transaction, me: Author, now: Date): void {
  const note = sign({ author: me.name, authorId: me.id, at: stamp(now) });
  for (const { now: at, cols } of columnsMoved(state.doc, next.doc, next.mapping).filter((m) => m.grown)) { const table = next.doc.nodeAt(at)!, map = TableMap.get(table); for (const c of cols) for (const x of cellsOf(table, map, c)) { next.setNodeAttribute(at + 1 + x.pos, 'added', note); if (x.node.attrs.gone) next.setNodeAttribute(at + 1 + x.pos, 'gone', null); } }
}

/** Turns an ordinary edit into a suggested one, or returns null when the edit should simply go through. */
export function suggest(state: EditorState, tr: Transaction, me: Author, now = new Date()): Transaction | null {
  const whole = rowsGone(state, tr, me, now) ?? columnsGone(state, tr, me, now); if (whole) return whole; const next = words(state, tr, me, now); if (next) columnsNew(state, next, me, now); if (!tr.steps.some((s) => s instanceof AttrStep || s instanceof ReplaceAroundStep)) return next;
  if (next) { reshape(state, next, me, now); return next; }
  const same = state.tr; for (const s of tr.steps) same.step(s); if (!reshape(state, same, me, now)) return null;
  same.setSelection(tr.selection.map(same.doc, same.mapping.slice(tr.steps.length))); if (tr.storedMarksSet) same.setStoredMarks(tr.storedMarks); return carry(tr, same);
}
function words(state: EditorState, tr: Transaction, me: Author, now: Date): Transaction | null {
  if (!tr.docChanged) return null; if (!tr.steps.some((s) => s instanceof ReplaceStep)) return restyle(state, tr, me, now);
  const { schema } = state, at = stamp(now), fresh = (k: Kind) => schema.marks[k]!.create({ author: me.name, authorId: me.id, at });
  // Words typed one after another are one change, also when the clock moves on in between.
  const insertion = (doc: Node, pos: number): PmMark => { const $p = doc.resolve(pos); for (const n of [$p.nodeBefore, $p.nodeAfter]) { const m = n && markOf(n, 'insertion'); if (m && m.attrs.authorId === me.id && !markOf(n, 'deletion')) return m; } return fresh('insertion'); };
  const markNew = (t: Transaction, from: number, to: number) => { const mark = insertion(t.doc, from); for (const p of pieces(t.doc, from, to)) if (allows(p.parent, schema)) { t.removeMark(p.from, p.to, schema.marks.deletion!); t.removeMark(p.from, p.to, schema.marks.restyled!); t.addMark(p.from, p.to, mark); }
    for (const r of rowsIn(t.doc, from, to)) { t.setNodeAttribute(r.pos, 'added', sign({ author: me.name, authorId: me.id, at })); if (r.node.attrs.gone) t.setNodeAttribute(r.pos, 'gone', null); }
    for (const b of arrived(t.doc, from, to)) { const want: Record<string, unknown> = { joins: null, parted: !cell(t.doc.resolve(b.pos).parent) || ahead(t.doc, b.pos) ? sign({ author: me.name, authorId: me.id, at }) : null }; for (const k of ['joins', 'parted']) if (b.node.attrs[k] !== want[k]) t.setNodeAttribute(b.pos, k, want[k]); } };
  const next = state.tr;
  const finish = () => carry(tr, next);

  // Where each part of the edit was in the text before it.
  const edits: { from: number; to: number; slice: Slice }[] = []; let plain = true;
  tr.steps.forEach((step, i) => {
    if (!plain) return; if (!(step instanceof ReplaceStep)) { plain = false; return; }
    const back = new Mapping(tr.mapping.maps.slice(0, i).reverse().map((m) => m.invert())), from = back.map(step.from, 1), to = Math.max(from, back.map(step.to, -1));
    if (edits.some((e) => from < e.to && to > e.from || from === e.from || back.mapResult(step.from).deletedAcross)) plain = false; else edits.push({ from, to, slice: to > from && hollow(step.slice) ? Slice.empty : step.slice });
  });
  const gone = edits.flatMap((e) => pieces(state.doc, e.from, e.to));
  // Paragraphs that lose the border to the one before them: those that start inside the edit, and the ones behind a paragraph that goes as a whole.
  const borders = new Map<number, Node>(); for (const e of edits) if (e.to > e.from) for (const b of shaped(state.doc, e.from, e.to)) {
    const before = ahead(state.doc, b.pos), start = b.pos + 1; if (before && start <= e.to && start > e.from && before.pos + before.node.nodeSize - 1 >= e.from) borders.set(b.pos, b.node);
    else if (!e.slice.size && b.pos >= e.from && b.pos + b.node.nodeSize <= e.to) { const after = b.pos + b.node.nodeSize, n = state.doc.nodeAt(after); if (n && ahead(state.doc, after)?.pos === b.pos && SHAPED.has(n.type.name)) borders.set(after, n); else if (before) borders.set(b.pos, b.node); }
  }
  const mineToo = (n: Node) => signed(n.attrs.parted)?.authorId === me.id;
  // An edit that rebuilds paragraphs (a list made by typing "1.", a changed style) goes through as it is, with its new words marked.
  const through = () => {
    for (const s of tr.steps) next.step(s);
    tr.steps.forEach((s, i) => { if (s instanceof ReplaceStep && s.slice.size) { const rest = tr.mapping.slice(i + 1); markNew(next, rest.map(s.from, -1), rest.map(s.from + s.slice.size, 1)); } });
    next.setSelection(tr.selection.map(next.doc, next.mapping.slice(tr.steps.length))); if (tr.storedMarksSet) next.setStoredMarks(tr.storedMarks); return finish();
  };
  const own = (n: Node) => markOf(n, 'insertion')?.attrs.authorId === me.id && !markOf(n, 'deletion');
  if (!plain || gone.some((p) => !allows(p.parent, schema)) || !borders.size && gone.every((p) => own(p.node))) return through();

  let caret: number | null = null; const single = edits.length === 1;
  for (const e of [...edits].sort((a, b) => b.from - a.from)) {
    const start = next.mapping.maps.length;
    for (const p of pieces(state.doc, e.from, e.to).reverse()) if (own(p.node)) next.delete(p.from, p.to); else if (!markOf(p.node, 'deletion')) next.addMark(p.from, p.to, fresh('deletion'));
    const end = next.mapping.slice(start).map(e.to), begin = next.mapping.slice(start).map(e.from, -1);
    let after = end;
    if (e.slice.size) {
      // New words go behind the crossed-out ones. Paragraphs are opened only as far as this place allows.
      const inline = !e.slice.openStart && !e.slice.openEnd && !!e.slice.content.firstChild?.isInline, before = next.doc.content.size;
      if (inline) next.replaceWith(end, end, e.slice.content); else next.replaceRange(end, end, e.slice);
      after = end + next.doc.content.size - before; markNew(next, end, Math.min(after, next.doc.content.size));
    }
    // After Backspace the caret stands before the crossed-out words; after Delete, behind them.
    if (single) caret = e.slice.size ? after : state.selection.empty && state.selection.from <= e.from ? end : begin;
  }
  // The borders come last. One's own new ones really go.
  const mine = [...borders].filter(([, n]) => mineToo(n)); for (const [pos, n] of borders) if (!mineToo(n) && !n.attrs.joins) next.setNodeAttribute(next.mapping.map(pos), 'joins', sign({ author: me.name, authorId: me.id, at }));
  const settled = next.mapping.maps.length; cross(next, new Map(edits.flatMap((e) => (e.to > e.from ? rowsIn(state.doc, e.from, e.to) : [])).map((r) => [r.pos, r.node])), me, at); for (const [pos] of mine) join(next, next.mapping.map(pos), { ...me, at }); if (caret !== null) caret = next.mapping.slice(settled).map(caret, -1);
  if (caret !== null) next.setSelection(TextSelection.near(next.doc.resolve(Math.min(caret, next.doc.content.size)), -1));
  if (tr.storedMarksSet) next.setStoredMarks(tr.storedMarks);
  return finish();
}

/** What is different between two forms of a paragraph. */
const FORMS: Record<string, string> = { textAlign: 'Alignment', indent: 'Indent', indentRight: 'Right indent', firstLine: 'First line', spaceBefore: 'Space before', spaceAfter: 'Space after', lineHeight: 'Line spacing', frame: 'Borders', fill: 'Shading', stops: 'Tab stops' }, ALIGNED: Record<string, string> = { center: 'Centre', right: 'Align right', justify: 'Justify' };
function shapeChange(before: Shape, now: Shape): { name: string; off: boolean }[] {
  const out: { name: string; off: boolean }[] = [], a = before.attrs, b = now.attrs;
  if (before.type !== now.type || a.level !== b.level) out.push({ name: b.level ? `Heading ${b.level}` : 'Normal text', off: false });
  for (const k of Object.keys(FORMS)) if (a[k] !== b[k]) out.push({ name: k === 'textAlign' ? ALIGNED[String(b[k])] ?? 'Align left' : FORMS[k]!, off: false }); return out;
}

/** All suggested changes in reading order. What one person added or deleted in one go is one entry, also over several paragraphs. */
export function changesOf(doc: Node): Change[] {
  const out: Change[] = [], whole: { to: number; kind: Kind; author: string; authorId: string | null }[] = [];
  const add = (part: Part, by: { author: string; authorId: string | null; at: string }, text: string, look?: Change['look']) => {
    // What someone wrote in their own new row, or crossed out together with a row, belongs to that row. The same goes for columns.
    if (whole.some((w) => part.to <= w.to && part.kind === w.kind && by.authorId === w.authorId && by.author === w.author)) return;
    const last = part.edge === 'row' ? out.findLast((c) => c.parts[0]!.edge === 'row' && c.kind === part.kind) : out.findLast((c) => ['row', 'column'].includes(c.parts[0]!.edge!) ? false : c.kind === part.kind && !!c.parts[0]!.edge === !!part.edge || c.kind === part.kind && part.kind !== 'restyled');
    if (last && last.to === part.from && last.authorId === by.authorId && last.author === by.author && JSON.stringify(last.look) === JSON.stringify(look)) { last.to = part.to; last.text += text; last.parts.push(part); } else out.push({ from: part.from, to: part.to, kind: part.kind, ...by, text, parts: [part], ...(look ? { look } : {}) });
  };
  doc.descendants((n, pos) => {
    if (n.type.name === 'table') { const map = TableMap.get(n); for (let c = 0; c < map.width; c++) for (const [k, kind] of [['gone', 'deletion'], ['added', 'insertion']] as const) {
      const found: Change[] = []; for (const x of cellsOf(n, map, c)) {
        const s = signed(x.node.attrs[k]); if (!s) continue; const from = pos + 1 + x.pos, to = from + x.node.nodeSize, part: Part = { from, to, kind, edge: 'column' }, words = x.node.textBetween(0, x.node.content.size, ' ', ' ').trim(), one = found.find((f) => f.authorId === s.authorId && f.author === s.author);
        if (one) { one.parts.push(part); if (words && one.text.length < 200) one.text += `${one.text ? ' · ' : ''}${words}`; } else found.push({ from, to, kind, ...s, text: words, parts: [part] });
      } out.push(...found);
    } }
    if (cell(n)) for (const [k, kind] of [['gone', 'deletion'], ['added', 'insertion']] as const) { const s = signed(n.attrs[k]); if (s) whole.push({ to: pos + n.nodeSize, kind, author: s.author, authorId: s.authorId }); }
    if (n.type.name === 'tableRow') for (const [k, kind] of [['gone', 'deletion'], ['added', 'insertion']] as const) {
      const s = signed(n.attrs[k]); if (!s) continue; const to = pos + n.nodeSize; add({ from: pos, to, kind, edge: 'row' }, s, `${n.children.map((c) => c.textBetween(0, c.content.size, ' ', ' ').trim()).filter(Boolean).join(' · ').slice(0, 200)}¶`); whole.push({ to, kind, author: s.author, authorId: s.authorId });
    }
    if (n.isTextblock && SHAPED.has(n.type.name)) {
      const before = n.attrs.parted || n.attrs.joins ? ahead(doc, pos) : null, from = before ? before.pos + before.node.nodeSize - 1 : pos;
      for (const [k, kind] of [['joins', 'deletion'], ['parted', 'insertion']] as const) { const s = signed(n.attrs[k]); if (s) add({ from, to: pos + 1, kind, edge: k }, s, '¶'); }
      const s = signed(n.attrs.reshaped), was = shapeBefore(n.attrs.reshaped); if (s && was) add({ from: pos, to: pos + n.nodeSize, kind: 'restyled', edge: 'reshaped' }, s, `${n.textContent.slice(0, 200)} `, shapeChange(was, shapeOf(n.type.name, n.attrs)));
    }
    if (!isLeaf(n)) return true;
    for (const kind of ['deletion', 'insertion', 'restyled'] as const) {
      const m = markOf(n, kind); if (!m) continue;
      add({ from: pos, to: pos + n.nodeSize, kind }, { author: String(m.attrs.author), authorId: m.attrs.authorId, at: String(m.attrs.at) }, n.isText ? n.text! : n.type.name === 'image' ? '🖼' : n.type.name === 'chart' ? '📊' : n.type.name === 'footnote' ? '¹' : ' ', kind === 'restyled' ? lookChange(styleBefore(m.attrs.before), styleBefore(styleKey(looks(n)))) : undefined);
    }
    return false;
  });
  return out.sort((a, b) => a.from - b.from);
}

/** Accepts or rejects changes. A paragraph in a table that loses all its words this way goes too, and so does a table row. */
export function settle(tr: Transaction, changes: Change[], accept: boolean): Transaction {
  const { schema } = tr.doc.type, emptied: number[] = [], parts = changes.flatMap((c) => c.parts), first = tr.mapping.maps.length, start = tr.doc;
  for (const c of parts.filter((p) => !p.edge).sort((a, b) => b.from - a.from || (a.kind === 'deletion' ? -1 : 1))) {
    const from = tr.mapping.map(c.from, 1), to = tr.mapping.map(c.to, -1); if (to <= from) continue;
    if (c.kind === 'restyled') {
      if (!accept) for (const p of pieces(tr.doc, from, to)) { const m = markOf(p.node, 'restyled'); if (!m || !allows(p.parent, schema)) continue; for (const x of p.node.marks) if (STYLE_MARKS.includes(x.type.name)) tr.removeMark(p.from, p.to, x); for (const x of styleBefore(m.attrs.before)) if (schema.marks[x.type]) tr.addMark(p.from, p.to, schema.marks[x.type]!.create(x.attrs)); }
      tr.removeMark(from, to, schema.marks.restyled!); continue;
    }
    if ((c.kind === 'insertion') === accept) { tr.removeMark(from, to, schema.marks[c.kind]!); continue; }
    const $f = tr.doc.resolve(from), whole = $f.depth > 0 && cell($f.node(-1)) && $f.parent.isTextblock && to - from === $f.parent.content.size, before = tr.mapping.maps.length;
    tr.delete(from, to); if (whole) emptied.push(tr.mapping.slice(before).map($f.before(), -1), tr.mapping.maps.length);
  }
  // Then the paragraphs themselves, from the top: an earlier form comes back, and paragraphs become one again. Those that are joined with an empty one stand where it stood.
  for (const c of parts.filter((p) => p.edge && p.edge !== 'row' && p.edge !== 'column').sort((a, b) => a.to - b.to || (a.edge === 'reshaped' ? -1 : 1))) {
    const old = c.edge === 'reshaped' ? c.from : c.to - 1, r = tr.mapping.slice(first).mapResult(old, 1), node = r.deletedAfter ? null : tr.doc.nodeAt(r.pos); if (!node || !SHAPED.has(node.type.name) || !start.nodeAt(old)) continue;
    if (c.edge === 'reshaped') { const was = shapeBefore(node.attrs.reshaped); if (accept || !was) tr.setNodeAttribute(r.pos, 'reshaped', null); else tr.setNodeMarkup(r.pos, schema.nodes[was.type], { ...was.attrs, parted: node.attrs.parted, joins: node.attrs.joins }); continue; }
    tr.setNodeAttribute(r.pos, c.edge!, null); if ((c.kind === 'insertion') !== accept) join(tr, r.pos);
  }
  const cells = new Set(['tableCell', 'tableHeader']), rows = new Set<number>(), steps = tr.mapping.maps.length;
  for (let i = 0; i < emptied.length; i += 2) {
    const spot = tr.mapping.slice(emptied[i + 1]!).mapResult(emptied[i]! + 1, 1), $in = tr.doc.resolve(spot.pos); if (spot.deletedAcross || !$in.parent.isTextblock) continue; const pos = $in.before(), $p = tr.doc.resolve(pos), node = $p.nodeAfter; if (!node?.isTextblock || node.content.size) continue;
    let depth = $p.depth, at = pos, size = node.nodeSize; while (depth > 0 && $p.node(depth).childCount === 1 && !cells.has($p.node(depth).type.name)) { at = $p.before(depth); size = $p.node(depth).nodeSize; depth--; }
    const holder = $p.node(depth);
    if (cells.has(holder.type.name) && holder.childCount === 1) rows.add(tr.mapping.slice(steps).invert().map($p.before(depth - 1)));
    else if (holder.childCount > 1 && holder.canReplace($p.index(depth), $p.index(depth) + 1)) tr.delete(at, at + size);
  }
  for (const r of rows) {
    const at = tr.mapping.slice(steps).map(r), row = tr.doc.resolve(at).nodeAfter; if (row?.type.name !== 'tableRow' || row.textContent || pieces(tr.doc, at, at + row.nodeSize).length) continue;
    const $r = tr.doc.resolve(at); if ($r.parent.childCount > 1) tr.delete(at, at + row.nodeSize); else if ($r.node($r.depth - 1).canReplace($r.index($r.depth - 1), $r.index($r.depth - 1) + 1)) tr.delete($r.before(), $r.after());
  }
  // Whole columns and rows come last, from the bottom. The first cell of a column that goes takes the others along. A row that stays keeps the words its author wrote or crossed out with it as they are decided here.
  for (const c of parts.filter((p) => p.edge === 'row' || p.edge === 'column').sort((a, b) => (a.edge === b.edge ? b.from - a.from : a.edge === 'column' ? -1 : 1))) {
    const r = tr.mapping.slice(first).mapResult(c.from, 1), row = r.deletedAfter ? null : tr.doc.nodeAt(r.pos), key = c.kind === 'insertion' ? 'added' : 'gone', who = row && (c.edge === 'row' ? row.type.name === 'tableRow' : cell(row)) && signed(row.attrs[key]); if (!row || !who) continue;
    if ((c.kind === 'insertion') !== accept) { (c.edge === 'row' ? dropRow : dropColumn)(tr, r.pos); continue; } const to = r.pos + row.nodeSize, own = (s: { author: string; authorId: string | null } | null | undefined) => !!s && s.author === who.author && s.authorId === who.authorId;
    tr.setNodeAttribute(r.pos, key, null); for (const p of pieces(tr.doc, r.pos, to)) { const m = markOf(p.node, c.kind); if (m && own(m.attrs as { author: string; authorId: string | null })) tr.removeMark(p.from, p.to, m); }
    const edge = c.kind === 'insertion' ? 'parted' : 'joins'; for (const b of shaped(tr.doc, r.pos, to)) if (own(signed(b.node.attrs[edge]))) tr.setNodeAttribute(b.pos, edge, null);
  }
  return tr.setMeta('settled', true);
}

export const TrackChanges = Extension.create<{ author: () => Author | null }>({
  name: 'trackChanges', addOptions: () => ({ author: () => null }),
  dispatchTransaction({ transaction: tr, next }) {
    const me = this.options.author();
    // What other people, undo and accepting do is not a new suggestion.
    if (!tr.docChanged || tr.getMeta('y-sync$') || tr.getMeta('settled')) { next(tr); return; } if (!me) { next(unmark(tr)); return; }
    next(suggest(this.editor.state, tr, me) ?? tr);
  },
});
