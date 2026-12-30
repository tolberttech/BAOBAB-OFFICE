/** The text editor inside a shape. It writes into the same shared words the rest of the slide is read from. */
import { Extension, Mark, Node, type AnyExtension, type Editor, type JSONContent } from '@tiptap/core';
import type { Node as PageNode } from '@tiptap/pm/model';
import type { PartLook } from '@baobab/sheets';
import { FocusNow } from '../editor/focus.ts';
import StarterKit from '@tiptap/starter-kit';
import { ySyncPlugin } from '@tiptap/y-tiptap';
import type * as Y from 'yjs';
import { safeLink } from '@baobab/docs';
import { cleanColor, cleanRun, HANG, INDENT, LINE, wordMarks, type CellPara, type Color, type Para } from '@baobab/slides';
import { FALLBACK } from '../fonts.ts';

const css = (c: Color) => (c.startsWith('#') ? c : `var(--${c})`), num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const hex = (c: string): string | null => { const v = /^var\(--(\w+)\)$/.exec(c); if (v) return cleanColor(v[1]) ?? null; const m = /^rgba?\((\d+), (\d+), (\d+)/.exec(c); return m ? `#${m.slice(1).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}` : cleanColor(c) ?? null; };

const Paragraph = Node.create({
  name: 'paragraph', content: 'inline*', group: 'block',
  addAttributes: () => Object.fromEntries(['align', 'level', 'list', 'line', 'before', 'after'].map((k) => [k, { default: null, rendered: false }])),
  parseHTML: () => [
    { tag: 'li', getAttrs: (e) => (e.querySelector('p, div, ul, ol, li') ? false : listOf(e)) },
    { tag: 'p', getAttrs: (e) => ({ align: ['center', 'right', 'justify'].includes(e.style.textAlign) ? e.style.textAlign : null, level: Number(e.dataset.level) || null, list: ['bullet', 'number'].includes(e.dataset.list ?? '') ? e.dataset.list : null, ...(e.closest('li') ? listOf(e.closest('li')!) : {}) }) },
    ...['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'tr'].map((tag) => ({ tag })),
  ],
  renderHTML({ node }) {
    const { align, list, line, before, after } = node.attrs, level = num(node.attrs.level) ?? 0, style = [align && `text-align:${align}`, line && `line-height:${line * LINE}`, level && `font-size:calc(var(--s${level})*var(--fit,1))`, `margin-top:${before === null ? `var(--b${level})` : `${before}pt`}`, after && `margin-bottom:${after}pt`, (level || list) && `padding-inline-start:calc(${level * INDENT + (list ? HANG : 0)}px*var(--inset,1))`, `--in:calc(${level * INDENT}px*var(--inset,1))`].filter(Boolean).join(';');
    return ['p', { style, 'data-level': level, ...(list ? { 'data-list': list } : {}) }, 0];
  },
});
const listOf = (e: Element) => { let level = -1; for (let x: Element | null = e; x; x = x.parentElement) if (/^(UL|OL)$/.test(x.tagName)) level++; return { list: e.parentElement?.tagName === 'OL' ? 'number' : 'bullet', level: Math.min(4, Math.max(0, level)) || null }; };

const Look = Mark.create({
  name: 'look',
  addAttributes: () => Object.fromEntries(['color', 'size', 'font'].map((k) => [k, { default: null, rendered: false }])),
  parseHTML: () => [{ tag: 'span', getAttrs: (e) => { const pt = /calc\(([\d.]+)pt/.exec(e.style.fontSize), r = cleanRun({ text: 'x', size: pt ? Number(pt[1]) : undefined, color: e.style.color ? hex(e.style.color) : undefined, font: e.style.fontFamily.split(',')[0]?.replace(/["']/g, '') }); return r.color || r.font || r.size ? { color: r.color ?? null, font: r.font ?? null, size: r.size ?? null } : false; } }],
  renderHTML({ mark }) { const { color, size, font } = cleanRun({ text: 'x', ...mark.attrs }); return ['span', { style: [color && `color:${css(color)}`, size && `font-size:calc(${size}pt*var(--fit,1))`, font && `font-family:"${font}", ${FALLBACK[font] ?? 'sans-serif'}`].filter(Boolean).join(';') }, 0]; },
});
const Link = Mark.create({
  name: 'link', inclusive: false,
  addAttributes: () => ({ href: { default: null, rendered: false } }),
  parseHTML: () => [{ tag: 'a[href]', getAttrs: (e) => { const href = safeLink(e.getAttribute('href')); return href ? { href } : false; } }],
  renderHTML: () => ['span', { class: 'link' }, 0],
});
/** Small letters above or below the line. It comes after the other looks, so that their size is what it makes smaller. */
const Raised = Mark.create({
  name: 'raised',
  addAttributes: () => ({ up: { default: 1, rendered: false } }),
  parseHTML: () => [{ tag: 'sup', attrs: { up: 1 } }, { tag: 'sub', attrs: { up: -1 } }, { style: 'vertical-align=super', attrs: { up: 1 } }, { style: 'vertical-align=sub', attrs: { up: -1 } }],
  renderHTML: ({ mark }) => [mark.attrs.up > 0 ? 'sup' : 'sub', { class: 'raised' }, 0],
});
/** Puts letters above (1) or below (-1) the line, or back on it. */
export function raise(e: Editor, up: 1 | -1) { const c = e.chain().focus(); return (e.getAttributes('raised').up === up ? c.unsetMark('raised') : c.setMark('raised', { up })).run(); }
export interface Leave { undo: () => void; redo: () => void; done: () => void }
/** The words of a cell of a table as the editor holds them. Every look is said, so that a word in a bold heading can be plain. */
export const pageOfCell = (list: Para[]): JSONContent => ({ type: 'doc', content: list.map((p) => ({ type: 'paragraph', attrs: { list: p.list ?? null, level: p.level ?? null, align: p.align ?? null }, content: p.runs.map((r) => ({ type: 'text', text: r.text, marks: Object.entries(wordMarks(r)).map(([type, attrs]) => ({ type, attrs })) })) })) });
/** And back: what each paragraph has. A new line within a paragraph counts as one without a point. */
export function parasOfCell(doc: PageNode): [number, CellPara][] {
  const out: [number, CellPara][] = []; let at = 0;
  doc.forEach((p) => { const { list, level, align } = p.attrs, own = { ...(level ? { level } : {}), ...(align ? { align } : {}) }; out.push([at++, { ...own, ...(list ? { list } : {}) }]); p.descendants((x) => { if (x.type.name === 'hardBreak') out.push([at++, own]); }); }); return out;
}
/** And the parts of the text one after the other. */
export function partsOfCell(doc: PageNode): { text: string; look: PartLook | null }[] {
  const out: { text: string; look: PartLook | null }[] = [];
  doc.forEach((p, _, n) => { if (n) out.push({ text: '\n', look: null }); p.descendants((x) => { if (x.type.name === 'hardBreak') out.push({ text: '\n', look: null }); else if (x.isText) { const to: unknown = x.marks.find((m) => m.type.name === 'link')?.attrs.href, has = (k: string) => (x.marks.some((m) => m.type.name === k) ? 1 : 0), l = x.marks.find((m) => m.type.name === 'look')?.attrs ?? {}, high = x.marks.find((m) => m.type.name === 'raised')?.attrs.up; out.push({ text: x.text!, look: { b: has('bold'), i: has('italic'), u: has('underline'), s: has('strike'), ...(l.color ? { color: l.color } : {}), ...(l.size ? { size: l.size } : {}), ...(l.font ? { font: l.font } : {}), ...(high ? { up: high } : {}), ...(typeof to === 'string' ? { link: to } : {}) } }); } }); }); return out;
}
/** Without a shared fragment the words are only this editor's, as in a cell of a table. */
export function wordExtensions(fragment: Y.XmlFragment | null, leave: Leave): AnyExtension[] {
  return [
    StarterKit.configure({ document: false, paragraph: false, blockquote: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, code: false, codeBlock: false, heading: false, horizontalRule: false, link: false, trailingNode: false, ...(fragment ? { undoRedo: false as const } : {}), dropcursor: false, gapcursor: false }),
    Node.create({ name: 'doc', topNode: true, content: 'paragraph+' }), Paragraph, Look, Link, Raised, FocusNow,
    Extension.create({
      name: 'slideWords', priority: 1000,
      addProseMirrorPlugins: () => (fragment ? [ySyncPlugin(fragment)] : []),
      addKeyboardShortcuts() {
        const now = () => this.editor.getAttributes('paragraph'), set = (a: object) => this.editor.commands.updateAttributes('paragraph', a), atStart = () => { const { empty, $from } = this.editor.state.selection; return empty && $from.parentOffset === 0; }, level = (by: number) => { const l = Math.min(4, Math.max(0, (now().level ?? 0) + by)); set({ level: l || null }); return true; };
        const back = () => { if (!atStart()) return false; if (now().list) return set({ list: null }); if (now().level) return level(-1); return false; };
        return {
          'Mod-.': () => raise(this.editor, 1), 'Mod-,': () => raise(this.editor, -1), Tab: () => level(1), 'Shift-Tab': () => level(-1), Backspace: back,
          Enter: () => { const { $from, empty } = this.editor.state.selection; return empty && !$from.parent.content.size && now().list ? (now().level ? level(-1) : set({ list: null })) : false; },
          Escape: () => { leave.done(); return true; }, ...(!fragment ? {} : { 'Mod-z': () => { leave.undo(); return true; }, 'Mod-y': () => { leave.redo(); return true; }, 'Shift-Mod-z': () => { leave.redo(); return true; } }),
        };
      },
    }),
  ];
}
