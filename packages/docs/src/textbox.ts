/** Boxes in the text: how they stand and look. */
export interface BoxAttrs { /** Across the page, or at one side with the text running past. */ side: 'full' | 'left' | 'right'; /** Parts of a hundred of the text's width, when it stands at a side. */ width: number; fill: string | null; line: string | null }
export const BOX_LOOKS: { name: string; fill: string | null; line: string | null }[] = [
  { name: 'Grey', fill: '#f1f5f9', line: '#cbd5e1' }, { name: 'Blue', fill: '#e6f0ff', line: '#1b63d1' }, { name: 'Green', fill: '#e3f5ea', line: '#1d7a46' }, { name: 'Gold', fill: '#fff6db', line: '#d99a12' }, { name: 'Red', fill: '#fdeae7', line: '#b3321f' }, { name: 'Only a line', fill: null, line: '#4a5568' }, { name: 'Only a colour', fill: '#e2e8f0', line: null }, { name: 'Nothing', fill: null, line: null },
];
const color = (v: unknown, usual: string | null): string | null => (v === null ? null : typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : usual);
export function cleanBox(raw: unknown): BoxAttrs {
  const r = (raw ?? {}) as Record<string, unknown>, w = Math.round(Number(r.width));
  return { side: r.side === 'left' || r.side === 'right' ? r.side : 'full', width: w >= 15 && w <= 85 ? w : 40, fill: color(r.fill, BOX_LOOKS[0]!.fill), line: color(r.line, BOX_LOOKS[0]!.line) };
}
/** Says in a Word file that a table of one cell is a text box. */
export const BOX_STYLE = 'BaobabTextBox';
