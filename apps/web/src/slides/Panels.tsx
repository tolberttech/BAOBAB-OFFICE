import { TableLook } from './TableLook.tsx';
import './look.css';
import { ArrowDown, ArrowUp, CopyPlus, Link2, PenLine, Play, RefreshCw, Timer, Trash2, Unlock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { backOf, contrast, decoration, ends, facing, FIELDS, hexOf, holds, isEmptyText, masterOf, OLD, PACE, pageOf, SHADOWS, SLOTS, THEMES, TRANSITIONS, underOf, usual, WIDE, type Blend, type Color, type Does, type Enter, type LineItem, type Part, type Shadow, type Stress, type Theme, type Transition, type Way } from '@baobab/slides';
import { FONTS } from '../fonts.ts';
import { t } from '../i18n.ts';
import { ChartEdit, Text } from '../sheets/GridEdit.tsx';
import { Button, IconButton, Popover, toast } from '../ui/kit.tsx';
import { keyOf, type SlideDesk } from './desk.ts';
import { DiagramEdit, FromList } from './Diagram.tsx';
import { DesignNames, EverySlide } from './Masters.tsx';
import { pageName } from './names.ts';
import { LetteringPart } from './Lettering.tsx';
import { MediaPanel } from './Media.tsx';
import { SHAPE_NAMES } from '../shapes.ts';
import { Colors, Layouts } from './Toolbar.tsx';
import { family, nameOf } from './View.tsx';

/** A field that changes the slide when it is left, not at every letter. */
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
  const pick = (key: 'from' | 'to', id: string) => { const on = of(id), other = of(i[key === 'from' ? 'to' : 'from']?.id); if (!on) { set({ [key]: undefined }); return; } const p = ends(i)[key === 'from' ? 1 : 0], side = facing(on, other ?? { x: p[0], y: p[1], w: 0, h: 0 })[0]; set({ [key]: { id, side } }); };
  const row = (key: 'from' | 'to', name: string) => <div className="pair"><label className="field">{name}<select value={i[key]?.id ?? ''} onChange={(e) => pick(key, e.target.value)}><option value="">{t('Nothing')}</option>{things.map((x) => <option key={x.id} value={x.id}>{nameOf(x)}</option>)}</select></label>{i[key] && <label className="field">{t('Side')}<select value={i[key]!.at === undefined ? i[key]!.side : 'own'} onChange={(e) => { if (e.target.value !== 'own') set({ [key]: { id: i[key]!.id, side: Number(e.target.value) } }); }}>{i[key]!.at !== undefined && <option value="own">{t('A place of its own')}</option>}{SIDE_NAMES.map((n, k) => <option key={n} value={k}>{t(n)}</option>)}</select></label>}</div>;
  return <section><label className="field">{t('Form')}<select value={i.bend ?? ''} onChange={(e) => set({ bend: e.target.value || undefined, axes: undefined })}><option value="">{t('Straight')}</option><option value="elbow">{t('With corners')}</option><option value="curve">{t('Curved')}</option></select></label>
    <label className="check"><input type="checkbox" checked={!!i.start} onChange={(e) => set({ start: e.target.checked || undefined })} />{t('Tip at the start')}</label><label className="check"><input type="checkbox" checked={!!i.end} onChange={(e) => set({ end: e.target.checked || undefined })} />{t('Tip at the end')}</label>
    {row('from', t('Starts at'))}{row('to', t('Ends at'))}<p className="hint">{t('A line follows the things it hangs on. You can also drag its ends to any place on their edge.')}</p></section>;
}
const shadeOf = (s: Shadow | undefined) => (!s ? '' : Object.entries(SHADOWS).find(([, x]) => x.blur === s.blur && x.far === s.far && x.dir === s.dir && x.color === s.color && x.clear === s.clear)?.[0] ?? 'own');
const WAYS: [number, string, string][] = [[0, '→', 'To the right'], [45, '↘', 'To the lower right'], [90, '↓', 'Down'], [135, '↙', 'To the lower left']];
/** Lets a colour become another one, and says in which direction. */
function Blending({ theme, base, blend, onChange }: { theme: Theme; base: Color; blend: Blend | undefined; onChange: (b: Blend | undefined) => void }) {
  return <div className="blending"><label className="check"><input type="checkbox" checked={!!blend} onChange={(e) => onChange(e.target.checked ? { to: base === 'a2' ? 'a1' : 'a2', dir: 45 } : undefined)} />{t('Change slowly into another colour')}</label>
    {blend && <div className="buttons"><Popover label={t('Second colour')} className="wide-button" button={<><i className="dot" style={{ background: hexOf(blend.to, theme) }} />{t('Second colour')}</>}>{(close) => <Colors theme={theme} onPick={(c) => { if (c) onChange({ ...blend, to: c }); close(); }} />}</Popover>{WAYS.map(([dir, sign, name]) => <IconButton key={dir} label={t(name)} active={blend.dir === dir} onClick={() => onChange({ ...blend, dir })}><span aria-hidden="true">{sign}</span></IconButton>)}</div>}</div>;
}
/** Parts of a presentation can have another theme and other master slides. */
function Designs({ desk }: { desk: SlideDesk }) {
  const show = desk.show, ids = desk.chosen, now = show.designs?.find((d) => d.id === show.design), many = ids.length > 1;
  const add = () => { const n = (show.designs?.length ?? 0) + 2; if (desk.deck.addDesign(t('Design {n}', { n }), ids)) toast(t('Choose a theme now. It changes only these slides.')); else toast(t('There are too many designs in this presentation.'), { error: true }); };
  if (desk.master) return null;
  return <section className="designs">{show.designs && <label className="field">{many ? t('Design of these {n} slides', { n: ids.length }) : t('Design of this slide')}<select value={show.design ?? ''} onChange={(e) => desk.deck.setDesign(ids, e.target.value)}><DesignNames show={show} /></select></label>}
    {now && <><Text key={now.id} label={t('Name of the design')} value={now.name} onChange={(v) => { if (v.trim()) desk.deck.nameDesign(now.id, v); }} /><Button icon={<Trash2 />} onClick={() => { desk.deck.removeDesign(now.id); toast(t('The design is gone. Its slides have the main one.'), { action: { label: t('Undo'), run: () => desk.undo() } }); }}>{t('Delete this design')}</Button></>}
    <Button icon={<CopyPlus />} disabled={!ids.length} onClick={add}>{many ? t('Another design for these {n} slides', { n: ids.length }) : t('Another design for this slide')}</Button>
    {!show.designs && <p className="hint">{t('For a part with other colours and other master slides. Choose several slides on the left with Ctrl or Shift first.')}</p>}</section>;
}
export function DesignPanel({ desk, onLogo }: { desk: SlideDesk; onLogo: () => void }) {
  const show = desk.show, s = desk.s, { theme, size } = show, ids = desk.chosen, set = (part: Parameters<SlideDesk['deck']['setSlide']>[1]) => desk.deck.setSlide(ids, part), kind = Math.abs(size.w / size.h - WIDE.w / WIDE.h) < 0.01 ? 'wide' : Math.abs(size.w / size.h - OLD.w / OLD.h) < 0.01 ? 'old' : 'own', fixed = s?.items.filter((i) => i.fixed) ?? [], page = desk.master ? pageOf(s?.id ?? '') : undefined, shared = !!masterOf(show, 'all')?.items.length || (!!s && !page && !!masterOf(show, s.layout)?.items.some((i) => !i.role));
  const own = (part: Partial<Theme>) => desk.deck.setTheme({ ...theme, ...part, id: 'own', name: t('Own colours'), decor: 'none' }, show.design);
  return <>
    <Designs desk={desk} />
    <section><h3>{t('Theme')}</h3>{show.designs && <p className="hint">{t('A theme changes the slides of this design only.')}</p>}<div className="themes">{THEMES.map((x) => <ThemeButton key={x.id} theme={x} on={x.id === theme.id} onPick={() => desk.deck.setTheme(x, show.design)} />)}{theme.id === 'own' && <ThemeButton theme={theme} on onPick={() => {}} />}</div>
      <details><summary>{t('Change its colours and fonts')}</summary><div className="own-colors">{SLOTS.map((k) => <label key={k} title={k}><input type="color" aria-label={t('Colour {name}', { name: k })} value={theme.colors[k]} onChange={(e) => own({ colors: { ...theme.colors, [k]: e.target.value } })} /></label>)}</div><label className="field">{t('Font of titles')}<select value={theme.head} onChange={(e) => own({ head: e.target.value })}>{[...new Set([...FONTS, theme.head])].map((f) => <option key={f}>{f}</option>)}</select></label><label className="field">{t('Font of text')}<select value={theme.body} onChange={(e) => own({ body: e.target.value })}>{[...new Set([...FONTS, theme.body])].map((f) => <option key={f}>{f}</option>)}</select></label></details></section>
    <EverySlide desk={desk} onLogo={onLogo} />
    {s && <section><h3>{page ? pageName(page, show) : ids.length > 1 ? t('These {n} slides', { n: ids.length }) : t('This slide')}</h3>
      <div className="buttons"><Popover label={t('Background')} className="wide-button" button={<><i className="dot" style={{ background: hexOf(backOf(s, theme), theme) }} />{t('Background')}</>}>{(close) => <Colors theme={theme} none={t('As the theme')} onPick={(c) => { set({ bg: c ?? (page && page !== 'all' ? theme.bg : undefined), ...(c ? {} : { blend: undefined }) }); close(); }} />}</Popover>{!page && <Popover label={t('Layout')} className="wide-button" button={t('Layout')}>{(close) => <Layouts desk={desk} now={s.layout} onMake={close} onPick={(l) => { close(); desk.deck.run(() => { for (const id of ids) desk.deck.setLayout(id, l); }); }} />}</Popover>}</div>
      <Blending theme={theme} base={backOf(s, theme)} blend={s.blend} onChange={(blend) => set({ blend })} />
      {(page ? page !== 'all' : theme.decor !== 'none' || shared) && <label className="check"><input type="checkbox" checked={!s.plain} onChange={(e) => set({ plain: e.target.checked ? undefined : 1 })} />{page || shared ? t('Show what stands on every slide') : t('Show the stripes of the theme')}</label>}
      {!page && <label className="check"><input type="checkbox" checked={!!s.hidden} onChange={(e) => set({ hidden: e.target.checked ? 1 : undefined })} />{t('Skip while presenting')}</label>}
      {fixed.length > 0 && <Button icon={<Unlock />} onClick={() => desk.set(Object.fromEntries(fixed.map((i) => [i.id, { fixed: undefined }])))}>{t('Let me change the {n} background parts', { n: fixed.length })}</Button>}
      {!page && <><label className="field">{t('How this slide comes in')}<select value={s.transition ?? 'none'} onChange={(e) => set({ transition: e.target.value as Transition })}>{TRANSITIONS.map((k) => <option key={k} value={k}>{t(MOVES[k])}</option>)}</select></label>
      <Button onClick={() => { desk.deck.setSlide(desk.slides.map((x) => x.id), { transition: s.transition }); toast(t('All slides come in this way now.')); }}>{t('Use this for all slides')}</Button></>}</section>}
    {s && !page && <section><h3>{t('A show that runs by itself')}</h3><Num key={s.id} label={t('Seconds on this slide (0 waits for a click)')} value={s.wait ?? 0} onChange={(n) => set({ wait: n > 0 ? Math.min(3600, Math.max(0.5, n)) : undefined, ...(n > 0 ? {} : { beats: undefined }) })} />{!!s.wait && <Button onClick={() => { desk.deck.setSlide(desk.slides.map((x) => x.id), { wait: s.wait, beats: undefined }); toast(t('Every slide stays for {n} seconds now.', { n: s.wait! })); }}>{t('Use this for all slides')}</Button>}<label className="check"><input type="checkbox" checked={!!desk.show.meta.loop} onChange={(e) => desk.deck.setLoop(e.target.checked)} />{t('Begin again after the last slide')}</label></section>}
    <section><label className="field">{t('Size of the slides')}<select value={kind} onChange={(e) => { if (e.target.value !== 'own') desk.deck.setSize(e.target.value === 'old' ? OLD : WIDE); }}><option value="wide">{t('Wide screen (16:9)')}</option><option value="old">{t('Older projector (4:3)')}</option>{kind === 'own' && <option value="own">{t('Own size')}</option>}</select></label></section>
  </>;
}

export function FormatPanel({ desk, onReplace, onPoster }: { desk: SlideDesk; onReplace: (id: string) => void; /** Another picture for a video, made from the video. */ onPoster: (id: string, b: Blob) => void }) {
  const i = desk.one, s = desk.s; if (!i || !s) return <p className="hint">{desk.items.length ? t('Choose one thing to see its size and more.') : t('Click something on the slide to change its size, place and more.')}</p>;
  const set = (part: object) => desk.set({ [i.id]: part });
  return <>
    {i.kind === 'chart' && <ChartEdit key={i.id} item={i} onChange={set} />}
    {i.kind === 'diagram' && <DiagramEdit key={i.id} desk={desk} i={i} set={set} />}{i.kind === 'shape' && <FromList desk={desk} i={i} />}
    {i.kind === 'picture' && i.media && <MediaPanel key={`${i.id}${i.media.asset}`} i={i} file={desk.file} editable={desk.editable} name={nameOf(i)} set={set} onPoster={(b) => onPoster(i.id, b)} />}
    {i.kind === 'picture' && i.asset && <Button icon={<RefreshCw />} onClick={() => onReplace(i.id)}>{t('Another picture')}</Button>}
    {i.kind === 'shape' && <section><label className="field">{t('Shape')}<select value={i.path ? 'own' : i.shape} onChange={(e) => set({ shape: e.target.value, path: undefined })}>{i.path && <option value="own">{t('Drawn by hand')}</option>}{Object.entries(SHAPE_NAMES).map(([k, n]) => <option key={k} value={k}>{t(n)}</option>)}</select></label>{i.fill && <label className="field">{t('See-through: {n}%', { n: i.clear ?? 0 })}<input type="range" min={0} max={95} step={5} value={i.clear ?? 0} onChange={(e) => set({ clear: Number(e.target.value) || undefined })} /></label>}{i.fill && <Blending theme={desk.show.theme} base={i.fill} blend={i.blend} onChange={(blend) => set({ blend })} />}</section>}
    {i.kind === 'shape' && !isEmptyText(i.text) && <LetteringPart desk={desk} i={i} back={underOf(i, s, desk.show.theme)} set={set} />}
    {i.kind === 'table' && <TableLook i={i} s={s} theme={desk.show.theme} set={set} />}
    {i.kind === 'line' && <LineSection desk={desk} i={i} set={set} />}
    {(i.kind === 'shape' || (i.kind === 'picture' && i.asset)) && <section><label className="field">{t('Shadow')}<select value={shadeOf(i.shadow)} onChange={(e) => set({ shadow: SHADOWS[e.target.value as keyof typeof SHADOWS] })}><option value="">{t('None')}</option><option value="soft">{t('Soft')}</option><option value="far">{t('Floating')}</option><option value="hard">{t('Sharp')}</option>{shadeOf(i.shadow) === 'own' && <option value="own">{t('As in the file')}</option>}</select></label></section>}
    <section><h3>{t('Place and size')}</h3><div className="four"><Num label={t('Left')} value={i.x} onChange={(x) => set({ x })} /><Num label={t('Top')} value={i.y} onChange={(y) => set({ y })} />{i.kind !== 'table' && <><Num label={t('Width')} min={1} value={i.w} onChange={(w) => set({ w })} /><Num label={t('Height')} min={0} value={i.h} onChange={(h) => set({ h })} /></>}{i.kind !== 'table' && i.kind !== 'chart' && i.kind !== 'diagram' && <Num label={t('Turned (degrees)')} value={i.rot ?? 0} onChange={(rot) => set({ rot: ((rot % 360) + 360) % 360 || undefined })} />}</div></section>
    <section>{(i.kind === 'picture' || i.kind === 'chart' || i.kind === 'diagram' || (i.kind === 'shape' && isEmptyText(i.text))) && <><Text area label={t('What it shows')} value={i.alt ?? ''} onChange={(alt) => set({ alt: alt.trim() || undefined })} /><p className="hint">{t('Read aloud to people who cannot see the picture.')}</p></>}{i.kind === 'shape' && !isEmptyText(i.text) && <Contrast desk={desk} />}</section>
  </>;
}
/** Says so when words are hard to read on their colour. */
function Contrast({ desk }: { desk: SlideDesk }) { const now = desk.look(), i = desk.one, s = desk.s; if (!now || !s || i?.kind !== 'shape') return null; const { theme } = desk.show, back = underOf(i, s, theme), of = (x: Color) => contrast(hexOf(x, theme), back), c = Math.max(Math.min(of(now.color), i.art?.to ? of(i.art.to) : 21), i.art?.edge && (i.art.edgeW ?? 1) >= 1 ? of(i.art.edge) : 0); return c >= (now.size >= 24 || (now.b && now.size >= 18.5) ? 3 : 4.5) ? null : <p className="notice error">{t('These words are hard to read on this colour. Choose a darker or lighter one.')}</p>; }


const COMES: Record<Enter, string> = { appear: 'Appear', fade: 'Fade in', fly: 'Fly in', zoom: 'Grow', wipe: 'Wipe' }, STANDS: Record<Stress, string> = { pulse: 'Beat like a heart', spin: 'Turn around', shake: 'Shake', grow: 'Become larger', dim: 'Step back, pale' }, GOES: Record<Enter, string> = { appear: 'Disappear', fade: 'Fade out', fly: 'Fly out', zoom: 'Shrink away', wipe: 'Wipe away' }, GONE: Record<Way, string> = { line: 'Straight', bow: 'In a bow', circle: 'Round in a circle', free: 'The way I draw' }, HOW_GONE: Record<Way, string> = { line: 'Goes straight', bow: 'Goes in a bow', circle: 'Goes round in a circle', free: 'Goes its drawn way' };
const wordOf = (p: Part) => t(p.does === 'in' ? COMES[p.item.enter!] : p.does === 'on' ? STANDS[p.item.stress!] : p.does === 'go' ? HOW_GONE[p.item.go!] : GOES[p.item.out!]);
export function AnimationPanel({ desk, onPlay }: { desk: SlideDesk; onPlay: () => void }) {
  const items = desk.items, one = items[0], list = desk.turns, words = desk.one?.kind === 'shape' && desk.one.text.filter((p) => p.runs.length).length > 1 ? desk.one : null; let click = 0;
  const ask = (does: Does, label: string, none: string, ways: Record<string, string>) => {
    const [how, , , pace, wait] = FIELDS[does], now = one?.[how], choose = (v: string) => { if (does === 'go' && v === 'free') desk.drawWay(one!.id); else if (does === 'go' && v) desk.act('go', v as Way, { goWay: undefined, ...(one?.goTo ? {} : { goTo: [Math.round(desk.show.size.w / 5), 0] }) }); else desk.act(does, (v || null) as Enter | Stress | null); }; return <div className="act"><label className="field">{label}<select value={now ?? ''} onChange={(e) => choose(e.target.value)}><option value="">{none}</option>{Object.entries(ways).map(([k, w]) => <option key={k} value={k}>{t(w)}</option>)}</select></label>{now && now !== 'appear' && now !== 'dim' && <label className="field">{t('Seconds')}<input type="number" min={0.1} max={30} step={0.1} value={one[pace] ?? PACE[does]} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 0.1 && n <= 30) desk.setAll({ [pace]: n === PACE[does] ? undefined : n }); }} /></label>}{now && <label className="field">{t('Pause before')}<input type="number" min={0} max={60} step={0.1} value={one[wait] ?? 0} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 0 && n <= 60) desk.setAll({ [wait]: n >= 0.1 ? n : undefined }); }} /></label>}
      {does === 'go' && now && (now === 'free' ? <Button icon={<PenLine />} onClick={() => desk.drawWay(one.id)}>{t('Draw it again')}</Button> : <><Num label={t('To the right')} value={one.goTo?.[0] ?? 0} onChange={(x) => desk.setAll({ goTo: [x, one.goTo?.[1] ?? 0] })} /><Num label={t('Down')} value={one.goTo?.[1] ?? 0} onChange={(y) => desk.setAll({ goTo: [one.goTo?.[0] ?? 0, y] })} /></>)}</div>;
  };
  return <>
    {one ? <section>{ask('in', t('How it comes in'), t('It is there from the start'), COMES)}{one.enter && words && <label className="check"><input type="checkbox" checked={!!words.each} onChange={(e) => desk.setAll({ each: e.target.checked ? 1 : undefined })} />{t('One paragraph after the other')}</label>}{ask('on', t('How it stands out'), t('It does not'), STANDS)}{ask('go', t('How it moves'), t('It stays in its place'), GONE)}{ask('out', t('How it goes away'), t('It stays'), GOES)}</section> : <p className="hint">{t('Click something on the slide, then choose what it does while you present.')}</p>}
    {list.length > 0 && <section><h3>{t('Order')}</h3><ol className="turns">{list.map((g, n) => <li key={n}>{g.self ? <span className="self" title={t('By itself')}><Timer aria-label={t('By itself')} /></span> : <span aria-hidden="true">{++click}</span>}<ul>{g.parts.map((p, k) => { const key = keyOf(p), name = `${nameOf(p.item)}, ${wordOf(p)}`; return <li key={key} data-on={desk.sel.includes(p.item.id)}><button type="button" onClick={() => desk.select([p.item.id])}>{nameOf(p.item)}<small>{wordOf(p)}</small></button>
      {desk.editable && <span><IconButton label={t('Earlier: {name}', { name })} disabled={!n && g.parts.length === 1} onClick={() => desk.moveTurn(key, -1)}><ArrowUp /></IconButton><IconButton label={t('Later: {name}', { name })} disabled={n === list.length - 1 && g.parts.length === 1} onClick={() => desk.moveTurn(key, 1)}><ArrowDown /></IconButton>{!k && <IconButton label={g.self ? t('At a click: {name}', { name }) : t('By itself, after the one before: {name}', { name })} active={g.self} onClick={() => desk.alone(key)}><Timer /></IconButton>}{(n > 0 || k > 0) && <IconButton label={k ? t('On its own again: {name}', { name }) : t('Together with the one before: {name}', { name })} active={k > 0} onClick={() => desk.together(key)}><Link2 /></IconButton>}<IconButton label={t('Without this: {name}', { name })} onClick={() => { desk.select([p.item.id]); desk.act(p.does, null); }}><Trash2 /></IconButton></span>}</li>; })}</ul></li>)}</ol><p className="hint">{t('Numbers are clicks. What has a clock begins by itself.')}</p><Button icon={<Play />} onClick={onPlay}>{t('Try it')}</Button></section>}
  </>;
}
