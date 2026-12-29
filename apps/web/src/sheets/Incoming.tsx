/** Says that the answers of a form arrive in this sheet by themselves, and helps when they no longer do. */
import './look.css';
import { ClipboardList, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { Book, SheetView } from '@baobab/sheets';
import { api, ApiError, messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { go } from '../router.ts';
import { Button, Dialog, toast } from '../ui/kit.tsx';

export interface Flow { id: string; file: string | null; form: string | null; title: string | null; tab: string; by: string | null; trouble: 'access' | 'gone' | 'room' | 'error' | null }
export const troubleText = (f: Flow) => ({ access: f.by ? t('New answers no longer arrive, because {name} may not see the form or change the spreadsheet any more.', { name: f.by }) : t('New answers no longer arrive, because the person who set this up is gone.'), gone: t('New answers no longer arrive, because their sheet was deleted or an older version was brought back.'), room: t('New answers find no room in this sheet. Something is in the way, or it is full.'), error: t('The last answers have not arrived. It is tried again within the hour.') }[f.trouble!]);

export function Incoming({ file, book, s, editable, connected }: { file: string; book: Book; s: SheetView; editable: boolean; connected: boolean }) {
  const linked = !!book.doc.getMap('meta').get('form'), [flows, setFlows] = useState<Flow[]>([]), [asking, setAsking] = useState<Flow | null>(null), [busy, setBusy] = useState(false);
  const load = useCallback(() => api<{ flows: Flow[] }>('GET', `/files/${file}/incoming`).then((r) => setFlows(r.flows)).catch((e) => { if (!(e instanceof ApiError)) throw e; }), [file]);
  // Asked again when somebody comes back to the window: a link can stop while nobody looks.
  useEffect(() => { if (!linked || !connected) return; void load(); const back = () => { if (document.visibilityState === 'visible') void load(); }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, [linked, connected, load]);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); try { await work(); } catch (e) { toast(messageOf(e), { error: true }); } await load(); setBusy(false); };
  const here = flows.filter((f) => f.tab === s.id || (f.trouble && !book.sheet(f.tab)));
  return <>{here.map((f) => <p key={f.id} className={`incoming${f.trouble ? ' trouble' : ''}`} role={f.trouble ? 'alert' : undefined}>{f.trouble ? <TriangleAlert /> : <ClipboardList />}<span>{f.trouble ? troubleText(f) : f.title ? t('New answers of “{name}” arrive here by themselves.', { name: f.title }) : t('New answers of a form arrive here by themselves.')}</span>
      {f.form && <button type="button" className="link" onClick={() => go(`/f/${f.form}`)}>{t('Open the form')}</button>}{f.trouble && f.trouble !== 'gone' && f.form && editable && <button type="button" className="link" disabled={busy} onClick={() => void run(async () => { const r = await api<{ trouble: Flow['trouble'] }>('POST', `/flows/${f.id}/resume`); if (!r.trouble) toast(t('The answers are up to date again.')); })}>{f.trouble === 'access' ? t('Go on with my account') : t('Try again now')}</button>}{editable && <button type="button" className="link" onClick={() => setAsking(f)}>{t('Stop this')}</button>}</p>)}
    {asking && <Dialog title={t('Stop bringing answers here?')} onClose={() => setAsking(null)}><p>{t('The answers that are here stay. New ones are still kept with the form.')}</p><footer><Button onClick={() => setAsking(null)}>{t('Go on as it is')}</Button><Button look="primary" onClick={() => { const { id } = asking; setAsking(null); void run(() => api('DELETE', `/flows/${id}`)); }}>{t('Stop this')}</Button></footer></Dialog>}</>;
}
