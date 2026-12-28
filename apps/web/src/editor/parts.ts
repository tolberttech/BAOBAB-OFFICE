/** Parts of a document with their own page: how the line between them looks, and how each part is laid out on screen and in print. */
import { mergeAttributes, Node, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { cleanEntry, DEFAULT_META, entryText, paperOf, PART_KEYS, partOf, samePaper, type Meta, type PartSettings } from '@baobab/docs';
import { t } from '../i18n.ts';
import { drawn } from './fields.ts';

declare module '@tiptap/core' { interface Commands<ReturnType> { sectionBreak: { /** Ends the part here; the text goes on in a new one. */ startPart: () => ReturnType; /** Puts in a page on its side, with the text going on upright behind it. */ insertSideways: () => ReturnType } } }

export interface Break { pos: number; part: PartSettings; here: boolean }
export function breaksIn(doc: PmNode): Break[] { const out: Break[] = []; doc.forEach((n, pos) => { if (n.type.name === 'sectionBreak') out.push({ pos, part: partOf(n.attrs.part), here: n.attrs.here === true }); }); return out; }
/** The part in which `pos` stands. `end` is where its settings are kept; the last part has none and uses those of the document. */
export function partAt(doc: PmNode, pos: number) { const all = breaksIn(doc), index = all.filter((b) => b.pos < pos).length; return { index, count: all.length + 1, end: all[index]?.pos ?? null, settings: all[index]?.part ?? null, start: all[index - 1]?.pos ?? null, here: all[index - 1]?.here ?? false }; }

const last = new WeakMap<Editor, Meta>(), key = new PluginKey<DecorationSet>('parts');
/** Tells the editor the document's own page, which is that of the last part. */
export function showParts(editor: Editor, meta: Meta) { last.set(editor, meta); if (!breaksIn(editor.state.doc).length) return; editor.view.dispatch(editor.state.tr.setMeta(key, true).setMeta('addToHistory', false)); editor.emit('fields', {}); }
const wide = (p: PartSettings) => paperOf(p)[0] - p.marginLeft - p.marginRight;
/** The widest line of any part: the sheet on screen is as wide as that part needs. */
export const widest = (parts: PartSettings[]) => Math.max(...parts.map(wide));

function layout(doc: PmNode, meta: Meta): DecorationSet {
  const all = breaksIn(doc); if (!all.length) return DecorationSet.empty; const out: Decoration[] = []; let i = 0;
  doc.forEach((n, pos) => { if (n.type.name === 'sectionBreak') { i++; return; } out.push(Decoration.node(pos, pos + n.nodeSize, { style: `max-width:${Math.round(wide(all[i]?.part ?? meta))}mm` })); });
  return DecorationSet.create(doc, out);
}

export const SectionBreak = Node.create({
  name: 'sectionBreak', group: 'block', atom: true, selectable: true,
  addAttributes: () => ({
    part: { default: null, parseHTML: (e) => { try { return partOf(JSON.parse(e.getAttribute('data-part') ?? '')); } catch { return partOf(null); } }, renderHTML: (a) => ({ 'data-part': JSON.stringify(a.part) }) },
    here: { default: false, parseHTML: (e) => e.hasAttribute('data-here'), renderHTML: (a) => (a.here ? { 'data-here': '' } : {}) },
  }),
  parseHTML: () => [{ tag: 'div[data-part]' }], renderHTML: ({ HTMLAttributes }) => ['div', mergeAttributes(HTMLAttributes, { class: 'page-break part-break' })],
  addCommands() {
    const put = (editor: Editor, sideways: boolean) => ({ tr, dispatch }: { tr: import('@tiptap/pm/state').Transaction; dispatch?: unknown }) => {
      if (!dispatch) return true;
      const { sectionBreak, paragraph } = tr.doc.type.schema.nodes, now = partAt(tr.doc, tr.selection.from).settings ?? partOf(last.get(editor) ?? DEFAULT_META), { $from } = tr.selection; if (!tr.selection.empty) tr.setSelection(TextSelection.near($from));
      // The end of a part can only stand between the main paragraphs, not inside a list or a table.
      let pos = $from.depth ? $from.after(1) : tr.selection.to;
      if ($from.depth === 1 && $from.parent.isTextblock && $from.parentOffset < $from.parent.content.size) { if ($from.parentOffset) { tr.split($from.pos); pos = $from.pos + 1; } else pos = $from.before(1); }
      // Where a part has only just begun, ending it would leave an empty page.
      const before = tr.doc.resolve(pos).nodeBefore, begun = sideways && (!before || before.type === sectionBreak);
      const made = [...(begun ? [] : [sectionBreak!.create({ part: now, here: false })]), ...(sideways ? [paragraph!.create(), sectionBreak!.create({ part: { ...now, landscape: !now.landscape }, here: false })] : [])], rest = pos >= tr.doc.content.size;
      tr.insert(pos, [...made, ...(rest ? [paragraph!.create()] : [])]).setSelection(TextSelection.near(tr.doc.resolve(begun ? pos : pos + 1))).scrollIntoView(); return true;
    };
    return { startPart: () => ({ editor, tr, dispatch }) => put(editor, false)({ tr, dispatch }), insertSideways: () => ({ editor, tr, dispatch }) => put(editor, true)({ tr, dispatch }) };
  },
  addNodeView() {
    return ({ editor, getPos }) => {
      const dom = document.createElement('div'), words = document.createElement('span'); dom.className = 'page-break part-break'; dom.contentEditable = 'false'; dom.append(words);
      const text = () => {
        const pos = getPos(); if (typeof pos !== 'number' || pos >= editor.state.doc.content.size) return ''; const at = partAt(editor.state.doc, pos + 1), p = at.settings ?? partOf(last.get(editor) ?? DEFAULT_META);
        return [t('Part {n}', { n: at.index + 1 }), at.here ? t('on the same page') : t('on a new page'), p.pageSize, p.landscape ? t('sideways') : t('upright'), ...(p.columns > 1 ? [t('{n} columns', { n: p.columns })] : [])].join(' · ');
      };
      return { ...drawn(editor, dom, text, () => { words.textContent = text(); }), update: (n) => n.type.name === 'sectionBreak' };
    };
  },
  addProseMirrorPlugins() {
    const { editor } = this, meta = () => last.get(editor) ?? DEFAULT_META;
    return [new Plugin<DecorationSet>({ key, state: { init: (_, s) => layout(s.doc, meta()), apply: (tr, old) => (tr.docChanged || tr.getMeta(key) ? layout(tr.doc, meta()) : old) }, props: { decorations(s) { return this.getState(s); } } })];
  },
});

/** Settings that only concern a part, and the rest, which concern the whole document. */
export function splitSettings(m: Partial<Meta>): [Partial<PartSettings>, Partial<Meta>] { const part: Record<string, unknown> = {}, rest: Record<string, unknown> = {}; for (const [k, v] of Object.entries(m)) ((PART_KEYS as readonly string[]).includes(k) ? part : rest)[k] = v; return [part, rest]; }

/** The name of the page each part is printed on. Parts that share a page share its name. */
export function pageNames(parts: { settings: PartSettings; here: boolean }[]): string[] { const out: string[] = []; parts.forEach((p, i) => out.push(i && p.here && samePaper(p.settings, parts[i - 1]!.settings) ? out[i - 1]! : `part${i + 1}`)); return out; }

/** A browser can only give a page of its own, or columns, to something that holds the whole part. So for printing, the parts are laid out as a copy. */
export function printParts(editor: Editor): () => void {
  let copy: HTMLElement | null = null; const clear = () => { copy?.remove(); copy = null; };
  const make = () => {
    clear(); const breaks = breaksIn(editor.state.doc); if (!breaks.length) return; const meta = last.get(editor) ?? DEFAULT_META, parts = [...breaks.map((b, i) => ({ settings: b.part, here: i > 0 && breaks[i - 1]!.here })), { settings: partOf(meta), here: breaks.at(-1)!.here }], names = pageNames(parts);
    copy = document.createElement('div'); copy.className = 'print-parts tiptap text'; let i = 0; const start = () => { const s = document.createElement('section'), p = parts[i]!; s.style.setProperty('page', names[i]!); if (i && names[i] !== names[i - 1]) s.style.breakBefore = 'page'; if (p.settings.columns > 1) { s.style.columnCount = String(p.settings.columns); s.style.columnGap = '12.7mm'; } copy!.append(s); return s; }; let into = start();
    for (const e of editor.view.dom.children) if (e.classList.contains('part-break')) { i++; into = start(); } else into.append(e.cloneNode(true));
    // A copy of a form field does not know what was filled in.
    const from = editor.view.dom.querySelectorAll('.entry'), entries: string[] = []; editor.state.doc.descendants((n) => { if (n.type.name === 'entry') entries.push(entryText(cleanEntry(n.attrs))); }); if (from.length === entries.length) copy.querySelectorAll('.entry').forEach((e, n) => { e.textContent = entries[n] || '____________'; });
    editor.view.dom.parentElement?.append(copy);
  };
  addEventListener('beforeprint', make); addEventListener('afterprint', clear); return () => { clear(); removeEventListener('beforeprint', make); removeEventListener('afterprint', clear); };
}
