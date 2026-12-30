/** Decorative lettering that does not stand straight: words on a bow, on a wave or in a slanted band. */
import './look.css';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { bandOf, bowOf, LINE, usual, type Run, type ShapeItem, type Slide, type Theme } from '@baobab/slides';
import { artStyle, css, family, useFonts } from './View.tsx';

const Piece = ({ r }: { r: Run }) => <tspan style={{ fill: r.color && css(r.color), fontSize: r.up ? (r.size ? `${r.size * 0.68}pt` : '0.68em') : r.size && `${r.size}pt`, baselineShift: r.up && (r.up > 0 ? 'super' : 'sub'), fontFamily: r.font && family(r.font), fontWeight: r.b ? 700 : undefined, fontStyle: r.i ? 'italic' : undefined, textDecoration: r.u ? 'underline' : r.s ? 'line-through' : undefined }}>{r.text}</tspan>;
/** Words in one of the forms. While somebody writes in them, they stand straight. */
export function BentWords({ i, slide, theme }: { i: ShapeItem; slide: Pick<Slide, 'bg' | 'blend'>; theme: Theme }) {
  const art = i.art!, bend = art.bend!, id = useId(), u = usual(i, 0, slide, theme), ref = useRef<SVGGElement>(null), fonts = useFonts(), lines = i.text.filter((p) => p.runs.some((r) => r.text.trim())), size = (u.size * 4) / 3, bow = bend === 'arch' || bend === 'bowl' || bend === 'circle';
  // The other forms fill their box, however long the words are, so they are measured first.
  const [fit, setFit] = useState<{ w: number; ys: number[][] } | null>(null), high = Math.max(1, lines.length) * size * LINE;
  useLayoutEffect(() => {
    if (bow) return; const all = [...(ref.current?.querySelectorAll('text') ?? [])], w = Math.max(1, ...all.map((x) => x.getComputedTextLength())), band = bandOf(bend);
    // Every letter of a wave stands as high as the wave is in its middle.
    setFit({ w, ys: bend !== 'wave' ? [] : all.map((x) => { const from = (w - x.getComputedTextLength()) / 2 - (x.getNumberOfChars() ? x.getStartPositionOfChar(0).x : 0); let n = 0; return [...x.textContent!].map((ch) => { const k = n; n += ch.length; try { const a = x.getStartPositionOfChar(k).x, b = x.getEndPositionOfChar(k).x; return ((band.top(Math.min(1, Math.max(0, ((a + b) / 2 + from) / w))) - band.top(0)) / band.high) * high; } catch { return 0; } }); }) });
  }, [i.text, i.size, i.font, i.bold, bend, bow, high, fonts, slide, theme]);
  const paint = { fill: art.to ? `url(#${CSS.escape(id)}g)` : css(u.color), stroke: art.edge && css(art.edge), strokeWidth: art.edge && art.edgeW, strokeLinejoin: 'round' as const, fontFamily: family(u.font), fontWeight: u.b ? 700 : 400, fontSize: `${size}px`, vectorEffect: 'non-scaling-stroke' as const }, a = ((art.dir ?? 0) * Math.PI) / 180, x = Math.cos(a) / 2, y = Math.sin(a) / 2, band = bow ? null : bandOf(bend);
  const runs = (list: Run[]) => list.map((r, k) => <Piece key={k} r={r} />);
  return <svg className="bent" width={i.w} height={i.h} aria-hidden="true" style={artStyle({ glow: art.glow, glowR: art.glowR })}>
    <defs>{art.to && <linearGradient id={`${id}g`} x1={0.5 - x} y1={0.5 - y} x2={0.5 + x} y2={0.5 + y}><stop offset="0" stopColor={css(u.color)} /><stop offset="1" stopColor={css(art.to)} /></linearGradient>}{bow && <path id={`${id}p`} d={bowOf(bend, i.w, i.h)} />}</defs>
    {bow ? <text style={paint} textAnchor="middle"><textPath href={`#${id}p`} startOffset="50%">{lines.flatMap((p, n) => [...(n ? [<tspan key={`s${n}`}>{' '}</tspan>] : []), ...p.runs.map((r, k) => <Piece key={`${n}-${k}`} r={r} />)])}</textPath></text>
      : <g ref={ref} style={{ visibility: fit ? undefined : 'hidden' }} transform={fit ? `matrix(${i.w / fit.w} ${bend === 'wave' ? 0 : ((band!.top(1) - band!.top(0)) * i.h) / fit.w} 0 ${(band!.high * i.h) / high} 0 ${band!.top(0) * i.h})` : undefined}>{lines.map((p, n) => <text key={n} style={paint} x={fit ? fit.w / 2 : 0} textAnchor="middle" y={(n + 0.79) * size * LINE}>{bend === 'wave' && fit?.ys[n] ? <Waved runs={p.runs} ys={fit.ys[n]} /> : runs(p.runs)}</text>)}</g>}
  </svg>;
}
/** The letters one by one, each as much higher or lower than the one before as its place asks for. */
function Waved({ runs, ys }: { runs: Run[]; ys: number[] }) { let n = 0; return <>{runs.map((r, k) => { const list = [...r.text].map((ch) => { const v = (ys[n] ?? 0) - (n ? ys[n - 1] ?? 0 : 0); n++; return [v.toFixed(2), ...Array<string>(ch.length - 1).fill('0')].join(' '); }); return <tspan key={k} dy={list.join(' ')} style={{ fill: r.color && css(r.color), fontStyle: r.i ? 'italic' : undefined, fontWeight: r.b ? 700 : undefined }}>{r.text}</tspan>; })}</>; }
