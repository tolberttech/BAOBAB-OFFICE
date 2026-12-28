/** A zip file made while it is sent, so that its size does not matter to the memory of the server. */
import { Readable } from 'node:stream';
import { Zip, ZipDeflate, ZipPassThrough } from 'fflate';

export interface Entry { name: string; data: Uint8Array | AsyncIterable<Uint8Array> }
const PACKED = /\.(docx|xlsx|pptx|jpe?g|png|gif|webp|mp4|webm|mp3|m4a|ogg|zip|gz|7z|rar|pdf)$/i;
/** Gives every name once: "Plan.docx", then "Plan (2).docx". */
export function namer(): (name: string) => string {
  const taken = new Set<string>();
  return (name) => { const [, base, end] = /^(.*?)(\.[^./]{1,8})?$/s.exec(name)!; let out = name; for (let n = 2; taken.has(out.toLowerCase()); n++) out = `${base} (${n})${end ?? ''}`; taken.add(out.toLowerCase()); return out; };
}
export function zipStream(entries: AsyncIterable<Entry>): Readable {
  return Readable.from((async function* () {
    let ready: Uint8Array[] = [], broken: Error | null = null; const zip = new Zip((e, chunk) => { if (e) broken = e; else ready.push(chunk); });
    const take = () => { if (broken) throw broken; const all = ready; ready = []; return all; };
    for await (const { name, data } of entries) {
      const f = PACKED.test(name) ? new ZipPassThrough(name) : new ZipDeflate(name, { level: 3 }); zip.add(f);
      if (data instanceof Uint8Array) f.push(data, true); else { for await (const chunk of data) { f.push(chunk); yield* take(); } f.push(new Uint8Array(0), true); }
      yield* take();
    }
    zip.end(); yield* take();
  })(), { objectMode: false });
}
