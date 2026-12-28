/** Shows an uploaded file, as far as a browser can: pictures, films, sound, text and PDF. */
import { Download, FileQuestion } from 'lucide-react';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { messageOf } from './api.ts';
import { lookOf } from './drive.ts';
import { size as sized, t } from './i18n.ts';
import { Button } from './ui/kit.tsx';

const PdfDesk = lazy(() => import('./pdf/Pdf.tsx').then((m) => ({ default: m.PdfDesk })));
const TEXT = 2 * 1024 * 1024;
interface Props { name: string; size: number; /** Where the server shows it, for playing while it loads. */ url: string; here: Blob | null; load: () => Promise<Blob | null>; onDownload: () => void; children?: ReactNode; pdf?: Omit<Parameters<typeof PdfDesk>[0], 'bytes' | 'name'> }
export function Shown({ name, size, url, here, load, onDownload, children, pdf }: Props) {
  const look = lookOf(name), whole = look === 'pdf' || (look === 'text' && size <= TEXT), [data, setData] = useState<{ bytes: Uint8Array } | null>(null), [error, setError] = useState(''), [src, setSrc] = useState('');
  useEffect(() => { if (!here) { setSrc(url); return; } const u = URL.createObjectURL(here); setSrc(u); return () => URL.revokeObjectURL(u); }, [here, url]);
  useEffect(() => { if (!whole) return; let gone = false; setError(''); void (here ? Promise.resolve(here) : load()).then(async (b) => { if (b && !gone) { const bytes = new Uint8Array(await b.arrayBuffer()); if (!gone) setData({ bytes }); } }).catch((e) => { if (!gone) setError(messageOf(e)); }); return () => { gone = true; }; }, [whole, here, url]);
  const none = (why: string) => <div className="empty shown"><FileQuestion /><h2>{name}</h2><p>{why}</p><p>{sized(size)}</p><div className="line"><Button look="primary" icon={<Download />} onClick={onDownload}>{t('Download')}</Button>{children}</div></div>;
  if (error) return none(error);
  if (look === 'picture') return <div className="shown-picture"><img src={src || undefined} alt={name} onError={() => src && setError(t('This picture could not be shown.'))} /></div>;
  if (look === 'film') return <div className="shown-picture"><video src={src || undefined} controls preload="metadata" aria-label={name} onError={() => src && setError(t('This browser cannot play this film.'))} /></div>;
  if (look === 'sound') return <div className="shown-sound"><h2>{name}</h2><audio src={src || undefined} controls preload="metadata" aria-label={name} onError={() => src && setError(t('This browser cannot play this sound.'))} /></div>;
  if (whole && !data) return <div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>;
  if (look === 'pdf') return <Suspense fallback={<div className="splash" aria-busy="true" />}><PdfDesk bytes={data!.bytes} name={name} {...(pdf ?? { editable: false, by: '' })} /></Suspense>;
  if (look === 'text' && data) return <pre className="shown-text" tabIndex={0}>{new TextDecoder().decode(data.bytes)}</pre>;
  return none(look === 'office' ? t('This Office file is kept as it was uploaded.') : t('There is no preview for this kind of file.'));
}
