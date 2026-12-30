/** Recording a whole show: the question before, what is seen during it, and what to do with it afterwards. */
import './look.css';
import { Mic, NotebookText, Pause, Play, Square, Timer, Video } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { slideName, type Deck } from '@baobab/slides';
import { messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { Button, Dialog, IconButton, toast } from '../ui/kit.tsx';
import { isRecorded, keep, Take, type Part, type What } from './take.ts';

const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
const WAYS: [What, string, string, typeof Mic][] = [['voice', 'My voice', 'Each slide keeps what you say to it.', Mic], ['camera', 'My voice and my camera', 'You are seen in a corner of each slide.', Video], ['times', 'Only the times', 'Practise your talk. Slides then go on by themselves, as fast as you did.', Timer]];

export function TakeStart({ deck, here, onStart, onClose }: { deck: Deck; /** The slide that is open. */ here: string | null; onStart: (take: Take, from: string | null) => void; onClose: () => void }) {
  const can = !!window.MediaRecorder && !!navigator.mediaDevices, [what, setWhat] = useState<What>(can ? 'voice' : 'times'), [from, setFrom] = useState(false), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), gone = useRef(false), { slides } = deck.read(); useEffect(() => { gone.current = false; return () => { gone.current = true; }; }, []);
  const start = async () => { setBusy(true); setProblem(''); try { const take = await Take.open(what); if (gone.current) take.close(); else onStart(take, from ? here : null); } catch (e) { setProblem(messageOf(e)); setBusy(false); } };
  return <Dialog title={t('Record the show')} onClose={onClose}><p>{t('Go through your slides as you would in front of people. Afterwards the show runs by itself, for people who could not be there.')}</p>
    <fieldset className="take-ways"><legend>{t('What is recorded')}</legend>{WAYS.map(([k, name, more, Icon]) => <label key={k}><input type="radio" name="take" checked={what === k} disabled={k !== 'times' && !can} onChange={() => setWhat(k)} /><Icon aria-hidden="true" /><span><b>{t(name)}</b><small>{t(more)}</small></span></label>)}</fieldset>
    {here && here !== slides[0]?.id && <label className="check"><input type="checkbox" checked={from} onChange={(e) => setFrom(e.target.checked)} />{t('Begin at the slide that is open')}</label>}
    {isRecorded(slides) && <p className="notice">{t('There is a recording already. Slides that you go through now get the new one, the others keep theirs.')}</p>}{problem && <p className="notice error" role="alert">{problem}</p>}
    <footer className="actions"><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" icon={<Play />} disabled={busy} onClick={() => void start()}>{busy ? t('Asking for permission…') : t('Start')}</Button></footer></Dialog>;
}

/** On top of the show while it is recorded. */
export function TakeBar({ take, notes, onEnd }: { take: Take; notes: string; onEnd: () => void }) {
  useSyncExternalStore(take.subscribe, () => take.version); const [, tick] = useState(0), [read, setRead] = useState(true), film = useRef<HTMLVideoElement>(null); useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(i); }, []);
  useEffect(() => { if (film.current) film.current.srcObject = take.stream; }, [take]);
  return <><div className="take-bar" role="toolbar" aria-label={t('Recording')} onPointerDown={(e) => e.stopPropagation()}><i data-on={!take.paused} aria-hidden="true" /><b role="timer" aria-label={t('Time on this slide')}>{clock(take.here)}</b><small>{t('{n} in all', { n: clock(take.all) })}</small><span className="sr" role="status">{take.paused ? t('The recording waits.') : t('The recording is running.')}</span>
    <IconButton label={take.paused ? t('Go on recording') : t('Pause the recording')} onClick={() => take.pause()}>{take.paused ? <Play /> : <Pause />}</IconButton>{notes && <IconButton label={t('My notes')} active={read} onClick={() => setRead(!read)}><NotebookText /></IconButton>}<Button look="plain" icon={<Square />} onClick={onEnd}>{t('Stop')}</Button></div>
    {take.full >= 0.85 && <p className="take-full" role="alert">{take.full === 1 ? t('This slide can hold no more. Go to the next one.') : t('This slide is nearly full. Go to the next one soon.')}</p>}
    {take.what === 'camera' && <video ref={film} className="take-me" muted autoPlay playsInline aria-label={t('Your camera')} />}{notes && read && <div className="take-notes" tabIndex={0} role="region" aria-label={t('My notes')} onPointerDown={(e) => e.stopPropagation()}>{notes}</div>}</>;
}

export function TakeDone({ deck, file, parts, onClose, onPlay }: { deck: Deck; file: string; parts: Part[]; onClose: () => void; onPlay: () => void }) {
  const [busy, setBusy] = useState(false), sure = useRef(false), { slides } = deck.read(), all = useMemo(() => parts.map((p) => ({ ...p, n: slides.findIndex((s) => s.id === p.slide), url: p.blob && URL.createObjectURL(p.blob) })).sort((a, b) => a.n - b.n), [parts]); useEffect(() => () => { for (const p of all) if (p.url) URL.revokeObjectURL(p.url); }, [all]);
  const save = async (play: boolean) => { setBusy(true); try { await keep(deck, file, parts); onClose(); if (play) onPlay(); else toast(t('The show runs by itself now. “Take the recording away” is in the menu beside Present.')); } catch (e) { toast(messageOf(e), { error: true }); setBusy(false); } };
  const away = () => { if (busy) return; if (sure.current || confirm(t('Throw this recording away?'))) { sure.current = true; onClose(); } };
  return <Dialog title={t('Your recording')} onClose={away}><p>{t('{n} in all', { n: clock(parts.reduce((n, p) => n + p.seconds, 0)) })}</p>
    <ol className="take-list">{all.map((p) => <li key={p.slide}><b>{slides[p.n] && slideName(slides[p.n]!) ? `${p.n + 1}. ${slideName(slides[p.n]!)}` : t('Slide {n}', { n: p.n + 1 })}</b><span>{clock(p.seconds)}</span>{p.url && <audio src={p.url} controls preload="metadata" aria-label={t('What was said on slide {n}', { n: p.n + 1 })} />}</li>)}</ol>
    <footer className="actions"><Button disabled={busy} onClick={away}>{t('Throw away')}</Button><Button disabled={busy} onClick={() => void save(true)}>{t('Keep and watch')}</Button><Button look="primary" disabled={busy} onClick={() => void save(false)}>{busy ? t('Saving…') : t('Keep')}</Button></footer></Dialog>;
}
