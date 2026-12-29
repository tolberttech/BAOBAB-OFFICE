/** Drawing and writing by hand: with a finger, a pen or the mouse. What is drawn becomes a picture in the page, and can be drawn on again later. */
import './look.css';
import { Eraser, Highlighter, Pencil, Redo2, Trash2, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n.ts';
import { Button, Dialog, IconButton } from '../ui/kit.tsx';

/** Points as x, y and pressure in hundredths, one after the other. */
interface Stroke { c: string; w: number; soft?: true; p: number[] }
const W = 1200, H = 750, COLORS: [string, string][] = [['#111827', 'Black'], ['#1b63d1', 'Blue'], ['#c22f25', 'Red'], ['#1d7a46', 'Green'], ['#c98a00', 'Gold'], ['#7a3fc0', 'Purple']], WIDTHS: [number, string][] = [[3, 'Thin'], [6, 'Medium'], [12, 'Thick']];
export function readStrokes(s: string | null): Stroke[] { try { const all = JSON.parse(s ?? '[]') as unknown; return Array.isArray(all) ? all.filter((x): x is Stroke => /^#[0-9a-f]{6}$/i.test(x?.c) && x.w > 0 && x.w <= 60 && Array.isArray(x.p) && x.p.length % 3 === 0 && x.p.every(Number.isFinite)) : []; } catch { return []; } }

function draw(g: CanvasRenderingContext2D, s: Stroke) {
  g.save(); g.strokeStyle = g.fillStyle = s.c; g.lineCap = g.lineJoin = 'round'; g.globalAlpha = s.soft ? 0.35 : 1; const { p } = s, at = (i: number) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]! / 100] as const, n = p.length / 3;
  if (n === 1) { const [x, y, f] = at(0); g.beginPath(); g.arc(x, y, Math.max(1, (s.w * f) / 2), 0, 7); g.fill(); }
  else if (s.soft) { g.lineWidth = s.w; g.beginPath(); g.moveTo(p[0]!, p[1]!); for (let i = 1; i < n; i++) g.lineTo(at(i)[0], at(i)[1]); g.stroke(); }
  // Through the middles of the points, so that a quick line is round and not a row of corners.
  else for (let i = 1; i < n; i++) { const [a, b] = at(i - 1), [x, y, f] = at(i), [u, v] = i > 1 ? at(i - 2) : [a, b]; g.lineWidth = Math.max(0.8, s.w * f); g.beginPath(); g.moveTo((u + a) / 2, (v + b) / 2); g.quadraticCurveTo(a, b, (a + x) / 2, (b + y) / 2); if (i === n - 1) g.lineTo(x, y); g.stroke(); }
  g.restore();
}
const near = (s: Stroke, x: number, y: number, r: number) => { const n = s.p.length / 3; for (let i = 0; i < n; i++) { const ax = s.p[i * 3]!, ay = s.p[i * 3 + 1]!, bx = s.p[i * 3 + 3] ?? ax, by = s.p[i * 3 + 4] ?? ay, l = (bx - ax) ** 2 + (by - ay) ** 2, k = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0; if (Math.hypot(ax + k * (bx - ax) - x, ay + k * (by - ay) - y) < r + s.w / 2) return true; } return false; };

/** The drawing as a picture, cut to what is on it. */
async function picture(all: Stroke[]): Promise<{ bytes: Uint8Array; width: number } | null> {
  let x0 = W, y0 = H, x1 = 0, y1 = 0; for (const s of all) for (let i = 0; i < s.p.length; i += 3) { x0 = Math.min(x0, s.p[i]! - s.w); x1 = Math.max(x1, s.p[i]! + s.w); y0 = Math.min(y0, s.p[i + 1]! - s.w); y1 = Math.max(y1, s.p[i + 1]! + s.w); } if (x1 <= x0) return null;
  x0 = Math.max(0, x0 - 12); y0 = Math.max(0, y0 - 12); const w = Math.ceil(Math.min(W, x1 + 12) - x0), h = Math.ceil(Math.min(H, y1 + 12) - y0), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.translate(-x0, -y0); for (const s of all) draw(g, s);
  const blob = await new Promise<Blob | null>((yes) => c.toBlob(yes, 'image/png')); return blob && { bytes: new Uint8Array(await blob.arrayBuffer()), width: Math.round(w * 0.55) };
}

export function Sketch({ from, onSave, onClose }: { from: string | null; onSave: (picture: { bytes: Uint8Array; width: number }, strokes: string) => Promise<void>; onClose: () => void }) {
  const [steps, setSteps] = useState<Stroke[][]>(() => [readStrokes(from)]), [at, setAt] = useState(0), [tool, setTool] = useState<'pen' | 'marker' | 'eraser'>('pen'), [color, setColor] = useState(COLORS[0]![0]), [width, setWidth] = useState(3), [busy, setBusy] = useState(false), canvas = useRef<HTMLCanvasElement>(null), now = useRef<Stroke | null>(null), all = steps[at]!;
  const paint = useCallback(() => { const g = canvas.current?.getContext('2d'); if (!g) return; g.clearRect(0, 0, W, H); for (const s of all) draw(g, s); if (now.current) draw(g, now.current); }, [all]); useEffect(paint, [paint]);
  const put = (next: Stroke[]) => { setSteps((s) => [...s.slice(0, at + 1), next].slice(-200)); setAt((n) => Math.min(n + 1, 199)); }, rubbed = useRef<Stroke[] | null>(null);
  const spot = (e: { clientX: number; clientY: number; pressure: number; pointerType: string }): [number, number, number] => { const r = canvas.current!.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * W / r.width), Math.round((e.clientY - r.top) * H / r.height), e.pointerType === 'pen' ? Math.round((0.35 + e.pressure * 1.1) * 100) : 100]; };
  const rub = (x: number, y: number) => { const left = rubbed.current!.filter((s) => !near(s, x, y, 14)); if (left.length !== rubbed.current!.length) { rubbed.current = left; const g = canvas.current!.getContext('2d')!; g.clearRect(0, 0, W, H); for (const s of left) draw(g, s); } };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => { if (e.button !== 0 || now.current || rubbed.current) return; e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* It still draws inside. */ } const p = spot(e); if (tool === 'eraser') { rubbed.current = all; rub(p[0], p[1]); } else { now.current = { c: color, w: tool === 'marker' ? width * 4 + 8 : width, ...(tool === 'marker' ? { soft: true as const } : {}), p }; paint(); } };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => { if (rubbed.current) { const [x, y] = spot(e); rub(x, y); return; } const s = now.current; if (!s) return; for (const c of e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent]) { const p = spot(c), n = s.p.length; if (Math.hypot(p[0] - s.p[n - 3]!, p[1] - s.p[n - 2]!) >= 2.5) s.p.push(...p); } paint(); };
  const up = () => { if (rubbed.current) { if (rubbed.current !== all) put(rubbed.current); rubbed.current = null; return; } if (now.current) { const s = now.current; now.current = null; put([...all, s]); } };
  const undo = () => setAt(Math.max(0, at - 1)), redo = () => setAt(Math.min(steps.length - 1, at + 1)), save = async () => { setBusy(true); try { const p = await picture(all); if (p) await onSave(p, JSON.stringify(all)); } finally { setBusy(false); } };
  const toggle = (name: typeof tool, label: string, icon: React.ReactNode) => <IconButton label={label} active={tool === name} onClick={() => setTool(name)}>{icon}</IconButton>;
  return <Dialog wide title={t('Draw')} onClose={() => { if (all === steps[0] || confirm(t('Throw this drawing away?'))) onClose(); }}><div className="sketch" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); if (e.key.toLowerCase() === 'y' || e.shiftKey) redo(); else undo(); } }}>
    <div className="sketch-tools" role="toolbar" aria-label={t('Drawing tools')}>{toggle('pen', t('Pen'), <Pencil />)}{toggle('marker', t('Marker'), <Highlighter />)}{toggle('eraser', t('Eraser'), <Eraser />)}<span className="sketch-colors" role="group" aria-label={t('Color')}>{COLORS.map(([c, name]) => <button key={c} type="button" style={{ '--c': c } as React.CSSProperties} title={t(name)} aria-label={t(name)} aria-pressed={color === c} onClick={() => { setColor(c); if (tool === 'eraser') setTool('pen'); }} />)}</span><select aria-label={t('Thickness')} value={width} onChange={(e) => setWidth(Number(e.target.value))}>{WIDTHS.map(([w, name]) => <option key={w} value={w}>{t(name)}</option>)}</select><IconButton label={t('Undo')} disabled={!at} onClick={undo}><Undo2 /></IconButton><IconButton label={t('Redo')} disabled={at >= steps.length - 1} onClick={redo}><Redo2 /></IconButton><IconButton label={t('Clear all')} disabled={!all.length} onClick={() => put([])}><Trash2 /></IconButton></div>
    <canvas ref={canvas} width={W} height={H} data-tool={tool} role="img" aria-label={t('Drawing area')} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" disabled={busy || !all.length} onClick={() => void save()}>{from ? t('Save') : t('Insert')}</Button></footer></div></Dialog>;
}
