/** A chart or a diagram in the text. It is kept as text of its own, and drawn by the same program as the charts of Sheets and Slides, which is fetched only when a document has one. */
import { mergeAttributes, Node } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { NodeSelection } from '@tiptap/pm/state';
import type { Node as PmNode } from '@tiptap/pm/model';
import { chartWords, isDiagram } from '@baobab/docs';
import { t } from '../i18n.ts';

declare module '@tiptap/core' { interface EditorEvents { /** Someone wants a new chart, or to change the one at `pos`. */ chart: { pos: number | null }; diagram: { pos: number | null } } }
export const CHART_SIZE = { width: 560, height: 320 };
const size = (v: string | null, usual: number, most: number) => { const n = Math.round(Number(v)); return n >= 60 && n <= most ? n : usual; };
/** The window that changes such a drawing. */
const ask = (editor: Editor, data: unknown, pos: number) => (isDiagram(data) ? editor.emit('diagram', { pos }) : editor.emit('chart', { pos }));
/** A drawing that is being changed, or a new one when there is none at `pos`. */
export interface Drawn { pos: number | null; data: string; alt: string; width: number; height: number }
export function drawnAt(editor: Editor, pos: number | null): Drawn { const n = pos === null ? null : editor.state.doc.nodeAt(pos); return n?.type.name === 'chart' ? { pos, data: n.attrs.data, alt: n.attrs.alt, width: n.attrs.width, height: n.attrs.height } : { pos: null, data: '', alt: '', ...CHART_SIZE }; }
/** Puts a drawing into the text, or changes the one it was, as one step for undo. */
export function keepDrawing(editor: Editor, now: Drawn, data: string, alt: string) {
  const step = () => (yUndoPluginKey.getState(editor.state) as { undoManager?: { stopCapturing(): void } } | undefined)?.undoManager?.stopCapturing(); step(); const { doc, tr } = editor.state;
  if (now.pos === null) editor.commands.insertContent({ type: 'chart', attrs: { ...CHART_SIZE, data, alt } });
  // Someone else may have changed the text in the meantime; then the drawing is looked up by what it was.
  else { const same = (p: number) => { const n = doc.nodeAt(p); return n?.type.name === 'chart' && n.attrs.data === now.data; }; let at = now.pos <= doc.content.size && same(now.pos) ? now.pos : -1; if (at < 0) doc.descendants((_n, p) => { if (at < 0 && same(p)) at = p; }); if (at >= 0) editor.view.dispatch(tr.setNodeAttribute(at, 'data', data).setNodeAttribute(at, 'alt', alt)); }
  step();
}
export const Chart = Node.create({
  name: 'chart', group: 'inline', inline: true, atom: true, selectable: true, draggable: true,
  addAttributes: () => ({
    data: { default: '{}', parseHTML: (e) => (e.getAttribute('data-chart') ?? '{}').slice(0, 1_000_000), renderHTML: (a) => ({ 'data-chart': a.data }) },
    width: { default: CHART_SIZE.width, parseHTML: (e) => size(e.getAttribute('data-width'), CHART_SIZE.width, 2000), renderHTML: (a) => ({ 'data-width': a.width }) },
    height: { default: CHART_SIZE.height, parseHTML: (e) => size(e.getAttribute('data-height'), CHART_SIZE.height, 2000), renderHTML: (a) => ({ 'data-height': a.height }) },
    alt: { default: '', parseHTML: (e) => (e.getAttribute('aria-label') ?? '').slice(0, 1000), renderHTML: (a) => (a.alt ? { 'aria-label': a.alt } : {}) },
  }),
  parseHTML: () => [{ tag: 'span[data-chart]' }],
  renderHTML: ({ node, HTMLAttributes }) => ['span', mergeAttributes(HTMLAttributes), chartWords(node.attrs.data)], renderText: ({ node }) => chartWords(node.attrs.data),
  addKeyboardShortcuts() { const open = () => { const { selection } = this.editor.state; if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'chart') return false; ask(this.editor, selection.node.attrs.data, selection.from); return true; }; return { Enter: open, F2: open }; },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span'), box = document.createElement('span'), grip = document.createElement('span'); dom.contentEditable = 'false'; dom.className = 'picture charted'; box.className = 'chart-box'; grip.className = 'picture-grip'; dom.append(box, grip); dom.setAttribute('role', 'img');
      let now = node, was = false, over = false, drawn: { draw: (data: string, w: number, h: number) => void; end: () => void } | null = null;
      const show = (w: number, h: number) => { box.style.width = `${w}px`; box.style.aspectRatio = `${w} / ${h}`; drawn?.draw(now.attrs.data, w, h); };
      const draw = (n: PmNode) => { now = n; dom.setAttribute('aria-label', n.attrs.alt || `${isDiagram(n.attrs.data) ? t('Diagram') : t('Chart')}: ${chartWords(n.attrs.data)}`); dom.title = !editor.isEditable ? '' : isDiagram(n.attrs.data) ? t('Double-click to change this diagram') : t('Double-click to change this chart'); show(n.attrs.width, n.attrs.height); }; draw(node);
      void (isDiagram(node.attrs.data) ? import('./DiagramDrawing.tsx') : import('./ChartDrawing.tsx')).then((m) => { if (over) return; drawn = m.drawing(box); show(now.attrs.width, now.attrs.height); });
      const open = () => { const pos = getPos(); if (editor.isEditable && typeof pos === 'number') ask(editor, now.attrs.data, pos); };
      // A second tap on a phone does the same as a double click.
      box.addEventListener('pointerdown', () => { was = dom.classList.contains('ProseMirror-selectednode'); }); box.addEventListener('click', (e) => { if (e.detail === 2 || (was && matchMedia('(pointer: coarse)').matches)) open(); });
      grip.addEventListener('pointerdown', (e) => {
        if (!editor.isEditable) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); const r = box.getBoundingClientRect(), zoom = r.width / (box.offsetWidth || 1), at = (m: PointerEvent): [number, number] => [Math.round(Math.max(160, Math.min(2000, (r.width + m.clientX - e.clientX) / zoom))), Math.round(Math.max(120, Math.min(1400, (r.height + m.clientY - e.clientY) / zoom)))];
        grip.onpointermove = (m) => show(...at(m)); grip.onpointercancel = () => { grip.onpointermove = grip.onpointerup = null; draw(now); };
        grip.onpointerup = (u) => { grip.onpointermove = grip.onpointerup = null; const pos = getPos(), [w, h] = at(u); if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'width', w).setNodeAttribute(pos, 'height', h)); };
      });
      return { dom, update: (n) => { if (n.type !== node.type || isDiagram(n.attrs.data) !== isDiagram(node.attrs.data)) return false; draw(n); return true; }, ignoreMutation: () => true, destroy: () => { over = true; const d = drawn; if (d) setTimeout(d.end); } };
    };
  },
});
