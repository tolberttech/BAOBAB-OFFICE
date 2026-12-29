/** A chart in the text. It is kept as text of its own, and drawn by the same program as the charts of Sheets and Slides, which is fetched only when a document has one. */
import { mergeAttributes, Node } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import type { Node as PmNode } from '@tiptap/pm/model';
import { chartWords } from '@baobab/docs';
import { t } from '../i18n.ts';

declare module '@tiptap/core' { interface EditorEvents { /** Someone wants a new chart, or to change the one at `pos`. */ chart: { pos: number | null } } }
export const CHART_SIZE = { width: 560, height: 320 };
const size = (v: string | null, usual: number, most: number) => { const n = Math.round(Number(v)); return n >= 60 && n <= most ? n : usual; };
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
  addKeyboardShortcuts() { const open = () => { const { selection } = this.editor.state; if (!(selection instanceof NodeSelection) || selection.node.type.name !== 'chart') return false; this.editor.emit('chart', { pos: selection.from }); return true; }; return { Enter: open, F2: open }; },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement('span'), box = document.createElement('span'), grip = document.createElement('span'); dom.contentEditable = 'false'; dom.className = 'picture charted'; box.className = 'chart-box'; grip.className = 'picture-grip'; dom.append(box, grip); dom.setAttribute('role', 'img');
      let now = node, was = false, over = false, drawn: { draw: (data: string, w: number, h: number) => void; end: () => void } | null = null;
      const show = (w: number, h: number) => { box.style.width = `${w}px`; box.style.aspectRatio = `${w} / ${h}`; drawn?.draw(now.attrs.data, w, h); };
      const draw = (n: PmNode) => { now = n; dom.setAttribute('aria-label', n.attrs.alt || `${t('Chart')}: ${chartWords(n.attrs.data)}`); dom.title = editor.isEditable ? t('Double-click to change this chart') : ''; show(n.attrs.width, n.attrs.height); }; draw(node);
      void import('./ChartDrawing.tsx').then((m) => { if (over) return; drawn = m.drawing(box); show(now.attrs.width, now.attrs.height); });
      const open = () => { const pos = getPos(); if (editor.isEditable && typeof pos === 'number') editor.emit('chart', { pos }); };
      // A second tap on a phone does the same as a double click.
      box.addEventListener('pointerdown', () => { was = dom.classList.contains('ProseMirror-selectednode'); }); box.addEventListener('click', (e) => { if (e.detail === 2 || (was && matchMedia('(pointer: coarse)').matches)) open(); });
      grip.addEventListener('pointerdown', (e) => {
        if (!editor.isEditable) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); const r = box.getBoundingClientRect(), zoom = r.width / (box.offsetWidth || 1), at = (m: PointerEvent): [number, number] => [Math.round(Math.max(160, Math.min(2000, (r.width + m.clientX - e.clientX) / zoom))), Math.round(Math.max(120, Math.min(1400, (r.height + m.clientY - e.clientY) / zoom)))];
        grip.onpointermove = (m) => show(...at(m)); grip.onpointercancel = () => { grip.onpointermove = grip.onpointerup = null; draw(now); };
        grip.onpointerup = (u) => { grip.onpointermove = grip.onpointerup = null; const pos = getPos(), [w, h] = at(u); if (typeof pos === 'number') editor.view.dispatch(editor.state.tr.setNodeAttribute(pos, 'width', w).setNodeAttribute(pos, 'height', h)); };
      });
      return { dom, update: (n) => { if (n.type !== node.type) return false; draw(n); return true; }, ignoreMutation: () => true, destroy: () => { over = true; const d = drawn; if (d) setTimeout(d.end); } };
    };
  },
});
