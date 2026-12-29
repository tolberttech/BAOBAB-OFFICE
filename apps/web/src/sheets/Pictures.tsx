/** Pictures over the cells, and their panel. */
import './look.css';
import { ImageOff, RefreshCw, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Book, Picture, SheetView } from '@baobab/sheets';
import { assetBytes, assetUrl, keepAsset, preparePicture } from '../assets.ts';
import { pickFile } from '../actions.ts';
import { t } from '../i18n.ts';
import { Button, Field, toast } from '../ui/kit.tsx';
import type { Desk } from './desk.ts';

export function PictureView({ file, p }: { file: string; p: Picture }) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => { let on = true; void assetUrl(file, p.asset).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [file, p.asset]);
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
/** The bytes of every picture, for saving the spreadsheet as a file. */
export async function pictureBytes(book: Book, file: string): Promise<Map<string, Uint8Array>> {
  const out = new Map<string, Uint8Array>(); for (const p of book.order.flatMap((s) => book.picturesOf(s))) if (!out.has(p.asset)) { const b = await assetBytes(file, p.asset); if (b) out.set(p.asset, b); } return out;
}

export function PicturePanel({ desk, file }: { desk: Desk; file: string }) {
  const s = desk.s as SheetView, p = desk.book.picturesOf(s).find((x) => x.id === desk.chart), [alt, setAlt] = useState(''), [w, setW] = useState('');
  useEffect(() => setAlt(p?.alt ?? ''), [p?.id, p?.alt]); useEffect(() => setW(p ? String(Math.round(p.w)) : ''), [p?.id, p?.w]);
  if (!p) return <div className="versions"><p className="hint">{t('Click a picture to change it. You can also paste a picture, or drop one on the sheet.')}</p>{desk.editable && <Button look="primary" onClick={() => void choosePicture(desk, file)}>{t('Add a picture')}</Button>}</div>;
  const size = () => { const n = Number(w); if (!Number.isFinite(n) || n < 8 || n > 4000) setW(String(Math.round(p.w))); else if (Math.round(p.w) !== n) desk.run(() => desk.book.updatePicture(p.id, { w: n, h: Math.max(8, Math.round((p.h * n) / p.w)) })); };
  return (
    <fieldset className="page-setup" disabled={!desk.editable}>
      <Field label={t('What the picture shows')} value={alt} maxLength={1000} hint={t('Read aloud to people who cannot see it')} onChange={(e) => setAlt(e.target.value)} onBlur={() => { if (alt !== p.alt) desk.run(() => desk.book.updatePicture(p.id, { alt })); }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <Field label={t('Width')} inputMode="numeric" value={w} hint={t('The height follows')} onChange={(e) => setW(e.target.value)} onBlur={size} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
      <Button icon={<RefreshCw />} onClick={() => void choosePicture(desk, file, p)}>{t('Choose another picture')}</Button>
      <Button icon={<Trash2 />} onClick={() => { desk.run(() => desk.book.removePicture(p.id)); desk.pickChart(null); }}>{t('Delete picture')}</Button>
    </fieldset>
  );
}
