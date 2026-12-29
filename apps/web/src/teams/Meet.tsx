/** The page behind a link for guests: a name, and then the call. Nothing else of Baobab is reached from here. */
import './look.css';
import { Link2Off, Phone, Video } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, ApiError } from '../api.ts';
import { t } from '../i18n.ts';
import { go } from '../router.ts';
import { Avatar, Button, Field } from '../ui/kit.tsx';
import CallView from './Call.tsx';
import { GuestHome } from './guest.ts';

const KEY = 'baobab-guest-name';
export default function Meet({ token }: { token: string }) {
  const [door, setDoor] = useState<{ by: string; going: boolean } | 'gone' | 'away' | null>(null), [home, setHome] = useState<GuestHome | null>(null);
  useEffect(() => { document.title = `${t('Call')} · Baobab Office`; api<{ by: string; going: boolean; chat: string | null }>('GET', `/meet/${token}`).then((d) => (d.chat ? go(`/teams/${d.chat}`, true) : setDoor(d))).catch((e) => setDoor(e instanceof ApiError && e.offline ? 'away' : 'gone')); }, [token]);
  const made = useRef<GuestHome | null>(null); useEffect(() => () => made.current?.stop(), []);
  const enter = (name: string, camera: boolean) => { localStorage.setItem(KEY, name); made.current?.stop(); const h = made.current = new GuestHome(token, name, (door as { by: string }).by); setHome(h); void h.enter(camera); };
  if (door === 'gone') return <main className="sorry"><Link2Off /><h1>{t('This link does not work')}</h1><p>{t('It was turned off, or its last day has passed. Ask the person who sent it for a new one.')}</p></main>;
  if (door === 'away') return <main className="sorry"><Link2Off /><h1>{t('There is no connection right now.')}</h1><Button look="primary" onClick={() => location.reload()}>{t('Try again')}</Button></main>;
  if (!door) return <div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>;
  return home ? <Inside home={home} by={door.by} enter={enter} /> : <Door by={door.by} enter={enter} />;
}
function Inside({ home, by, enter }: { home: GuestHome; by: string; enter: (name: string, camera: boolean) => void }) {
  const on = useSyncExternalStore(home.line.subscribe, () => home.line.state !== 'none'); return on ? <CallView store={home} /> : <Door by={by} enter={enter} over />;
}
function Door({ by, enter, over }: { by: string; enter: (name: string, camera: boolean) => void; over?: boolean }) {
  const [name, setName] = useState(() => localStorage.getItem(KEY) ?? ''), [empty, setEmpty] = useState(false), come = (camera: boolean) => { const n = name.replace(/\s+/g, ' ').trim(); if (n) enter(n, camera); else setEmpty(true); };
  return <main className="sorry meet"><Avatar name={by} decorative /><h1>{over ? t('You are no longer in the call') : t('{name} invites you to a call', { name: by })}</h1><p>{over ? t('You can ask to come in again.') : t('You need no account. Somebody in the call lets you in.')}</p>
    <form onSubmit={(e) => { e.preventDefault(); come(false); }}><Field label={t('Your name')} value={name} maxLength={60} autoComplete="name" autoFocus required error={empty ? t('Enter your name.') : undefined} onChange={(e) => { setName(e.target.value); setEmpty(false); }} /><div><Button type="submit" look="primary" icon={<Phone />}>{t('Ask to come in')}</Button><Button icon={<Video />} onClick={() => come(true)}>{t('With camera')}</Button></div></form>
    <p className="hint">{t('Others see this name with the word “guest”. The browser asks whether it may use your microphone.')}</p></main>;
}
