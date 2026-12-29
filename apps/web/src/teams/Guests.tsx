/** Inviting people without an account to the calls of a chat, and who of them is here. */
import { Copy, Link2Off, Send, UserPlus, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, messageOf } from '../api.ts';
import { language, t } from '../i18n.ts';
import { Button, Dialog, IconButton, toast } from '../ui/kit.tsx';
import type { TeamStore } from './store.ts';

interface Link { token: string; expires: string; by: string }
export default function Guests({ store, chat, onClose }: { store: TeamStore; chat: string; onClose: () => void }) {
  useSyncExternalStore(store.subscribe, store.snapshot); const [link, setLink] = useState<Link | null | undefined>(undefined), [error, setError] = useState(''), [days, setDays] = useState(7), at = `/chats/${chat}/guests`, url = link ? `${location.origin}/c/${link.token}` : '', here = store.line.chat === chat ? store.calls.get(chat)?.people.filter((p) => p.guest) ?? [] : [];
  useEffect(() => { api<{ link: Link | null }>('GET', at).then((r) => setLink(r.link)).catch((e) => setError(messageOf(e))); }, [at]);
  const set = async (method: 'PUT' | 'DELETE', body?: object) => { setError(''); try { setLink((await api<{ link: Link | null }>(method, at, body)).link); return true; } catch (e) { setError(messageOf(e)); return false; } };
  const choice = <label className="field">{t('The link works for')}<select value={days} onChange={(e) => { const n = Number(e.target.value); setDays(n); if (link) void set('PUT', { days: n }); }}><option value={1}>{t('One day')}</option><option value={7}>{t('One week')}</option><option value={30}>{t('30 days')}</option></select></label>;
  return <Dialog title={t('Guests in calls')} onClose={onClose}>
    <p>{t('With this link, people without an account can ask to come into the calls of this chat. They wait until somebody in the call lets them in. They see no messages and no files.')}</p>
    {error && <p className="error" role="alert">{t(error)}</p>}
    {link === undefined ? !error && <p className="hint">{t('Loading…')}</p> : link ? <div className="guest-link"><div className="line"><input readOnly value={url} aria-label={t('The link')} onFocus={(e) => e.target.select()} /><Button look="primary" icon={<Copy />} onClick={() => navigator.clipboard.writeText(url).then(() => toast(t('Copied.')), () => toast(url))}>{t('Copy')}</Button>{'share' in navigator && <IconButton label={t('Send the link')} onClick={() => void navigator.share({ title: t('{name} invites you to a call', { name: store.me.name }), url }).catch(() => {})}><Send /></IconButton>}</div>
      <p className="hint">{t('It works until {time}.', { time: new Date(link.expires).toLocaleString(language, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) })}</p>{choice}<Button icon={<Link2Off />} onClick={() => void set('DELETE').then((ok) => { if (ok) toast(t('The link no longer works.')); })}>{t('Turn the link off')}</Button></div>
      : <div className="guest-link">{choice}<Button look="primary" icon={<UserPlus />} onClick={() => void set('PUT', { days })}>{t('Make a link')}</Button></div>}
    {here.length > 0 && <section><h3>{t('Guests in this call')}</h3><ul className="guest-list">{here.map((p) => <li key={p.id}><span>{p.name}</span><Button icon={<X />} aria-label={t('Take {name} out of the call', { name: p.name })} onClick={() => store.speak({ t: 'refuse', id: p.id })}>{t('Take out')}</Button></li>)}</ul></section>}
  </Dialog>;
}
