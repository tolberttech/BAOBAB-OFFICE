import { ArrowDown, ArrowUp, Link2, Play, RefreshCw, Trash2, Unlock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { backOf, contrast, decoration, ENTERS, ends, facing, hexOf, holds, isEmptyText, masterOf, OLD, pageOf, SHADOWS, SLOTS, THEMES, TRANSITIONS, underOf, usual, WIDE, type Blend, type ChartItem, type Color, type Item, type LineItem, type Shadow, type Theme, type Transition } from '@baobab/slides';
import { FONTS } from '../fonts.ts';
import { t } from '../i18n.ts';
import { KIND_NAMES } from '../sheets/Chart.tsx';
import { Button, IconButton, Popover, toast } from '../ui/kit.tsx';
import type { SlideDesk } from './desk.ts';
import { EverySlide, pageName } from './Masters.tsx';
import { MediaPanel } from './Media.tsx';
import { Colors, Layouts, SHAPE_NAMES } from './Toolbar.tsx';
import { family, nameOf } from './View.tsx';

/** A field that changes the slide when it is left, not at every letter. */
export function Text({ label, value, onChange, area }: { label: string; value: string; onChange: (s: string) => void; area?: boolean }) {
  const [text, setText] = useState(value); useEffect(() => setText(value), [value]); const done = () => { if (text !== value) onChange(text); }, more = { value: text, maxLength: 1000, onBlur: done, onChange: (e: { target: { value: string } }) => setText(e.target.value) };
  return <label className="field">{label}{area ? <textarea rows={3} {...more} /> : <input {...more} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />}</label>;
}
function Num({ label, value, onChange, min = -20_000 }: { label: string; value: number; onChange: (n: number) => void; min?: number }) {
  const said = String(Math.round(value * 10) / 10), [text, setText] = useState(said); useEffect(() => setText(said), [said]);
  const done = () => { const n = Number(text.replace(',', '.')); if (text.trim() && Number.isFinite(n) && n >= min && text !== said) onChange(n); else setText(said); };
  return <label className="field">{label}<input inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onChange(Math.max(min, value + (e.key === 'ArrowUp' ? 1 : -1))); } }} /></label>;
}

const MOVES: Record<Transition, string> = { none: 'None', fade: 'Fade', push: 'Push', wipe: 'Wipe', cover: 'Cover', zoom: 'Zoom' };
function ThemeButton({ theme, on, onPick }: { theme: Theme; on: boolean; onPick: () => void }) {
  const u = usual({ role: 'title' }, 0, {}, theme), v = usual({ role: 'body' }, 0, {}, theme);
  return <button type="button" className="theme" aria-pressed={on} onClick={onPick}><span aria-hidden="true" style={{ background: theme.colors[theme.bg], position: 'relative' }}>{decoration(theme, { layout: 'content' }, { w: 128, h: 72 }).map((d, n) => <i key={n} style={{ left: `${(d.x / 128) * 100}%`, top: d.y > 0 ? 'auto' : 0, bottom: d.y > 0 ? 0 : undefined, width: d.h >= 72 ? 5 : `${(d.w / 128) * 100}%`, height: d.h >= 72 ? '100%' : 6, background: theme.colors[d.fill] }} />)}<b style={{ color: hexOf(u.color, theme), fontFamily: family(theme.head) }}>Aa</b><em style={{ color: hexOf(v.color, theme) }}>{SLOTS.slice(4).map((s) => <i key={s} style={{ background: theme.colors[s] }} />)}</em></span><small>{t(theme.name)}</small></button>;
}
const SIDE_NAMES = ['Top', 'Left', 'Bottom', 'Right'];
/** The form of a line, and the things it hangs on. */
function LineSection({ desk, i, set }: { desk: SlideDesk; i: LineItem; set: (part: object) => void }) {
  const things = desk.s!.items.filter((x) => holds(x) && !x.fixed), of = (id: string | undefined) => things.find((x) => x.id === id);
  // A newly chosen thing is held at the side that looks at the other end.
  const pick = (key: 'from' | 'to', id: string) => { const on = of(id), other = of(i[key === 'from' ? 'to' : 'from']?.id); if (!on) { set({ [key]: undefined }); return; } const p = ends(i)[key === 'from' ? 1 : 0], side = facing(on, other ?? { ...i, kind: 'line', x: p[0], y: p[1], w: 0, h: 0 })[0]; set({ [key]: { id, side } }); };
  const row = (key: 'from' | 'to', name: string) => <div className="pair"><label className="field">{name}<select value={i[key]?.id ?? ''} onChange={(e) => pick(key, e.target.value)}><option value="">{t('Nothing')}</option>{things.map((x) => <option key={x.id} value={x.id}>{nameOf(x)}</option>)}</select></label>{i[key] && <label className="field">{t('Side')}<select value={i[key]!.side} onChange={(e) => set({ [key]: { ...i[key]!, side: Number(e.target.value) } })}>{SIDE_NAMES.map((n, k) => <option key={n} value={k}>{t(n)}</option>)}</select></label>}</div>;
  return <section><label className="field">{t('Form')}<select value={i.bend ?? ''} onChange={(e) => set({ bend: e.target.value || undefined, axes: undefined })}><option value="">{t('Straight')}</option><option value="elbow">{t('With corners')}</option><option value="curve">{t('Curved')}</option></select></label>
    <label className="check"><input type="checkbox" checked={!!i.start} onChange={(e) => set({ start: e.target.checked || undefined })} />{t('Tip at the start')}</label><label className="check"><input type="checkbox" checked={!!i.end} onChange={(e) => set({ end: e.target.checked || undefined })} />{t('Tip at the end')}</label>
    {row('from', t('Starts at'))}{row('to', t('Ends at'))}<p className="hint">{t('A line follows the things it hangs on. You can also drag its ends onto them.')}</p></section>;
}
const shadeOf = (s: Shadow | undefined) => (!s ? '' : Object.entries(SHADOWS).find(([, x]) => x.blur === s.blur && x.far === s.far && x.dir === s.dir && x.color === s.color && x.clear === s.clear)?.[0] ?? 'own');
const WAYS: [number, string, string][] = [[0, '→', 'To the right'], [45, '↘', 'To the lower right'], [90, '↓', 'Down'], [135, '↙', 'To the lower left']];
/** Lets a colour become another one, and says in which direction. */
function Blending({ theme, base, blend, onChange }: { theme: Theme; base: Color; blend: Blend | undefined; onChange: (b: Blend | undefined) => void }) {
  return <div className="blending"><label className="check"><input type="checkbox" checked={!!blend} onChange={(e) => onChange(e.target.checked ? { to: base === 'a2' ? 'a1' : 'a2', dir: 45 } : undefined)} />{t('Change slowly into another colour')}</label>
    {blend && <div className="buttons"><Popover label={t('Second colour')} className="wide-button" button={<><i className="dot" style={{ background: hexOf(blend.to, theme) }} />{t('Second colour')}</>}>{(close) => <Colors theme={theme} onPick={(c) => { if (c) onChange({ ...blend, to: c }); close(); }} />}</Popover>{WAYS.map(([dir, sign, name]) => <IconButton key={dir} label={t(name)} active={blend.dir === dir} onClick={() => onChange({ ...blend, dir })}><span aria-hidden="true">{sign}</span></IconButton>)}</div>}</div>;
}
export function DesignPanel({ desk, onLogo }: { desk: SlideDesk; onLogo: () => void }) {
  const show = desk.deck.read(), s = desk.s, { theme, size } = show, ids = desk.chosen, set = (part: Parameters<SlideDesk['deck']['setSlide']>[1]) => desk.deck.setSlide(ids, part), kind = Math.abs(size.w / size.h - WIDE.w / WIDE.h) < 0.01 ? 'wide' : Math.abs(size.w / size.h - OLD.w / OLD.h) < 0.01 ? 'old' : 'own', fixed = s?.items.filter((i) => i.fixed) ?? [], page = desk.master ? pageOf(s?.id ?? '') : undefined, shared = !!masterOf(show, 'all')?.items.length || (!!s && !page && !!masterOf(show, s.layout)?.items.some((i) => !i.role));
  const own = (part: Partial<Theme>) => desk.deck.setTheme({ ...theme, ...part, id: 'own', name: t('Own colours'), decor: 'none' });
  return <>
    <section><h3>{t('Theme')}</h3><div className="themes">{THEMES.map((x) => <ThemeButton key={x.id} theme={x} on={x.id === theme.id} onPick={() => desk.deck.setTheme(x)} />)}{theme.id === 'own' && <ThemeButton theme={theme} on onPick={() => {}} />}</div>
      <details><summary>{t('Change its colours and fonts')}</summary><div className="own-colors">{SLOTS.map((k) => <label key={k} title={k}><input type="color" aria-label={t('Colour {name}', { name: k })} value={theme.colors[k]} onChange={(e) => own({ colors: { ...theme.colors, [k]: e.target.value } })} /></label>)}</div><label className="field">{t('Font of titles')}<select value={theme.head} onChange={(e) => own({ head: e.target.value })}>{[...new Set([...FONTS, theme.head])].map((f) => <option key={f}>{f}</option>)}</select></label><label className="field">{t('Font of text')}<select value={theme.body} onChange={(e) => own({ body: e.target.value })}>{[...new Set([...FONTS, theme.body])].map((f) => <option key={f}>{f}</option>)}</select></label></details></section>
    <EverySlide desk={desk} onLogo={onLogo} />
    {s && <section><h3>{page ? pageName(page) : ids.length > 1 ? t('These {n} slides', { n: ids.length }) : t('This slide')}</h3>
      <div className="buttons"><Popover label={t('Background')} className="wide-button" button={<><i className="dot" style={{ background: hexOf(backOf(s, theme), theme) }} />{t('Background')}</>}>{(close) => <Colors theme={theme} none={t('As the theme')} onPick={(c) => { set({ bg: c ?? (page && page !== 'all' ? theme.bg : undefined), ...(c ? {} : { blend: undefined }) }); close(); }} />}</Popover>{!page && <Popover label={t('Layout')} className="wide-button" button={t('Layout')}>{(close) => <Layouts desk={desk} now={s.layout} onPick={(l) => { close(); desk.deck.run(() => { for (const id of ids) desk.deck.setLayout(id, l); }); }} />}</Popover>}</div>
      <Blending theme={theme} base={backOf(s, theme)} blend={s.blend} onChange={(blend) => set({ blend })} />
      {(page ? page !== 'all' : theme.decor !== 'none' || shared) && <label className="check"><input type="checkbox" checked={!s.plain} onChange={(e) => set({ plain: e.target.checked ? undefined : 1 })} />{page || shared ? t('Show what stands on every slide') : t('Show the stripes of the theme')}</label>}
      {!page && <label className="check"><input type="checkbox" checked={!!s.hidden} onChange={(e) => set({ hidden: e.target.checked ? 1 : undefined })} />{t('Skip while presenting')}</label>}
      {fixed.length > 0 && <Button icon={<Unlock />} onClick={() => desk.set(Object.fromEntries(fixed.map((i) => [i.id, { fixed: undefined }])))}>{t('Let me change the {n} background parts', { n: fixed.length })}</Button>}
      {!page && <><label className="field">{t('How this slide comes in')}<select value={s.transition ?? 'none'} onChange={(e) => set({ transition: e.target.value as Transition })}>{TRANSITIONS.map((k) => <option key={k} value={k}>{t(MOVES[k])}</option>)}</select></label>
      <Button onClick={() => { desk.deck.setSlide(desk.slides.map((x) => x.id), { transition: s.transition }); toast(t('All slides come in this way now.')); }}>{t('Use this for all slides')}</Button></>}</section>}
    <section><label className="field">{t('Size of the slides')}<select value={kind} onChange={(e) => { if (e.target.value !== 'own') desk.deck.setSize(e.target.value === 'old' ? OLD : WIDE); }}><option value="wide">{t('Wide screen (16:9)')}</option><option value="old">{t('Older projector (4:3)')}</option>{kind === 'own' && <option value="own">{t('Own size')}</option>}</select></label></section>
  </>;
}

export function FormatPanel({ desk, onReplace, onPoster }: { desk: SlideDesk; onReplace: (id: string) => void; /** Another picture for a video, made from the video. */ onPoster: (id: string, b: Blob) => void }) {
  const i = desk.one, s = desk.s; if (!i || !s) return <p className="hint">{desk.items.length ? t('Choose one thing to see its size and more.') : t('Click something on the slide to change its size, place and more.')}</p>;
  const set = (part: object) => desk.set({ [i.id]: part });
  return <>
    {i.kind === 'chart' && <ChartEdit key={i.id} item={i} onChange={set} />}
    {i.kind === 'picture' && i.media && <MediaPanel key={`${i.id}${i.media.asset}`} i={i} file={desk.file} editable={desk.editable} name={nameOf(i)} set={set} onPoster={(b) => onPoster(i.id, b)} />}
    {i.kind === 'picture' && i.asset && <Button icon={<RefreshCw />} onClick={() => onReplace(i.id)}>{t('Another picture')}</Button>}
    {i.kind === 'shape' && <section><label className="field">{t('Shape')}<select value={i.path ? 'own' : i.shape} onChange={(e) => set({ shape: e.target.value, path: undefined })}>{i.path && <option value="own">{t('Drawn by hand')}</option>}{Object.entries(SHAPE_NAMES).map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></label>{i.fill && <label className="field">{t('See-through: {n}%', { n: i.clear ?? 0 })}<input type="range" min={0} max={95} step={5} value={i.clear ?? 0} onChange={(e) => set({ clear: Number(e.target.value) || undefined })} /></label>}{i.fill && <Blending theme={desk.deck.read().theme} base={i.fill} blend={i.blend} onChange={(blend) => set({ blend })} />}</section>}
    {i.kind === 'line' && <LineSection desk={desk} i={i} set={set} />}
    {(i.kind === 'shape' || (i.kind === 'picture' && i.asset)) && <section><label className="field">{t('Shadow')}<select value={shadeOf(i.shadow)} onChange={(e) => set({ shadow: SHADOWS[e.target.value as keyof typeof SHADOWS] })}><option value="">{t('None')}</option><option value="soft">{t('Soft')}</option><option value="far">{t('Floating')}</option><option value="hard">{t('Sharp')}</option>{shadeOf(i.shadow) === 'own' && <option value="own">{t('As in the file')}</option>}</select></label></section>}
    <section><h3>{t('Place and size')}</h3><div className="four"><Num label={t('Left')} value={i.x} onChange={(x) => set({ x })} /><Num label={t('Top')} value={i.y} onChange={(y) => set({ y })} />{i.kind !== 'table' && <><Num label={t('Width')} min={1} value={i.w} onChange={(w) => set({ w })} /><Num label={t('Height')} min={0} value={i.h} onChange={(h) => set({ h })} /></>}{i.kind !== 'table' && i.kind !== 'chart' && <Num label={t('Turned (degrees)')} value={i.rot ?? 0} onChange={(rot) => set({ rot: ((rot % 360) + 360) % 360 || undefined })} />}</div></section>
    <section>{(i.kind === 'picture' || i.kind === 'chart' || (i.kind === 'shape' && isEmptyText(i.text))) && <><Text area label={t('What it shows')} value={i.alt ?? ''} onChange={(alt) => set({ alt: alt.trim() || undefined })} /><p className="hint">{t('Read aloud to people who cannot see the picture.')}</p></>}{i.kind === 'shape' && !isEmptyText(i.text) && <Contrast desk={desk} />}</section>
  </>;
}
/** Says so when words are hard to read on their colour. */
function Contrast({ desk }: { desk: SlideDesk }) { const now = desk.look(), i = desk.one, s = desk.s; if (!now || !s || i?.kind !== 'shape') return null; const { theme } = desk.deck.read(), c = contrast(hexOf(now.color, theme), underOf(i, s, theme)); return c >= (now.size >= 24 || (now.b && now.size >= 18.5) ? 3 : 4.5) ? null : <p className="notice error">{t('These words are hard to read on this colour. Choose a darker or lighter one.')}</p>; }

function ChartEdit({ item, onChange }: { item: ChartItem; onChange: (part: object) => void }) {
  const [grid, setGrid] = useState(() => item.grid.map((r) => r.map((v) => (v === null ? '' : String(v))))), now = JSON.stringify(item.grid); useEffect(() => setGrid((JSON.parse(now) as ChartItem['grid']).map((r) => r.map((v) => (v === null ? '' : String(v))))), [now]);
  const value = (s: string, r: number, c: number) => { const x = s.trim(), n = Number(x.replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '').replace(',', '.')); return !x ? null : r && (c || item.chart === 'scatter') && Number.isFinite(n) ? n : x; };
  const save = (g: string[][]) => { const next = g.map((r, y) => r.map((v, x) => value(v, y, x))); if (JSON.stringify(next) !== now) onChange({ grid: next }); }, w = grid[0]!.length, put = (r: number, c: number, v: string) => setGrid((g) => g.map((x, y) => (y === r ? x.map((o, k) => (k === c ? v : o)) : x)));
  const paste = (e: React.ClipboardEvent, r: number, c: number) => { const rows = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, '').split('\n').map((x) => x.split('\t')); if (rows.length < 2 && rows[0]!.length < 2) return; e.preventDefault(); const H = Math.min(200, Math.max(grid.length, r + rows.length)), W = Math.min(26, Math.max(w, c + Math.max(...rows.map((x) => x.length)))), g = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => rows[y - r]?.[x - c] ?? grid[y]?.[x] ?? '')); setGrid(g); save(g); };
  const stack = item.chart === 'column' || item.chart === 'bar' || item.chart === 'area';
  return <section><label className="field">{t('Kind of chart')}<select value={item.chart} onChange={(e) => onChange({ chart: e.target.value })}>{Object.entries(KIND_NAMES).map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></label><Text label={t('Title')} value={item.title} onChange={(title) => onChange({ title })} />{stack && <label className="check"><input type="checkbox" checked={!!item.stacked} onChange={(e) => onChange({ stacked: e.target.checked ? 1 : undefined })} />{t('On top of each other')}</label>}
    <h3>{t('Numbers')}</h3><div className="chart-grid" tabIndex={-1}><table><tbody>{grid.map((r, y) => <tr key={y}>{r.map((v, x) => <td key={x}><input aria-label={t('Row {r}, column {c}', { r: y + 1, c: x + 1 })} value={v} placeholder={!y && !x ? '' : !y ? t('Name') : !x ? t('Name') : ''} onChange={(e) => put(y, x, e.target.value)} onBlur={() => save(grid)} onPaste={(e) => paste(e, y, x)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); const all = [...e.currentTarget.closest('table')!.querySelectorAll('input')]; all[(y + 1) * w + x]?.focus(); if (y === grid.length - 1) save(grid); } }} /></td>)}</tr>)}</tbody></table></div>
    <div className="buttons"><Button onClick={() => save([...grid, new Array<string>(w).fill('').with(0, `${t('New')} ${grid.length}`)])}>{t('Add row')}</Button><Button onClick={() => save(grid.map((r, y) => [...r, y ? '' : `${t('New')} ${w}`]))}>{t('Add column')}</Button><Button disabled={grid.length < 3} onClick={() => save(grid.slice(0, -1))}>{t('Remove row')}</Button><Button disabled={w < 3} onClick={() => save(grid.map((r) => r.slice(0, -1)))}>{t('Remove column')}</Button></div><p className="hint">{t('You can paste cells from a spreadsheet here.')}</p></section>;
}

const COMES: Record<NonNullable<Item['enter']>, string> = { appear: 'Appear', fade: 'Fade in', fly: 'Fly in', zoom: 'Grow', wipe: 'Wipe' };
export function AnimationPanel({ desk, onPlay }: { desk: SlideDesk; onPlay: () => void }) {
  const items = desk.items, how = items[0]?.enter, list = desk.entering, words = desk.one?.kind === 'shape' && desk.one.text.filter((p) => p.runs.length).length > 1 ? desk.one : null;
  return <>
    {items.length ? <section><label className="field">{t('How it comes in')}<select value={how ?? ''} onChange={(e) => desk.enter((e.target.value || null) as Item['enter'] | null)}><option value="">{t('It is there from the start')}</option>{ENTERS.map((k) => <option key={k} value={k}>{t(COMES[k])}</option>)}</select></label>{how && words && <label className="check"><input type="checkbox" checked={!!words.each} onChange={(e) => desk.setAll({ each: e.target.checked ? 1 : undefined })} />{t('One paragraph at each click')}</label>}</section> : <p className="hint">{t('Click something on the slide, then choose how it comes in while you present.')}</p>}
    {list.length > 0 && <section><h3>{t('Order of the clicks')}</h3><ol className="turns">{list.map((g, n) => <li key={n}><span aria-hidden="true">{n + 1}</span><ul>{g.map((i, k) => <li key={i.id} data-on={desk.sel.includes(i.id)}><button type="button" onClick={() => desk.select([i.id])}>{nameOf(i)}<small>{t(COMES[i.enter!])}</small></button>
      {desk.editable && <span><IconButton label={t('Earlier: {name}', { name: nameOf(i) })} disabled={!n && g.length === 1} onClick={() => desk.moveTurn(i.id, -1)}><ArrowUp /></IconButton><IconButton label={t('Later: {name}', { name: nameOf(i) })} disabled={n === list.length - 1 && g.length === 1} onClick={() => desk.moveTurn(i.id, 1)}><ArrowDown /></IconButton>{(n > 0 || k > 0) && <IconButton label={k ? t('At a click of its own: {name}', { name: nameOf(i) }) : t('Together with the one before: {name}', { name: nameOf(i) })} active={k > 0} onClick={() => desk.together(i.id)}><Link2 /></IconButton>}<IconButton label={t('Without animation: {name}', { name: nameOf(i) })} onClick={() => { desk.select([i.id]); desk.enter(null); }}><Trash2 /></IconButton></span>}</li>)}</ul></li>)}</ol><Button icon={<Play />} onClick={onPlay}>{t('Try it')}</Button></section>}
  </>;
}
