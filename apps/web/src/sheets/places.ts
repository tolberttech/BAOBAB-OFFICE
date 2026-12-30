/** Places and numbers that people write in dialogs. */
import { inputIn, parseRange, rangeName, type Rect } from '@baobab/sheets';
import { t } from '../i18n.ts';
import type { Desk } from './desk.ts';

export class Unclear extends Error {}
export const split = (x: string) => x.split(/[,;]/).map((y) => y.trim()).filter(Boolean);
export const cellName = (r: number, c: number) => rangeName({ r1: r, r2: r, c1: c, c2: c });
/** Cells of the sheet that is open, by address or by name. */
export function placeOn(desk: Desk, x: string): Rect {
  const s = desk.s!, n = desk.book.namesOf().find((y) => y.name.toLowerCase() === x.toLowerCase())?.at, q = n?.sheet === s ? n.q : parseRange(x.replaceAll('$', '')); if (!q) throw new Unclear(t('“{place}” is not a place on this sheet. Write one such as B12 or B2:B9.', { place: x })); if (q.r2 >= s.rows.length || q.c2 >= s.cols.length) throw new Unclear(t('“{place}” is outside this sheet.', { place: x })); return q;
}
export const numberIn = (x: string) => { const y = inputIn(x.trim()).replace(/[\s,]/g, ''); return y !== '' && Number.isFinite(Number(y)) ? Number(y) : null; };
