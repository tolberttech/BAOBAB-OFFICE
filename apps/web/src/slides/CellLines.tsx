/** The lines of chosen cells in a table: first how a line looks, then where it goes. The last place follows when the look is changed, so either can be chosen first. */
import { useRef, useState } from 'react';
import { groundOf, hexOf, inkOn, type Color, type Edges, type Line } from '@baobab/slides';
import { t } from '../i18n.ts';
import { Button } from '../ui/kit.tsx';
import type { SlideDesk } from './desk.ts';
import { Colors } from './Toolbar.tsx';

const PLACES: [Edges, string, string][] = [['all', 'All lines', 'M3 3h18v18H3zM12 3v18M3 12h18'], ['outer', 'Around', 'M3 3h18v18H3z'], ['inner', 'Inside', 'M12 3v18M3 12h18'], ['top', 'Above', 'M3 3h18'], ['bottom', 'Below', 'M3 21h18'], ['left', 'At the left', 'M3 3v18'], ['right', 'At the right', 'M21 3v18']];
const WIDTHS = [0.5, 1, 1.5, 2, 3, 4, 6], KINDS = [['', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']] as const;
/** What was used last stays for the next cells. */
/** Without a colour a line has that of the words, so that it can be seen on any slide. */
let last: { color?: Color; w: number; dash?: 'dash' | 'dot' } = { w: 1 };

export function CellLines({ desk }: { desk: SlideDesk }) {
  const [pen, setPen] = useState(last), where = useRef<Edges | null>(null), { theme } = desk.deck.read(), ink = (p: typeof last): Line => ({ ...p, color: p.color ?? inkOn(groundOf(desk.s ?? {}, theme), theme) }), put = (at: Edges, l: Line | 'none' | undefined) => { where.current = l && l !== 'none' ? at : null; desk.edge(at, l); };
  const change = (part: Partial<typeof last>) => { last = { ...pen, ...part }; if (!last.dash) delete last.dash; setPen(last); if (where.current) desk.edge(where.current, ink(last)); };
  return <div className="cell-lines"><div className="places" role="group" aria-label={t('Where the lines go')}>{PLACES.map(([k, name, d]) => <button type="button" key={k} onClick={() => put(k, ink(pen))}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 3h18v18H3zM12 3v18M3 12h18" className="rest" /><path d={d} /></svg><small>{t(name)}</small></button>)}<button type="button" onClick={() => put('all', 'none')}><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M3 3h18v18H3zM12 3v18M3 12h18" className="rest" /></svg><small>{t('No lines')}</small></button></div>
    <div className="pen"><label className="field"><span>{t('Thickness')}</span><select value={pen.w} onChange={(e) => change({ w: Number(e.target.value) })}>{WIDTHS.map((w) => <option key={w} value={w}>{w.toLocaleString()}</option>)}</select></label><label className="field"><span>{t('Kind of line')}</span><select value={pen.dash ?? ''} onChange={(e) => change({ dash: (e.target.value || undefined) as 'dash' | undefined })}>{KINDS.map(([k, name]) => <option key={k} value={k}>{t(name)}</option>)}</select></label></div>
    <svg className="sample" style={{ background: groundOf(desk.s ?? {}, theme) }} width="100%" height="12" aria-hidden="true"><line x1="4" x2="100%" y1="6" y2="6" stroke={hexOf(ink(pen).color, theme)} strokeWidth={pen.w} strokeDasharray={pen.dash === 'dot' ? `${pen.w}` : pen.dash ? `${pen.w * 3}` : undefined} /></svg>
    <Colors theme={theme} onPick={(c) => { if (c) change({ color: c }); }} /><Button className="wide" onClick={() => put('all', undefined)}>{t('As the look of the table has it')}</Button></div>;
}
