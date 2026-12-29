/** Suggested changes: while they are recorded, deleted words stay in the text crossed out, and new words and words with a new look are marked, each with its author. */
import { Extension, Mark, mergeAttributes } from '@tiptap/core';
import type { Mark as PmMark, Node, Schema, Slice } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { AddMarkStep, Mapping, RemoveMarkStep, ReplaceStep } from '@tiptap/pm/transform';
import { styleBefore, styleKey, STYLE_MARKS } from '@baobab/docs';
import { colorNumber } from './color.ts';

export type Kind = 'insertion' | 'deletion' | 'restyled';
export interface Author { id: string; name: string }
export interface Change { from: number; to: number; kind: Kind; author: string; authorId: string | null; at: string; text: string; /** What is different about the look of the words: a mark or attribute, and whether it was taken away. */ look?: { name: string; off: boolean }[] }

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

/** Turns an ordinary edit into a suggested one, or returns null when the edit should simply go through. */
export function suggest(state: EditorState, tr: Transaction, me: Author, now = new Date()): Transaction | null {
  if (!tr.docChanged) return null; if (!tr.steps.some((s) => s instanceof ReplaceStep)) return restyle(state, tr, me, now);
  const { schema } = state, at = stamp(now), fresh = (k: Kind) => schema.marks[k]!.create({ author: me.name, authorId: me.id, at });
  // Words typed one after another are one change, also when the clock moves on in between.
  const insertion = (doc: Node, pos: number): PmMark => { const $p = doc.resolve(pos); for (const n of [$p.nodeBefore, $p.nodeAfter]) { const m = n && markOf(n, 'insertion'); if (m && m.attrs.authorId === me.id && !markOf(n, 'deletion')) return m; } return fresh('insertion'); };
  const markNew = (t: Transaction, from: number, to: number) => { const mark = insertion(t.doc, from); for (const p of pieces(t.doc, from, to)) if (allows(p.parent, schema)) { t.removeMark(p.from, p.to, schema.marks.deletion!); t.removeMark(p.from, p.to, schema.marks.restyled!); t.addMark(p.from, p.to, mark); } };
  const next = state.tr;
  const finish = () => carry(tr, next);

  // Where each part of the edit was in the text before it.
  const edits: { from: number; to: number; slice: Slice }[] = []; let plain = true;
  tr.steps.forEach((step, i) => {
    if (!plain) return; if (!(step instanceof ReplaceStep)) { plain = false; return; }
    const back = new Mapping(tr.mapping.maps.slice(0, i).reverse().map((m) => m.invert())), from = back.map(step.from, 1), to = Math.max(from, back.map(step.to, -1));
    if (edits.some((e) => from < e.to && to > e.from || from === e.from || back.mapResult(step.from).deletedAcross)) plain = false; else edits.push({ from, to, slice: step.slice });
  });
  const gone = edits.flatMap((e) => pieces(state.doc, e.from, e.to));
  // An edit that rebuilds paragraphs (a list made by typing "1.", a changed style) goes through as it is, with its new words marked.
  const through = () => {
    for (const s of tr.steps) next.step(s);
    tr.steps.forEach((s, i) => { if (s instanceof ReplaceStep && s.slice.size) { const rest = tr.mapping.slice(i + 1); markNew(next, rest.map(s.from, -1), rest.map(s.from + s.slice.size, 1)); } });
    next.setSelection(tr.selection.map(next.doc, next.mapping.slice(tr.steps.length))); if (tr.storedMarksSet) next.setStoredMarks(tr.storedMarks); return finish();
  };
  const own = (n: Node) => markOf(n, 'insertion')?.attrs.authorId === me.id && !markOf(n, 'deletion');
  if (!plain || gone.some((p) => !allows(p.parent, schema)) || gone.every((p) => own(p.node))) return through();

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
  if (caret !== null) next.setSelection(TextSelection.near(next.doc.resolve(Math.min(caret, next.doc.content.size)), -1));
  if (tr.storedMarksSet) next.setStoredMarks(tr.storedMarks);
  return finish();
}

/** All suggested changes in reading order. Pieces of one change with different formatting are one entry. */
export function changesOf(doc: Node): Change[] {
  const out: Change[] = []; let parent: Node | null = null;
  doc.descendants((n, pos, p) => {
    if (!isLeaf(n)) return true;
    for (const kind of ['deletion', 'insertion', 'restyled'] as const) {
      const m = markOf(n, kind); if (!m) continue; const look = kind === 'restyled' ? lookChange(styleBefore(m.attrs.before), styleBefore(styleKey(looks(n)))) : undefined;
      const text = n.isText ? n.text! : n.type.name === 'image' ? '🖼' : n.type.name === 'footnote' ? '¹' : ' ', last = out.findLast((c) => c.kind === kind);
      if (last && last.to === pos && parent === p && last.authorId === m.attrs.authorId && last.author === m.attrs.author && JSON.stringify(last.look) === JSON.stringify(look)) { last.to += n.nodeSize; last.text += text; } else out.push({ from: pos, to: pos + n.nodeSize, kind, author: String(m.attrs.author), authorId: m.attrs.authorId, at: String(m.attrs.at), text, ...(look ? { look } : {}) });
    }
    parent = p; return false;
  });
  return out.sort((a, b) => a.from - b.from);
}

/** Accepts or rejects changes. A paragraph, list item or table row that loses all its words this way goes too. */
export function settle(tr: Transaction, changes: Change[], accept: boolean): Transaction {
  const { schema } = tr.doc.type, emptied: number[] = [];
  for (const c of [...changes].sort((a, b) => b.from - a.from || (a.kind === 'deletion' ? -1 : 1))) {
    const from = tr.mapping.map(c.from, 1), to = tr.mapping.map(c.to, -1); if (to <= from) continue;
    if (c.kind === 'restyled') {
      if (!accept) for (const p of pieces(tr.doc, from, to)) { const m = markOf(p.node, 'restyled'); if (!m || !allows(p.parent, schema)) continue; for (const x of p.node.marks) if (STYLE_MARKS.includes(x.type.name)) tr.removeMark(p.from, p.to, x); for (const x of styleBefore(m.attrs.before)) if (schema.marks[x.type]) tr.addMark(p.from, p.to, schema.marks[x.type]!.create(x.attrs)); }
      tr.removeMark(from, to, schema.marks.restyled!); continue;
    }
    if ((c.kind === 'insertion') === accept) { tr.removeMark(from, to, schema.marks[c.kind]!); continue; }
    const $f = tr.doc.resolve(from), whole = $f.parent.isTextblock && to - from === $f.parent.content.size, before = tr.mapping.maps.length;
    tr.delete(from, to); if (whole) emptied.push(tr.mapping.slice(before).map($f.before(), -1), tr.mapping.maps.length);
  }
  const cells = new Set(['tableCell', 'tableHeader']), rows = new Set<number>(), steps = tr.mapping.maps.length;
  for (let i = 0; i < emptied.length; i += 2) {
    const pos = tr.mapping.slice(emptied[i + 1]!).map(emptied[i]!, 1), $p = tr.doc.resolve(pos), node = $p.nodeAfter; if (!node?.isTextblock || node.content.size) continue;
    let depth = $p.depth, at = pos, size = node.nodeSize; while (depth > 0 && $p.node(depth).childCount === 1 && !cells.has($p.node(depth).type.name)) { at = $p.before(depth); size = $p.node(depth).nodeSize; depth--; }
    const holder = $p.node(depth);
    if (cells.has(holder.type.name) && holder.childCount === 1) rows.add(tr.mapping.slice(steps).invert().map($p.before(depth - 1)));
    // The first paragraph of a list item must stay when a list follows it.
    else if (holder.childCount > 1 && holder.canReplace($p.index(depth), $p.index(depth) + 1)) tr.delete(at, at + size);
  }
  for (const r of rows) {
    const at = tr.mapping.slice(steps).map(r), row = tr.doc.resolve(at).nodeAfter; if (row?.type.name !== 'tableRow' || row.textContent || pieces(tr.doc, at, at + row.nodeSize).length) continue;
    const $r = tr.doc.resolve(at); if ($r.parent.childCount > 1) tr.delete(at, at + row.nodeSize); else if ($r.node($r.depth - 1).canReplace($r.index($r.depth - 1), $r.index($r.depth - 1) + 1)) tr.delete($r.before(), $r.after());
  }
  return tr.setMeta('settled', true);
}

export const TrackChanges = Extension.create<{ author: () => Author | null }>({
  name: 'trackChanges', addOptions: () => ({ author: () => null }),
  dispatchTransaction({ transaction: tr, next }) {
    const me = this.options.author();
    // What other people, undo and accepting do is not a new suggestion.
    if (!me || !tr.docChanged || tr.getMeta('y-sync$') || tr.getMeta('settled')) { next(tr); return; }
    next(suggest(this.editor.state, tr, me) ?? tr);
  },
});
