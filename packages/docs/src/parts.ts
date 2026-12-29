/**
 * Parts of a document with their own page, which Word calls sections. As in Word, the end of a part holds that part's settings; the last part has those of the document itself.
 */
import { cleanMeta, PAGE_MM, type Meta, type Node } from './index.ts';

export const PART_KEYS = ['pageSize', 'landscape', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'header', 'footer', 'pageNumbers', 'pageTotal', 'pageFrom', 'firstOwn', 'firstHeader', 'firstFooter', 'firstNumber', 'evenOwn', 'evenHeader', 'evenFooter', 'columns'] as const;
/** Where the number stands on left pages: outside, as on right pages. */
export const otherSide = (p: Meta['pageNumbers']): Meta['pageNumbers'] => (p === 'left' ? 'right' : p === 'right' ? 'left' : p);
export type PartSettings = Pick<Meta, (typeof PART_KEYS)[number]>;
export const partOf = (raw: unknown): PartSettings => { const all = cleanMeta((typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>); return Object.fromEntries(PART_KEYS.map((k) => [k, all[k]])) as unknown as PartSettings; };
/** `here`: the part goes on where the last one ended, instead of on a new page. */
export interface Part { settings: PartSettings; here: boolean; content: Node[] }
export function partsOf(doc: Node, meta: Meta): Part[] {
  const out: Part[] = []; let content: Node[] = [], here = false;
  for (const n of doc.content ?? []) if (n.type === 'sectionBreak') { out.push({ settings: partOf(n.attrs?.part), here, content }); content = []; here = n.attrs?.here === true; } else content.push(n);
  return [...out, { settings: partOf(meta), here, content }];
}
/** Width and height of the paper in millimetres. */
export const paperOf = (p: PartSettings): [number, number] => { const [short, long] = PAGE_MM[p.pageSize]; return p.landscape ? [long, short] : [short, long]; };
/** Two parts on paper of the same form can share a page. */
export const samePaper = (a: PartSettings, b: PartSettings) => PART_KEYS.every((k) => k === 'columns' || a[k] === b[k]);
