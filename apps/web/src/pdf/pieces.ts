/** Reads where everything stands on a page of a PDF: words, thin lines, drawings and pictures. Places are counted from the top left corner. */
import type { PDFPageProxy } from 'pdfjs-dist';
import type { Box, Page, Piece } from '@baobab/docs/reflow';

type Six = [number, number, number, number, number, number];
const times = (a: Six, b: Six): Six => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const put = (m: Six, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const around = (p: [number, number][]): Box => { const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
/** What a font is called on other devices, and whether it is bold or slanted. */
export function fontOf(name: string): { font: string; bold: boolean; italic: boolean } {
  const s = name.replace(/^[A-Z]{6}\+/, ''), bold = /bold|black|heavy|semibold|demi/i.test(s), italic = /italic|oblique/i.test(s), f = s.replace(/[-,]?(bold|black|heavy|semi|demi|italic|oblique|regular|roman|medium|light|book)+(?![a-z])/gi, '').replace(/[-,_ ]+$/, '').replace(/PS(MT)?$|MT$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_]/g, ' ').trim();
  const known: [RegExp, string][] = [[/^(carlito|calibri)/i, 'Calibri'], [/^(caladea|cambria)/i, 'Cambria'], [/^(arial|liberation sans|helvetica|nimbus sans|arimo)/i, 'Arial'], [/^(times|liberation serif|nimbus roman|tinos|cm r|cmr)/i, 'Times New Roman'], [/^(courier|liberation mono|nimbus mono|cousine)/i, 'Courier New'], [/^(georgia|gelasio)/i, 'Georgia'], [/^(verdana|deja ?vu sans)/i, 'Verdana']];
  return { font: known.find(([r]) => r.test(f))?.[1] ?? (/^[\p{L}][\p{L}\p{N} ]{2,40}$/u.test(f) && !/^g_d\d|^[cf]\d+$/i.test(s) ? f : ''), bold, italic };
}

export async function readPage(page: PDFPageProxy, OPS: Record<string, number>): Promise<{ page: Page; turned: boolean; /** The places of pictures, still to be cut out. */ shots: Box[] }> {
  const v = page.getViewport({ scale: 1 }), base = v.transform as Six, [ops, words, notes] = await Promise.all([page.getOperatorList(), page.getTextContent(), page.getAnnotations()]), pieces: Piece[] = [], rules: Box[] = [], drawn: Box[] = [], shots: Box[] = []; let turned = false;
  const links = notes.flatMap((n): (Box & { url: string })[] => { const url = String(n.url ?? ''); if (n.subtype !== 'Link' || !/^(https?|mailto|tel):/i.test(url)) return []; const [a, b, c, d] = n.rect as number[]; return [{ ...around([put(base, a!, b!), put(base, c!, d!)]), url }]; });
  const looks = new Map<string, ReturnType<typeof fontOf>>(), look = (id: string) => { const known = looks.get(id); if (known) return known; let name = ''; try { if (page.commonObjs.has(id)) name = String((page.commonObjs.get(id) as { name?: string }).name ?? ''); } catch { /* Not there: an ordinary look. */ } const f = fontOf(name); looks.set(id, f); return f; };
  for (const i of words.items) {
    if (!('str' in i) || !i.str) continue; const m = times(base, i.transform as Six), size = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1]); if (Math.abs(m[1]) > 0.04 * Math.abs(m[0]) || m[0] <= 0) { if (i.str.trim()) turned = true; continue; } if (m[4] < -20 || m[4] > v.width + 5 || m[5] < 0 || m[5] > v.height + 5) continue;
    const f = look(i.fontName), link = links.find((l) => m[4] + i.width / 2 > l.x && m[4] + i.width / 2 < l.x + l.w && m[5] - size * 0.3 > l.y && m[5] - size * 0.3 < l.y + l.h)?.url;
    pieces.push({ text: i.str.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').normalize('NFC'), x: m[4], y: m[5], w: i.width, size: Math.round(size * 100) / 100, ...(f.bold ? { bold: true } : {}), ...(f.italic ? { italic: true } : {}), ...(f.font ? { font: f.font } : {}), ...(link ? { link } : {}), ...(i.dir === 'rtl' ? { rtl: true } : {}) });
  }
  // The steps in which the page is drawn, with the place where each of them puts things.
  let at = base, white = false, away = 0; const held: { at: Six; white: boolean }[] = [], save = () => held.push({ at, white }), back = () => { const h = held.pop(); if (h) ({ at, white } = h); }, strokes = new Set([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]), fills = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const path = (op: number, data: ArrayLike<number> | undefined) => {
    const lines = strokes.has(op), full = fills.has(op) && !white; if (!data || (!lines && !full)) return; let pts: [number, number][] = [], bent = false, start: [number, number] = [0, 0];
    const done = () => {
      if (pts.length > 1) { const b = around(pts); if (full && !bent && (b.w < 2.6 || b.h < 2.6)) { if (Math.max(b.w, b.h) > 4) rules.push(b); } else if (full || bent) drawn.push(b); else { let slanted = false; const own: Box[] = []; for (let i = 1; i < pts.length; i++) { const r = around([pts[i - 1]!, pts[i]!]); if (r.w < 0.8 || r.h < 0.8) { if (Math.max(r.w, r.h) > 4) own.push(r); } else slanted = true; } if (slanted) drawn.push(b); else rules.push(...own); } } pts = []; bent = false;
    };
    for (let i = 0; i < data.length;) switch (data[i++]) {
      case 0: done(); start = put(at, data[i]!, data[i + 1]!); pts = [start]; i += 2; break;
      case 1: pts.push(put(at, data[i]!, data[i + 1]!)); i += 2; break;
      case 2: pts.push(put(at, data[i]!, data[i + 1]!), put(at, data[i + 2]!, data[i + 3]!), put(at, data[i + 4]!, data[i + 5]!)); bent = true; i += 6; break;
      case 3: pts.push(put(at, data[i]!, data[i + 1]!), put(at, data[i + 2]!, data[i + 3]!)); bent = true; i += 4; break;
      case 4: pts.push(start); break;
      default: return;
    }
    done();
  };
  const shot = (m: Six) => { const b = around([put(m, 0, 0), put(m, 1, 0), put(m, 0, 1), put(m, 1, 1)]), x = Math.max(0, b.x), y = Math.max(0, b.y); shots.push({ x, y, w: Math.min(v.width, b.x + b.w) - x, h: Math.min(v.height, b.y + b.h) - y }); };
  ops.fnArray.forEach((fn, i) => {
    const a = ops.argsArray[i] as any;
    if (fn === OPS.beginAnnotation) away++; else if (fn === OPS.endAnnotation) away--; if (away) return;
    switch (fn) {
      case OPS.save: save(); break; case OPS.restore: back(); break; case OPS.transform: at = times(at, a as Six); break;
      case OPS.paintFormXObjectBegin: save(); if (a?.[0]) at = times(at, a[0] as Six); break; case OPS.paintFormXObjectEnd: back(); break;
      case OPS.beginGroup: save(); if (a?.[0]?.matrix) at = times(at, a[0].matrix as Six); break; case OPS.endGroup: back(); break;
      case OPS.setFillRGBColor: white = a?.[0] === '#ffffff' || (a?.[0] === 255 && a[1] === 255 && a[2] === 255); break; case OPS.setFillTransparent: white = true; break; case OPS.setFillColorN: white = false; break;
      case OPS.constructPath: path(a[0], a[1]?.[0]); break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: shot(at); break;
      case OPS.paintImageXObjectRepeat: { const [, sx, sy, where] = a as [string, number, number, ArrayLike<number>]; for (let k = 0; k < where.length && k < 200; k += 2) shot(times(at, [sx, 0, 0, sy, where[k]!, where[k + 1]!])); break; }
      default:
    }
  });
  return { page: { w: v.width, h: v.height, pieces, rules, drawn, pictures: [] }, turned, shots };
}
