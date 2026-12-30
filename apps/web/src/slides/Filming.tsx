/** Saving a show as one film: the question before, and the film afterwards. */
import './look.css';
import { Clapperboard, Download } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Slide } from '@baobab/slides';
import { messageOf } from '../api.ts';
import { locale, t } from '../i18n.ts';
import { go } from '../router.ts';
import { Button, Dialog, download, toast } from '../ui/kit.tsx';
import { canFilm, Film, filmed, lengthOfFilm, type Reel } from './film.ts';

const megabytes = (n: number) => new Intl.NumberFormat(locale, { style: 'unit', unit: 'megabyte', maximumFractionDigits: n < 1e7 ? 1 : 0 }).format(n / 1e6), clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.round(n) % 60).padStart(2, '0')}`;

export function FilmStart({ slides, onStart, onClose }: { slides: readonly Slide[]; onStart: (film: Film) => void; onClose: () => void }) {
  const [each, setEach] = useState('5'), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), gone = useRef(false), can = canFilm(), list = useMemo(() => filmed(slides), [slides]), free = list.filter((s) => !s.wait).length, n = Math.min(300, Math.max(1, Number(each) || 5)), still = list.some((s) => s.items.some((i) => i.kind === 'picture' && i.media && !i.media.auto)); useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  const start = async () => { setBusy(true); setProblem(''); try { const film = await Film.open(n); if (gone.current) void film.end(); else onStart(film); } catch (e) { setProblem(messageOf(e)); setBusy(false); } };
  return <Dialog title={t('Save the show as a film')} onClose={onClose}><form onSubmit={(e) => { e.preventDefault(); void start(); }}>
    {!can ? <p className="notice">{t('This browser cannot make films. Open the presentation in Chrome or Edge on a computer.')}</p> : <>
      <p>{t('The show runs once by itself, and Baobab films it with its movements, voices and sounds. It takes as long as the film: {n}.', { n: clock(lengthOfFilm(list, n)) })}</p>
      {free > 0 && <label className="field">{free === list.length ? t('Seconds for each slide') : t('Seconds for slides without a time of their own ({n})', { n: free })}<input type="number" inputMode="numeric" min={1} max={300} value={each} onChange={(e) => setEach(e.target.value)} /></label>}
      <ul className="film-hints"><li>{t('The browser asks what to share. Choose “This tab”.')}</li><li>{t('Leave this tab in front until the film is done. Escape stops it.')}</li>{free > 0 && <li>{t('With “Record the show” you can speak to your slides first. The film then has your voice.')}</li>}{still && <li>{t('Sounds and videos that wait for a click are not played.')}</li>}</ul></>}
    {problem && <p className="notice error" role="alert">{problem}</p>}
    <footer className="actions"><Button onClick={onClose}>{can ? t('Cancel') : t('Close')}</Button>{can && <Button type="submit" look="primary" icon={<Clapperboard />} disabled={busy}>{busy ? t('Asking for permission…') : t('Start')}</Button>}</footer></form></Dialog>;
}

export function FilmDone({ reel, name, owner, onClose }: { reel: Reel; name: string; owner: string; onClose: () => void }) {
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false), kept = useRef(false), file = `${name.replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 180) || t('Film')}.${reel.ending}`;
  useEffect(() => { const u = URL.createObjectURL(reel.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [reel]);
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (!kept.current) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, []);
  const save = async () => { setBusy(true); try { const { upload } = await import('../drive.ts'), [made] = await upload(owner, [{ file: new File([reel.blob], file, { type: reel.blob.type }), path: [] }], null); kept.current = true; toast(t('The film is in your files. Only you can see it until you share it.'), { action: { label: t('Open'), run: () => go(`/f/${made!.id}`) } }); onClose(); } catch (e) { toast(messageOf(e), { error: true }); setBusy(false); } };
  const away = () => { if (!busy && (kept.current || confirm(t('Throw this film away?')))) onClose(); };
  return <Dialog title={t('Your film')} onClose={away} wide>{!reel.whole && <p className="notice">{t('It was stopped before the end of the show.')}</p>}
    {url && <video className="film-done" src={url} controls playsInline aria-label={t('Your film')} />}<p><small>{clock(reel.seconds)} · {megabytes(reel.blob.size)}{reel.ending === 'webm' && ` · ${t('A WebM film plays in browsers and in most players, but not in older PowerPoint versions.')}`}</small></p>
    <footer className="actions"><Button disabled={busy} onClick={away}>{t('Throw away')}</Button><Button icon={<Download />} disabled={busy} onClick={() => { download(reel.blob, file); kept.current = true; }}>{t('Download')}</Button><Button look="primary" disabled={busy} onClick={() => void save()}>{busy ? t('Saving…') : t('Save to my files')}</Button></footer></Dialog>;
}
