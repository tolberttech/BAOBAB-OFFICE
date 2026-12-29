/** Pictures: prepared on the device, named by their contents, kept locally and uploaded in the background. */
import { imageType, isAssetId, mediaType, sha256Hex } from '@baobab/docs';
import { request } from './api.ts';
import { local } from './local.ts';
import { countPending, sendPictures, travels } from './outbox.ts';

const urls = new Map<string, string>();
/** Set while someone looks at a file through a link: pictures then come from there, and nothing is kept on the device. */
let visit: ((file: string, hash: string) => string) | null = null;
export const visiting = (f: typeof visit) => { visit = f; };

export async function keepAsset(file: string, bytes: Uint8Array): Promise<string> {
  const hash = await sha256Hex(bytes), d = await local();
  await d.put('blobs', { hash, blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: imageType(bytes) ?? mediaType(bytes) ?? '' }) });
  await queue(file, hash); void countPending();
  return hash;
}
/** It is noted as on its way before it can be sent, or the news of its arrival could come first. */
async function queue(file: string, hash: string) {
  travels(file, hash, true);
  try { await (await local()).put('uploads', { key: `${file}/${hash}`, file, kind: 'asset', hash, name: '' }); } catch (e) { travels(file, hash, false); throw e; }
  void sendPictures();
}
/** A picture pasted from another document is on this device already, but the server needs it for this file too. */
export async function claimAsset(file: string, hash: string) {
  const d = await local();
  if (isAssetId(hash) && (await d.get('blobs', hash))) await queue(file, hash);
}
export async function loadAsset(file: string, hash: string): Promise<Blob | null> {
  if (!isAssetId(hash)) return null;
  if (visit) { try { return await (await request('GET', visit(file, hash))).blob(); } catch { return null; } }
  const d = await local(), kept = await d.get('blobs', hash);
  if (kept) return kept.blob;
  try {
    const blob = await (await request('GET', `/files/${file}/assets/${hash}`)).blob();
    await d.put('blobs', { hash, blob });
    return blob;
  } catch { return null; }
}
export async function assetUrl(file: string, hash: string): Promise<string | null> {
  const known = urls.get(hash);
  if (known) return known;
  const blob = await loadAsset(file, hash);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(hash, url);
  return url;
}
export const assetBytes = async (file: string, hash: string): Promise<Uint8Array | null> => { const b = await loadAsset(file, hash); return b && new Uint8Array(await b.arrayBuffer()); };

const MAX_SIDE = 1800, KEEP_UNDER = 250 * 1024;
/** A phone photo is several megabytes. Shrinking it before upload saves the person data and changes nothing they would see on paper. */
export async function preparePicture(blob: Blob, most = MAX_SIDE): Promise<{ bytes: Uint8Array; width: number }> {
  const bytes = new Uint8Array(await blob.arrayBuffer()), type = imageType(bytes);
  if (!type) throw new Error('This picture format is not supported. Use PNG, JPEG, GIF or WebP.');
  const bitmap = await createImageBitmap(blob).catch(() => { throw new Error('This picture is damaged and could not be opened.'); });
  const { width, height } = bitmap, scale = Math.min(1, most / Math.max(width, height));
  if (type === 'image/gif' || (type !== 'image/webp' && scale === 1 && bytes.length < KEEP_UNDER)) return { bytes, width };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  const g = canvas.getContext('2d')!;
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const see = type !== 'image/jpeg' && g.getImageData(0, 0, canvas.width, canvas.height).data.some((v, i) => i % 4 === 3 && v < 255);
  const out = await new Promise<Blob | null>((done) => canvas.toBlob(done, see ? 'image/png' : 'image/jpeg', 0.85));
  const small = out && new Uint8Array(await out.arrayBuffer());
  return small && (small.length < bytes.length || type === 'image/webp') ? { bytes: small, width: canvas.width } : { bytes, width };
}
