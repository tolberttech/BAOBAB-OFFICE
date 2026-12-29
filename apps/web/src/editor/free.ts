/** Pictures that stand at a free place, behind the text or in front of it: where that is, and how they are moved. A paragraph holds each of them, and they go where it goes. */
import type { Editor } from '@tiptap/core';
import { NodeSelection, Plugin, TextSelection } from '@tiptap/pm/state';
import { isFree } from '@baobab/docs';

const HOLDS = 'td, th, .text-box, .tiptap', GRAB = new WeakMap<HTMLElement, (e: PointerEvent) => void>();
const scaleOf = (e: HTMLElement) => e.getBoundingClientRect().width / (e.offsetWidth || 1) || 1;
/** The left edge of the text around an element, and the top of the first line of a paragraph, both on the screen. */
const leftOf = (e: HTMLElement, zoom: number) => { const hold = e.parentElement?.closest<HTMLElement>(HOLDS), s = hold && getComputedStyle(hold); return hold ? hold.getBoundingClientRect().left + ((parseFloat(s!.paddingLeft) || 0) + (parseFloat(s!.borderLeftWidth) || 0)) * zoom : 0; };
const topOf = (p: HTMLElement, zoom: number) => { const s = getComputedStyle(p); return p.getBoundingClientRect().top + ((parseFloat(s.paddingTop) || 0) + (parseFloat(s.borderTopWidth) || 0)) * zoom; };

/** Where a picture stands now, as a free place. */
export function placeNow(e: Editor, pos: number): { x: number; y: number } {
  const dom = e.view.nodeDOM(pos) as HTMLElement | null, $at = e.state.doc.resolve(pos), p = $at.depth ? e.view.nodeDOM($at.before()) as HTMLElement | null : null; if (!dom || !p) return { x: 0, y: 0 };
  const box = dom.getBoundingClientRect(), zoom = scaleOf(e.view.dom); return { x: Math.round((box.left - leftOf(dom, zoom)) / zoom), y: Math.round((box.top - topOf(p, zoom)) / zoom) };
}
/** Puts a free picture at a place on the screen. The nearest paragraph above it on the same page holds it from then on. */
function putAt(e: Editor, pos: number, left: number, top: number) {
  const { doc, tr } = e.state, node = doc.nodeAt(pos), dom = e.view.nodeDOM(pos) as HTMLElement | null; if (node?.type.name !== 'image' || !dom) return; const zoom = scaleOf(e.view.dom), x = Math.round((left - leftOf(dom, zoom)) / zoom), $at = doc.resolve(pos); let hold = $at.before();
  if (dom.parentElement?.closest(HOLDS) === e.view.dom) {
    const ends = [...e.view.dom.querySelectorAll('.page-gap')].map((g) => g.getBoundingClientRect()).map((g) => (g.top + g.bottom) / 2), page = (y: number) => ends.filter((g) => g < y).length, here = page(top + 1); let best: number | null = null, first: number | null = null;
    doc.descendants((n, at) => { if (n.type.name === 'table' || n.type.name === 'textBox') return false; if (!n.isTextblock) return true; const el = n.inlineContent && n.type.name !== 'codeBlock' ? e.view.nodeDOM(at) : null; if (el instanceof HTMLElement) { const y = topOf(el, zoom); if (page(y + 1) === here) { first ??= at; if (y <= top + 1) best = at; } } return false; });
    hold = best ?? first ?? hold;
  }
  const p = e.view.nodeDOM(hold) as HTMLElement, y = Math.round((top - topOf(p, zoom)) / zoom), attrs = { ...node.attrs, x: x || null, y: y || null };
  if (hold === $at.before()) tr.setNodeMarkup(pos, undefined, attrs, node.marks).setSelection(NodeSelection.create(tr.doc, pos));
  else { tr.delete(pos, pos + node.nodeSize); const to = tr.mapping.map(hold) + 1; tr.insert(to, node.type.create(attrs, null, node.marks)).setSelection(NodeSelection.create(tr.doc, to)); }
  e.view.dispatch(tr);
}
/** At least a corner of the picture stays on the paper. */
function onPaper(e: Editor, box: DOMRect, dx: number, dy: number): [number, number] { const p = e.view.dom.closest('.paper')?.getBoundingClientRect(), least = 24; return p ? [Math.min(p.right - least, Math.max(p.left + least - box.width, box.left + dx)), Math.min(p.bottom - least, Math.max(p.top + least - box.height, box.top + dy))] : [box.left + dx, box.top + dy]; }

/** Lets a free picture be moved with a mouse or a finger. */
export function holdFree(dom: HTMLElement, editor: Editor, getPos: () => number | undefined, free: () => boolean) {
  const grab = (e: PointerEvent) => {
    const pos = getPos(); if (!free() || typeof pos !== 'number' || e.button) return; e.preventDefault();
    editor.view.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc, pos))); editor.view.focus(); if (!editor.isEditable) return;
    const box = dom.getBoundingClientRect(), from = [e.clientX, e.clientY] as const, scroll = dom.closest('.scroll'), was = scroll?.scrollTop ?? 0; let moved = false; dom.setPointerCapture(e.pointerId);
    const to = (m: PointerEvent) => onPaper(editor, box, m.clientX - from[0], m.clientY - from[1]);
    const move = (m: PointerEvent) => { if (!moved && Math.hypot(m.clientX - from[0], m.clientY - from[1]) < 4) return; moved = true; const [x, y] = to(m), zoom = scaleOf(editor.view.dom); dom.style.translate = `${(x - box.left) / zoom}px ${(y - box.top + (scroll?.scrollTop ?? 0) - was) / zoom}px`; };
    const end = (u: PointerEvent) => { dom.removeEventListener('pointermove', move); dom.removeEventListener('pointerup', end); dom.removeEventListener('pointercancel', end); dom.style.translate = ''; const now = getPos(); if (moved && u.type === 'pointerup' && typeof now === 'number') { const [x, y] = to(u); putAt(editor, now, x, y); } };
    dom.addEventListener('pointermove', move); dom.addEventListener('pointerup', end); dom.addEventListener('pointercancel', end);
  };
  GRAB.set(dom, grab); dom.addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).classList.contains('picture-grip')) grab(e); }); for (const k of ['mousedown', 'dragstart']) dom.addEventListener(k, (e) => { if (free()) e.preventDefault(); });
}

/** Whether there are letters at a place on the screen. */
function letters(root: Element, x: number, y: number): boolean {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), r = document.createRange(); for (let n = walk.nextNode(); n; n = walk.nextNode()) { if (!n.nodeValue?.trim()) continue; r.selectNodeContents(n); if ([...r.getClientRects()].some((b) => x >= b.left - 2 && x <= b.right + 2 && y >= b.top && y <= b.bottom)) return true; } return false;
}
/** Words lie over a picture behind the text, so a click goes to them. A double click where there are none takes hold of the picture. */
export const freePictures = (editor: Editor) => new Plugin({ props: {
  handleDOMEvents: { dblclick: (view, e) => {
    const under = [...view.dom.querySelectorAll<HTMLElement>('.picture[data-side=behind]')].findLast((p) => { const b = p.getBoundingClientRect(); return e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom; }), at = e.target as Element; if (!under || at.closest('.picture') || (at !== view.dom && letters(at.closest('p, h1, h2, h3, h4, li, td, th') ?? at, e.clientX, e.clientY))) return false;
    const pos = view.posAtDOM(under, 0); if (view.state.doc.nodeAt(pos)?.type.name !== 'image') return false; e.preventDefault(); view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos))); return true;
  } },
  handleKeyDown: (view, e) => {
    const s = view.state.selection; if (!(s instanceof NodeSelection) || s.node.type.name !== 'image' || !isFree(s.node.attrs.side)) return false;
    if (e.key === 'Escape') { view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, s.to))); return true; }
    const by = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (!by || !e.altKey || e.ctrlKey || e.metaKey || !editor.isEditable) return false;
    const dom = view.nodeDOM(s.from) as HTMLElement, box = dom.getBoundingClientRect(), zoom = scaleOf(view.dom), step = (e.shiftKey ? 38 : 4) * zoom, [x, y] = onPaper(editor, box, by[0] * step, by[1] * step); e.preventDefault(); putAt(editor, s.from, x, y); return true;
  },
} });
