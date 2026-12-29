/** Pictures in the text: how they are drawn, and what the menu and the window for cutting do to them. */
import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { placeNow } from './free.ts';
import { cleanPicture, isFree, cornersOf, roomOf, type Cut, type PictureLook } from '@baobab/docs';

export interface Chosen extends PictureLook { pos: number; asset: string; alt: string; width: number | null }
/** The picture that is selected. */
export function pictureOf(e: Editor): Chosen | null { const s = e.state.selection; if (!(s instanceof NodeSelection) || s.node.type.name !== 'image') return null; const a = s.node.attrs; return { ...cleanPicture(a), pos: s.from, asset: String(a.asset ?? ''), alt: String(a.alt ?? ''), width: Number(a.width) || null }; }
/** Changes the selected picture and leaves it selected. One that goes to the side moves to the start of its paragraph, where Word holds it too. */
export function changePicture(e: Editor, look: Partial<PictureLook> & { alt?: string; width?: number; asset?: string }) {
  const now = pictureOf(e); if (!now || !e.isEditable) return; if (isFree(look.side) && !isFree(now.side)) look = { ...placeNow(e, now.pos), ...look }; else if (look.side !== undefined && !isFree(look.side)) look = { ...look, x: 0, y: 0 }; const { tr } = e.state, node = e.state.doc.nodeAt(now.pos)!, $at = e.state.doc.resolve(now.pos), start = $at.start(), attrs = { ...node.attrs, ...Object.fromEntries(Object.entries(look).map(([k, v]) => [k, v === 0 && /^(turn|x|y)$/.test(k) ? null : v])) };
  if (look.side && !now.side && now.pos > start) { tr.delete(now.pos, now.pos + node.nodeSize).insert(start, node.type.create(attrs, null, node.marks)).setSelection(NodeSelection.create(tr.doc, start)); } else tr.setNodeMarkup(now.pos, undefined, attrs, node.marks).setSelection(NodeSelection.create(tr.doc, now.pos));
  e.view.dispatch(tr);
}
/** Draws a picture: `dom` takes the room it needs, `frame` is turned and cut within it. Everything is in parts of the width, so that it also fits a narrow screen. */
export function arrange(dom: HTMLElement, frame: HTMLElement, img: HTMLImageElement, attrs: Record<string, unknown>, width: number | null) {
  const l = cleanPicture(attrs), W = img.naturalWidth, H = img.naturalHeight, special = !!(l.crop || l.turn) && W > 0 && H > 0; if (l.side) dom.dataset.side = l.side; else delete dom.dataset.side; dom.style.setProperty('--x', `${l.x}px`); dom.style.setProperty('--y', `${l.y}px`); dom.style.setProperty('--wide', `${width ?? (W || 120)}px`);
  frame.style.outline = l.line ? `${l.lineWidth}pt solid ${l.line}` : ''; frame.style.outlineOffset = l.line ? `${-l.lineWidth / 2}pt` : ''; const flip = l.flip ? `scale(${l.flip.includes('h') ? -1 : 1}, ${l.flip.includes('v') ? -1 : 1})` : ''; dom.classList.toggle('arranged', special); img.style.borderRadius = special ? '' : cornersOf(l.form, W, H); frame.style.borderRadius = special ? '' : img.style.borderRadius;
  if (!special) { dom.style.width = dom.style.aspectRatio = frame.style.width = frame.style.aspectRatio = img.style.height = img.style.left = img.style.top = ''; frame.style.transform = flip; img.style.width = width ? `${width}px` : ''; return; }
  const [cl, ct, cr, cb] = l.crop ?? [0, 0, 0, 0], w = width ?? W * (1 - cl - cr), h = (w * H * (1 - ct - cb)) / (W * (1 - cl - cr)), [rw, rh] = roomOf(w, h, l.turn); dom.style.setProperty('--wide', `${rw}px`);
  frame.style.borderRadius = cornersOf(l.form, w, h); dom.style.width = `${rw}px`; dom.style.aspectRatio = `${rw} / ${rh}`; frame.style.width = `${(w / rw) * 100}%`; frame.style.aspectRatio = `${w} / ${h}`; frame.style.transform = `translate(-50%, -50%) rotate(${l.turn}deg) ${flip}`;
  img.style.width = `${100 / (1 - cl - cr)}%`; img.style.height = `${100 / (1 - ct - cb)}%`; img.style.left = `${(-cl / (1 - cl - cr)) * 100}%`; img.style.top = `${(-ct / (1 - ct - cb)) * 100}%`;
}
/** How much wider and higher a picture gets when its cut changes and what stays keeps its size. */
export const cutScale = (was: Cut | null, next: Cut | null): [w: number, h: number] => { const [a, b, c, d] = was ?? [0, 0, 0, 0], [l, t, r, u] = next ?? [0, 0, 0, 0]; return [(1 - l - r) / (1 - a - c), (1 - t - u) / (1 - b - d)]; };
