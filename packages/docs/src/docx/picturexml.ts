/** The look of a picture in the files of Word and Excel. */
import { child, find, type El } from './xml.ts';
import { onSide, pictureAttrs, cleanPicture, type PictureLook } from '../picture.ts';

const on = (v: string | undefined) => v === '1' || v === 'true';
/** What a `pic` says about its picture. `paint` reads a colour. */
export function lookIn(pic: El | undefined, paint: (fill: El | undefined) => string | null | undefined): Partial<PictureLook> {
  const sp = child(pic, 'spPr'), form = child(sp, 'xfrm')?.attrs, cut = find(pic, 'srcRect')?.attrs, edge = child(sp, 'ln'), prst = child(sp, 'prstGeom')?.attrs.prst;
  return pictureAttrs({ crop: cut && ['l', 't', 'r', 'b'].map((k) => Number(cut[k] ?? 0) / 100_000), turn: Number(form?.rot ?? 0) / 60_000, flip: `${on(form?.flipH) ? 'h' : ''}${on(form?.flipV) ? 'v' : ''}`, line: edge && !child(edge, 'noFill') ? paint(child(edge, 'solidFill')) : null, lineWidth: Math.round(((Number(edge?.attrs.w) || 9525) / 12700) * 100) / 100, form: prst === 'ellipse' ? 'oval' : prst === 'roundRect' ? 'round' : null });
}
/** The cut, and the shape with its size, turn and line, as Excel writes them. `w` and `h` are the place it has on the sheet. */
export function lookOut(look: Record<string, unknown>, w: number, h: number): { cut: string; shape: string } {
  const l = cleanPicture(look), [a, b] = onSide(l.turn) ? [h, w] : [w, h], emu = (v: number) => Math.round(v * 9525);
  return { cut: l.crop ? `<a:srcRect ${(['l', 't', 'r', 'b'] as const).map((k, i) => `${k}="${Math.round(l.crop![i]! * 100_000)}"`).join(' ')}/>` : '', shape: `<a:xfrm${l.turn ? ` rot="${l.turn * 60_000}"` : ''}${l.flip?.includes('h') ? ' flipH="1"' : ''}${l.flip?.includes('v') ? ' flipV="1"' : ''}><a:off x="0" y="0"/><a:ext cx="${emu(a)}" cy="${emu(b)}"/></a:xfrm><a:prstGeom prst="${l.form === 'oval' ? 'ellipse' : l.form === 'round' ? 'roundRect' : 'rect'}"><a:avLst/></a:prstGeom>${l.line ? `<a:ln w="${Math.round(l.lineWidth * 12700)}"><a:solidFill><a:srgbClr val="${l.line.slice(1).toUpperCase()}"/></a:solidFill></a:ln>` : ''}` };
}
