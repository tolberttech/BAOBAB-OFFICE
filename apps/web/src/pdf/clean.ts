/**
 * Taking things out of a PDF for good. A page that is only taken off the list of pages stays inside the file, where anyone can dig it up. Here everything
 * that nothing points to any more is thrown away, and a page with black places becomes a picture on which they are black, with nothing behind them.
 */
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRef, PDFStream, type PDFObject, type PDFPage } from 'pdf-lib';

const name = (s: string) => PDFName.of(s);

/** Forgets pages: with them go the fields that stood only there, and whatever else only they used. */
export async function forget(doc: PDFDocument, gone: PDFPage[]): Promise<void> {
  const { context } = doc, refs = new Set(gone.map((p) => p.ref));
  if (gone.length && doc.catalog.get(name('AcroForm'))) {
    const there = new Set<PDFObject | undefined>(gone.flatMap((p) => { const a = p.node.lookup(name('Annots')); return a instanceof PDFArray ? a.asArray() : []; })), form = doc.getForm();
    for (const f of form.getFields()) { const boxes = f.acroField.getWidgets().map((w) => context.getObjectRef(w.dict)); if (!boxes.length || !boxes.every((r) => there.has(r))) continue; const parent = f.acroField.getParent(), list = parent ? parent.Kids() : form.acroForm.dict.lookup(name('Fields')); if (list instanceof PDFArray) { const at = list.asArray().indexOf(f.acroField.ref); if (at >= 0) list.remove(at); } for (const r of [...boxes, f.acroField.ref]) if (r) context.delete(r); }
  }
  // A bookmark or a link that led to such a page now leads nowhere, which every reader accepts.
  for (const r of refs) context.delete(r);
  await doc.flush();
  const kept = new Set<PDFRef>(), todo: unknown[] = [context.trailerInfo.Root, context.trailerInfo.Info];
  while (todo.length) {
    const o = todo.pop();
    if (o instanceof PDFRef) { if (kept.has(o)) continue; const at = context.lookup(o); if (!at) continue; kept.add(o); todo.push(at); }
    else if (o instanceof PDFArray) todo.push(...o.asArray()); else if (o instanceof PDFDict) todo.push(...o.values()); else if (o instanceof PDFStream) todo.push(o.dict);
  }
  for (const [r] of context.enumerateIndirectObjects()) if (!kept.has(r)) context.delete(r);
}

/** Words that can be found, chosen and read aloud, but are not seen. The place is where their line begins, in points from the bottom left. */
export interface Unseen { text: string; x: number; y: number; size: number; width: number; /** Degrees against the clock. */ angle: number }
/** Programs that read a PDF expect the letters as they stand on the page, from left to right, and turn Arabic or Hebrew round themselves. */
const visual = (s: string) => { const all = [...s]; return /\p{Script=Arabic}|\p{Script=Hebrew}/u.test(s) ? all.reverse() : all; };
/** Letters of any script: each is a sign without a picture that only says which letter it stands for. */
export class UnseenFont {
  private codes = new Map<string, number>(); private refs: PDFRef[] = []; private doc: PDFDocument; private ids: string[] = [];
  constructor(doc: PDFDocument) { this.doc = doc; }
  write(page: PDFPage, words: Unseen[]) {
    const out: string[] = ['q BT 3 Tr'], used = new Set<number>(), n = (v: number) => String(Math.round(v * 1000) / 1000);
    for (const w of words) {
      const letters = visual(w.text); if (!letters.length || w.size <= 0 || w.width <= 0) continue; const a = (w.angle * Math.PI) / 180, cos = n(Math.cos(a)), sin = n(Math.sin(a));
      out.push(`${n((w.width / (letters.length * 0.5 * w.size)) * 100)} Tz ${cos} ${sin} ${n(-Math.sin(a))} ${cos} ${n(w.x)} ${n(w.y)} Tm`); let font = -1, run = ''; const end = () => { if (run) out.push(`<${run}> Tj`); run = ''; };
      for (const l of letters) { let c = this.codes.get(l); if (c === undefined) this.codes.set(l, c = this.codes.size); const f = Math.floor(c / 200); if (f !== font) { end(); font = f; used.add(f); out.push(`/Unseen${f} ${n(w.size)} Tf`); } run += ((c % 200) + 1).toString(16).padStart(2, '0'); }
      end();
    }
    out.push('ET Q'); if (!used.size) return; for (const f of used) page.node.setFontDictionary(name(`Unseen${f}`), this.refs[f] ??= this.doc.context.nextRef());
    page.node.addContentStream(this.doc.context.register(this.doc.context.flateStream(out.join('\n'))));
  }
  /** Written once all words are known. */
  finish() {
    const { context } = this.doc; this.ids = [...this.codes.keys()];
    this.refs.forEach((ref, f) => {
      const own = this.ids.slice(f * 200, (f + 1) * 200), hex = (v: number) => v.toString(16).padStart(2, '0'), utf = (s: string) => Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).padStart(4, '0')).join(''), lines = own.map((l, i) => `<${hex(i + 1)}> <${utf(l)}>`), parts: string[] = [];
      for (let i = 0; i < lines.length; i += 100) parts.push(`${Math.min(100, lines.length - i)} beginbfchar\n${lines.slice(i, i + 100).join('\n')}\nendbfchar`);
      const map = context.register(context.flateStream(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /Unseen def\n/CMapType 2 def\n1 begincodespacerange\n<00> <ff>\nendcodespacerange\n${parts.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`)), glyph = context.register(context.flateStream('500 0 d0'));
      context.assign(ref, context.obj({ Type: 'Font', Subtype: 'Type3', FontBBox: [0, 0, 500, 1000], FontMatrix: [0.001, 0, 0, 0.001, 0, 0], FirstChar: 1, LastChar: own.length, Widths: own.map(() => 500), Encoding: { Type: 'Encoding', Differences: [1, ...own.map(() => name('g'))] }, CharProcs: { g: glyph }, Resources: {}, ToUnicode: map }));
    });
  }
}

export interface Flat { picture: Uint8Array; /** The page as it is seen, in points. */ w: number; h: number; words: Unseen[] }
/** Puts pictures in the place of pages. The pages themselves, and what could still tell what stood on them, are not in the new file. */
export async function flatten(bytes: Uint8Array, flat: Map<number, Flat>): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes), gone: PDFPage[] = [], font = new UnseenFont(doc);
  for (const [n, f] of flat) {
    const image = f.picture[0] === 0x89 ? await doc.embedPng(f.picture) : await doc.embedJpg(f.picture); gone.push(doc.getPage(n)); doc.removePage(n);
    const page = doc.insertPage(n, [f.w, f.h]); page.drawImage(image, { x: 0, y: 0, width: f.w, height: f.h }); font.write(page, f.words);
  }
  font.finish(); for (const k of ['StructTreeRoot', 'MarkInfo', 'PieceInfo', 'Outlines', 'Names', 'Dests', 'OpenAction', 'AA', 'Threads', 'Metadata', 'AF']) doc.catalog.delete(name(k));
  delete (doc.context.trailerInfo as { Info?: PDFObject }).Info; doc.setProducer('Baobab Office'); await forget(doc, gone); return doc.save();
}
