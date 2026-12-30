/** Puts the pictures of headers and footers into the PDF of a spreadsheet, because LibreOffice leaves them out. The place for them has been kept free. */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFString, type PDFImage } from 'pdf-lib';
import { imageType } from '@baobab/docs';
import { EDGE, EDGE_LINE, marginsOf, zonesOn, type logosOf } from '@baobab/sheets';

const MM = 72 / 25.4, key = (n: string) => PDFName.of(n);
/** On which page each sheet begins, from the bookmarks that LibreOffice makes of them. */
function starts(pdf: PDFDocument): [string, number][] {
  const out: [string, number][] = [], pages = pdf.getPages(); let at = pdf.catalog.lookupMaybe(key('Outlines'), PDFDict)?.lookupMaybe(key('First'), PDFDict);
  while (at && out.length < 5000) { const title = at.lookup(key('Title')), to = at.lookup(key('Dest')) ?? at.lookupMaybe(key('A'), PDFDict)?.lookup(key('D')), n = to instanceof PDFArray ? pages.findIndex((p) => p.ref === to.get(0)) : -1; if ((title instanceof PDFHexString || title instanceof PDFString) && n >= 0) out.push([title.decodeText(), n]); at = at.lookupMaybe(key('Next'), PDFDict); }
  return out.sort((a, b) => a[1] - b[1]);
}
export async function stampLogos(made: Buffer, logos: ReturnType<typeof logosOf>, picture: (id: string) => Promise<Uint8Array | null>): Promise<Buffer> {
  if (!logos.length) return made;
  const pdf = await PDFDocument.load(made, { updateMetadata: false }), pages = pdf.getPages(), begin = starts(pdf), known = new Map<string, PDFImage | null>();
  for (const [i, [name, from]] of begin.entries()) {
    const paper = logos.find((x) => x.sheet === name)?.paper; if (!paper) continue; const l = paper.logo;
    if (!known.has(l.asset)) { const b = await picture(l.asset), type = b && imageType(b); try { known.set(l.asset, type === 'image/png' ? await pdf.embedPng(b!) : type === 'image/jpeg' ? await pdf.embedJpg(b!) : null); } catch { known.set(l.asset, null); } }
    const image = known.get(l.asset), [, right, , left] = marginsOf(paper), h = l.h * MM, w = h * l.r; if (!image) continue;
    for (const [n, page] of pages.slice(from, l.first ? from + 1 : begin[i + 1]?.[1]).entries()) {
      const size = page.getSize(), under = l.foot && zonesOn(paper, true, n === 0, (from + n) % 2 === 1)?.[l.at].trim() ? EDGE_LINE : 0, a = left * MM, b = size.width - right * MM;
      page.drawImage(image, { width: w, height: h, x: l.at === 0 ? a : l.at === 2 ? b - w : (a + b - w) / 2, y: l.foot ? (EDGE + under) * MM : size.height - EDGE * MM - h });
    }
  }
  return Buffer.from(await pdf.save());
}
