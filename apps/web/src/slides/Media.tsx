/** Sound and video on slides: taken from the device or recorded, played while editing and presenting, without a connection too. */
import './look.css';
import { Captions, CaptionsOff, Mic, Pause, Play, Square } from 'lucide-react';
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { mediaType } from '@baobab/docs';
import { cleanCaptions, type Media, type PictureItem } from '@baobab/slides';
import { pickFile } from '../actions.ts';
import { assetUrl } from '../assets.ts';
import { t } from '../i18n.ts';
import { Button, Dialog, toast } from '../ui/kit.tsx';

export const MEDIA_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.m4v,.mov,.webm,audio/mpeg,audio/mp4,audio/wav,audio/ogg,.mp3,.m4a,.wav,.ogg';
const LIMIT = 50 * 1024 * 1024;

// ---- Taking one in ----------------------------------------------------------------------------------------------------

/** Waits for the first of some events, but not for ever. */
const until = (el: HTMLMediaElement, good: string, ms = 12_000) => new Promise<void>((done, fail) => {
  const timer = setTimeout(() => end(new Error(t('This took too long to open. Try again.'))), ms), ok = () => end(), bad = () => end(new Error(t('This browser cannot play this file. Save the video as MP4 (H.264) or the sound as MP3, and try again.')));
  const end = (e?: Error) => { clearTimeout(timer); el.removeEventListener(good, ok); el.removeEventListener('error', bad); if (e) fail(e); else done(); };
  el.addEventListener(good, ok); el.addEventListener('error', bad);
});
const drawn = (c: HTMLCanvasElement, type: string) => new Promise<Blob>((done, fail) => c.toBlob((b) => (b ? done(b) : fail(new Error(t('This picture could not be made.')))), type, 0.85));
/** What a video shows right now, as a picture. */
export async function frameOf(v: HTMLVideoElement): Promise<Blob> {
  const f = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * f); c.height = Math.round(v.videoHeight * f);
  c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height); return drawn(c, 'image/jpeg');
}
/** The picture of a sound: a loudspeaker on a round button. */
function speaker(): Promise<Blob> {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  g.fillStyle = '#12284c'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(66, 104); g.lineTo(92, 104); g.lineTo(128, 70); g.lineTo(128, 186); g.lineTo(92, 152); g.lineTo(66, 152); g.closePath(); g.fill();
  g.strokeStyle = '#f0b429'; g.lineWidth = 12; g.lineCap = 'round'; for (const r of [28, 54]) { g.beginPath(); g.arc(136, 128, r, -0.85, 0.85); g.stroke(); } return drawn(c, 'image/png');
}
/** Reads a sound or a video from the device: what it is, how long, how large, and a picture of it. */
export async function readMedia(blob: Blob): Promise<{ bytes: Uint8Array; sound: boolean; len?: number; w: number; h: number; poster: Blob }> {
  if (blob.size > LIMIT) throw new Error(t('This file is larger than 50 MB. Make the video shorter or smaller, or put it in Drive and add a link to it.'));
  const bytes = new Uint8Array(await blob.arrayBuffer()), type = mediaType(bytes);
  if (!type) throw new Error(t('This is not a sound or a video that can be used here. Use MP4 or WebM for videos, and MP3, M4A, WAV or Ogg for sounds.'));
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type })), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    const known = until(v, 'loadeddata'); v.src = url; await known;
    // A recording often does not say how long it is until its end was looked for.
    if (!Number.isFinite(v.duration)) { const end = until(v, 'seeked'); v.currentTime = 1e9; await end.catch(() => {}); }
    const len = Number.isFinite(v.duration) ? v.duration : undefined, sound = !v.videoWidth; if (sound) return { bytes, sound, ...(len ? { len } : {}), w: 96, h: 96, poster: await speaker() };
    // The very first moment is often black.
    const there = until(v, 'seeked'); v.currentTime = Math.min(1, (len ?? 0) / 4) + 0.001; await there; return { bytes, sound, ...(len ? { len } : {}), w: v.videoWidth, h: v.videoHeight, poster: await frameOf(v) };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

// ---- Playing ----------------------------------------------------------------------------------------------------------

export const endOf = (el: HTMLMediaElement, m: Media) => (Number.isFinite(el.duration) ? el.duration : m.len ?? Infinity) - (m.cut ?? 0);
/** Keeps to the part that is wanted, and starts again when it should. */
function keepTo(el: HTMLMediaElement, m: Media): () => void {
  const from = m.from ?? 0, head = () => { if (el.currentTime < from) el.currentTime = from; }, over = () => { if (m.loop) { el.currentTime = from; void el.play().catch(() => {}); } else el.pause(); }, look = () => { if (m.cut && el.currentTime >= endOf(el, m)) over(); };
  if (el.readyState >= 1) head(); el.addEventListener('loadedmetadata', head); el.addEventListener('timeupdate', look); el.addEventListener('ended', over);
  return () => { el.removeEventListener('loadedmetadata', head); el.removeEventListener('timeupdate', look); el.removeEventListener('ended', over); };
}
export function startOrStop(el: HTMLMediaElement, m: Media) { if (!el.paused) { el.pause(); return; } if (el.ended || el.currentTime >= endOf(el, m) - 0.05) el.currentTime = m.from ?? 0; void el.play().catch(() => toast(t('This could not be played.'), { error: true })); }

/** What a show knows about the sounds and videos that are there. Sounds that go on over the next slides stay in it. */
export interface Playing { id: string; name: string; el: HTMLMediaElement; media: Media; stop: () => void }
export class Stage {
  list = new Map<string, Playing>(); private hear = new Set<() => void>(); version = 0;
  subscribe = (f: () => void) => { this.hear.add(f); return () => { this.hear.delete(f); }; };
  tell = () => { this.version++; for (const f of this.hear) f(); };
  add(p: Omit<Playing, 'stop'>, stop: () => void) { for (const e of ['play', 'pause']) p.el.addEventListener(e, this.tell); this.list.set(p.id, { ...p, stop }); this.tell(); }
  drop(id: string) { const p = this.list.get(id); if (!p) return; p.el.pause(); p.stop(); for (const e of ['play', 'pause']) p.el.removeEventListener(e, this.tell); this.list.delete(id); this.tell(); }
  end() { for (const id of [...this.list.keys()]) this.drop(id); }
}
export const OnStage = createContext<Stage | null>(null);
const useTrack = (words: string | undefined) => { const [url, set] = useState<string>(); useEffect(() => { if (!words) { set(undefined); return; } const u = URL.createObjectURL(new Blob([words], { type: 'text/vtt' })); set(u); return () => URL.revokeObjectURL(u); }, [words]); return url; };
const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;

/** `try` while editing: a small button plays it in its place. `show` while presenting: a click anywhere on it does. Without either it only looks like something that can be played. */
export function MediaView({ i, file, name, mode, waiting, delay, style, children }: { /** Seconds until it is there, when it comes in behind other things. */ delay?: number; i: PictureItem; file: string; name: string; mode?: 'try' | 'show'; waiting?: boolean; style: CSSProperties; children: ReactNode }) {
  const m = i.media!, stage = useContext(OnStage), [wanted, setWanted] = useState(mode === 'show'), [url, setUrl] = useState<string | null>(null), [el, setEl] = useState<HTMLMediaElement | null>(null), [run, setRun] = useState(false), [begun, setBegun] = useState(false), [at, setAt] = useState(0), first = useRef(false), track = useTrack(mode ? i.captions : undefined), said = JSON.stringify(m), live = mode === 'show';
  useEffect(() => { setUrl(null); setEl(null); setBegun(false); if (!wanted || !mode) return; let on = true; void assetUrl(file, m.asset).then((u) => { if (!on) return; if (u) setUrl(u); else { setWanted(false); if (!live) toast(t('This is not on this device yet. Connect to the internet once to fetch it.'), { error: true }); } }); return () => { on = false; }; }, [wanted, file, m.asset, mode, live]);
  // A sound has nothing to show, so it lives outside the page. One that goes on over the next slides may be playing already.
  useEffect(() => { if (!url || !m.sound) return; setEl(stage?.list.get(i.id)?.el ?? new Audio(url)); }, [url, m.sound, stage, i.id]);
  useEffect(() => {
    if (!el) return; const now = JSON.parse(said) as Media, known = stage?.list.get(i.id); el.muted = !!now.mute; if (!known) { const free = keepTo(el, now); stage?.add({ id: i.id, name, el, media: now }, free); if (!stage) return () => { el.pause(); free(); }; } else { setBegun(true); setRun(!el.paused); }
    return () => { if (!(now.on && !el.paused)) stage?.drop(i.id); };
  }, [el, said, stage, i.id, name]);
  useEffect(() => { if (!el) return; const f = () => { setRun(!el.paused); if (!el.paused) setBegun(true); setAt(el.currentTime); }, all = ['play', 'pause', 'timeupdate', 'seeked']; for (const e of all) el.addEventListener(e, f); return () => { for (const e of all) el.removeEventListener(e, f); }; }, [el]);
  // While editing it starts because the button was pressed; in a show when it says so and has come in.
  useEffect(() => { if (!el || first.current || (live && (!m.auto || waiting))) return; const go = () => { first.current = true; if (el.paused) void el.play().catch(() => { /* Browsers may want a click first. The button is there. */ }); }; if (!live || !delay) { go(); return; } const timer = setTimeout(go, delay * 1000); return () => clearTimeout(timer); }, [el, live, m.auto, waiting, delay]);
  if (!mode) return <>{children}{!m.sound && <span className="plays" aria-hidden="true"><Play /></span>}</>;
  const toggle = () => { if (el) startOrStop(el, m); else setWanted(true); }, from = m.from ?? 0, end = el ? endOf(el, m) : m.len ?? 0;
  if (live && m.said && m.sound) return null; return <div className="film" data-run={run} data-begun={begun} data-sound={m.sound} onClick={live ? toggle : undefined}>
    {children}
    {url && !m.sound && <div className="cut moving"><video ref={setEl} src={url} style={style} playsInline preload="auto" aria-label={name}>{track && <track kind="captions" src={track} default label={t('Captions')} />}</video></div>}
    {live ? <button type="button" className="play" aria-label={`${run ? t('Pause') : t('Play')}: ${name}`} onClick={(e) => { e.stopPropagation(); toggle(); }}>{run ? <Pause /> : <Play />}</button>
      // Things on the canvas are options of a list, and those may hold no buttons. The panel has a player for the keyboard.
      : <span className="play" title={run ? t('Pause') : t('Play')} aria-hidden="true" onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onClick={toggle}>{run ? <Pause /> : <Play />}</span>}
    {live && begun && !m.sound && Number.isFinite(end) && end > from && <input className="seek" type="range" min={from} max={end} step={0.1} value={Math.min(end, Math.max(from, at))} aria-label={t('Place in the video')} aria-valuetext={t('{n} of {m}', { n: clock(at), m: clock(end) })} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key.startsWith('Arrow')) e.stopPropagation(); }} onChange={(e) => { if (el) el.currentTime = Number(e.target.value); }} />}
  </div>;
}

// ---- The panel --------------------------------------------------------------------------------------------------------

export function MediaPanel({ i, file, editable, name, set, onPoster }: { i: PictureItem; file: string; editable: boolean; name: string; set: (part: object) => void; onPoster: (b: Blob) => void }) {
  const m = i.media!, [url, setUrl] = useState<string | null>(null), ref = useRef<HTMLVideoElement & HTMLAudioElement>(null), track = useTrack(i.captions), put = (part: Partial<Media>) => set({ media: { ...m, ...part } });
  useEffect(() => { let on = true; setUrl(null); void assetUrl(file, m.asset).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [file, m.asset]);
  const here = () => Math.round((ref.current?.currentTime ?? 0) * 10) / 10, len = m.len ?? (Number.isFinite(ref.current?.duration) ? ref.current?.duration : undefined), check = (key: 'loop' | 'mute' | 'on', label: string) => <label className="check"><input type="checkbox" checked={!!m[key]} onChange={(e) => put({ [key]: e.target.checked ? 1 : undefined })} />{label}</label>;
  const words = async () => { const f = await pickFile('.vtt,.srt'); if (!f) return; const c = cleanCaptions(await f.text()); if (c) set({ captions: c }); else toast(t('No captions were found in this file. Use a .vtt or .srt file.'), { error: true }); };
  return <section className="media-panel"><h3>{m.sound ? t('Sound') : t('Video')}</h3>
    {url ? m.sound ? <audio ref={ref} src={url} controls aria-label={name} /> : <video ref={ref} src={url} controls playsInline aria-label={name}>{track && <track kind="captions" src={track} default label={t('Captions')} />}</video> : <p className="hint">{t('This is not on this device yet.')}</p>}
    <fieldset disabled={!editable}>
      <label className="field">{t('Starts')}<select value={m.auto ? 'auto' : ''} onChange={(e) => put({ auto: e.target.value ? 1 : undefined, ...(e.target.value ? {} : { on: undefined }) })}><option value="">{t('When it is clicked')}</option><option value="auto">{t('By itself, with the slide')}</option></select></label>
      {check('loop', t('Again and again'))}{!m.sound && check('mute', t('Without its sound'))}{m.sound && m.auto && check('on', t('Goes on over the next slides'))}
      {len !== undefined && <p>{t('Plays from {n} to {m}', { n: clock(m.from ?? 0), m: clock(len - (m.cut ?? 0)) })}</p>}
      <div className="row wrap"><Button disabled={!url} onClick={() => { const n = here(); if (len !== undefined && n >= len - (m.cut ?? 0)) toast(t('The beginning must be before the end.'), { error: true }); else put({ from: n || undefined }); }}>{t('Begin here')}</Button><Button disabled={!url || len === undefined} onClick={() => { const n = here(); if (n <= (m.from ?? 0)) toast(t('The end must be after the beginning.'), { error: true }); else put({ cut: Math.round((len! - n) * 10) / 10 || undefined }); }}>{t('End here')}</Button>{(m.from || m.cut) && <Button onClick={() => put({ from: undefined, cut: undefined })}>{t('Play all of it')}</Button>}</div>
      <p className="hint">{t('Move the player to a moment first, then choose what it is for.')}</p>
      {!m.sound && <><Button disabled={!url} onClick={() => { const v = ref.current; if (v?.videoWidth) void frameOf(v).then(onPoster); }}>{t('Use this moment as the picture')}</Button>
        <Button icon={i.captions ? <CaptionsOff /> : <Captions />} onClick={() => { if (i.captions) set({ captions: undefined }); else void words(); }}>{i.captions ? t('Remove the captions') : t('Add captions')}</Button>{!i.captions && <p className="hint">{t('Captions let people follow who cannot hear it. Use a .vtt or .srt file.')}</p>}</>}
    </fieldset></section>;
}

// ---- Recording --------------------------------------------------------------------------------------------------------

/** Records a voice with the microphone. Nothing leaves the device before it is put on the slide. */
export function Recorder({ onDone, onClose }: { onDone: (b: Blob) => void; onClose: () => void }) {
  const [state, setState] = useState<'ready' | 'asking' | 'on'>('ready'), [made, setMade] = useState<{ blob: Blob; url: string } | null>(null), [time, setTime] = useState(0), [problem, setProblem] = useState(''), rec = useRef<MediaRecorder | null>(null), gone = useRef(false);
  const quiet = () => { for (const x of rec.current?.stream.getTracks() ?? []) x.stop(); };
  useEffect(() => { gone.current = false; return () => { gone.current = true; quiet(); }; }, []); useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);
  useEffect(() => { if (state !== 'on') return; const s = Date.now(), i = setInterval(() => setTime((Date.now() - s) / 1000), 250); return () => clearInterval(i); }, [state]);
  const start = async () => {
    setProblem(''); setMade(null); setTime(0); setState('asking');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); if (gone.current) { stream.getTracks().forEach((x) => x.stop()); return; }
      // PowerPoint plays MP4 best, so that is made where the browser can.
      const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus'].find((x) => MediaRecorder.isTypeSupported(x)), r = rec.current = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64_000 }), parts: Blob[] = [];
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; r.onstop = () => { quiet(); if (gone.current) return; const blob = new Blob(parts, { type: r.mimeType }); setState('ready'); if (blob.size) setMade({ blob, url: URL.createObjectURL(blob) }); }; r.start(); setState('on');
    } catch (e) { setState('ready'); setProblem(e instanceof DOMException && e.name === 'NotFoundError' ? t('No microphone was found.') : t('The browser does not allow the microphone. Allow it for this site and try again.')); }
  };
  return <Dialog title={t('Record your voice')} onClose={onClose}>
    <p>{t('Say what belongs to this slide. It is put on the slide as a sound.')}</p><p className="record-time" role="timer" data-on={state === 'on'}>{clock(time)}</p>{problem && <p className="notice error" role="alert">{t(problem)}</p>}
    {made && <audio src={made.url} controls aria-label={t('Your recording')} />}
    <footer className="actions">{state === 'on' ? <Button look="primary" icon={<Square />} onClick={() => rec.current?.stop()}>{t('Stop')}</Button> : <Button look={made ? 'plain' : 'primary'} icon={<Mic />} disabled={state === 'asking'} onClick={() => void start()}>{made ? t('Record again') : t('Record')}</Button>}{made && <Button look="primary" onClick={() => onDone(made.blob)}>{t('Put it on the slide')}</Button>}</footer>
  </Dialog>;
}
