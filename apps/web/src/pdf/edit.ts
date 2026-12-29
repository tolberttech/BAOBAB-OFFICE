/**
 * Changes to a PDF and how they are written into it. Everything happens on the device.
 * A mark stands at a point of the page in the page's own measure (points, upwards), turned by `angle`. Inside, it is drawn from its top left corner,
 * downwards, so the screen and the finished file use the same numbers.
 */
import { forget, UnseenFont, type Unseen } from './clean.ts';
import { BlendMode, degrees, LineCapStyle, PDFDocument, PDFHexString, PDFName, PDFString, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';

interface Place { id: string; x: number; y: number; angle: number; w: number; h: number }
export type Mark = Place & (
  | { kind: 'text'; text: string; size: number; color: string; bold?: boolean }
  /** Lines drawn by hand: each is x, y, x, y … */
  | { kind: 'ink'; lines: number[][]; width: number; color: string }
  | { kind: 'light'; color: string }
  /** Black, with nothing left behind it. Not drawn here: see black.ts. */
  | { kind: 'black' }
  | { kind: 'picture'; asset: string }
  | { kind: 'note'; text: string; by: string });
/** A page: the `n`th of one of the sources, turned by `turn` more than the page itself says. */
export interface PageOf { id: string; src: number; n: number; turn: number; marks: Mark[]; /** Words that were read in a scan. */ words?: Unseen[] }
export interface Work { pages: PageOf[]; /** What was filled in, by the name of the field in the first source. */ values: Record<string, string | boolean> }
export interface Means { sources: Uint8Array[]; pictures: Map<string, Uint8Array>; /** Draws words in any script as a picture, for letters the built-in font does not have. */ words?: (m: Extract<Mark, { kind: 'text' }>) => Promise<Uint8Array> }

export const LINE = 1.25, RISE = 0.95;
/** Where a point inside a mark is on the page. */
export const spot = (m: Pick<Place, 'x' | 'y' | 'angle'>, x: number, y: number): [number, number] => { const a = (m.angle * Math.PI) / 180; return [m.x + x * Math.cos(a) + y * Math.sin(a), m.y + x * Math.sin(a) - y * Math.cos(a)]; };
export const linePath = (l: number[]) => { if (l.length < 4) return `M${l[0]} ${l[1]}l0.01 0`; let d = `M${l[0]} ${l[1]}`; for (let i = 2; i + 3 < l.length; i += 2) d += `Q${l[i]} ${l[i + 1]} ${((l[i]! + l[i + 2]!) / 2).toFixed(2)} ${((l[i + 1]! + l[i + 3]!) / 2).toFixed(2)}`; return `${d}L${l.at(-2)} ${l.at(-1)}`; };
export const TICK = [[1, 8, 5, 13, 13, 1]];
const paint = (hex: string) => { const n = parseInt(hex.slice(1), 16); return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const isPng = (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50;
export const canWrite = (font: PDFFont, text: string) => { try { font.encodeText(text); return true; } catch { return false; } };

export class LockedPdf extends Error { constructor() { super('This PDF is protected with a password, so it cannot be changed here. You can still read it.'); } }
const open = async (bytes: Uint8Array) => { try { return await PDFDocument.load(bytes); } catch (e) { if (e instanceof Error && /encrypt/i.test(e.message)) throw new LockedPdf(); throw new Error('This PDF is damaged and cannot be changed.'); } };

/** Makes the changed PDF. The first source stays the base, so its form, its title and its bookmarks are kept. */
export async function writePdf(work: Work, { sources, pictures, words }: Means): Promise<Uint8Array> {
  const doc = await open(sources[0]!), others = new Map<number, PDFDocument>(), first = doc.getPages();
  const form = Object.keys(work.values).length ? doc.getForm() : null; const plain = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  if (form) {
    let foreign = false;
    for (const [name, value] of Object.entries(work.values)) {
      const f = form.getFieldMaybe(name); if (!f) continue; const x = f as unknown as { setText?: (s: string) => void; check?: () => void; uncheck?: () => void; select?: (s: string) => void; clear?: () => void; acroField: { dict: { set(k: PDFName, v: unknown): void } } };
      if (typeof value === 'boolean') { if (value) x.check?.(); else x.uncheck?.(); }
      else if (x.setText) { if (canWrite(plain, value.replace(/\n/g, ' '))) x.setText(value); else { foreign = true; x.acroField.dict.set(PDFName.of('V'), PDFHexString.fromText(value)); } }
      else if (value) {
        // A round button is known on the page by a short sign, while its choice can have a longer name.
        const r = f as unknown as { getOptions?: () => string[]; acroField: { getOnValues?: () => { decodeText(): string }[] } }, options = r.getOptions?.() ?? [], at = options.includes(value) ? -1 : r.acroField.getOnValues?.().findIndex((v) => v.decodeText() === value) ?? -1;
        x.select?.(options[at] ?? value);
      } else x.clear?.();
    }
    // Letters outside the built-in font: the program that opens the file draws the field itself.
    if (foreign) form.acroForm.dict.set(PDFName.of('NeedAppearances'), doc.context.obj(true)); else form.updateFieldAppearances(plain);
  }
  // What a page takes over from the tree above it has to stand on the page itself before the pages change places.
  for (const p of first) for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) { const key = PDFName.of(k); if (!p.node.get(key)) { const v = p.node.getInheritableAttribute(key); if (v) p.node.set(key, v); } }
  const used = new Set<string>(), final: PDFPage[] = [];
  for (const p of work.pages) {
    const key = `${p.src}:${p.n}`;
    if (p.src === 0 && !used.has(key)) final.push(first[p.n]!);
    else { if (!others.has(p.src)) others.set(p.src, await open(sources[p.src]!)); final.push((await doc.copyPages(others.get(p.src)!, [p.n]))[0]!); }
    used.add(key);
  }
  const same = final.length === first.length && final.every((p, n) => p === first[n]);
  if (!same) { for (let n = first.length - 1; n >= 0; n--) doc.removePage(n); for (const p of final) doc.addPage(p); await forget(doc, first.filter((p) => !final.includes(p))); }
  const unseen = new UnseenFont(doc), drawn = new Map<string, Awaited<ReturnType<PDFDocument['embedPng']>>>();
  const picture = async (id: string, bytes: Uint8Array) => { if (!drawn.has(id)) drawn.set(id, isPng(bytes) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)); return drawn.get(id)!; };
  for (const [n, p] of work.pages.entries()) {
    const page = final[n]!; if (p.turn) page.setRotation(degrees((((page.getRotation().angle + p.turn) % 360) + 360) % 360));
    if (p.words?.length) unseen.write(page, p.words);
    for (const m of p.marks) {
      if (m.kind === 'black') continue;
      const at = { x: m.x, y: m.y, rotate: degrees(m.angle) }, [x, y] = spot(m, 0, m.h), box = { x, y, width: m.w, height: m.h, rotate: degrees(m.angle) };
      if (m.kind === 'ink') for (const l of m.lines) page.drawSvgPath(linePath(l), { ...at, borderColor: paint(m.color), borderWidth: m.width, borderLineCap: LineCapStyle.Round });
      else if (m.kind === 'light') page.drawSvgPath(`M0 0H${m.w}V${m.h}H0Z`, { ...at, color: paint(m.color), opacity: 0.45, blendMode: BlendMode.Multiply });
      else if (m.kind === 'picture') { const b = pictures.get(m.asset); if (b) page.drawImage(await picture(m.asset, b), box); }
      else if (m.kind === 'text') {
        const font = m.bold ? bold : plain, lines = m.text.split('\n');
        if (lines.every((l) => canWrite(font, l))) lines.forEach((l, i) => { const [a, b] = spot(m, 0, m.size * (RISE + i * LINE)); page.drawText(l, { x: a, y: b, size: m.size, font, color: paint(m.color), rotate: degrees(m.angle) }); });
        else if (words) page.drawImage(await picture(m.id, await words(m)), box);
      } else {
        const [a, b] = spot(m, 0, 0), [c, d] = spot(m, m.w, m.h);
        page.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Text', Name: 'Comment', Open: false, F: 4, Rect: [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)], C: [0.94, 0.71, 0.16], Contents: PDFHexString.fromText(m.text), T: PDFHexString.fromText(m.by), M: PDFString.fromDate(new Date()), P: page.ref })));
      }
    }
  }
  unseen.finish(); doc.setModificationDate(new Date()); doc.setProducer('Baobab Office');
  return doc.save();
}

/** One PDF of several PDFs and pictures (PNG or JPEG), in that order. */
export async function joinPdfs(parts: { type: 'pdf' | 'picture'; bytes: Uint8Array }[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (const { type, bytes } of parts) {
    if (type === 'pdf') { const from = await open(bytes); for (const p of await doc.copyPages(from, from.getPageIndices())) doc.addPage(p); continue; }
    // A4, upright or lying as the picture is, with a small margin.
    const i = isPng(bytes) ? await doc.embedPng(bytes) : await doc.embedJpg(bytes), lying = i.width > i.height, w = lying ? 841.89 : 595.28, h = lying ? 595.28 : 841.89, s = Math.min((w - 40) / i.width, (h - 40) / i.height, 1.5);
    doc.addPage([w, h]).drawImage(i, { x: (w - i.width * s) / 2, y: (h - i.height * s) / 2, width: i.width * s, height: i.height * s });
  }
  doc.setProducer('Baobab Office'); return doc.save();
}
/** Some pages as a new PDF, with the marks on them. */
export const takePages = (work: Work, ids: Set<string>, means: Means) => writePdf({ ...work, pages: work.pages.filter((p) => ids.has(p.id)) }, means);
