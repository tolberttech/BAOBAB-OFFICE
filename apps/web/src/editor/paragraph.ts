/** Lines and colour around paragraphs, and tabs that jump to places of their own. */
import { Extension } from '@tiptap/core';
import type { Node as PmNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { cleanFill, cleanFrame, cleanStops, FRAME_GAP, frameOf, HEADINGS, PARAGRAPH, sameBox, stopsOf, TAB, type Node as DocNode, type Stop } from '@baobab/docs';

declare module '@tiptap/core' { interface EditorEvents { /** The window for the measures of a paragraph is wanted. */ measures: Record<string, never> } }
const WORDS = ['paragraph', 'heading'], num = (v: unknown) => Number(v) || 0;
/** The lines stand outside the text, as in Word: the words of a paragraph with lines are as wide as those of one without. */
function frameStyle(a: Record<string, unknown>): string | null {
  const f = frameOf(a.frame); if (!f) return null; const has = (s: string) => f.sides.includes(s), side = (s: string, name: string, gap: number) => (has(s) ? `border-${name}: ${f.width * (f.style === 'double' ? 3 : 1)}pt ${f.style} ${f.color}; padding-${name}: ${gap}pt; ` : ''), out = (s: string) => (has(s) ? FRAME_GAP.h + f.width * (f.style === 'double' ? 3 : 1) : 0);
  return `${side('t', 'top', FRAME_GAP.v)}${side('b', 'bottom', FRAME_GAP.v)}${side('l', 'left', FRAME_GAP.h)}${side('r', 'right', FRAME_GAP.h)}margin-left: ${num(a.indent) - out('l')}pt; margin-right: ${num(a.indentRight) - out('r')}pt`;
}
const kept = (name: string, clean: (v: unknown) => string | null, style?: (a: Record<string, unknown>) => string | null) => ({ [name]: { default: null, parseHTML: (e: HTMLElement) => clean(e.getAttribute(`data-${name}`)), renderHTML: (a: Record<string, unknown>) => (a[name] ? { [`data-${name}`]: a[name], ...(style?.(a) ? { style: style(a)! } : {}) } : {}) } });

/** Classes and no styles: with a style of its own the editor would take the paragraph's away again. The box several paragraphs share has no lines between them, and its colour runs through the space between. */
function boxes(doc: PmNode): Decoration[] {
  const out: Decoration[] = [], usual = (n: PmNode, k: 'before' | 'after') => { const own = n.attrs[k === 'before' ? 'spaceBefore' : 'spaceAfter']; return typeof own === 'number' ? own : n.type.name === 'heading' ? HEADINGS[n.attrs.level - 1]?.[k] ?? 0 : k === 'after' ? PARAGRAPH.after : 0; };
  const visit = (parent: PmNode, start: number) => { let last: PmNode | null = null, at = start; parent.forEach((n, off) => {
    const pos = start + off; if (WORDS.includes(n.type.name)) {
      if (last && (n.attrs.frame || n.attrs.fill) && sameBox({ type: last.type.name, attrs: last.attrs }, { type: n.type.name, attrs: n.attrs } as DocNode)) { const gap = Math.max(usual(last, 'after'), usual(n, 'before')); out.push(Decoration.node(at, at + last.nodeSize, { class: 'box-on', style: `--gap: ${gap}pt` }), Decoration.node(pos, pos + n.nodeSize, { class: 'box-after' })); }
      last = n; at = pos;
    } else { last = null; if (!n.isTextblock && n.childCount) visit(n, pos + 1); }
  }); };
  visit(doc, 0); return out;
}

interface Jump { pos: number; width: number; leader: string }
const key = new PluginKey<{ boxes: DecorationSet; jumps: DecorationSet }>('paragraphLook');
/** Where the text of the paper, cell or box around a paragraph begins, for the line `left` of it. */
export function edgeOf(p: HTMLElement, left: number, zoom: number): number { let off = 0; for (let e: HTMLElement | null = p; e && !e.matches('.tiptap, td, th'); e = e.parentElement) { const s = getComputedStyle(e); off += parseFloat(s.marginLeft) + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth); if (e !== p && getComputedStyle(e).float !== 'none') break; } return left - off * zoom; }
/** How far the next stop is from `x`, for words of which `whole` pixels follow, `front` of them before the decimal sign. */
export function jump(x: number, stops: Stop[], whole: number, front: number): { width: number; leader: string } {
  const px = 4 / 3, s = stops.find((t) => t.at * px > x + 1); if (!s) { const step = TAB * px; return { width: (Math.floor((x + 1) / step) + 1) * step - x, leader: '' }; }
  const room = s.at * px - x, take = s.kind === 'l' ? 0 : s.kind === 'c' ? whole / 2 : s.kind === 'r' ? whole : front; return { width: Math.max(2, room - take), leader: s.leader ?? '' };
}
function measure(view: EditorView): Jump[] {
  const out: Jump[] = []; view.state.doc.descendants((n, pos) => {
    if (!n.isTextblock) return true; const own = stopsOf(n.attrs.stops), text = n.textBetween(0, n.content.size, undefined, '\ufffc'); if (!own.length || !text.includes('\t')) return false; const dom = view.nodeDOM(pos); if (!(dom instanceof HTMLElement) || !dom.offsetWidth) return false;
    // A hanging first line ends at the indent, which is a stop of its own.
    const stops = num(n.attrs.firstLine) < 0 && num(n.attrs.indent) > 0 ? [...own, { at: num(n.attrs.indent), kind: 'l' as const }].sort((a, b) => a.at - b.at) : own, zoom = dom.getBoundingClientRect().width / dom.offsetWidth || 1, box = dom.getClientRects()[0]!, style = getComputedStyle(dom), inner = box.left + (parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft)) * zoom, edge = edgeOf(dom, inner, zoom);
    /** Position in the document for a place in `text`: atoms count as one sign there. */
    const at: number[] = []; n.forEach((c, off) => { if (c.isText) for (let i = 0; i < c.text!.length; i++) at.push(pos + 1 + off + i); else at.push(pos + 1 + off); }); at.push(pos + 1 + n.content.size); if (at.length !== text.length + 1) return false;
    const rects = (from: number, to: number) => { if (from >= to) return []; const a = view.domAtPos(at[from]!, 1), b = view.domAtPos(at[to]!, -1), r = document.createRange(); r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset); return [...r.getClientRects()].filter((q) => q.height > 1); };
    const wide = (from: number, to: number) => { const l = rects(from, to); if (!l.length) return { width: 0, end: null as number | null }; const top = l[0]!.top, bottom = Math.max(...l.map((q) => q.bottom)), last = l.at(-1)!, one = bottom - top < last.height * 1.6; return { width: (Math.max(...l.map((q) => q.right)) - Math.min(...l.map((q) => q.left))) / zoom, end: one ? null : (last.right - edge) / zoom }; };
    let x = (inner - edge) / zoom + num(n.attrs.firstLine) * (4 / 3), from = 0;
    for (const part of text.split(/(\t|\n)/)) { const to = from + part.length;
      if (part === '\n') x = (inner - edge) / zoom;
      else if (part === '\t') { const stop = text.slice(to).search(/[\t\n]/), end = stop < 0 ? text.length : to + stop, said = text.slice(to, end), sign = said.search(/[.,](?=\d*\D*$)/), j = jump(x, stops, wide(to, end).width, wide(to, sign < 0 ? end : to + sign).width); out.push({ pos: at[from]!, width: Math.round(j.width * 10) / 10, leader: j.leader }); x += j.width; }
      else { const w = wide(from, to); x = w.end ?? x + w.width; } from = to; }
    return false;
  }); return out;
}

export const ParagraphLook = Extension.create({
  name: 'paragraphLook',
  addGlobalAttributes: () => [{ types: WORDS, attributes: { ...kept('fill', cleanFill, (a) => (cleanFill(a.fill) ? `background: ${cleanFill(a.fill)}` : null)), ...kept('frame', cleanFrame, frameStyle), ...kept('stops', cleanStops) } }],
  addKeyboardShortcuts() { return {
    /** Enter in an empty paragraph leaves the box, as it leaves a list. */
    Enter: ({ editor }) => { const { $from, empty } = editor.state.selection, p = $from.parent; if (!empty || p.content.size || !(p.attrs.frame || p.attrs.fill) || !WORDS.includes(p.type.name) || $from.depth > 1) return false; return editor.commands.updateAttributes(p.type.name, { frame: null, fill: null }); },
  }; },
  addProseMirrorPlugins: () => [new Plugin({ key,
    state: { init: (_, s) => ({ boxes: DecorationSet.create(s.doc, boxes(s.doc)), jumps: DecorationSet.empty }), apply(tr, old) {
      const jumps = tr.getMeta(key) as Jump[] | undefined; if (!tr.docChanged && !jumps) return old;
      return { boxes: tr.docChanged ? DecorationSet.create(tr.doc, boxes(tr.doc)) : old.boxes, jumps: jumps ? DecorationSet.create(tr.doc, jumps.map((j) => Decoration.inline(j.pos, j.pos + 1, { class: 'jump', style: `width: ${j.width}px`, ...(j.leader ? { 'data-leader': j.leader } : {}) }))) : old.jumps.map(tr.mapping, tr.doc) };
    } },
    props: { decorations(s) { const d = key.getState(s); return d && (d.jumps.find().length ? DecorationSet.create(s.doc, [...d.boxes.find(), ...d.jumps.find()]) : d.boxes); } },
    view(view) {
      let was = '[]', frame = 0, ended = false; const run = () => { frame = 0; if (ended || view.isDestroyed || view.composing) return; const now = measure(view), next = JSON.stringify(now); if (next !== was) { was = next; view.dispatch(view.state.tr.setMeta(key, now).setMeta('addToHistory', false)); } }, soon = () => { if (!frame && !ended) frame = requestAnimationFrame(run); };
      const sized = new ResizeObserver(soon); sized.observe(view.dom); document.fonts.addEventListener('loadingdone', soon); soon();
      return { update: (_v, before) => { if (before.doc !== view.state.doc) { was = ''; soon(); } }, destroy: () => { ended = true; cancelAnimationFrame(frame); sized.disconnect(); document.fonts.removeEventListener('loadingdone', soon); } };
    },
  })],
});
