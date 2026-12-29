/** Ready-made looks for a table, their colour, and which rows and columns stand out. */
import { cellLook, groundOf, hexOf, inkOn, lineAbove, lineBefore, SKINS, type Line, type Skin, type Slide, type Slot, type TableItem, type Theme } from '@baobab/slides';
import { t } from '../i18n.ts';

const NAMES: Record<Skin, string> = { bands: 'Shaded rows', lines: 'Few lines', grid: 'All lines', soft: 'Light colour', strong: 'Strong colour', none: 'Nothing' };
const TINTS: Slot[] = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'dk1'], TINT_NAMES = ['Accent 1', 'Accent 2', 'Accent 3', 'Accent 4', 'Accent 5', 'Accent 6', 'Dark 1'];
/** A small picture of a table with this look. */
function Small({ i, s, theme }: { i: TableItem; s: Slide; theme: Theme }) {
  const W = 22, H = 11, like = { ...i, rows: [0, 1, 2, 3, 4], cols: [0, 1, 2], styles: undefined, joins: undefined }, hex = (l: Line) => ({ stroke: hexOf(l.color, theme), strokeWidth: l.w, strokeOpacity: 1 - (l.clear ?? 0) / 100 });
  return <svg viewBox="-2 -2 70 59" width="70" height="59" style={{ background: groundOf(s, theme) }} aria-hidden="true">{like.rows.flatMap((r) => like.cols.map((c) => { const l = cellLook(like, r, c, s, theme); return <g key={`${r}${c}`}>{l.fill && <rect x={c * W} y={r * H} width={W} height={H} fill={hexOf(l.fill, theme)} />}<rect x={c * W + 4} y={r * H + (l.b ? 4 : 4.75)} width={c ? 9 : 13} height={l.b ? 3 : 1.5} fill={hexOf(l.color, theme)} opacity={0.8} /></g>; }))}
    {[...like.rows, 5].map((r) => { const l = lineAbove(like, r, s, theme); return l && <line key={`h${r}`} x1={0} x2={W * 3} y1={r * H} y2={r * H} {...hex(l)} />; })}{[...like.cols, 3].map((c) => { const l = lineBefore(like, c, s, theme); return l && <line key={`v${c}`} y1={0} y2={H * 5} x1={c * W} x2={c * W} {...hex(l)} />; })}</svg>;
}
export function TableLook({ i, s, theme, set }: { i: TableItem; s: Slide; theme: Theme; set: (part: object) => void }) {
  const now = i.skin ?? 'bands', tint = i.tint ?? 'a1', skin = (k: Skin) => (k === 'bands' ? undefined : k), box = (label: string, on: boolean, part: object) => <label className="forms-switch"><input type="checkbox" checked={on} onChange={() => set(part)} /><span>{t(label)}</span></label>;
  return <section className="table-look"><h3>{t('Look of the table')}</h3>
    <div className="skins" role="group" aria-label={t('Look of the table')}>{SKINS.map((k) => <button type="button" key={k} aria-pressed={k === now} onClick={() => set({ skin: skin(k) })}><Small i={{ ...i, skin: skin(k) }} s={s} theme={theme} /><small>{t(NAMES[k])}</small></button>)}</div>
    <div className="tints" role="group" aria-label={t('Colour of the table')}>{TINTS.map((c, n) => <button type="button" key={c} aria-label={t(TINT_NAMES[n]!)} title={t(TINT_NAMES[n]!)} aria-pressed={c === tint} style={{ background: theme.colors[c], color: theme.colors[inkOn(theme.colors[c], theme)] }} onClick={() => set({ tint: c === 'a1' ? undefined : c })}>{c === tint ? '✓' : ''}</button>)}</div>
    {box('Heading row', !!i.head, { head: i.head ? undefined : 1 })}{box('Last row adds up', !!i.last, { last: i.last ? undefined : 1 })}{box('First column stands out', !!i.side, { side: i.side ? undefined : 1 })}{box('Every second row shaded', !i.flat, { flat: i.flat ? undefined : 1 })}
    {i.styles && <p className="hint">{t('Cells with a look of their own keep it. “Look of the theme again” in the Table menu takes it away.')}</p>}</section>;
}
