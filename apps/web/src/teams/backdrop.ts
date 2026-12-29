/**
 * What others see behind a person in a call. The camera goes through a worker on this device, and only what comes out of it is sent.
 * Until the first picture is ready nothing of the room is shown, and when the work fails the camera goes off instead of showing the room.
 */
declare const __BACKDROP__: string;
export const BACKDROPS = ['soft', 'strong', 'navy', 'green', 'own'] as const;
export type Backdrop = (typeof BACKDROPS)[number];
const KEY = 'baobab-call-picture';
export const ownPicture = () => localStorage.getItem(KEY);
/** Keeps a picture of the person on this device, small enough for that. */
export async function keepPicture(file: Blob) { const b = await createImageBitmap(file), k = Math.min(1, 960 / b.width, 960 / b.height), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close(); localStorage.setItem(KEY, c.toDataURL('image/jpeg', 0.82)); }

export interface Dressed { stream: MediaStream; change: (kind: Backdrop) => Promise<void>; end: () => void }
export async function dress(raw: MediaStream, kind: Backdrop, failed: () => void): Promise<Dressed> {
  const video = document.createElement('video'), canvas = document.createElement('canvas'), s = raw.getVideoTracks()[0]!.getSettings(); canvas.width = s.width ?? 960; canvas.height = s.height ?? 540; const g = canvas.getContext('2d')!;
  // A stream from a canvas only has a picture when something is drawn. Others see a dark blue one until the first is ready, which takes a while on a slow device.
  const cover = () => { g.fillStyle = '#0a1833'; g.fillRect(0, 0, canvas.width, canvas.height); }, covering = setInterval(cover, 400); cover();
  video.muted = true; video.playsInline = true; video.srcObject = raw; void video.play().catch(() => {});
  const worker = new Worker(`/${__BACKDROP__}worker.js`), stream = canvas.captureStream(24); let ended = false, guard = 0;
  const end = () => { ended = true; clearTimeout(guard); clearInterval(covering); worker.terminate(); video.srcObject = null; for (const x of stream.getTracks()) x.stop(); }, fail = () => { if (ended) return; end(); failed(); }, watch = (ms: number) => { clearTimeout(guard); guard = window.setTimeout(fail, ms); };
  const change = async (to: Backdrop) => { let picture: ImageBitmap | undefined; const own = to === 'own' && ownPicture(); if (own) { const i = new Image(); i.src = own; await i.decode().catch(() => {}); picture = await createImageBitmap(i).catch(() => undefined); } if (!ended) worker.postMessage({ how: { kind: to, picture } }, picture ? [picture] : []); };
  worker.onerror = fail; worker.onmessage = async ({ data }: MessageEvent<{ next?: boolean; done?: ImageBitmap; failed?: string }>) => {
    if (ended) return; if (data.failed) { console.warn('Call:', data.failed); fail(); return; }
    if (data.done) { clearInterval(covering); if (canvas.width !== data.done.width || canvas.height !== data.done.height) { canvas.width = data.done.width; canvas.height = data.done.height; } g.drawImage(data.done, 0, 0); data.done.close(); watch(10_000); }
    if (data.next) { const frame = video.videoWidth ? await createImageBitmap(video).catch(() => null) : null; if (ended) frame?.close(); else if (frame) worker.postMessage({ frame }, [frame]); else worker.postMessage({ later: true }); }
  };
  // The first time a few megabytes are fetched, which takes long on a slow line.
  watch(90_000); await change(kind); worker.postMessage({ start: true, simple: /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && 'ontouchend' in document) }); return { stream, change, end };
}
