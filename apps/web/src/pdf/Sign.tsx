/** Making a signature: drawn, typed, or taken from a photo of paper. It can be remembered, on this device only. */
import './look.css';
import { Eraser, ImageUp } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { pickFile } from '../actions.ts';
import { messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { local } from '../local.ts';
import { Button, Dialog, Field, toast } from '../ui/kit.tsx';
import { LINE, linePath, type Mark } from './edit.ts';

const KEPT = 'signature', INK = '#0b2a6b', HAND = '"Segoe Script", "Brush Script MT", "Snell Roundhand", "Apple Chancery", "URW Chancery L", cursive';
const bytesOf = async (c: HTMLCanvasElement) => new Uint8Array(await (await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'))).arrayBuffer());
/** Words in any script as a picture, sharp enough to print. */
export async function asPng(m: Extract<Mark, { kind: 'text' }>): Promise<Uint8Array> {
  const s = 4, c = document.createElement('canvas'); c.width = Math.ceil(m.w * s); c.height = Math.ceil(m.h * s); const g = c.getContext('2d')!; g.scale(s, s); g.fillStyle = m.color; g.font = `${m.bold ? '700 ' : ''}${m.size}px Helvetica, "Liberation Sans", Arial, sans-serif`;
  m.text.split('\n').forEach((l, i) => g.fillText(l, 0, m.size * (0.95 + i * LINE))); return bytesOf(c);
}
/** Leaves only the ink: cuts off the empty edges, and for a photo makes the paper see-through. */
function trim(c: HTMLCanvasElement, paper: boolean): HTMLCanvasElement | null {
  const g = c.getContext('2d')!, d = g.getImageData(0, 0, c.width, c.height), p = d.data; let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  if (paper) {
    // The paper is what most of the picture is, whatever the light.
    const count = new Uint32Array(256); for (let i = 0; i < p.length; i += 4) count[Math.round(p[i]! * 0.3 + p[i + 1]! * 0.59 + p[i + 2]! * 0.11)]!++; let seen = 0, bright = 255; while (bright > 0 && (seen += count[bright]!) < p.length / 8) bright--;
    for (let i = 0; i < p.length; i += 4) { const l = p[i]! * 0.3 + p[i + 1]! * 0.59 + p[i + 2]! * 0.11, dark = Math.max(0, Math.min(1, (bright * 0.82 - l) / (bright * 0.3))); p[i] = 11; p[i + 1] = 42; p[i + 2] = 107; p[i + 3] = Math.round(dark * 255); } g.putImageData(d, 0, 0);
  }
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (p[(y * c.width + x) * 4 + 3]! > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 - x0 < 8 && y1 - y0 < 8) return null; const out = document.createElement('canvas'); out.width = x1 - x0 + 9; out.height = y1 - y0 + 9; out.getContext('2d')!.drawImage(c, 4 - x0, 4 - y0); return out;
}

export function SignDialog({ onSign, onClose }: { onSign: (png: Uint8Array) => void; onClose: () => void }) {
  const [way, setWay] = useState<'draw' | 'type'>('draw'), [lines, setLines] = useState<number[][]>([]), [name, setName] = useState(''), [keep, setKeep] = useState(true), [kept, setKept] = useState<{ url: string; bytes: Uint8Array } | null>(null), pad = useRef<SVGSVGElement>(null);
  useEffect(() => { let url = ''; void local().then((d) => d.get('blobs', KEPT)).then(async (b) => { if (b) { url = URL.createObjectURL(b.blob); setKept({ url, bytes: new Uint8Array(await b.blob.arrayBuffer()) }); } }); return () => URL.revokeObjectURL(url); }, []);
  const use = async (c: HTMLCanvasElement | null) => { if (!c) { toast(t('There is no signature yet.'), { error: true }); return; } const b = await bytesOf(c); if (keep) await (await local()).put('blobs', { hash: KEPT, blob: new Blob([b as Uint8Array<ArrayBuffer>], { type: 'image/png' }) }); onSign(b); };
  const done = () => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = 1380; c.height = 540;
    if (way === 'draw') { g.scale(3, 3); g.strokeStyle = INK; g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round'; for (const l of lines) g.stroke(new Path2D(linePath(l))); } else { let size = 200; do { g.font = `${size}px ${HAND}`; size -= 10; } while (g.measureText(name).width > 1280 && size > 30); g.fillStyle = INK; g.fillText(name, 50, 330); }
    void use(trim(c, false));
  };
  const photo = async () => { try { const f = await pickFile('image/*'); if (!f) return; const map = await createImageBitmap(f), s = Math.min(1, 1400 / Math.max(map.width, map.height)), c = document.createElement('canvas'); c.width = Math.round(map.width * s); c.height = Math.round(map.height * s); c.getContext('2d')!.drawImage(map, 0, 0, c.width, c.height); await use(trim(c, true)); } catch (e) { toast(messageOf(e), { error: true }); } };
  const press = (e: React.PointerEvent) => {
    e.preventDefault(); const at = (m: { clientX: number; clientY: number }) => { const r = pad.current!.getBoundingClientRect(); return [((m.clientX - r.left) / r.width) * 460, ((m.clientY - r.top) / r.height) * 180]; }, l = at(e); setLines((o) => [...o, l]);
    const move = (m: PointerEvent) => { l.push(...at(m)); setLines((o) => [...o.slice(0, -1), [...l]]); }, stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); }; addEventListener('pointermove', move); addEventListener('pointerup', stop);
  };
  return <Dialog title={t('Your signature')} onClose={onClose}>
    {kept && <div className="kept-sign"><button type="button" onClick={() => onSign(kept.bytes)}><img src={kept.url} alt={t('Your kept signature')} /><b>{t('Use this one')}</b></button><Button look="quiet" onClick={() => { void local().then((d) => d.delete('blobs', KEPT)); setKept(null); }}>{t('Forget it')}</Button></div>}
    <div className="kinds" role="group" aria-label={t('How')}><button type="button" aria-pressed={way === 'draw'} onClick={() => setWay('draw')}>{t('Draw')}</button><button type="button" aria-pressed={way === 'type'} onClick={() => setWay('type')}>{t('Type')}</button><button type="button" onClick={() => void photo()}><ImageUp />{t('Photo of paper')}</button></div>
    {way === 'draw' ? <div className="sign-pad"><svg ref={pad} viewBox="0 0 460 180" role="img" aria-label={t('Draw your signature here')} onPointerDown={press}><path d="M30 140H430" className="base" />{lines.map((l, i) => <path key={i} d={linePath(l)} stroke={INK} strokeWidth={2.4} strokeLinecap="round" fill="none" />)}</svg>{lines.length > 0 && <Button look="quiet" icon={<Eraser />} onClick={() => setLines([])}>{t('Start again')}</Button>}</div>
      : <><Field label={t('Your name')} value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} /><p className="typed-sign" style={{ fontFamily: HAND, color: INK }}>{name || ' '}</p></>}
    <label className="tick"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />{t('Remember it on this device')}</label>
    <p><small>{t('This puts your signature on the page, as with a pen. It is not a digital certificate.')}</small></p>
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" disabled={way === 'draw' ? !lines.length : !name.trim()} onClick={done}>{t('Put on the page')}</Button></footer></Dialog>;
}
