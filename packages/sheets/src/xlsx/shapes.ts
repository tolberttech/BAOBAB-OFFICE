/** Shapes and text boxes over the cells, as Excel keeps them. */
import { bendOf, cleanFont, connectorOf, drawnLine, lineOf, NEAR_SHAPES, PRESET_SHAPES, SHAPE_PRESETS, spotNumber, turned, type ShapeName, type Side } from '@baobab/docs';
import { all, child, find, textOf, type El } from '@baobab/docs/xml';
import { cleanShape, DEFAULT_FONT, lineIn, quoteSheet, rodAt, rodEnds, type Picture, type Shape } from '../model.ts';
import { cleanParas, marksOf, PARA_HANG, PARA_IN, type TextPara } from '../paras.ts';
import { partsOfText, partsOfWords, type PartLook } from '../runs.ts';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const solid = (c: string | undefined) => (c ? `<a:solidFill><a:srgbClr val="${c.slice(1).toUpperCase()}"/></a:solidFill>` : '<a:noFill/>');

/** The parts of a group, each where it stands on the sheet: `at` is its box before it is turned about its middle. */
export interface PartOfGroup { el: El; at: { x: number; y: number; w: number; h: number }; how: { turn: number; flipH: boolean; flipV: boolean } }
export function ungroup(g: El, box: PartOfGroup['at'], out: PartOfGroup[] = [], outer?: PartOfGroup['how']): PartOfGroup[] {
  const f = child(child(g, 'grpSpPr'), 'xfrm'), num = (e: El | undefined, k: string) => Number(e?.attrs[k] ?? 0) || 0, yes = (v?: string) => v === '1' || v === 'true', own = { turn: num(f, 'rot') / 60_000, flipH: yes(f?.attrs.flipH), flipV: yes(f?.attrs.flipV) };
  // On the sheet the anchor of a group that lies on its side has width and height the other way round, as for a shape.
  if (!outer && onItsSide(((own.turn % 360) + 360) % 360)) box = { x: box.x + (box.w - box.h) / 2, y: box.y + (box.h - box.w) / 2, w: box.h, h: box.w };
  const how = outer ?? own, mirrored = how.flipH !== how.flipV, inner = child(f, 'chExt'), from = child(f, 'chOff'), a = (how.turn * Math.PI) / 180, mx = box.x + box.w / 2, my = box.y + box.h / 2, kx = box.w / (num(inner, 'cx') || 1), ky = box.h / (num(inner, 'cy') || 1);
  for (const el of g.children) {
    if (!/^(sp|cxnSp|pic|grpSp|graphicFrame)$/.test(el.name)) continue; const x = child(el, 'xfrm') ?? child(child(el, 'spPr') ?? child(el, 'grpSpPr'), 'xfrm'), off = child(x, 'off'), ext = child(x, 'ext'), w = num(ext, 'cx') * kx, h = num(ext, 'cy') * ky;
    // From the middle of the group: first mirrored, then turned.
    const dx = (num(off, 'x') - num(from, 'x')) * kx + w / 2 - box.w / 2, dy = (num(off, 'y') - num(from, 'y')) * ky + h / 2 - box.h / 2, ax = how.flipH ? -dx : dx, ay = how.flipV ? -dy : dy, cx = mx + ax * Math.cos(a) - ay * Math.sin(a), cy = my + ax * Math.sin(a) + ay * Math.cos(a), turn = num(x, 'rot') / 60_000;
    const part: PartOfGroup = { el, at: { x: cx - w / 2, y: cy - h / 2, w, h }, how: { turn: how.turn + (mirrored ? -turn : turn), flipH: how.flipH !== yes(x?.attrs.flipH), flipV: how.flipV !== yes(x?.attrs.flipV) } };
    if (el.name === 'grpSp') { if (out.length < 500) ungroup(el, part.at, out, part.how); } else out.push(part);
  }
  return out;
}

/** The box of a line without the room around it. */
const lineBox = (x: Shape) => { const [a, b, c, d] = lineIn(x.way!, x.w, x.h); return { x: x.x + a, y: x.y + Math.min(b, d), w: c - a, h: Math.abs(d - b) }; };
/** Where Excel says that a shape stands. One that lies more on its side than not has its width and height the other way round there. */
const onItsSide = (turn: number) => (turn >= 45 && turn < 135) || (turn >= 225 && turn < 315);
export const boxOf = (x: Shape, still = false) => { if (x.way) return (still && drawnLine({ ...x, ...lineOf(...rodEnds(x)) })?.box) || lineBox(x); if (!onItsSide(x.turn ?? 0)) return x; const l = Math.max(0, x.x + (x.w - x.h) / 2), t = Math.max(0, x.y + (x.h - x.w) / 2); return { x: l, y: t, w: x.h, h: x.w }; };

/** `shown` is what the shape says now, also when it shows a cell. */
/** A turned or mirrored picture keeps the numbers of its sides, so the one seen at the right may be its top. */
const ownSide = (side: Side, { turn = 0, flip }: Pick<Picture, 'turn' | 'flip'>): Side => { const s = (side + Math.round(turn / 90)) % 4; return (flip && ((s % 2 && flip.includes('h')) || (!(s % 2) && flip.includes('v'))) ? (s + 2) % 4 : s) as Side; };
const ALIGN = { left: 'l', center: 'ctr', right: 'r', justify: 'just' };
/** LibreOffice leaves out the marks of lists in the shapes of a sheet, and then how far they are moved in too. So for paper the marks are words. */
function paraXml(p: TextPara | undefined, algn: string, still: boolean): string {
  if (!p) return `<a:pPr${still ? ' marL="0" indent="0"' : ''} algn="${algn}"/>`; const { list, level = 0, align } = p, left = level * PARA_IN + (list ? PARA_HANG : 0);
  return `<a:pPr marL="${left * 9525}" indent="${list ? -PARA_HANG * 9525 : 0}" algn="${align ? ALIGN[align] : algn}"${level && !still ? ` lvl="${level}"` : ''}>${still ? '<a:buNone/>' : list === 'bullet' ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : list ? '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>' : '<a:buNone/>'}</a:pPr>`;
}
export function shapeXml(x: Shape, shown: string, home: string, n: number, /** The numbers of the shapes a line hangs on. */ at?: (id: string) => { n: number; shape: ShapeName; /** How a picture lies. */ look?: Pick<Picture, 'turn' | 'flip'> } | undefined, /** For paper: lines are only drawn, because LibreOffice would move them. */ still = false): string {
  const edge = (ends = '') => `<a:ln w="${Math.round((x.lineW ?? 1) * 12700)}">${solid(x.line)}${x.dash ? `<a:prstDash val="${x.dash === 'dot' ? 'sysDot' : 'dash'}"/>` : ''}${ends}</a:ln>${x.shadow ? '<a:effectLst><a:outerShdw blurRad="50800" dist="38100" dir="2700000" algn="tl" rotWithShape="0"><a:prstClr val="black"><a:alpha val="40000"/></a:prstClr></a:outerShdw></a:effectLst>' : ''}`, emu = (v: number) => Math.round(v * 9525);
  if (x.way) { const hold = (tag: string, h: Shape['from']) => { const on = h && at?.(h.id); return on ? `<a:${tag} id="${on.n + 1}" idx="${spotNumber(on.shape, on.look ? ownSide(h.side, on.look) : h.side)}"/>` : ''; }, held = still ? '' : hold('stCxn', x.from) + hold('endCxn', x.to), flat = lineOf(...rodEnds(x)), drawn = still && drawnLine({ ...x, ...flat }), { box: b, preset, adjust } = connectorOf(x, ...rodEnds(x), !!held), flips = (o: typeof b) => `${o.flipH ? ' flipH="1"' : ''}${o.flipV ? ' flipV="1"' : ''}`, pen = edge(`${x.start ? '<a:headEnd type="triangle"/>' : ''}${x.end ? '<a:tailEnd type="triangle"/>' : ''}`);
    if (drawn) return `<xdr:sp macro="" textlink=""><xdr:nvSpPr><xdr:cNvPr id="${n + 1}" name="Line ${n}"/><xdr:cNvSpPr/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="${emu(drawn.box.x)}" y="${emu(drawn.box.y)}"/><a:ext cx="${emu(drawn.box.w)}" cy="${emu(drawn.box.h)}"/></a:xfrm>${drawn.path}<a:noFill/>${pen}</xdr:spPr></xdr:sp>`;
    return `<xdr:cxnSp macro=""><xdr:nvCxnSpPr><xdr:cNvPr id="${n + 1}" name="Line ${n}"/>${held ? `<xdr:cNvCxnSpPr>${held}</xdr:cNvCxnSpPr>` : '<xdr:cNvCxnSpPr/>'}</xdr:nvCxnSpPr><xdr:spPr><a:xfrm${b.rot ? ` rot="${b.rot * 60_000}"` : ''}${flips(b)}><a:off x="${emu(b.x)}" y="${emu(b.y)}"/><a:ext cx="${emu(b.w)}" cy="${emu(b.h)}"/></a:xfrm><a:prstGeom prst="${preset}">${adjust ? `<a:avLst>${adjust}</a:avLst>` : '<a:avLst/>'}</a:prstGeom>${pen}</xdr:spPr></xdr:cxnSp>`; }
  const box = !x.line && !x.fill || x.box, link = x.cell && /^(?:(.+)!)?([A-Z]+)(\d+)$/.exec(x.cell), to = link ? `${link[1] ?? quoteSheet(home)}!$${link[2]}$${link[3]}` : '';
  const look = `lang="en-GB" sz="${Math.round((x.size ?? 11) * 100)}"${x.b ? ' b="1"' : ''}${x.i ? ' i="1"' : ''}`, inner = `${solid(x.color ?? '#1a202c')}<a:latin typeface="${esc(x.font ?? DEFAULT_FONT)}"/>`, algn = ALIGN[x.align ?? 'left'];
  const part = (l: PartLook) => { const b = l.b ?? x.b, i = l.i ?? x.i; return `<a:rPr lang="en-GB" sz="${Math.round((l.size ?? x.size ?? 11) * 100)}"${b ? ' b="1"' : ''}${i ? ' i="1"' : ''}${l.u ? ' u="sng"' : ''}${l.s ? ' strike="sngStrike"' : ''}${l.up ? ` baseline="${l.up > 0 ? 30_000 : -25_000}"` : ''}>${solid(l.color ?? x.color ?? '#1a202c')}<a:latin typeface="${esc(l.font ?? x.font ?? DEFAULT_FONT)}"/></a:rPr>`; };
  // The parts are cut where lines end; their text is made safe before, so a line end in it is a real one.
  const cut = (to ? shown : (partsOfText(x, shown) ?? [{ text: shown, look: {} }]).map((p) => p.text.split('\n').map((l) => (l ? `<a:r>${part(p.look)}<a:t>${esc(l)}</a:t></a:r>` : '')).join('\n')).join('')).split('\n');
  const own = new Map(to ? [] : x.paras), marks = marksOf(to ? undefined : x.paras, shown), lines = cut.map((l, k) => `<a:p>${paraXml(own.get(k), algn, still)}${still && marks[k] ? `<a:r>${part({})}<a:t>${marks[k]}\t</a:t></a:r>` : ''}${!l ? '' : to ? `<a:fld id="{8A1C0F5E-0B0B-4B1A-9B0B-${String(n).padStart(12, '0')}}" type="TxLink"><a:rPr ${look}>${inner}</a:rPr><a:t>${esc(l)}</a:t></a:fld>` : l}<a:endParaRPr ${look}>${inner}</a:endParaRPr></a:p>`);
  return `<xdr:sp macro="" textlink="${esc(to)}"><xdr:nvSpPr><xdr:cNvPr id="${n + 1}" name="${box ? 'TextBox' : 'Shape'} ${n}"/><xdr:cNvSpPr${box ? ' txBox="1"' : ''}/></xdr:nvSpPr><xdr:spPr><a:xfrm${x.turn ? ` rot="${x.turn * 60000}"` : ''}><a:off x="${Math.round(x.x * 9525)}" y="${Math.round(x.y * 9525)}"/><a:ext cx="${Math.round(x.w * 9525)}" cy="${Math.round(x.h * 9525)}"/></a:xfrm><a:prstGeom prst="${SHAPE_PRESETS[x.shape]}"><a:avLst/></a:prstGeom>${solid(x.fill)}${edge()}</xdr:spPr><xdr:txBody><a:bodyPr vertOverflow="clip" horzOverflow="clip" wrap="square" lIns="76200" tIns="47625" rIns="76200" bIns="47625" rtlCol="0" anchor="${{ top: 't', middle: 'ctr', bottom: 'b' }[x.v ?? 'top']}"/><a:lstStyle/>${lines.join('')}</xdr:txBody></xdr:sp>`;
}

/** Lighter and darker forms of a colour, as Office says them. */
function shaded(hex: string, e: El): string {
  const at = (n: string) => { const v = child(e, n)?.attrs.val; return v === undefined ? undefined : Number(v) / 100_000; }, rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number], max = Math.max(...rgb), min = Math.min(...rgb), d = max - min;
  const mod = at('lumMod'), off = at('lumOff'), shade = at('shade'), tint = at('tint'); let out: number[] = rgb;
  if (mod !== undefined || off !== undefined) {
    const l = (max + min) / 2, sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0, hue = !d ? 0 : max === rgb[0] ? ((rgb[1] - rgb[2]) / d + 6) % 6 : max === rgb[1] ? (rgb[2] - rgb[0]) / d + 2 : (rgb[0] - rgb[1]) / d + 4, l2 = Math.min(1, Math.max(0, l * (mod ?? 1) + (off ?? 0))), a = sat * Math.min(l2, 1 - l2);
    out = [0, 8, 4].map((n) => { const k = (n + hue * 2) % 12; return l2 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); });
  }
  if (shade !== undefined) out = out.map((v) => v * shade); if (tint !== undefined) out = out.map((v) => 1 - (1 - v) * tint);
  return `#${out.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;
}
const said = (e: El | undefined) => (e ? textOf(e) : '');
const THEME = ['bg1', 'tx1', 'bg2', 'tx2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'], NAMED: Record<string, string> = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00' };
/** The colour inside a filling, or nothing when it is of a kind that says none. */
export function colorIn(e: El | undefined, theme: string[]): string | undefined {
  for (const c of e?.children ?? []) {
    const v = c.attrs.val ?? '', i = THEME.indexOf(v.replace('lt', 'bg').replace('dk', 'tx')), hex = c.name === 'srgbClr' ? v : c.name === 'schemeClr' ? theme[i] : c.name === 'sysClr' ? c.attrs.lastClr : c.name === 'prstClr' ? NAMED[v]?.slice(1) ?? '000000' : undefined;
    if (hex && /^[0-9a-f]{6}$/i.test(hex)) return shaded(`#${hex.toLowerCase()}`, c);
  }
  return undefined;
}

interface Words { text: string; look: PartLook | null }
/** Nothing when it is no shape Baobab can show. `lost` says whether some of its look was left out. */
export function readShape(sp: El, at: { x: number; y: number; w: number; h: number }, theme: string[], /** For a part of a group: how it stands in the end. */ how?: PartOfGroup['how']): { shape: Omit<Shape, 'id'>; lost: boolean } | null {
  const pr = child(sp, 'spPr'), style = child(sp, 'style'), preset = child(pr, 'prstGeom')?.attrs.prst ?? '', rod = /^(line|straightConnector1|(bent|curved)Connector\d)$/.test(preset), kind = PRESET_SHAPES[preset] ?? NEAR_SHAPES[preset] ?? (rod ? 'rect' : undefined); if (!pr || !kind) return null;
  const frame = child(pr, 'xfrm')?.attrs ?? {}, turn = ((Math.round(how ? how.turn : Number(frame.rot ?? 0) / 60_000) % 360) + 360) % 360, flip = how ? [how.flipH, how.flipV] : [frame.flipH, frame.flipV].map((v) => v === '1' || v === 'true'), effects = child(pr, 'effectLst')?.children.filter((g) => g.name !== '#text') ?? [];
  const bent = bendOf(preset, turn), about = child(child(sp, 'nvCxnSpPr'), 'cNvCxnSpPr'), hung = !!(child(about, 'stCxn') || child(about, 'endCxn')), moved = !!child(child(pr, 'prstGeom'), 'avLst')?.children.some((g) => g.name === 'gd' && !(bent && Math.abs(Number(g.attrs.fmla?.split(' ').pop()) - 50_000) < 4000));
  // One with corners of its own that hangs on something finds its way again.
  const seeks = !!bent && bent.bend === 'elbow' && hung && (bent.simpler || moved);
  let lost = (!PRESET_SHAPES[preset] && !/^(line|straightConnector1)$/.test(preset) && (!bent || (bent.simpler && !seeks))) || (!rod && flip.some(Boolean)) || (moved && !seeks) || effects.some((g) => g.name !== 'outerShdw');
  const paint = (e: El | undefined, ref: string): string | undefined => { if (child(e, 'noFill')) return undefined; const own = colorIn(child(e, 'solidFill'), theme); if (own) return own; const grad = child(e, 'gradFill'); if (grad) { lost = true; return colorIn(find(grad, 'gs'), theme); } const r = child(style, ref); return r && r.attrs.idx !== '0' ? colorIn(r, theme) : undefined; };
  const ln = child(pr, 'ln'), body = child(sp, 'txBody'), box = child(child(sp, 'nvSpPr'), 'cNvSpPr')?.attrs.txBox === '1', ps = all(body, 'p'), runs = ps.flatMap((p) => p.children.filter((r) => r.name === 'r' || r.name === 'fld')), looks = runs.map((r) => { const l = child(r, 'rPr'); return { size: Number(l?.attrs.sz ?? 1100) / 100, b: l?.attrs.b === '1' ? 1 as const : undefined, i: l?.attrs.i === '1' ? 1 as const : undefined, u: (l?.attrs.u ?? 'none') === 'none' ? undefined : 1 as const, s: (l?.attrs.strike ?? 'noStrike') === 'noStrike' ? undefined : 1 as const, up: (Math.sign(parseFloat(l?.attrs.baseline ?? '0')) || undefined) as 1 | -1 | undefined, color: colorIn(child(l, 'solidFill'), theme) ?? colorIn(child(style, 'fontRef'), theme), font: cleanFont(child(l, 'latin')?.attrs.typeface) ?? undefined }; }), first = looks[0];
  const parts = ps.flatMap((p, n): Words[] => [...(n ? [{ text: '\n', look: null }] : []), ...p.children.flatMap((r): Words[] => (r.name === 'br' ? [{ text: '\n', look: null }] : r.name === 'r' || r.name === 'fld' ? [{ text: said(child(r, 't')), look: looks[runs.indexOf(r)]! as PartLook }] : []))]), text = parts.map((p) => p.text).join(''), whole = partsOfWords(parts, { ...(first?.color ? { color: first.color } : {}) }), link = /^(?:(.+)!)?\$?([A-Z]+)\$?(\d+)$/.exec(sp.attrs.textlink ?? '');
  const shadow = effects.some((g) => g.name === 'outerShdw') ? 1 : undefined, dashed = child(ln, 'prstDash')?.attrs.val ?? 'solid', dash = dashed === 'solid' ? undefined : /dot$/i.test(dashed) && !/dash/i.test(dashed) ? 'dot' : 'dash', lineW = Number(ln?.attrs.w ?? 12700) / 12700, line = paint(ln, 'lnRef');
  const was = at, side = [...flip];
  if (rod && turn) {
    // A turned line is a line between two other places.
    if (!how && onItsSide(turn)) at = { x: at.x + (at.w - at.h) / 2, y: at.y + (at.h - at.w) / 2, w: at.h, h: at.w };
    const a = (turn * Math.PI) / 180, dx = (at.w / 2) * (flip[0] ? 1 : -1), dy = (at.h / 2) * (flip[1] ? 1 : -1), x = dx * Math.cos(a) - dy * Math.sin(a), y = dx * Math.sin(a) + dy * Math.cos(a);
    at = { x: at.x + at.w / 2 - Math.abs(x), y: at.y + at.h / 2 - Math.abs(y), w: 2 * Math.abs(x), h: 2 * Math.abs(y) }; flip[0] = x > 0.01; flip[1] = y > 0.01;
  }
  if (rod) {
    // A line gets room around it, so that it can be taken hold of.
    if (!line) return null; const flat = at.h < 8, tall = !flat && at.w < 8, way = flat ? 'flat' : tall ? 'tall' : flip[0] !== flip[1] ? 'up' : 'down', back = tall ? flip[1] : flip[0], tip = (n: string) => ((child(ln, n)?.attrs.type ?? 'none') === 'none' ? undefined : 1), [a, b] = back ? ['tailEnd', 'headEnd'] : ['headEnd', 'tailEnd'];
    if (bent || hung) {
      // It keeps its direction, as its beginning and its end may hang on something.
      const [w, h] = !how && onItsSide(turn) ? [was.h, was.w] : [was.w, was.h], [x, y] = turned((w / 2) * (side[0] ? 1 : -1), (h / 2) * (side[1] ? 1 : -1), turn), cx = was.x + was.w / 2, cy = was.y + was.h / 2, even = (v: number) => (Math.abs(v) < 1 ? 0 : v);
      return { shape: cleanShape({ ...rodAt([cx + even(x), cy + even(y)], [cx - even(x), cy - even(y)]), ...(bent ? { bend: bent.bend, axes: bent.axes, ...(seeks ? { around: 1 as const } : {}) } : {}), line, lineW, dash, shadow, start: tip('headEnd'), end: tip('tailEnd') }), lost };
    }
    return { shape: cleanShape({ x: Math.max(0, tall ? at.x + at.w / 2 - 8 : at.x), y: Math.max(0, flat ? at.y + at.h / 2 - 8 : at.y), w: tall ? 16 : at.w, h: flat ? 16 : at.h, way, line, lineW, dash, shadow, start: tip(a!), end: tip(b!) }), lost };
  }
  if (!how && onItsSide(turn)) at = { x: Math.max(0, at.x + (at.w - at.h) / 2), y: Math.max(0, at.y + (at.h - at.w) / 2), w: at.h, h: at.w };
  // The place of the first line with words is that of the whole text, and a new line within a paragraph has no mark of its own.
  const placed = (p: El) => ({ ctr: 'center', r: 'right', just: 'justify', dist: 'justify' } as Record<string, 'center' | 'right' | 'justify' | undefined>)[child(p, 'pPr')?.attrs.algn ?? ''] ?? 'left' as const, filled = ps.filter((p) => p.children.some((r) => said(child(r, 't')))), first1 = filled[0] ?? ps[0], usual = first1 && placed(first1) !== 'justify' ? placed(first1) : 'left', paras: [number, TextPara][] = []; let line1 = 0;
  for (const p of ps) { const pr1 = child(p, 'pPr'), level = Number(pr1?.attrs.lvl ?? 0), list = child(pr1, 'buNone') ? undefined : child(pr1, 'buAutoNum') ? 'number' as const : child(pr1, 'buChar') || child(pr1, 'buBlip') ? 'bullet' as const : undefined, align = placed(p) === usual ? undefined : placed(p), own: TextPara = { ...(level ? { level } : {}), ...(align ? { align } : {}) }; paras.push([line1++, { ...own, ...(list ? { list } : {}) }]); for (const r of p.children) if (r.name === 'br') paras.push([line1++, own]); }
  const shape = cleanShape({ ...at, turn, shadow, dash, shape: kind, text, ...(link ? { cell: `${link[1] ? `${link[1]}!` : ''}${link[2]}${link[3]}` } : {}), box: box ? 1 : undefined, fill: paint(pr, 'fillRef'), line, lineW, ...whole, size: first && (whole.size ?? 11), color: whole.color ?? colorIn(child(style, 'fontRef'), theme), align: usual, paras: cleanParas(paras), v: ({ ctr: 'middle', b: 'bottom' } as Record<string, string>)[child(body, 'bodyPr')?.attrs.anchor ?? ''] });
  return { shape, lost };
}
