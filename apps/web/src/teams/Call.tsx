/** The call on the screen: large, or as a small picture beside the work. And the card when somebody calls. */
import './look.css';
import { Camera, CameraOff, Disc, Hand, Maximize2, MessageSquare, Mic, MicOff, Minimize2, MonitorUp, MonitorX, Phone, PhoneOff, Settings2, UserPlus, Video } from 'lucide-react';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { t } from '../i18n.ts';
import { go } from '../router.ts';
import { Avatar, Button, Dialog, IconButton, Popover, toast } from '../ui/kit.tsx';
import { pickFile } from '../actions.ts';
import { keepPicture, ownPicture, type Backdrop } from './backdrop.ts';
import type { CallHome, Calls } from './calls.ts';
import { columns, lasting } from './measure.ts';
import { canRecord } from './record.ts';
import type { TeamStore } from './store.ts';

const Guests = lazy(() => import('./Guests.tsx'));
/** People without an account who wait to be let in. The newest does not push away what one is about to press. */
function Knocking({ store, line }: { store: CallHome; line: Calls }) {
  const all = (line.state === 'in' && store.waiting?.get(line.chat!)) || []; return all.length ? <section className="knocking" role="region" aria-label={t('Guests who wait')}><p className="sr" role="status">{t('{name} asks to come in.', { name: all.map((g) => g.name).join(', ') })}</p>{all.map((g) => <div key={g.id}><span><b>{t('{name} (guest)', { name: g.name })}</b><small>{t('asks to come in')}</small></span><Button look="primary" aria-label={t('Let {name} in', { name: g.name })} onClick={() => store.speak({ t: 'admit', id: g.id })}>{t('Let in')}</Button><Button aria-label={t('No, do not let {name} in', { name: g.name })} onClick={() => store.speak({ t: 'refuse', id: g.id })}>{t('No')}</Button></div>)}</section> : null;
}
export default function CallView({ store }: { store: CallHome & { line: Calls } }) {
  const line = store.line; useSyncExternalStore(line.subscribe, line.snapshot); useSyncExternalStore(store.subscribe, store.snapshot);
  return <>{line.state !== 'none' && (line.big ? <Stage store={store} line={line} /> : <Corner store={store} line={line} />)}<Knocking store={store} line={line} />{line.ringing.map((chat) => <Ringing key={chat} store={store} line={line} chat={chat} />)}</>;
}

function Ringing({ store, line, chat }: { store: CallHome; line: Calls; chat: string }) {
  const c = store.chat(chat), call = store.calls.get(chat); if (!c || !call) return null; const who = call.people[0]?.name ?? store.nameOf(c);
  return <section className="ringing" role="alertdialog" aria-label={t('{name} is calling', { name: who })}><Avatar name={who} decorative /><div><b>{t('{name} is calling', { name: who })}</b><small>{c.kind === 'group' ? store.nameOf(c) : call.video ? t('With camera') : t('Voice call')}</small></div>
    <div className="ringing-buttons"><Button look="primary" icon={<Phone />} onClick={() => void line.start(chat, false)}>{t('Answer')}</Button>{call.video && <Button icon={<Video />} onClick={() => void line.start(chat, true)}>{t('With camera')}</Button>}<Button look="danger" icon={<PhoneOff />} onClick={() => line.decline(chat)}>{t('Not now')}</Button></div></section>;
}

/** Shows what comes from a camera or a screen. */
function Picture({ stream, mirror, fit, label }: { stream: MediaStream; mirror?: boolean; fit?: boolean; label: string }) { const v = useRef<HTMLVideoElement>(null); useEffect(() => { const e = v.current!; if (e.srcObject !== stream) e.srcObject = stream; void e.play().catch(() => {}); }, [stream]); return <video ref={v} autoPlay playsInline muted data-mirror={mirror} data-fit={fit} aria-label={label} />; }
function Clock({ from }: { from: string | undefined }) { const [, tick] = useState(0); useEffect(() => { const x = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(x); }, []); return <span className="clock">{from ? lasting(Math.max(0, (Date.now() - +new Date(from)) / 1000)) : ''}</span>; }

interface Place { id: string; name: string; own: boolean; mic: boolean; hand: boolean; speaking: boolean; picture: MediaStream | null; note: string }
function places(store: CallHome, line: Calls): Place[] {
  const others = line.others.map((p): Place => { const l = line.links.get(p.id); return { id: p.id, name: p.name, own: false, mic: p.mic, hand: p.hand, speaking: !!l?.speaking && p.mic, picture: p.cam && !line.low && l?.state === 'on' ? l.camera : null, note: l?.state === 'on' ? '' : l?.state === 'lost' ? t('No connection. Trying again…') : t('Connecting…') }; });
  return [...others, { id: 'me', name: store.me.name, own: true, mic: line.mic, hand: line.hand, speaking: false, picture: line.camera, note: '' }];
}
const Tile = ({ p }: { p: Place }) => <li className="tile" data-speaking={p.speaking || undefined} aria-label={p.own ? t('You') : p.name}>{p.picture ? <Picture stream={p.picture} mirror={p.own} label={p.own ? t('Your camera') : t('Camera of {name}', { name: p.name })} /> : <Avatar name={p.name} decorative />}<span className="tile-name">{!p.mic && <MicOff aria-label={t('Microphone off')} />}{p.own ? t('You') : p.name}</span>{p.hand && <span className="tile-hand" role="img" aria-label={t('Hand up')}>✋</span>}{p.note && <small className="tile-note">{p.note}</small>}</li>;

function Stage({ store, line }: { store: CallHome; line: Calls }) {
  const chat = store.chat(line.chat!), room = useRef<HTMLUListElement>(null), [size, setSize] = useState({ w: 1000, h: 600 }), box = useRef<HTMLElement>(null), all = places(store, line), sharing = line.others.find((p) => p.screen), l = sharing && line.links.get(sharing.id), others = line.others.length, taper = line.taper, [guests, setGuests] = useState(false), name = chat ? store.nameOf(chat) : '';
  useLayoutEffect(() => { const e = room.current; if (!e) return; const o = new ResizeObserver(() => setSize({ w: e.clientWidth, h: e.clientHeight })); o.observe(e); return () => o.disconnect(); }, []);
  useEffect(() => { const before = document.activeElement as HTMLElement | null; box.current?.focus(); return () => before?.isConnected ? before.focus() : undefined; }, []);
  const cols = columns(all.length, size.w, size.h), wide = l ? undefined : Math.floor(Math.min((size.w - 10 * (cols - 1)) / cols, ((size.h - 10 * (Math.ceil(all.length / cols) - 1)) / Math.ceil(all.length / cols)) * 16 / 9));
  return (
    <section className="call-stage" ref={box} tabIndex={-1} role="dialog" aria-label={t('Call: {name}', { name })} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented && !line.guest) { e.stopPropagation(); line.setBig(false); } }}>
      <header><div><h2>{name}</h2><p role="status">{line.waits ? (line.waits === 'call' ? t('The call has not begun yet. Leave this page open: you are asked for as soon as it does.') : t('You are at the door. Somebody in the call lets you in.')) : line.state === 'joining' ? t('Starting…') : !others ? (chat?.kind === 'direct' && !line.open ? t('Calling…') : t('Nobody else is here yet.')) : <><Clock from={line.call?.at} /> · {t('{n} people', { n: others + 1 })}</>}</p></div>{!line.guest && <><IconButton label={t('Guests in calls')} onClick={() => setGuests(true)}><UserPlus /></IconButton><IconButton label={t('Make small, and go on working')} onClick={() => line.setBig(false)}><Minimize2 /></IconButton></>}</header>{guests && <Suspense fallback={null}><Guests store={store as TeamStore} chat={line.chat!} onClose={() => setGuests(false)} /></Suspense>}
      <div className="stage-room" data-screen={!!l || undefined}>
        {sharing && l && <figure className="shared"><Picture stream={l.screen} fit label={t('Screen of {name}', { name: sharing.name })} /><figcaption>{t('{name} is showing their screen', { name: sharing.name })}</figcaption></figure>}
        <ul className="tiles" ref={room} tabIndex={l ? 0 : undefined} aria-label={t('People in this call')} style={wide ? { '--tile': `${wide}px` } as React.CSSProperties : undefined}>{all.map((p) => <Tile key={p.id} p={p} />)}</ul>
      </div>
      {taper && <p className="own-screen taping" role="status"><Disc aria-hidden="true" />{taper.id === line.me ? t('You are recording this call. Everyone was told.') : t('{name} is recording this call.', { name: taper.name })} {taper.id === line.me && <Button onClick={() => line.setRec(false)}>{t('Stop the recording')}</Button>}</p>}
      {line.screen && <p className="own-screen"><MonitorUp />{t('Everyone in this call sees your screen.')} <Button onClick={() => void line.setScreen(false)}>{t('Stop')}</Button></p>}
      <Buttons store={store} line={line} />
    </section>
  );
}
const Press = ({ on, label, icon, look, disabled, onClick }: { on?: boolean; disabled?: boolean; label: string; icon: ReactNode; look?: 'end'; onClick: () => void }) => <button type="button" className="call-button" data-look={look} aria-pressed={on} aria-label={label} title={label} disabled={disabled} onClick={onClick}>{icon}</button>;
function Buttons({ store, line }: { store: CallHome; line: Calls }) {
  const chat = store.chat(line.chat!), [asking, setAsking] = useState(false);
  return <div className="call-buttons" role="toolbar" aria-label={t('Call')}>
    <Press on={line.mic} label={t('Microphone')} icon={line.mic ? <Mic /> : <MicOff />} onClick={() => void line.setMic(!line.mic)} /><Press on={line.cam} label={t('Camera')} icon={line.cam ? <Camera /> : <CameraOff />} onClick={() => void line.setCam(!line.cam)} />
    {line.canShare && <Press on={!!line.screen} label={t('Show my screen')} icon={line.screen ? <MonitorX /> : <MonitorUp />} onClick={() => void line.setScreen(!line.screen)} />}<Press on={line.hand} label={t('Hand up')} icon={<Hand />} onClick={() => line.setHand(!line.hand)} />
    {!line.guest && canRecord() && <Press on={line.rec !== 'no'} label={t('Record')} icon={<Disc />} disabled={line.state !== 'in' || (!!line.taper && line.rec === 'no')} onClick={() => (line.rec === 'no' ? setAsking(true) : line.setRec(false))} />}{asking && <Dialog title={t('Record this call?')} onClose={() => setAsking(false)}><p>{t('Everyone in the call is told, also those who join later. Ask them whether they agree: in many countries that is the law.')}</p><p>{t('Voices, cameras and a shared screen are recorded on your device, for three hours at most. Keep Baobab open until you stop.')}</p><footer><Button onClick={() => setAsking(false)}>{t('Cancel')}</Button><Button look="primary" icon={<Disc />} onClick={() => { setAsking(false); line.setRec(true); }}>{t('Start recording')}</Button></footer></Dialog>}
    {chat && !line.guest && <Press label={t('Messages')} icon={<MessageSquare />} onClick={() => { line.setBig(false); go(`/teams/${chat.id}`); }} />}<Popover align="right" label={t('Devices and data')} button={<Settings2 />}>{() => <Devices line={line} />}</Popover><Press look="end" label={t('Leave the call')} icon={<PhoneOff />} onClick={line.leave} /></div>;
}
function Devices({ line }: { line: Calls }) {
  const [all, setAll] = useState<MediaDeviceInfo[]>([]), [low, setLow] = useState(line.low); useEffect(() => { void navigator.mediaDevices?.enumerateDevices().then(setAll).catch(() => {}); }, []);
  const kinds = [['mic', 'audioinput', t('Microphone')], ['cam', 'videoinput', t('Camera')], ...('setSinkId' in HTMLMediaElement.prototype ? [['speaker', 'audiooutput', t('Loudspeaker')]] : [])] as ['mic' | 'cam' | 'speaker', string, string][];
  return <div className="call-devices"><Behind line={line} />{kinds.map(([kind, of, label]) => { const list = all.filter((d) => d.kind === of && d.deviceId); return <label key={kind} className="field">{label}<select defaultValue={localStorage.getItem(`baobab-call-${kind}`) ?? ''} disabled={!list.length} onChange={(e) => void line.use(kind, e.target.value)}>{!list.length && <option value="">{t('Nothing found')}</option>}{list.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${i + 1}`}</option>)}</select></label>; })}<label className="check"><input type="checkbox" checked={low} onChange={(e) => { setLow(e.target.checked); line.setLow(e.target.checked); }} />{t('Only voices')}</label><p className="hint">{t('Saves data: the cameras of others are not sent to you. You still see a shared screen.')}</p></div>;
}

const BACKS: [Backdrop | '', string][] = [['', 'As it is'], ['soft', 'A little blurred'], ['strong', 'Very blurred'], ['navy', 'Dark blue'], ['green', 'Green'], ['own', 'My picture']];
/** What others see behind the person. */
function Behind({ line }: { line: Calls }) {
  const [own, setOwn] = useState(ownPicture), pick = async () => { const f = await pickFile('image/png,image/jpeg,image/webp'); if (!f) return; try { await keepPicture(f); setOwn(ownPicture()); await line.setBack('own'); } catch { toast(t('This picture could not be used.'), { error: true }); } };
  return <fieldset className="call-backs"><legend>{t('Behind you')}</legend><div>{BACKS.map(([k, name]) => <button type="button" key={k} data-back={k || 'none'} aria-pressed={line.behind === k} style={k === 'own' && own ? { backgroundImage: `url(${own})` } : undefined} onClick={() => (k === 'own' && (!own || line.behind === 'own') ? void pick() : void line.setBack(k))}><span>{k === 'own' ? (own && line.behind === 'own' ? t('Other picture…') : own ? t(name) : t('My picture…')) : t(name)}</span></button>)}</div>
    <p className="hint">{t('This is done on your device. The first time, about 2 MB are fetched for it.')}</p></fieldset>;
}

/** The call in a corner, while the person works on. It can be put in any corner. */
function Corner({ store, line }: { store: CallHome; line: Calls }) {
  const chat = store.chat(line.chat!), all = places(store, line), sharing = line.others.find((p) => p.screen), l = sharing && line.links.get(sharing.id), [now, setNow] = useState(''), speaker = all.find((p) => p.speaking)?.id; useEffect(() => { if (speaker) setNow(speaker); }, [speaker]);
  const p = all.find((x) => x.id === now) ?? all[0]!, name = chat ? store.nameOf(chat) : '';
  const [side, setSide] = useState(() => localStorage.getItem('baobab-call-side') ?? 'right');
  return <section className="call-corner" data-side={side} aria-label={t('Call: {name}', { name })}>
    <button type="button" className="corner-picture" onClick={() => line.setBig(true)} aria-label={t('Make the call large')}>{sharing && l ? <Picture stream={l.screen} fit label={t('Screen of {name}', { name: sharing.name })} /> : p.picture ? <Picture stream={p.picture} mirror={p.own} label={p.name} /> : <Avatar name={p.name} decorative />}<span className="corner-size" aria-hidden="true"><Maximize2 /></span></button>
    <div className="corner-foot"><button type="button" className="corner-name" title={t('Move to the other side')} onClick={() => { const next = side === 'right' ? 'left' : 'right'; setSide(next); localStorage.setItem('baobab-call-side', next); }}><b>{line.taper && <Disc className="tape" aria-label={t('This call is recorded')} />}{name}</b><Clock from={line.others.length ? line.call?.at : undefined} /><span className="sr">{t('Move to the other side')}</span></button><Press on={line.mic} label={t('Microphone')} icon={line.mic ? <Mic /> : <MicOff />} onClick={() => void line.setMic(!line.mic)} /><Press look="end" label={t('Leave the call')} icon={<PhoneOff />} onClick={line.leave} /></div></section>;
}
