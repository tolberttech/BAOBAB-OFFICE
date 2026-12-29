/** The outlines of shapes as SVG paths, with the same proportions as PowerPoint's own. */
import { shapeOutline as outline } from '@baobab/docs';
import type { ShapeItem } from './model.ts';

export { shapeOutline as outline } from '@baobab/docs';
/** Stretches a hand-drawn outline to the size of its shape. */
export const drawn = (path: string, w: number, h: number) => { let i = 0; return path.replace(/[MLCZ]|-?\d+(?:\.\d+)?/g, (x) => { if (/[MLCZ]/.test(x)) { i = 0; return x; } const v = (Number(x) / 10_000) * (i++ % 2 ? h : w); return ` ${+v.toFixed(2)}`; }); };
export const shapePath = (i: Pick<ShapeItem, 'shape' | 'path' | 'w' | 'h'>) => (i.path ? drawn(i.path, i.w, i.h) : outline(i.shape, i.w, i.h));
