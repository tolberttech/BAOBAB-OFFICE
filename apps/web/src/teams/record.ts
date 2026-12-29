/** Records a call on the device of the one who asked for it: all voices together, and one picture with everybody or with the shared screen. */
import { columns } from './measure.ts';

export interface Source { id: string; name: string; camera: MediaStream | null; screen: MediaStream | null; voice: MediaStreamTrack | null; speaking: boolean }
/** From this length on the file would be too large for most connections. */
const LONGEST = 3 * 3600_000, W = 1280, H = 720, GAP = 10, TINTS = ['#1c7c4a', '#1b63d1', '#a86400', '#7a2e6b', '#0f766e', '#b3401f'];
const TYPES = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
export const canRecord = () => typeof MediaRecorder !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && TYPES.some((x) => MediaRecorder.isTypeSupported(x));
export interface Recording { stop: () => Promise<{ blob: Blob; ending: string }> }

export function record(sources: () => Source[], over: () => void): Recording {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d')!, sound = new AudioContext(), mixed = sound.createMediaStreamDestination(), voices = new Map<MediaStreamTrack, MediaStreamAudioSourceNode>(), films = new Map<MediaStream, HTMLVideoElement>(), worker = new Worker(new URL('./tick.worker.js', import.meta.url)); canvas.width = W; canvas.height = H; void sound.resume();
  // Silence of our own, so that the sound has no holes when nobody is there.
  const hum = sound.createConstantSource(), none = sound.createGain(); none.gain.value = 0; hum.connect(none).connect(mixed); hum.start();
  const film = (s: MediaStream) => { let v = films.get(s); if (!v) { v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = s; films.set(s, v); void v.play().catch(() => {}); } return v; };
  const put = (v: HTMLVideoElement, x: number, y: number, w: number, h: number, whole: boolean) => { const a = v.videoWidth, b = v.videoHeight; if (!a || !b) return false; const k = (whole ? Math.min : Math.max)(w / a, h / b), sw = Math.min(a, w / k), sh = Math.min(b, h / k); g.drawImage(v, (a - sw) / 2, (b - sh) / 2, sw, sh, x + (w - sw * k) / 2, y + (h - sh * k) / 2, sw * k, sh * k); return true; };
  const label = (name: string, x: number, y: number, room: number) => { g.font = '600 17px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; let s = name; while (s.length > 1 && g.measureText(s).width > room - 36) s = `${s.slice(0, -2)}…`; const w = g.measureText(s).width + 18; g.fillStyle = 'rgb(10 20 41 / .78)'; g.beginPath(); g.roundRect(x + 9, y - 37, w, 28, 6); g.fill(); g.fillStyle = '#fff'; g.fillText(s, x + 18, y - 22); };
  const tile = (p: Source, i: number, x: number, y: number, w: number, h: number) => {
    g.save(); g.beginPath(); g.roundRect(x, y, w, h, 12); g.clip(); g.fillStyle = '#1a2a47'; g.fillRect(x, y, w, h);
    if (!p.camera || !put(film(p.camera), x, y, w, h, false)) { const r = Math.min(w, h) / 5; g.fillStyle = TINTS[i % TINTS.length]!; g.beginPath(); g.arc(x + w / 2, y + h / 2, r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = `600 ${Math.round(r * 0.85)}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.name.split(/\s+/).filter(Boolean).map((n) => [...n][0]).slice(0, 2).join('').toUpperCase(), x + w / 2, y + h / 2); }
    label(p.name, x, y + h, w); g.restore(); if (p.speaking) { g.strokeStyle = '#f0b429'; g.lineWidth = 4; g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, 10); g.stroke(); }
  };
  const draw = () => {
    const all = sources(), shows = all.find((p) => p.screen), tracks = new Set(all.flatMap((p) => p.voice ?? [])), streams = new Set(all.flatMap((p) => [p.camera, p.screen].filter((s) => s !== null)));
    for (const [track, node] of voices) if (!tracks.has(track)) { node.disconnect(); voices.delete(track); } for (const track of tracks) if (!voices.has(track)) { const node = sound.createMediaStreamSource(new MediaStream([track])); node.connect(mixed); voices.set(track, node); }
    for (const [s, v] of films) if (!streams.has(s)) { v.srcObject = null; films.delete(s); }
    g.fillStyle = '#0a1429'; g.fillRect(0, 0, W, H); if (!all.length) return;
    if (shows) { const side = 236, n = all.length, h = Math.min(side * 9 / 16, (H - GAP * (n + 1)) / n); g.fillStyle = '#000'; g.fillRect(GAP, GAP, W - side - GAP * 3, H - GAP * 2); put(film(shows.screen!), GAP, GAP, W - side - GAP * 3, H - GAP * 2, true); all.forEach((p, i) => tile(p, i, W - side - GAP, GAP + i * (h + GAP), side, h)); return; }
    const cols = columns(all.length, W - GAP * 2, H - GAP * 2), rows = Math.ceil(all.length / cols), w = Math.min((W - GAP * (cols + 1)) / cols, ((H - GAP * (rows + 1)) / rows) * 16 / 9), h = w * 9 / 16;
    all.forEach((p, i) => { const row = Math.floor(i / cols), here = Math.min(cols, all.length - row * cols), left = (W - here * w - (here - 1) * GAP) / 2, top = (H - rows * h - (rows - 1) * GAP) / 2; tile(p, i, left + (i % cols) * (w + GAP), top + row * (h + GAP), w, h); });
  };
  draw(); const type = TYPES.find((x) => MediaRecorder.isTypeSupported(x))!, r = new MediaRecorder(new MediaStream([...canvas.captureStream(15).getVideoTracks(), ...mixed.stream.getAudioTracks()]), { mimeType: type, videoBitsPerSecond: 700_000, audioBitsPerSecond: 64_000 }), parts: Blob[] = [], begun = Date.now(); let told = false;
  worker.onmessage = () => { draw(); if (Date.now() - begun > LONGEST && !told) { told = true; over(); } }; r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const done = new Promise<void>((f) => { r.onstop = () => { worker.terminate(); hum.stop(); for (const n of voices.values()) n.disconnect(); for (const v of films.values()) v.srcObject = null; void sound.close().catch(() => {}); f(); }; }); r.onerror = () => { if (!told) { told = true; over(); } }; r.start(3000);
  return { stop: async () => { if (r.state !== 'inactive') r.stop(); await done; return { blob: new Blob(parts, { type: r.mimeType.split(';')[0] }), ending: r.mimeType.includes('mp4') ? 'mp4' : 'webm' }; } };
}
