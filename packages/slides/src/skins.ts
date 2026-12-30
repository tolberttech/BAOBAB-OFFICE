/** The ready-made looks of tables: fillings, lines and bold words that come from one colour of the theme. */
import { contrast, groundOf, hexOf, inkOn, type Color, type Slide, type Slot, type TableItem, type Theme } from './model.ts';

export const SKINS = ['bands', 'lines', 'grid', 'soft', 'strong', 'none'] as const;
export type Skin = (typeof SKINS)[number];
export interface Line { color: Color; w: number; /** How much shows through. */ clear?: number; dash?: 'dash' | 'dot' }
type Page = Pick<Slide, 'bg' | 'blend'>;
type Table = Pick<TableItem, 'head' | 'skin' | 'tint' | 'last' | 'side' | 'flat'> & { rows?: unknown[] };

const mix = (a: string, b: string, part: number): Color => `#${[1, 3, 5].map((n) => Math.round(parseInt(a.slice(n, n + 2), 16) * part + parseInt(b.slice(n, n + 2), 16) * (1 - part)).toString(16).padStart(2, '0')).join('')}`;
/** What a cell is because of its place. */
export function skinCell(i: Table, r: number, c: number, s: Page, t: Theme): { fill?: Color; color: Color; b: boolean } {
  const skin = i.skin ?? 'bands', tint: Color = i.tint ?? 'a1', ground = groundOf(s, t), hex = hexOf(tint, t), head = !!i.head && r === 0, last = !!i.last && !head && r === (i.rows?.length ?? 0) - 1, side = !!i.side && c === 0, band = !i.flat && !last && (r - (i.head ? 1 : 0)) % 2 === 1, b = head || last || side;
  const on = (fill: Color | undefined): { fill?: Color; color: Color; b: boolean } => ({ ...(fill ? { fill } : {}), color: inkOn(fill ? hexOf(fill, t) : ground, t), b });
  if (skin === 'none') return { ...on(undefined), b: false };
  // A light shade on a dark slide of a light theme would glare, and the other way round.
  const other = (inkOn(ground, t) === 'lt1') !== (t.bg === 'dk1');
  if (skin === 'bands') return on(head ? tint : band ? (i.tint || other ? mix(hex, ground, 0.16) : t.bg === 'dk1' ? 'dk2' : 'lt2') : undefined);
  if (skin === 'soft') return on(head || last || side ? tint : mix(hex, ground, band || i.flat ? 0.16 : 0.32));
  if (skin === 'strong') return on(head ? 'dk1' : mix(hex, '#000000', last ? 0.6 : side || band ? 0.78 : 1));
  // Words in the colour of the table only where they stay easy to read.
  const plain = on(skin === 'lines' && band ? mix(hex, ground, 0.16) : undefined); return head && contrast(hex, ground) >= 4.5 ? { ...plain, color: tint } : plain;
}
/** The line above row `r`; the one after the last row is under the table. */
export function lineAbove(i: Table, r: number, s: Page, t: Theme): Line | undefined {
  const skin = i.skin ?? 'bands', color: Color = i.tint ?? 'a1', n = i.rows?.length ?? 0, under = !!i.head && r === 1 && n > 1, total = !!i.last && r === n - 1 && r > 0;
  if (skin === 'none') return undefined;
  if (skin === 'bands') return r ? { color, w: total ? 2 : 1, ...(total ? {} : { clear: 50 }) } : undefined;
  if (skin === 'lines') return !r || r === n ? { color, w: 2 } : under || total ? { color, w: 1 } : undefined;
  if (skin === 'grid') return { color, w: under || total ? 2 : 1 };
  if (skin === 'soft') return r && r < n ? { color: groundOf(s, t) as Color, w: under || total ? 3 : 1 } : undefined;
  return under || total ? { color: groundOf(s, t) as Color, w: 2 } : undefined;
}
/** The line to the left of column `c`; the one after the last column is at the right end. */
export function lineBefore(i: Table & { cols: unknown[] }, c: number, s: Page, t: Theme): Line | undefined { const skin = i.skin ?? 'bands'; return skin === 'grid' ? { color: i.tint ?? 'a1', w: 1 } : skin === 'soft' && c && c < i.cols.length ? { color: groundOf(s, t) as Color, w: 1 } : undefined; }

/** The line above one cell, or under the one before it: its own, else that of the ready-made look. Two cells share a line, so both are asked. */
export function topLine(i: Table & Pick<TableItem, 'styles'>, r: number, c: number, s: Page, t: Theme): Line | undefined { const x = i.styles?.[`${r}:${c}`]?.et ?? i.styles?.[`${r - 1}:${c}`]?.eb; return x === 'none' ? undefined : x ?? lineAbove(i, r, s, t); }
/** The line at the left of one cell, or at the right of the one before it. */
export function leftLine(i: Table & Pick<TableItem, 'styles'> & { cols: unknown[] }, r: number, c: number, s: Page, t: Theme): Line | undefined { const x = i.styles?.[`${r}:${c}`]?.el ?? i.styles?.[`${r}:${c - 1}`]?.er; return x === 'none' ? undefined : x ?? lineBefore(i, c, s, t); }

// ---- The styles of PowerPoint ------------------------------------------------------------------------------------------------

/** For each look the styles without an accent and with accents 1 to 6. */
const IDS: Partial<Record<Skin, string[]>> = {
  lines: ['9D7B26C5-4107-4FEC-AEDC-1716B250A1EF', '3B4B98B0-60AC-42C2-AFA5-B58CD77FA1E5', '0E3FDE45-AF77-4B5C-9715-49D594BDF05E', 'C083E6E3-FA7D-4D7B-A595-EF9225AFEA82', 'D27102A9-8310-4765-A935-A1911B00CA55', '5FD0F851-EC5A-4D38-B0AD-8093EC10F338', '68D230F3-CF80-4859-8CE7-A43EE81993B5'],
  grid: ['616DA210-FB5B-4158-B5E0-FEB733F419BA', 'BC89EF96-8CEA-46FF-86C4-4CE0E7609802', '5DA37D80-6434-44D0-A028-1B22A696006F', '8799B23B-EC83-4686-B30A-512413B5E67A', 'ED083AE6-46FA-4A59-8FB0-9F97EB10719F', 'BDBED569-4797-4DF1-A0F4-6AAB3CD982D8', 'E8B1032C-EA38-4F05-BA0D-38AFFFC7BED3'],
  bands: ['793D81CF-94F2-401A-BA57-92F5A7B2D0C5', 'B301B821-A1FF-4177-AEE7-76D212191A09', '9DCAF9ED-07DC-4A11-8D7F-57B35C25682E', '1FECB4D8-DB02-4DC6-A0A2-4F2EBAE1DC90', '1E171933-4619-4E11-9A3F-F7608DF75F80', 'FABFCF23-3B69-468F-B69F-88F6DE6A72F2', '10A1B5D5-9B99-4C35-A422-299274C87663'],
  soft: ['073A0DAA-6AF3-43AB-8588-CEC1D06C72B9', '5C22544A-7EE6-4342-B048-85BDC9FD1C3A', '21E4AEA4-8DFA-4A89-87EB-49C32662AFE0', 'F5AB1C69-6EDB-4FF4-983F-18BD219EF322', '00A15C55-8517-42AA-B614-E9B94910E393', '7DF18680-E054-41AD-8BC1-D1AEF772440D', '93296810-A885-4BE3-A3E7-6D5BEEA58F35'],
  strong: ['E8034E78-7F5D-4C2E-B375-FC64B27BC917', '125E5076-3810-47DD-B79F-674D7AD40C01', '37CE84F3-28C3-443E-9E96-99CF82512B78', 'D03447BB-5D67-496B-8E87-E561075AD55C', 'E929F9F4-4A8F-4326-A1B4-22849713DDAB', '8FD4443E-F989-4FC4-A0C8-D5A2AF1F390B', 'AF606853-7671-496A-8E4F-DF71F8EC918B'],
};
const TINTS: Slot[] = ['dk1', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6'], BARE = '2D5ABB26-0587-4C30-8999-92F81FD0307C', BLACK_GRID = '5940675A-B579-460E-94D1-54222C63F5DA';
export const skinId = (i: Pick<TableItem, 'skin' | 'tint'>): string => `{${i.skin === 'none' ? BARE : IDS[i.skin ?? 'bands']![Math.max(0, TINTS.indexOf(i.tint ?? 'a1'))]}}`;
/** What Baobab has for a style of PowerPoint, or null when there is nothing like it. */
export function skinOf(id: string): Pick<TableItem, 'skin' | 'tint'> | null {
  const x = id.replace(/[{}\s]/g, '').toUpperCase(); if (!x || x === BARE) return { skin: 'none' }; if (x === BLACK_GRID) return { skin: 'grid', tint: 'dk1' };
  for (const [skin, all] of Object.entries(IDS) as [Skin, string[]][]) { const n = all.indexOf(x); if (n >= 0) return { ...(skin === 'bands' ? {} : { skin }), ...(n === 1 ? {} : { tint: TINTS[n]! }) }; } return null;
}
