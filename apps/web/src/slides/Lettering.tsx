/** The choice of decorative lettering. */
import './look.css';
import { BENDS, hexOf, LETTERINGS, type Art, type Bend, type Color, type ShapeItem, type Theme } from '@baobab/slides';
import { t } from '../i18n.ts';
import { Popover } from '../ui/kit.tsx';
import { Colors } from './Toolbar.tsx';
import type { SlideDesk } from './desk.ts';
import { artStyle, css, family } from './View.tsx';

export const BEND_NAMES: Record<Bend, string> = { arch: 'Bow upwards', bowl: 'Bow downwards', circle: 'All around', wave: 'Wave', rise: 'Rising', fall: 'Falling' };
/** Bows need height: a box that is too flat, or that still has the size of the form before, gets the one its form asks for, around the same middle. */
export function roomFor(i: ShapeItem, bend: Bend | undefined): Partial<ShapeItem> {
  const letter = (i.size ?? 18) * 1.6, ask = (b: Bend | undefined): [number, number] => (b === 'circle' ? [Math.min(i.w, 420), Math.min(i.w, 420)] : [i.w, b === 'arch' || b === 'bowl' ? i.w * 0.4 : b ? i.w * 0.25 : letter * 1.2]), [w, h] = ask(bend), before = ask(i.art?.bend)[1];
  if (i.h >= h * 0.8 && Math.abs(i.h - before) > 2 && bend !== 'circle') return {}; const out = bend === 'arch' || bend === 'circle' ? letter : 0; return { w: Math.round(w), h: Math.round(h), x: Math.round(i.x + (i.w - w) / 2), y: Math.round(Math.max(out, i.y + (i.h - h) / 2)) };
}
/** The looks, each shown on two letters. */
export function Looks({ theme, back, now, onPick }: { theme: Theme; back: string; now?: ShapeItem; onPick: (l: (typeof LETTERINGS)[number] | null) => void }) {
  const same = (l: (typeof LETTERINGS)[number]) => { const { bend: _, ...a } = now?.art ?? {}; return !!now && now.color === l.color && JSON.stringify(a) === JSON.stringify(l.art) && JSON.stringify(now.shadow) === JSON.stringify(l.shadow); };
  return <div className="letterings">{LETTERINGS.map((l) => <button type="button" key={l.id} aria-label={t(l.name)} title={t(l.name)} aria-pressed={now ? same(l) : undefined} onClick={() => onPick(l)} style={{ background: back }}><span aria-hidden="true" style={{ ...Object.fromEntries(Object.entries(theme.colors).map(([k, v]) => [`--${k}`, v])), color: hexOf(l.color, theme), fontFamily: family(theme.head), ...artStyle(l.art, l.color), ...(l.shadow ? { filter: `drop-shadow(${(Math.cos((l.shadow.dir * Math.PI) / 180) * l.shadow.far) / 2}px ${(Math.sin((l.shadow.dir * Math.PI) / 180) * l.shadow.far) / 2}px ${l.shadow.blur / 4}px color-mix(in srgb, ${css(l.shadow.color)} ${100 - l.shadow.clear}%, transparent))` } : {}) }}>Aa</span></button>)}
    {now && <button type="button" className="plain-look" aria-pressed={!now.art} onClick={() => onPick(null)}>{t('Plain')}</button>}</div>;
}
export function LetteringPart({ desk, i, back, set }: { desk: SlideDesk; i: ShapeItem; back: string; set: (part: object) => void }) {
  const { theme } = desk.deck.read(), art = i.art ?? {}, put = (part: Partial<Art>) => { const next = { ...art, ...part }; for (const k of Object.keys(next) as (keyof Art)[]) if (next[k] === undefined) delete next[k]; set({ art: Object.keys(next).length ? next : undefined, ...('bend' in part ? roomFor(i, part.bend) : {}) }); };
  const color = (label: string, key: 'to' | 'edge' | 'glow', more: Partial<Art>) => <Popover label={label} className="wide-button" button={<><i className="dot" style={{ background: art[key] ? hexOf(art[key]!, theme) : 'transparent' }} />{label}</>}>{(close) => <Colors theme={theme} none={t('None')} onPick={(c: Color | null) => { put(c ? { ...more, [key]: c } : Object.fromEntries(Object.keys({ ...more, [key]: 1 }).map((k) => [k, undefined]))); close(); }} />}</Popover>;
  return <section><h3>{t('Decorative lettering')}</h3>
    <Looks theme={theme} back={back} now={i} onPick={(l) => { const bend = art.bend ? { bend: art.bend } : {}, next = { ...l?.art, ...bend }; set({ color: l?.color, art: Object.keys(next).length ? next : undefined, shadow: l?.shadow }); }} />
    <label className="field">{t('Form')}<select value={art.bend ?? ''} onChange={(e) => put({ bend: (e.target.value || undefined) as Bend | undefined })}><option value="">{t('Straight')}</option>{BENDS.map((b) => <option key={b} value={b}>{t(BEND_NAMES[b])}</option>)}</select></label>
    <div className="buttons">{color(t('Changes into'), 'to', { dir: art.dir ?? 90 })}{color(t('Edge'), 'edge', { edgeW: art.edgeW ?? 1.5 })}{color(t('Glow'), 'glow', { glowR: art.glowR ?? 10 })}</div>
    {art.edge && <label className="field">{t('Edge: {n}', { n: art.edgeW ?? 1.5 })}<input type="range" min={0.5} max={6} step={0.5} value={art.edgeW ?? 1.5} onChange={(e) => put({ edgeW: Number(e.target.value) })} /></label>}
    {art.bend && <p className="hint">{t('While you write, the words stand straight.')}</p>}</section>;
}
