/** Makes one film of a show: the browser takes pictures of the show while it runs by itself, and the sounds on the slides are mixed in. All of it happens on this device. */
import { lengthOf, playOf, staysOf, type Slide } from '@baobab/slides';
import { t } from '../i18n.ts';
import type { Stage } from './Media.tsx';

const TYPES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
/** A page can put a mark on itself that is seen by whoever films it. So Baobab knows whether it films itself. */
interface Marked extends MediaStreamTrack { getCaptureHandle?(): { handle?: string } | null } interface Marker { setCaptureHandleConfig?(c: { handle: string; permittedOrigins: string[] }): void }
const marker = () => navigator.mediaDevices as MediaDevices & Marker, MARK = crypto.randomUUID();
/** Only some browsers can film one of their own pages, and say which one it is: Chrome, Edge and their relatives, on a computer. */
export const canFilm = () => !!navigator.mediaDevices?.getDisplayMedia && !!marker().setCaptureHandleConfig && typeof MediaRecorder !== 'undefined' && TYPES.some((x) => MediaRecorder.isTypeSupported(x));

/** Seconds of a slide in a film: its own time, or what the person wants for the others, but never less than its sounds, videos and movements need. */
export function timeIn(s: Slide, each: number): number {
  if (s.wait) return s.wait; const { opening, clicks } = playOf(s), heard = s.items.map((i) => { const m = i.kind === 'picture' ? i.media : undefined; return m?.auto && !m.loop && m.len ? m.len - (m.from ?? 0) - (m.cut ?? 0) + 0.5 : 0; });
  return Math.ceil(10 * Math.max(each, ...heard, clicks.length ? 2 * (clicks.length + 1) : 0, lengthOf(opening) + 1)) / 10;
}
export const lengthOfFilm = (slides: readonly Slide[], each: number) => slides.reduce((n, s) => n + staysOf(s, timeIn(s, each)).reduce((a, b) => a + b, 0), 0);
export const filmed = (slides: readonly Slide[]) => { const l = slides.filter((s) => !s.hidden); return l.length ? l : [...slides]; };

export interface Reel { blob: Blob; ending: 'mp4' | 'webm'; seconds: number; /** False when it was stopped before the end. */ whole: boolean }
export class Film {
  readonly each: number; /** The show came to its end. */ whole = false; private stream: MediaStream; private sound = new AudioContext(); private rec: MediaRecorder | null = null; private bits: Blob[] = []; private free: (() => void)[] = []; private ran = 0; private since = 0; private ended = false;
  constructor(stream: MediaStream, each: number) { this.stream = stream; this.each = each; }
  /** Asks for a picture of this tab. The error says what to do in plain words. */
  static async open(each: number): Promise<Film> {
    marker().setCaptureHandleConfig!({ handle: MARK, permittedOrigins: [location.origin] });
    try { return new Film(await navigator.mediaDevices.getDisplayMedia({ audio: false, video: { frameRate: 30, cursor: 'never' }, preferCurrentTab: true, selfBrowserSurface: 'include', surfaceSwitching: 'exclude' } as DisplayMediaStreamOptions), each); }
    catch { throw new Error(t('The browser may not take pictures of this tab. Start again, and allow it when the browser asks.')); }
  }
  /** Begins with what is seen in this place of the page now. `over` is called when the person or the browser ends the sharing. */
  async begin(place: HTMLElement, stage: Stage, over: () => void): Promise<void> {
    const track = this.stream.getVideoTracks()[0] as Marked, v = document.createElement('video'), c = document.createElement('canvas'), g = c.getContext('2d')!, box = place.getBoundingClientRect(); if (track?.getCaptureHandle?.()?.handle !== MARK) throw new Error(t('Baobab can only film its own tab. Start again and choose “This tab”.'));
    // Browsers send a picture only when something on the page changes, so the empty slide flickers, too faintly to be seen, until the first one is there.
    const flicker = place.animate([{ background: 'rgb(0 0 0 / .004)' }, { background: 'rgb(0 0 0 / .012)' }], { duration: 120, iterations: Infinity, direction: 'alternate' }); v.muted = true; v.srcObject = this.stream;
    try { await Promise.race([v.play(), new Promise((_, no) => setTimeout(() => no(new Error(t('The browser gave no picture of this tab. Leave the tab in front and start again.'))), 8000))]); } finally { setTimeout(() => flicker.cancel(), 300); }
    c.width = Math.round(Math.min(1920, Math.max(1280, box.width * devicePixelRatio)) / 2) * 2; c.height = Math.round((c.width * box.height) / box.width / 2) * 2; g.imageSmoothingQuality = 'high';
    // The slide is cut out here, wherever it is now. Chrome can do that too, but then it stops sending pictures now and then.
    let frame = 0, last = 0; const draw = (now: number) => { frame = requestAnimationFrame(draw); if (now - last < 30) return; last = now; const { x, y, width, height } = place.getBoundingClientRect(), a = v.videoWidth / innerWidth, b = v.videoHeight / innerHeight; if (a && width) g.drawImage(v, x * a, y * b, width * a, height * b, 0, 0, c.width, c.height); }; frame = requestAnimationFrame(draw);
    // The pictures come a moment late. Without this the film would begin with the page around the show.
    await new Promise((f) => setTimeout(f, 400)); if (this.ended) return;
    const mixed = this.sound.createMediaStreamDestination(), known = new Map<HTMLMediaElement, MediaElementAudioSourceNode>(), hear = () => { for (const { el } of stage.list.values()) if (!known.has(el)) { const n = this.sound.createMediaElementSource(el); n.connect(mixed); n.connect(this.sound.destination); known.set(el, n); } };
    // Silence of our own, so that the sound has no holes where nothing is heard.
    const hum = this.sound.createConstantSource(), none = this.sound.createGain(); none.gain.value = 0; hum.connect(none).connect(mixed); hum.start(); void this.sound.resume(); hear(); this.free.push(stage.subscribe(hear), () => { cancelAnimationFrame(frame); v.srcObject = null; });
    track.addEventListener('ended', over); this.free.push(() => track.removeEventListener('ended', over));
    const r = this.rec = new MediaRecorder(new MediaStream([...c.captureStream(30).getVideoTracks(), ...mixed.stream.getAudioTracks()]), { mimeType: TYPES.find((x) => MediaRecorder.isTypeSupported(x))!, videoBitsPerSecond: c.width > 1600 ? 5_000_000 : 3_000_000, audioBitsPerSecond: 128_000 }); r.ondataavailable = (e) => { if (e.data.size) this.bits.push(e.data); }; r.start(1000); this.since = performance.now();
  }
  /** While the tab is hidden nothing can be filmed, so the film waits. */
  pause(on: boolean) { const r = this.rec; if (on && r?.state === 'recording') { r.pause(); this.ran += performance.now() - this.since; } else if (!on && r?.state === 'paused') { r.resume(); this.since = performance.now(); } }
  async end(): Promise<Reel | null> {
    if (this.ended) return null; this.ended = true; const r = this.rec; if (r?.state === 'recording') this.ran += performance.now() - this.since;
    if (r && r.state !== 'inactive') await new Promise<void>((f) => { r.onstop = r.onerror = () => f(); r.stop(); });
    for (const f of this.free) f(); for (const x of this.stream.getTracks()) x.stop(); void this.sound.close().catch(() => {}); if (!r || !this.bits.length) return null;
    return { blob: new Blob(this.bits, { type: r.mimeType.split(';')[0]! }), ending: r.mimeType.includes('mp4') ? 'mp4' : 'webm', seconds: this.ran / 1000, whole: this.whole };
  }
}
