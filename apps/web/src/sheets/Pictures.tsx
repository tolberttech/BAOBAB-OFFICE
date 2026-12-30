/** Pictures over the cells, and their panel. */
import './look.css';
import { cleanPicture, cornersOf, imageType, onSide, type Cut } from '@baobab/docs';
import { cutScale } from '../editor/picture.ts';
import { CropDialog, PictureFrame } from '../editor/PictureTools.tsx';
import { Crop, FlipHorizontal2, FlipVertical2, ImageOff, RefreshCw, RotateCcw, RotateCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Book, Picture, SheetView } from '@baobab/sheets';
import { assetBytes, assetUrl, keepAsset, preparePicture } from '../assets.ts';
import { pickFile } from '../actions.ts';
import { t } from '../i18n.ts';
import { Button, Field, IconButton, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

export function PictureView({ file, p }: { file: string; p: Picture }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => { let on = true; void assetUrl(file, p.asset).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [file, p.asset]);
  const look = cleanPicture({ ...p }); if (url && (look.crop || look.turn || look.flip || look.line || look.form)) {
    const [l, top, r, b] = look.crop ?? [0, 0, 0, 0], side = onSide(look.turn), part = (v: number) => `${v * 100}%`;
    return <span className="cut-picture" style={{ aspectRatio: `${p.w} / ${p.h}` }}><span style={{ borderRadius: side ? cornersOf(look.form, p.h, p.w) : cornersOf(look.form, p.w, p.h), width: part(side ? p.h / p.w : 1), height: part(side ? p.w / p.h : 1), transform: `translate(-50%, -50%) rotate(${look.turn}deg) scale(${look.flip?.includes('h') ? -1 : 1}, ${look.flip?.includes('v') ? -1 : 1})`, ...(look.line ? { outline: `${look.lineWidth}pt solid ${look.line}`, outlineOffset: `${-look.lineWidth / 2}pt` } : {}) }}><img src={url} alt={p.alt} draggable={false} style={{ width: part(1 / (1 - l - r)), height: part(1 / (1 - top - b)), left: part(-l / (1 - l - r)), top: part(-top / (1 - top - b)) }} /></span></span>;
  }
  return url ? <img src={url} alt={p.alt} draggable={false} /> : url === null ? <span className="no-picture" role="img" aria-label={p.alt || t('Picture')}><ImageOff /><small>{t('This picture is not on this device yet.')}</small></span> : null;
}
const TYPES = 'image/png,image/jpeg,image/gif,image/webp';
/** Puts a picture at the chosen cell, or in place of another one. */
export async function putPicture(desk: Desk, file: string, blob: Blob, into?: Picture): Promise<string | null> {
  const s = desk.s; if (!s || !desk.editable) return null;
  try {
    const { bytes } = await preparePicture(blob), bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>])), asset = await keepAsset(file, bytes), { width, height } = bitmap; bitmap.close();
    if (into) { desk.run(() => desk.book.updatePicture(into.id, { asset, h: Math.max(8, Math.round((into.w * height) / width)) })); return into.id; }
    const f = Math.min(1, 480 / width, 360 / height); let id = '';
    if (!desk.run(() => { id = desk.book.addPicture(s, { asset, x: s.lefts[desk.sel.c]!, y: s.tops[desk.sel.r]!, w: Math.max(8, Math.round(width * f)), h: Math.max(8, Math.round(height * f)), alt: '' }); })) return null;
    desk.pickChart(id); return id;
  } catch (e) { toast(t(e instanceof Error ? e.message : 'This picture could not be added.'), { error: true }); return null; }
}
export const choosePicture = async (desk: Desk, file: string, into?: Picture) => { const f = await pickFile(TYPES); return f ? putPicture(desk, file, f, into) : null; };
/** A picture for the header or footer of printed pages. PDFs know no GIF, so one becomes a PNG. */
export async function chooseLogo(file: string): Promise<{ asset: string; r: number } | null> {
  const f = await pickFile(TYPES); if (!f) return null;
  try {
    let { bytes } = await preparePicture(f, 1200); const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>])), { width, height } = bitmap;
    if (imageType(bytes) === 'image/gif') { const c = document.createElement('canvas'); c.width = width; c.height = height; c.getContext('2d')!.drawImage(bitmap, 0, 0); const out = await new Promise<Blob | null>((done) => c.toBlob(done, 'image/png')); if (out) bytes = new Uint8Array(await out.arrayBuffer()); }
    bitmap.close(); return { asset: await keepAsset(file, bytes), r: Math.max(0.02, Math.min(50, width / height)) };
  } catch (e) { toast(t(e instanceof Error ? e.message : 'This picture could not be added.'), { error: true }); return null; }
}
/** The bytes of every picture, for saving the spreadsheet as a file. */
export async function pictureBytes(book: Book, file: string): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>(); for (const p of book.order.flatMap((s): { asset: string }[] => [...book.picturesOf(s), ...(s.paper.logo ? [s.paper.logo] : [])])) if (!out.has(p.asset)) { const b = await assetBytes(file, p.asset); if (b) out.set(p.asset, b); } return out;
}

export function PicturePanel({ desk, file }: { desk: Desk; file: string }) {
  const s = desk.s as SheetView, p = desk.book.picturesOf(s).find((x) => x.id === desk.chart), [cutting, setCutting] = useState<string | null>(null), [alt, setAlt] = useState(''), [w, setW] = useState('');
  useEffect(() => setAlt(p?.alt ?? ''), [p?.id, p?.alt]); useEffect(() => setW(p ? String(Math.round(p.w)) : ''), [p?.id, p?.w]);
  if (!p) return <div className="versions"><p className="hint">{t('Click a picture to change it. You can also paste a picture, or drop one on the sheet.')}</p>{desk.editable && <Button look="primary" onClick={() => void choosePicture(desk, file)}>{t('Add a picture')}</Button>}</div>;
  const size = () => { const n = Number(w); if (!Number.isFinite(n) || n < 8 || n > 4000) setW(String(Math.round(p.w))); else if (Math.round(p.w) !== n) desk.run(() => desk.book.updatePicture(p.id, { w: n, h: Math.max(8, Math.round((p.h * n) / p.w)) })); };
  const look = cleanPicture({ ...p }), change = (x: Partial<Omit<Picture, 'id'>>) => { desk.run(() => desk.book.updatePicture(p.id, x)); };
  // A picture that is laid on its side takes as much room as before, only the other way round, about the same middle.
  const turn = (by: number) => { const to = (look.turn + by + 360) % 360, flat = onSide(to) !== onSide(look.turn); change({ turn: to, ...(flat ? { w: p.h, h: p.w, x: Math.max(0, p.x + (p.w - p.h) / 2), y: Math.max(0, p.y + (p.h - p.w) / 2) } : {}) }); }, mirror = (k: 'h' | 'v') => { const next = ['h', 'v'].filter((x) => (look.flip ?? '').includes(x) !== (x === k)).join('') as 'h'; change({ flip: next || null }); };
  const cut = (crop: Cut | null) => { const [w1, h1] = cutScale(look.crop, crop), [a, b] = onSide(look.turn) ? [h1, w1] : [w1, h1]; change({ crop, w: Math.max(8, p.w * a), h: Math.max(8, p.h * b) }); };
  return (
    <fieldset className="page-setup" disabled={!desk.editable}>
      <Field label={t('What the picture shows')} value={alt} maxLength={1000} hint={t('Read aloud to people who cannot see it')} onChange={(e) => setAlt(e.target.value)} onBlur={() => { if (alt !== p.alt) desk.run(() => desk.book.updatePicture(p.id, { alt })); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <Field label={t('Width')} inputMode="numeric" value={w} hint={t('The height follows')} onChange={(e) => setW(e.target.value)} onBlur={size} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <div className="box-tools picture-tools in-panel"><div className="picture-row"><IconButton label={t('Turn to the left')} onClick={() => turn(-90)}><RotateCcw /></IconButton><IconButton label={t('Turn to the right')} onClick={() => turn(90)}><RotateCw /></IconButton><IconButton label={t('Mirror left and right')} active={!!look.flip?.includes('h')} onClick={() => mirror('h')}><FlipHorizontal2 /></IconButton><IconButton label={t('Mirror top and bottom')} active={!!look.flip?.includes('v')} onClick={() => mirror('v')}><FlipVertical2 /></IconButton><Button icon={<Crop />} onClick={() => void assetUrl(file, p.asset).then(setCutting)}>{t('Cut…')}</Button></div><PictureFrame now={look} set={change} /></div>
      {cutting && <CropDialog was={look.crop} src={cutting} onSave={cut} onClose={() => setCutting(null)} />}
      <Button icon={<RefreshCw />} onClick={() => void choosePicture(desk, file, p)}>{t('Choose another picture')}</Button>
      <Button icon={<Trash2 />} onClick={() => { desk.run(() => desk.book.removePicture(p.id)); desk.pickChart(null); }}>{t('Delete picture')}</Button>
    </fieldset>
  );
}
