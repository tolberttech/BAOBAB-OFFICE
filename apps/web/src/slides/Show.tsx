/** Presenting: the show for the room, and a window with notes, the next slide and a clock for the speaker. Both work without a connection. */
import './look.css';
import { ChevronLeft, ChevronRight, CirclePause, CirclePlay, Eraser, Maximize, Minus, MonitorUp, Moon, Pause, Pencil, Play, Plus, Pointer, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { assetsOf, Deck, slidesOfShow, slideName, staysOf, momentsAt, playOf, type Presentation, type Slide } from '@baobab/slides';
import { OpenFile } from '../Frame.tsx';
import { locale, t } from '../i18n.ts';
import { messageOf } from '../api.ts';
import type { DocSession } from '../session.ts';
import { Button, IconButton, toast } from '../ui/kit.tsx';
import { assetUrl } from '../assets.ts';
import { timeIn, type Film } from './film.ts';
import { OnStage, Stage, startOrStop } from './Media.tsx';
import { saidOf, type Take } from './take.ts';
import { TakeBar } from './Taking.tsx';
import { SlideView, type StateOf } from './View.tsx';

interface At { /** Which own show this is. */ own?: string; slide: string; step: number; black: boolean; since: number; over: boolean; /** How often a show that runs by itself has begun again. */ round?: number }
type Word = { at: At } | { ask: true } | { go: 'next' | 'back' | 'black' | 'end' } | { to: string } | { ended: true };
const channel = (file: string) => new BroadcastChannel(`baobab-show-${file}`);
let opened = 0;
export const openSpeaker = (file: string) => { opened = Date.now(); if (!window.open(`/p/${file}/speaker`, `speaker-${file}`, 'popup,width=1100,height=760')) toast(t('The browser did not allow a second window. Allow pop-ups for this site and try again.'), { error: true }); };

/** What there is to see after `step` clicks. */
export function stateAt(slide: Slide, step: number): StateOf { const all = momentsAt(slide, step); return (id, n) => all.get(n === undefined ? id : `${id}:${n}`); }
function useSize(): [number, number] { const [s, set] = useState<[number, number]>([innerWidth, innerHeight]); useEffect(() => { const f = () => set([innerWidth, innerHeight]); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []); return s; }

export function Show({ deck, file, from, own: which, onClose, guest, take, film: reel }: { /** One film is made of this show. */ film?: Film | null; /** This show is being recorded. */ take?: Take | null; /** Someone with a link, who has no speaker window. */ guest?: boolean; deck: Deck; file: string; from: string | null; /** One of the own shows, instead of the whole. */ own?: string; onClose: (last: string) => void }) {
  useSyncExternalStore(deck.subscribe, () => deck.version);
  const show = deck.read(), slides = useMemo(() => { const l = slidesOfShow(show, which) ?? show.slides.filter((s) => !s.hidden || s.id === from); const all = l.length ? l : show.slides; /* What was said the last time would be heard in the new recording. */ return take?.stream ? all.map((s) => { const old = saidOf(s); return old.length ? { ...s, items: s.items.filter((i) => !old.some((o) => o.id === i.id)) } : s; }) : all; }, [show, from, take, which]), [at, setAt] = useState<At>(() => ({ ...(which ? { own: which } : {}), slide: from ?? slides[0]?.id ?? '', step: 0, black: false, since: Date.now(), over: false })), [w, h] = useSize();
  const [stage] = useState(() => new Stage()), root = useRef<HTMLDivElement>(null), now = useRef(at), typed = useRef(''), [before, setBefore] = useState<Slide | null>(null), [tool, setTool] = useState<'pen' | 'laser' | null>(null), [held, setHeld] = useState(false), [ink, setInk] = useState<Record<string, string[]>>({}), [dot, setDot] = useState<[number, number] | null>(null), [quiet, setQuiet] = useState(false), [isFull, setFull] = useState(true), air = useRef<BroadcastChannel | null>(null), leave = useRef(onClose); leave.current = onClose;
  const index = Math.max(0, slides.findIndex((s) => s.id === at.slide)), slide = slides[index], scale = Math.min(w / show.size.w, h / show.size.h), list = useRef(slides); list.current = slides; now.current = at;

  const place = useRef<HTMLDivElement>(null), [rolling, setRolling] = useState(!reel);
  const move = useCallback((next: Partial<At>) => { const was = now.current; now.current = { ...was, ...next }; if (next.slide && next.slide !== was.slide) { const s = list.current.find((x) => x.id === next.slide); setBefore(s?.transition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? list.current.find((x) => x.id === was.slide) ?? null : null); } setAt(now.current); }, []);
  const end = useCallback(() => { leave.current(now.current.slide); }, []);
  const next = useCallback(() => {
    const { slide: id, step, black, over } = now.current, l = list.current, i = l.findIndex((s) => s.id === id); if (over) return end(); if (black) return move({ black: false });
    if (l[i] && step < playOf(l[i]).clicks.length) move({ step: step + 1 }); else if (l[i + 1]) move({ slide: l[i + 1]!.id, step: 0 }); else if (deck.read().meta.loop && !reel) move({ slide: l[0]!.id, step: 0, round: (now.current.round ?? 0) + 1 }); else move({ over: true });
  }, [move, end, deck, reel]);
  const back = useCallback(() => { const { slide: id, step, over } = now.current, l = list.current, i = l.findIndex((s) => s.id === id); if (over) move({ over: false }); else if (step > 0) move({ step: step - 1 }); else if (l[i - 1]) move({ slide: l[i - 1]!.id, step: playOf(l[i - 1]!).clicks.length }); }, [move]);

  useEffect(() => {
    root.current?.focus(); const el = root.current!; let gone = false; void el.requestFullscreen?.().catch(() => {});
    // Escape leaves the full screen first, and with it the show. Browsers also leave it when a second window opens: then the show goes on.
    const full = () => { if (!document.fullscreenElement && !gone && Date.now() - opened > 3000) end(); setFull(!!document.fullscreenElement); }; document.addEventListener('fullscreenchange', full);
    let lock: WakeLockSentinel | null = null; const awake = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); }; awake(); document.addEventListener('visibilitychange', awake);
    const c = air.current = channel(file); c.onmessage = ({ data }: MessageEvent<Word>) => { if ('ask' in data) c.postMessage({ at: now.current }); else if ('to' in data) move({ slide: data.to, step: 0, black: false, over: false }); else if ('go' in data) ({ next, back, black: () => move({ black: !now.current.black }), end })[data.go]?.(); };
    return () => { gone = true; c.postMessage({ ended: true }); c.close(); document.removeEventListener('fullscreenchange', full); document.removeEventListener('visibilitychange', awake); void lock?.release(); if (document.fullscreenElement) void document.exitFullscreen().catch(() => {}); };
  }, [file, move, next, back, end]);
  useEffect(() => { air.current?.postMessage({ at }); }, [at]);
  // A slide with a time of its own goes on by itself. Its clicks share the time, and what moves may come to its end first.
  const own = take || !rolling ? undefined : reel && slide ? timeIn(slide, reel.each) : slide?.wait, left = useRef({ key: '', ms: 0 });
  useEffect(() => {
    if (!own || !slide || at.black || at.over) return; const { step } = at, key = `${slide.id} ${step} ${at.round ?? 0}`;
    if (left.current.key !== key) left.current = { key, ms: 1000 * (staysOf(slide, own)[step] ?? 0) }; if (held) return;
    const since = performance.now(), timer = setTimeout(next, left.current.ms); return () => { clearTimeout(timer); left.current.ms = Math.max(0, left.current.ms - (performance.now() - since)); };
  }, [own, slide, held, at, next]);
  // A recorded talk stops and goes on together with its slide.
  useEffect(() => { if (!held) return; const said = [...stage.list.values()].filter((p) => p.media.said && !p.el.paused); for (const p of said) p.el.pause(); return () => { for (const p of said) if (stage.list.has(p.id)) void p.el.play().catch(() => {}); }; }, [held, stage]);
  useEffect(() => { take?.move(at.over ? null : at.slide, at.step); if (take && at.over) end(); }, [take, at, end]);
  // A film: it begins with the empty first slide, waits while the tab is hidden, and ends by itself a moment after the last slide, because pictures come late.
  useEffect(() => { if (!reel) return; let on = true; void document.fonts.ready.then(() => reel.begin(place.current!, stage, end)).then(() => { if (on) setRolling(true); }, (e: unknown) => { toast(messageOf(e), { error: true }); if (on) end(); }); const see = () => { const away = document.visibilityState === 'hidden'; reel.pause(away); setHeld(away); }; document.addEventListener('visibilitychange', see); return () => { on = false; document.removeEventListener('visibilitychange', see); }; }, [reel, stage, end]);
  useEffect(() => { if (!reel || !at.over) return; reel.whole = true; const timer = setTimeout(end, 300); return () => clearTimeout(timer); }, [reel, at.over, end]);
  useSyncExternalStore(stage.subscribe, () => stage.version); useEffect(() => () => stage.end(), [stage]); useEffect(() => { if (at.over) stage.end(); }, [at.over, stage]);
  // What the next slide shows is fetched before it is needed.
  useEffect(() => { for (const a of assetsOf(slides[index + 1]?.items ?? [])) void assetUrl(file, a); }, [slides, index, file]);
  const films = [...stage.list.values()], film = films.find((p) => !p.el.paused) ?? films.find((p) => slide?.items.some((i) => i.id === p.id)) ?? films.find((p) => !p.el.ended);
  // The mouse and the buttons disappear when nothing moves.
  useEffect(() => { let timer = 0; const wake = () => { setQuiet(false); clearTimeout(timer); timer = window.setTimeout(() => setQuiet(true), 2500); }; wake(); addEventListener('pointermove', wake); return () => { clearTimeout(timer); removeEventListener('pointermove', wake); }; }, []);
  useEffect(() => { if (!slide && slides[0]) move({ slide: slides[0].id, step: 0 }); }, [slide, slides, move]);

  const key = (e: React.KeyboardEvent) => {
    if (reel) { e.preventDefault(); e.stopPropagation(); if (e.key === 'Escape') end(); return; }
    const k = e.key; if (e.altKey && k.toLowerCase() === 'p' && film) { e.preventDefault(); startOrStop(film.el, film.media); return; } if ((e.ctrlKey || e.metaKey) && ['p', 'l'].includes(k.toLowerCase())) { e.preventDefault(); const x = k.toLowerCase() === 'p' ? 'pen' as const : 'laser' as const; setTool((o) => (o === x ? null : x)); return; } if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (/^\d$/.test(k)) { typed.current += k; return; } const n = Number(typed.current); typed.current = ''; e.preventDefault(); e.stopPropagation();
    if (k === 'Enter' && n) { const s = list.current[Math.min(n, list.current.length) - 1]; if (s) move({ slide: s.id, step: 0, over: false, black: false }); }
    else if (['ArrowRight', 'ArrowDown', ' ', 'Enter', 'PageDown', 'n', 'N'].includes(k)) { if ((e.target as HTMLElement).tagName === 'BUTTON' && (k === ' ' || k === 'Enter')) (e.target as HTMLElement).click(); else next(); } else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k)) back();
    else if (take && (k === 's' || k === 'S')) take.pause(); else if (k === 'Home') move({ slide: list.current[0]!.id, step: 0, over: false }); else if (k === 'End') move({ slide: list.current.at(-1)!.id, step: 0, over: false }); else if (k === 'b' || k === 'B' || k === '.') move({ black: !now.current.black }); else if (own && (k === 's' || k === 'S')) setHeld((h) => !h); else if (k === 'e' || k === 'E') setInk((o) => ({ ...o, [now.current.slide]: [] })); else if (k === 'Escape') { if (tool) setTool(null); else end(); }
    else if (k === 'Tab') root.current?.querySelector<HTMLElement>('.show-tools button')?.focus();
  };
  const press = (e: React.PointerEvent) => {
    if (reel || e.button !== 0 || (e.target as Element).closest('button, a, .film')) return; const box = root.current!.querySelector('.slide-frame')?.getBoundingClientRect(), p = (m: { clientX: number; clientY: number }) => `${Math.round((m.clientX - box!.left) / scale)} ${Math.round((m.clientY - box!.top) / scale)}`;
    if (tool === 'pen' && box) { let d = `M${p(e)}`; const id = at.slide, put = () => setInk((o) => ({ ...o, [id]: [...(o[id] ?? []).slice(0, -1), d] })); setInk((o) => ({ ...o, [id]: [...(o[id] ?? []), d] })); const go = (m: PointerEvent) => { d += `L${p(m)}`; put(); }, stop = () => { removeEventListener('pointermove', go); removeEventListener('pointerup', stop); }; addEventListener('pointermove', go); addEventListener('pointerup', stop); return; }
    if (tool === 'laser') return; const x = e.clientX; const stop = (m: PointerEvent) => { removeEventListener('pointerup', stop); const d = m.clientX - x; if (d > 60) back(); else if (d < -60) next(); else if (e.pointerType === 'touch' && x < innerWidth * 0.25) back(); else next(); }; addEventListener('pointerup', stop);
  };
  if (!slide) return null; const state = stateAt(slide, at.step);
  return (
    <OnStage value={stage}><div ref={root} className={`show${reel ? ' filming' : ''}${quiet ? ' quiet' : ''}${tool ? ` with-${tool}` : ''}`} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('Presentation')} onKeyDown={key} onPointerDown={press} onPointerMove={(e) => { if (tool === 'laser') setDot([e.clientX, e.clientY]); }} onContextMenu={(e) => { e.preventDefault(); if (!reel) back(); }}>
      {reel && <div ref={place} className="film-place" style={{ width: show.size.w * scale, height: show.size.h * scale }} />}
      {at.over && !reel ? <p className="show-end">{t('The end. Click to close.')}</p> : !at.black && <>
        {before && before.id !== slide.id && <div className={`show-slide leaving out-${slide.transition}`}><SlideView slide={before} show={show} file={file} scale={scale} /></div>}
        <div key={`${slide.id} ${at.round ?? 0}`} className={`show-slide${before ? ` in-${slide.transition}` : ''}`} onAnimationEnd={(e) => { if (e.target === e.currentTarget) setBefore(null); }}>
          <SlideView slide={rolling ? slide : { ...slide, items: [] }} show={show} file={file} scale={scale} state={state} live play="show">{ink[slide.id]?.length ? <svg className="ink" width={show.size.w} height={show.size.h} aria-hidden="true">{ink[slide.id]!.map((d, n) => <path key={n} d={d} />)}</svg> : null}</SlideView>
        </div></>}
      {tool === 'laser' && dot && <span className="laser" style={{ left: dot[0], top: dot[1] }} />}
      {take && <TakeBar take={take} notes={slide.notes} onEnd={end} />}
      <p className="sr" role="status">{at.over ? t('The end') : t('Slide {n} of {m}: {name}', { n: index + 1, m: slides.length, name: slideName(slide) })}</p>
      <div className="show-tools" role="toolbar" aria-label={t('Presenting')} onPointerDown={(e) => e.stopPropagation()}>
        <IconButton label={t('Back')} onClick={back}><ChevronLeft /></IconButton><span>{index + 1} / {slides.length}</span><IconButton label={t('Next')} onClick={next}><ChevronRight /></IconButton>
        <IconButton label={t('Pen')} active={tool === 'pen'} onClick={() => setTool(tool === 'pen' ? null : 'pen')}><Pencil /></IconButton><IconButton label={t('Pointer')} active={tool === 'laser'} onClick={() => setTool(tool === 'laser' ? null : 'laser')}><Pointer /></IconButton>{!!ink[slide.id]?.length && <IconButton label={t('Wipe the drawing away')} onClick={() => setInk({ ...ink, [slide.id]: [] })}><Eraser /></IconButton>}
        {film && <IconButton label={film.el.paused ? t('Play {name}', { name: film.name }) : t('Pause {name}', { name: film.name })} onClick={() => startOrStop(film.el, film.media)}>{film.el.paused ? <CirclePlay /> : <CirclePause />}</IconButton>}
        {!!own && <IconButton label={held ? t('Go on by itself') : t('Stay on this slide')} active={held} onClick={() => setHeld(!held)}>{held ? <Play /> : <Pause />}</IconButton>}
        <IconButton label={t('Black screen')} active={at.black} onClick={() => move({ black: !at.black })}><Moon /></IconButton>{!guest && <IconButton label={t('Speaker window')} onClick={() => openSpeaker(file)}><MonitorUp /></IconButton>}{!isFull && <IconButton label={t('Full screen')} onClick={() => void root.current?.requestFullscreen?.().catch(() => {})}><Maximize /></IconButton>}<IconButton label={t('Close')} onClick={end}><X /></IconButton>
      </div>
    </div></OnStage>
  );
}

export function Speaker({ file }: { file: string }) { return <OpenFile file={file} rescue={async () => `/p/${file}`}>{(session) => <SpeakerDesk session={session} file={file} />}</OpenFile>; }
function SpeakerDesk({ session, file }: { session: DocSession; file: string }) {
  const [show, setShow] = useState<Presentation | null>(null), [at, setAt] = useState<At | null>(null), [on, setOn] = useState(false), air = useRef<BroadcastChannel | null>(null), [big, setBig] = useState(22), [w, h] = useSize(), [time, setTime] = useState(Date.now()), [start, setStart] = useState<number | null>(null), [paused, setPaused] = useState<number | null>(null);
  useEffect(() => { const d = new Deck(session.doc), f = () => setShow(d.read()); f(); const off = d.subscribe(f); return () => { off(); d.destroy(); }; }, [session]);
  useEffect(() => { document.title = t('Speaker · Baobab Slides'); const c = air.current = channel(file); c.onmessage = ({ data }: MessageEvent<Word>) => { if ('at' in data) { setAt(data.at); setOn(true); setStart((s) => s ?? data.at.since); } else if ('ended' in data) setOn(false); }; c.postMessage({ ask: true }); return () => c.close(); }, [file]);
  useEffect(() => { const i = setInterval(() => setTime(Date.now()), 500); return () => clearInterval(i); }, []);
  const say = (w: Word) => air.current?.postMessage(w);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return; const go = ['ArrowRight', 'ArrowDown', ' ', 'Enter', 'PageDown'].includes(e.key) ? 'next' : ['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key) ? 'back' : e.key === 'b' ? 'black' : null; if (go) { e.preventDefault(); say({ go }); } }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, []);
  if (!show) return null; const slides = slidesOfShow(show, at?.own) ?? show.slides.filter((s) => !s.hidden || s.id === at?.slide), i = Math.max(0, slides.findIndex((s) => s.id === at?.slide)), slide = slides[i]; if (!slide) return null;
  const step = at?.step ?? 0, left = playOf(slide).clicks.length - step, next = left > 0 ? slide : slides[i + 1], wide = w > 860, main = Math.min((wide ? w * 0.6 : w) - 40, ((h * (wide ? 0.62 : 0.4)) * show.size.w) / show.size.h), side = Math.min((wide ? w * 0.36 : w * 0.45) - 40, 460), gone = Math.max(0, Math.floor(((paused ?? time) - (start ?? time)) / 1000)), two = (n: number) => String(n).padStart(2, '0');
  return (
    <main className="speaker">
      <header><b role="timer" aria-label={t('Time since the start')}>{Math.floor(gone / 3600) ? `${Math.floor(gone / 3600)}:` : ''}{two(Math.floor(gone / 60) % 60)}:{two(gone % 60)}</b><IconButton label={paused ? t('Go on') : t('Pause the clock')} onClick={() => { if (paused) { setStart((s) => (s ?? 0) + Date.now() - paused); setPaused(null); } else setPaused(Date.now()); }}>{paused ? <CirclePlay /> : <CirclePause />}</IconButton><IconButton label={t('Start the clock again')} onClick={() => { setStart(Date.now()); if (paused) setPaused(Date.now()); }}><RotateCcw /></IconButton><span className="space" /><span>{new Date(time).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</span></header>
      {!on && <p className="notice">{t('The show is not running. Start it in the other window with Present.')}</p>}
      <section className="speaker-now" aria-label={t('On the screen now')}><h1>{at?.over ? t('The end') : t('Slide {n} of {m}', { n: i + 1, m: slides.length })}{at?.black ? ` · ${t('Black screen')}` : ''}</h1><SlideView slide={slide} show={show} file={file} scale={main / show.size.w} state={stateAt(slide, step)} />
        <footer><Button icon={<ChevronLeft />} disabled={!on} onClick={() => say({ go: 'back' })}>{t('Back')}</Button><Button look="primary" icon={<ChevronRight />} disabled={!on} onClick={() => say({ go: 'next' })}>{t('Next')}</Button><Button icon={<Moon />} disabled={!on} onClick={() => say({ go: 'black' })}>{t('Black screen')}</Button><Button icon={<X />} disabled={!on} onClick={() => say({ go: 'end' })}>{t('End')}</Button></footer></section>
      <section className="speaker-side"><h2>{left > 0 ? t('Next: more on this slide') : next ? t('Next slide') : t('This is the last slide')}</h2>{next && <SlideView slide={next} show={show} file={file} scale={side / show.size.w} state={left > 0 ? stateAt(slide, step + 1) : stateAt(next, 0)} />}
        <h2>{t('Notes')}<IconButton label={t('Smaller letters')} onClick={() => setBig(Math.max(14, big - 2))}><Minus /></IconButton><IconButton label={t('Larger letters')} onClick={() => setBig(Math.min(48, big + 2))}><Plus /></IconButton></h2><div className="speaker-notes" tabIndex={0} role="region" aria-label={t('Notes')} style={{ fontSize: big }}>{slide.notes || <small>{t('No notes on this slide.')}</small>}</div></section>
    </main>
  );
}
