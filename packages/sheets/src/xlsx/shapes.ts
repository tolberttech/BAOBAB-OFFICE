/** Shapes and text boxes over the cells, as Excel keeps them. */
import { cleanFont, NEAR_SHAPES, PRESET_SHAPES, SHAPE_PRESETS } from '@baobab/docs';
import { all, child, find, textOf, type El } from '@baobab/docs/xml';
import { cleanShape, DEFAULT_FONT, quoteSheet, type Shape } from '../model.ts';

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const solid = (c: string | undefined) => (c ? `<a:solidFill><a:srgbClr val="${c.slice(1).toUpperCase()}"/></a:solidFill>` : '<a:noFill/>');

/** `shown` is what the shape says now, also when it shows a cell. */
export function shapeXml(x: Shape, shown: string, home: string, n: number): string {
  const box = !x.line && !x.fill || x.box, link = x.cell && /^(?:(.+)!)?([A-Z]+)(\d+)$/.exec(x.cell), to = link ? `${link[1] ?? quoteSheet(home)}!$${link[2]}$${link[3]}` : '';
  const look = `lang="en-GB" sz="${Math.round((x.size ?? 11) * 100)}"${x.b ? ' b="1"' : ''}${x.i ? ' i="1"' : ''}`, inner = `${solid(x.color ?? '#1a202c')}<a:latin typeface="${esc(x.font ?? DEFAULT_FONT)}"/>`, algn = { left: 'l', center: 'ctr', right: 'r' }[x.align ?? 'left'];
  const lines = shown.split('\n').map((l) => `<a:p><a:pPr algn="${algn}"/>${!l ? '' : to ? `<a:fld id="{8A1C0F5E-0B0B-4B1A-9B0B-${String(n).padStart(12, '0')}}" type="TxLink"><a:rPr ${look}>${inner}</a:rPr><a:t>${esc(l)}</a:t></a:fld>` : `<a:r><a:rPr ${look}>${inner}</a:rPr><a:t>${esc(l)}</a:t></a:r>`}<a:endParaRPr ${look}>${inner}</a:endParaRPr></a:p>`);
  return `<xdr:sp macro="" textlink="${esc(to)}"><xdr:nvSpPr><xdr:cNvPr id="${n + 1}" name="${box ? 'TextBox' : 'Shape'} ${n}"/><xdr:cNvSpPr${box ? ' txBox="1"' : ''}/></xdr:nvSpPr><xdr:spPr><a:xfrm><a:off x="${Math.round(x.x * 9525)}" y="${Math.round(x.y * 9525)}"/><a:ext cx="${Math.round(x.w * 9525)}" cy="${Math.round(x.h * 9525)}"/></a:xfrm><a:prstGeom prst="${SHAPE_PRESETS[x.shape]}"><a:avLst/></a:prstGeom>${solid(x.fill)}<a:ln w="${Math.round((x.lineW ?? 1) * 12700)}">${solid(x.line)}</a:ln></xdr:spPr><xdr:txBody><a:bodyPr vertOverflow="clip" horzOverflow="clip" wrap="square" lIns="76200" tIns="47625" rIns="76200" bIns="47625" rtlCol="0" anchor="${{ top: 't', middle: 'ctr', bottom: 'b' }[x.v ?? 'top']}"/><a:lstStyle/>${lines.join('')}</xdr:txBody></xdr:sp>`;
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
function colorIn(e: El | undefined, theme: string[]): string | undefined {
  for (const c of e?.children ?? []) {
    const v = c.attrs.val ?? '', i = THEME.indexOf(v.replace('lt', 'bg').replace('dk', 'tx')), hex = c.name === 'srgbClr' ? v : c.name === 'schemeClr' ? theme[i] : c.name === 'sysClr' ? c.attrs.lastClr : c.name === 'prstClr' ? NAMED[v]?.slice(1) ?? '000000' : undefined;
    if (hex && /^[0-9a-f]{6}$/i.test(hex)) return shaded(`#${hex.toLowerCase()}`, c);
  }
  return undefined;
}

/** Nothing when it is no shape Baobab can show. `lost` says whether some of its look was left out. */
export function readShape(sp: El, at: { x: number; y: number; w: number; h: number }, theme: string[]): { shape: Omit<Shape, 'id'>; lost: boolean } | null {
  const pr = child(sp, 'spPr'), style = child(sp, 'style'), preset = child(pr, 'prstGeom')?.attrs.prst ?? '', kind = PRESET_SHAPES[preset] ?? NEAR_SHAPES[preset]; if (!pr || !kind) return null;
  let lost = !PRESET_SHAPES[preset] || !!Number(child(pr, 'xfrm')?.attrs.rot ?? 0) || !!child(child(pr, 'prstGeom'), 'avLst')?.children.some((g) => g.name === 'gd') || !!child(pr, 'effectLst')?.children.some((g) => g.name !== '#text');
  const paint = (e: El | undefined, ref: string): string | undefined => { if (child(e, 'noFill')) return undefined; const own = colorIn(child(e, 'solidFill'), theme); if (own) return own; const grad = child(e, 'gradFill'); if (grad) { lost = true; return colorIn(find(grad, 'gs'), theme); } const r = child(style, ref); return r && r.attrs.idx !== '0' ? colorIn(r, theme) : undefined; };
  const ln = child(pr, 'ln'), body = child(sp, 'txBody'), box = child(child(sp, 'nvSpPr'), 'cNvSpPr')?.attrs.txBox === '1', ps = all(body, 'p'), runs = ps.flatMap((p) => p.children.filter((r) => r.name === 'r' || r.name === 'fld')), looks = runs.map((r) => { const l = child(r, 'rPr'); return { size: Number(l?.attrs.sz ?? 1100) / 100, b: l?.attrs.b === '1', i: l?.attrs.i === '1', color: colorIn(child(l, 'solidFill'), theme), font: cleanFont(child(l, 'latin')?.attrs.typeface) ?? undefined }; }), first = looks[0];
  if (looks.some((l) => JSON.stringify(l) !== JSON.stringify(first))) lost = true;
  const text = ps.map((p) => p.children.map((r) => (r.name === 'br' ? '\n' : r.name === 'r' || r.name === 'fld' ? said(child(r, 't')) : '')).join('')).join('\n'), link = /^(?:(.+)!)?\$?([A-Z]+)\$?(\d+)$/.exec(sp.attrs.textlink ?? '');
  const shape = cleanShape({ ...at, shape: kind, text, ...(link ? { cell: `${link[1] ? `${link[1]}!` : ''}${link[2]}${link[3]}` } : {}), box: box ? 1 : undefined, fill: paint(pr, 'fillRef'), line: paint(ln, 'lnRef'), lineW: Number(ln?.attrs.w ?? 12700) / 12700, size: first?.size, b: first?.b ? 1 : undefined, i: first?.i ? 1 : undefined, color: first?.color ?? colorIn(child(style, 'fontRef'), theme), font: first?.font === DEFAULT_FONT ? undefined : first?.font, align: ({ ctr: 'center', r: 'right' } as Record<string, string>)[child(ps[0], 'pPr')?.attrs.algn ?? ''], v: ({ ctr: 'middle', b: 'bottom' } as Record<string, string>)[child(body, 'bodyPr')?.attrs.anchor ?? ''] });
  return { shape, lost };
}
