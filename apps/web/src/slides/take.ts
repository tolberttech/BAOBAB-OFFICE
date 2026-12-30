/** Recording a whole show: a voice, and a camera if wanted, for each slide by itself, and when each click came. Nothing leaves the device before it is kept. */
import { cleanMedia, newId, type Deck, type Item, type PictureItem, type Slide } from '@baobab/slides';
import { keepAsset } from '../assets.ts';
import { t } from '../i18n.ts';
import { readMedia } from './Media.tsx';

export type What = 'voice' | 'camera' | 'times';
const ROOM = 48 * 1024 * 1024;
export interface Part { slide: string; /** How long it was on the screen, and when each click came, in seconds. */ seconds: number; beats: number[]; blob?: Blob }

const pick = (types: string[]) => types.find((x) => MediaRecorder.isTypeSupported(x));
/** What was recorded earlier and is replaced by a new recording. */
export const saidOf = (s: Slide): PictureItem[] => s.items.filter((i): i is PictureItem => i.kind === 'picture' && !!i.media?.said);
export const isRecorded = (slides: readonly Slide[]) => slides.some((s) => s.beats || saidOf(s).length);

export class Take {
  readonly what: What; readonly stream: MediaStream | null; paused = false; version = 0;
  private made = new Map<string, Promise<Part>>(); private hear = new Set<() => void>(); private rec: { r: MediaRecorder; done: Promise<Blob | undefined> } | null = null; private slide: string | null = null; private beats: number[] = [];
  /** How much of the room for one slide is used, from 0 to 1. At 1 the recording of this slide has ended. */ full = 0; private begun = 0; private stood = 0; private since = 0; private before = 0;
  constructor(what: What, stream: MediaStream | null) { this.what = what; this.stream = stream; }
  /** Asks for the microphone, and the camera if wanted. The error says what to do in plain words. */
  static async open(what: What): Promise<Take> {
    if (what === 'times') return new Take(what, null);
    try { return new Take(what, await navigator.mediaDevices.getUserMedia({ audio: true, ...(what === 'camera' ? { video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' } } : {}) })); }
    catch (e) { const none = e instanceof DOMException && e.name === 'NotFoundError'; throw new Error(what === 'camera' ? none ? t('No camera or no microphone was found.') : t('The browser does not allow the camera and the microphone. Allow them for this site and try again.') : none ? t('No microphone was found.') : t('The browser does not allow the microphone. Allow it for this site and try again.')); }
  }
  subscribe = (f: () => void) => { this.hear.add(f); return () => { this.hear.delete(f); }; };
  private tell() { this.version++; for (const f of this.hear) f(); }
  /** Seconds on this slide, without the pauses. */
  get here(): number { return this.slide === null ? 0 : ((this.paused ? this.since : performance.now()) - this.begun - this.stood) / 1000; }
  /** Seconds since the start, without the pauses. */
  get all(): number { return this.before + this.here; }
  /** The show is at this place now, or over. */
  move(slide: string | null, step: number) {
    if (slide === this.slide) { const { beats } = this, now = Math.round(this.here * 10) / 10; if (step < beats.length) beats.length = step; while (beats.length < step) beats.push(now); return; }
    this.cut(); this.slide = slide; if (slide === null) { this.tell(); return; } this.begun = performance.now(); this.stood = 0; if (this.paused) this.since = this.begun; this.beats = Array<number>(step).fill(0);
    if (this.stream?.active) {
      const film = this.what === 'camera', type = pick(film ? ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'] : ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus']), r = new MediaRecorder(this.stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 64_000, ...(film ? { videoBitsPerSecond: 400_000 } : {}) }), bits: Blob[] = []; let size = 0;
      this.rec = { r, done: new Promise((ok) => { r.ondataavailable = (e) => { if (!e.data.size) return; bits.push(e.data); size += e.data.size; if (this.rec?.r === r) { const was = this.full; this.full = Math.min(1, size / ROOM); if (this.full === 1 && r.state !== 'inactive') r.stop(); if ((was < 0.85 && this.full >= 0.85) || (was < 1 && this.full === 1)) this.tell(); } }; r.onstop = r.onerror = () => ok(bits.length ? new Blob(bits, { type: r.mimeType }) : undefined); }) }; this.full = 0; r.start(1000); if (this.paused) r.pause();
    }
    this.tell();
  }
  /** Ends the recording of one slide. A short look back at a slide does not replace what was said there. */
  private cut() {
    const { slide, rec, beats } = this; if (slide === null) return; const seconds = this.here; this.before += seconds; this.rec = null; if (rec && rec.r.state !== 'inactive') rec.r.stop();
    if (this.made.has(slide) && seconds < 3) return; this.made.set(slide, (rec?.done ?? Promise.resolve(undefined)).then((blob) => ({ slide, seconds, beats, ...(blob ? { blob } : {}) })));
  }
  pause() { if (this.paused) { this.paused = false; this.stood += performance.now() - this.since; if (this.rec?.r.state === 'paused') this.rec.r.resume(); } else { this.since = performance.now(); this.paused = true; if (this.rec?.r.state === 'recording') this.rec.r.pause(); } this.tell(); }
  /** What there is, slide by slide. The microphone is off afterwards. */
  async end(): Promise<Part[]> { this.cut(); this.slide = null; const all = await Promise.all(this.made.values()); this.close(); return all; }
  close() { for (const x of this.stream?.getTracks() ?? []) x.stop(); }
}

/** Puts a recording into the presentation: the voice on its slide, and how long the slide stays. One step for undo. */
export async function keep(deck: Deck, file: string, parts: Part[]): Promise<void> {
  const { size } = deck.read(), ready: { part: Part; item?: Item; len: number }[] = [];
  for (const part of parts) {
    if (!part.blob) { ready.push({ part, len: Math.max(0, ...saidOf(deck.slide(part.slide) ?? ({ items: [] } as unknown as Slide)).map((i) => i.media?.len ?? 0)) }); continue; }
    const m = await readMedia(part.blob), asset = await keepAsset(file, new Uint8Array(await m.poster.arrayBuffer())), media = cleanMedia({ asset: await keepAsset(file, m.bytes), ...(m.sound ? { sound: 1 } : {}), auto: 1, said: 1, len: m.len })!, w = m.sound ? 48 : Math.round(size.w * 0.2), h = m.sound ? 48 : Math.round((w * m.h) / m.w);
    ready.push({ part, len: m.len ?? 0, item: { id: newId(), kind: 'picture', asset, media, /* The button beside a sound needs a place too. */ x: size.w - w - (m.sound ? 84 : 24), y: size.h - h - 24, w, h, alt: m.sound ? t('What is said on this slide') : t('The speaker') } });
  }
  deck.run(() => { for (const { part, item, len } of ready) { const s = deck.slide(part.slide); if (!s) continue; if (item) { deck.removeItems(s.id, saidOf(s).map((i) => i.id)); deck.addItems(s.id, [item]); } deck.setSlide([s.id], { wait: Math.max(0.5, Math.ceil(Math.max(part.seconds, len) * 10) / 10), beats: part.beats.length ? part.beats : undefined }); } });
}
/** Takes recordings and times away again. */
export function forget(deck: Deck) { deck.run(() => { for (const s of deck.read().slides) { const old = saidOf(s); if (old.length) deck.removeItems(s.id, old.map((i) => i.id)); if (s.wait || s.beats) deck.setSlide([s.id], { wait: undefined, beats: undefined }); } }); }
