/** Diagrams in a Word file: a group of ordinary shapes, with the list they are made of in a note that other programs leave alone. */
import { find, findAll, textOf, type El } from '@baobab/docs/xml';
import { partsOf } from '../diagram.ts';
import { cleanDiagram, DIAGRAM_THEME, wordDiagramOf } from '../worddiagram.ts';
import { hexOf, plain, usual, type Color, type LineItem, type ShapeItem } from '../model.ts';
import { DIAGRAM_NOTE, emu, esc, geometry, inset, solid, stroke, xfrm } from './export.ts';

const T = DIAGRAM_THEME, PAGE = { bg: 'lt1' as Color }, attr = (s: string) => esc(s).replaceAll('\n', '&#10;').replaceAll('\t', '&#9;');
const plainly = <P extends ShapeItem | LineItem>(p: P): P => { const x = { ...p } as P & { fill?: Color }; if (x.fill) x.fill = hexOf(x.fill, T) as Color; if (x.line) x.line = hexOf(x.line, T) as Color; return x; };
function shape(p: ShapeItem, id: number): string {
  const i = plainly(p), look = usual(p, 0, PAGE, T), words = i.text.map((x) => `<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:jc w:val="${{ left: 'left', center: 'center', right: 'right', justify: 'both' }[x.align ?? 'left']}"/></w:pPr>${x.runs.map((r) => { const size = Math.round((r.size ?? look.size) * 2), c = hexOf(r.color ?? look.color, T).slice(1).toUpperCase(); return `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${r.b || look.b ? '<w:b/>' : ''}<w:color w:val="${c}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`; }).join('')}</w:p>`).join('');
  const said = !!plain(i.text).trim(); return `<wps:wsp><wps:cNvPr id="${id}" name="Shape ${id}"/><wps:cNvSpPr/><wps:spPr>${xfrm(i)}${geometry(i)}${solid(i.fill, T, i.clear)}${stroke(i.line, i.lineW, T, i.dash)}</wps:spPr>${said ? `<wps:txbx><w:txbxContent>${words}</w:txbxContent></wps:txbx>` : ''}<wps:bodyPr wrap="square" ${inset(i)}><a:noAutofit/></wps:bodyPr></wps:wsp>`;
}
const line = (p: LineItem, id: number) => { const i = plainly(p), end = (tag: string, on: unknown) => (on ? `<a:${tag} type="triangle"/>` : ''); return `<wps:wsp><wps:cNvPr id="${id}" name="Line ${id}"/><wps:cNvCnPr/><wps:spPr>${xfrm(i)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${stroke(i.line, i.lineW, T, i.dash, end('headEnd', i.start) + end('tailEnd', i.end))}</wps:spPr><wps:bodyPr/></wps:wsp>`; };

export const wordDiagram = {
  /** What stands in `a:graphic`, and the note for the drawing itself. The diagram is laid out for `w` × `h` pixels and shown at `wide` × `high`. */
  write(data: string, w: number, h: number, wide: number, high: number, id: number): { graphic: string; note: string } {
    const d = cleanDiagram(data), parts = partsOf({ ...d, id: 'd', w, h }).map((p, n) => (p.kind === 'line' ? line(p, id + n + 1) : shape(p, id + n + 1))).join('');
    return {
      graphic: `<a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"><wpg:wgp xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wpg:cNvGrpSpPr/><wpg:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(wide)}" cy="${emu(high)}"/><a:chOff x="0" y="0"/><a:chExt cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm></wpg:grpSpPr>${parts}</wpg:wgp></a:graphicData>`,
      note: `<a:extLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:ext uri="${DIAGRAM_NOTE}"><bo:diagram xmlns:bo="urn:baobab-office:slides" w="${w}" h="${h}" data="${attr(wordDiagramOf(d))}"/></a:ext></a:extLst>`,
    };
  },
  /** A diagram Baobab wrote, as long as nobody has changed the words in its shapes since. */
  read(drawing: El): { data: string; width: number; height: number } | null {
    const mark = find(drawing, 'diagram'), w = Number(mark?.attrs.w), h = Number(mark?.attrs.h); if (!mark?.attrs.data || !(w >= 60 && w <= 2000) || !(h >= 60 && h <= 2000)) return null; const d = cleanDiagram(mark.attrs.data), bare = (s: string[]) => s.join('').replace(/\s+/g, '');
    const now = findAll(drawing, 'txbxContent').flatMap((x) => findAll(x, 't').map(textOf));
    return bare(now) === bare(partsOf({ ...d, id: 'd', w, h }).map((x) => (x.kind === 'shape' ? plain(x.text) : ''))) ? { data: wordDiagramOf(d), width: w, height: h } : null;
  },
};
