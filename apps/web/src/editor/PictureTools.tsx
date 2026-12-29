/** The menu for a picture in the text, and the window for cutting its edges off. */
import './picture.css';
import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Crop, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import { cleanCut, type Cut, type PictureLook } from '@baobab/docs';
import { t } from '../i18n.ts';
import { Button, Dialog, IconButton } from '../ui/kit.tsx';
import { changePicture, type Chosen } from './picture.ts';

const CM = 96 / 2.54, LINES: [string, string | null][] = [['No line', null], ['Black', '#1a202c'], ['Grey', '#a0aec0'], ['Blue', '#1b63d1'], ['Green', '#1c7c4a'], ['Gold', '#d69e2e']], round = (v: number) => Math.round(v * 1e4) / 1e4;
export function PictureTools({ editor, now, onCrop, onReplace, onClose }: { editor: Editor; now: Chosen; onCrop: () => void; onReplace: () => void; onClose: () => void }) {
  const set = (look: Parameters<typeof changePicture>[1]) => changePicture(editor, look), turn = (by: number) => set({ turn: (now.turn + by + 360) % 360 }), mirror = (k: 'h' | 'v') => { const has = now.flip ?? '', next = ['h', 'v'].filter((x) => has.includes(x) !== (x === k)).join('') as 'h'; set({ flip: next || null }); };
  const shown = editor.view.nodeDOM(now.pos) as HTMLElement | null, [alt, setAlt] = useState(now.alt), wide = now.width ?? Math.round((shown?.firstElementChild as HTMLElement | null)?.offsetWidth ?? 300);
  return <div className="box-tools picture-tools"><div className="three-even" role="group" aria-label={t('Where the picture stands')}>{([[null, 'In the line'], ['left', 'On the left'], ['right', 'On the right']] as const).map(([v, l]) => <Button key={l} look={now.side === v ? 'primary' : undefined} aria-pressed={now.side === v} onClick={() => set({ side: v })}>{t(l)}</Button>)}</div>
    <div className="picture-row"><label className="field">{t('Width (cm)')}<input type="number" min={0.6} max={50} step={0.5} key={wide} defaultValue={Math.round((wide / CM) * 10) / 10} onChange={(e) => { const n = e.target.valueAsNumber; if (n >= 0.6 && n <= 50) editor.view.dispatch(editor.state.tr.setNodeAttribute(now.pos, 'width', Math.round(n * CM))); }} /></label><IconButton label={t('Turn to the left')} onClick={() => turn(-90)}><RotateCcw /></IconButton><IconButton label={t('Turn to the right')} onClick={() => turn(90)}><RotateCw /></IconButton><IconButton label={t('Mirror left and right')} active={!!now.flip?.includes('h')} onClick={() => mirror('h')}><FlipHorizontal2 /></IconButton><IconButton label={t('Mirror top and bottom')} active={!!now.flip?.includes('v')} onClick={() => mirror('v')}><FlipVertical2 /></IconButton></div>
    <PictureFrame now={now} set={set} />
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onClose(); editor.commands.focus(); }}><label className="field">{t('What the picture shows, for those who cannot see it')}<textarea rows={2} maxLength={1000} value={alt} onChange={(e) => { setAlt(e.target.value); const n = editor.state.doc.nodeAt(now.pos); if (n?.type.name === 'image') editor.view.dispatch(editor.state.tr.setNodeAttribute(now.pos, 'alt', e.target.value)); }} /></label></form>
    <div className="three-even"><Button onClick={() => { onClose(); onCrop(); }}><Crop />{t('Cut…')}</Button><Button onClick={() => { onClose(); onReplace(); }}>{t('Replace…')}</Button><Button onClick={() => set({ side: null, crop: null, turn: 0, flip: null, line: null, lineWidth: 1, form: null })}>{t('Reset')}</Button></div></div>;
}

/** The outline of a picture and the line around it. */
export function PictureFrame({ now, set }: { now: Pick<PictureLook, 'form' | 'line' | 'lineWidth'>; set: (look: Partial<Pick<PictureLook, 'form' | 'line' | 'lineWidth'>>) => void }) {
  return <><div className="three-even" role="group" aria-label={t('Shape of the picture')}>{([[null, 'Square'], ['round', 'Rounded'], ['oval', 'Oval']] as const).map(([v, l]) => <Button key={l} look={now.form === v ? 'primary' : undefined} aria-pressed={now.form === v} onClick={() => set({ form: v })}>{t(l)}</Button>)}</div>
    <div className="picture-row"><div className="picture-lines" role="group" aria-label={t('Line around the picture')}>{LINES.map(([l, v]) => <button type="button" key={l} aria-label={t(l)} title={t(l)} aria-pressed={now.line === v} style={v ? { borderColor: v } : { borderStyle: 'dashed' }} onClick={() => set({ line: v, lineWidth: v ? (now.line ? now.lineWidth : 2.25) : 1 })} />)}</div>{now.line && <label className="field">{t('Thickness')}<select value={now.lineWidth} onChange={(e) => set({ lineWidth: Number(e.target.value) })}>{[...new Set([0.75, 1.5, 2.25, 4.5, 6, now.lineWidth])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n}</option>)}</select></label>}</div></>;
}

const SHAPES: [string, number | null][] = [['Any shape', null], ['Square', 1], ['4 : 3', 4 / 3], ['3 : 4', 3 / 4], ['16 : 9', 16 / 9]], EDGES = ['Left', 'Top', 'Right', 'Bottom'] as const, HOLDS: [string, number, number][] = [['nw', 0, 0], ['n', 0.5, 0], ['ne', 1, 0], ['e', 1, 0.5], ['se', 1, 1], ['s', 0.5, 1], ['sw', 0, 1], ['w', 0, 0.5]];
/** Shows the whole picture; the bright part is what stays. */
export function CropDialog({ was, src, onSave, onClose }: { was: Cut | null; src: string | null; onSave: (cut: Cut | null) => void; onClose: () => void }) {
  const [cut, setCut] = useState<Cut>(was ?? [0, 0, 0, 0]), [shape, setShape] = useState<number | null>(null), [size, setSize] = useState<[number, number] | null>(null), stage = useRef<HTMLDivElement>(null), grab = useRef<{ x: number; y: number; cut: Cut; hold: string } | null>(null);
  const fit = (v: number, most: number) => Math.min(most, Math.max(0, v)), [l, top, r, b] = cut;
  /** The largest part of a shape, around the middle of what stays now. */
  const take = (s: number | null) => { setShape(s); if (!s || !size) return; const k = (s * size[1]) / size[0], w = Math.min(1, k), h = w / k, x = fit((l + 1 - r) / 2 - w / 2, 1 - w), y = fit((top + 1 - b) / 2 - h / 2, 1 - h); setCut([x, y, 1 - w - x, 1 - h - y].map(round) as Cut); };
  const move = (e: React.PointerEvent) => {
    const g = grab.current, box = stage.current?.getBoundingClientRect(); if (!g || !box || !size) return; const dx = (e.clientX - g.x) / box.width, dy = (e.clientY - g.y) / box.height, least = 0.05; let [L, T, R, B] = g.cut;
    if (g.hold === 'all') { const x = Math.min(R, Math.max(-L, dx)), y = Math.min(B, Math.max(-T, dy)); setCut([L + x, T + y, R - x, B - y].map(round) as Cut); return; }
    if (g.hold.includes('w')) L = fit(L + dx, 1 - R - least); if (g.hold.includes('e')) R = fit(R - dx, 1 - L - least); if (g.hold.includes('n')) T = fit(T + dy, 1 - B - least); if (g.hold.includes('s')) B = fit(B - dy, 1 - T - least);
    if (shape) { /* The height follows the width, away from the corner that is held. */ const k = (shape * size[1]) / size[0], up = g.hold.includes('n'), most = up ? 1 - B : 1 - T; let w = g.hold === 'n' || g.hold === 's' ? (1 - T - B) * k : 1 - L - R; w = Math.min(w, most * k, g.hold.includes('w') ? 1 - R : 1 - L); if (g.hold.includes('w')) L = 1 - R - w; else R = 1 - L - w; if (up) T = 1 - B - w / k; else B = 1 - T - w / k; }
    setCut([L, T, R, B].map((v) => round(Math.max(0, v))) as Cut);
  };
  useEffect(() => { const up = () => { grab.current = null; }; addEventListener('pointerup', up); return () => removeEventListener('pointerup', up); }, []);
  return <Dialog title={t('Cut the edges of the picture')} onClose={onClose}><form className="stack crop-form" noValidate onSubmit={(e) => { e.preventDefault(); onSave(cleanCut(cut)); onClose(); }}>
    <div className="crop-shapes" role="group" aria-label={t('Shape of the picture')}>{SHAPES.map(([n, s]) => <Button type="button" key={n} aria-pressed={shape === s} look={shape === s ? 'primary' : undefined} onClick={() => take(s)}>{s === null || s === 1 ? t(n) : n}</Button>)}</div>
    <div className="crop-stage"><div ref={stage} onPointerMove={move}>{src ? <img src={src} alt="" draggable={false} onLoad={(e) => setSize([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} /> : <p className="hint">{t('This picture is not here.')}</p>}
      {size && <div className="crop-keep" style={{ left: `${l * 100}%`, top: `${top * 100}%`, right: `${r * 100}%`, bottom: `${b * 100}%` }} onPointerDown={(e) => { e.preventDefault(); stage.current!.setPointerCapture(e.pointerId); grab.current = { x: e.clientX, y: e.clientY, cut, hold: (e.target as HTMLElement).dataset.hold ?? 'all' }; }}>{HOLDS.map(([h, x, y]) => <span key={h} data-hold={h} style={{ left: `${x * 100}%`, top: `${y * 100}%`, cursor: `${h}-resize` }} />)}</div>}</div></div>
    <div className="crop-edges" role="group" aria-label={t('Cut off, in percent')}>{EDGES.map((e, i) => <label className="field" key={e}>{t(e)}<input type="number" min={0} max={95} step={1} value={Math.round(cut[i]! * 1000) / 10} onChange={(ev) => { const other = cut[(i + 2) % 4]!, v = fit((ev.target.valueAsNumber || 0) / 100, 0.95 - other); setShape(null); setCut(cut.map((x, k) => (k === i ? round(v) : x)) as Cut); }} /></label>)}</div>
    <footer><Button type="button" onClick={() => { setShape(null); setCut([0, 0, 0, 0]); }}>{t('The whole picture')}</Button><Button type="button" onClick={onClose}>{t('Cancel')}</Button><Button look="primary" type="submit" disabled={!size}>{t('Save')}</Button></footer></form></Dialog>;
}
