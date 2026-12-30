/** Writes Excel files, with the results of formulas, so that programs which do not calculate can show them too. */
import { strToU8, zipSync } from 'fflate';
import { imageType } from '@baobab/docs';
import { partsOfText, type PartLook } from '../runs.ts';
import { boxOf, shapeXml } from './shapes.ts';
import { lookOut } from '@baobab/docs/picturexml';
import { type Book, type Group, type SheetView } from '../book.ts';
import { CHART_COLORS, chartData } from '../chart.ts';
import { tablesAs, tableText, tokens } from '../formula.ts';
import { address, chartCan, inside, cleanStyle, COL_WIDTH, colName, parseAddress, parseRange, quoteSheet, rangeName, ROW_HEIGHT, styleText, TABLE_LOOKS, type Filter, type Picture, type Table, type TableLook, type Chart, type Rect, type Rule, type Scalar, type Sheet, type Style, type ListRule } from '../model.ts';
import { FUNCTIONS } from '../functions.ts';
import { ERROR_CODES, isError, readInput, valueText } from '../values.ts';

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A line of text in a cell, where Excel reads _x000D_ as a code. */
const cellText = (s: string) => esc(s.replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_'));
/** Functions added after 2007 are stored with a prefix, or Excel shows #NAME?. */
const NEWER = new Set(['CONCAT', 'TEXTJOIN', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'XLOOKUP', 'IFNA', 'XOR', 'NUMBERVALUE', 'DAYS', 'ISOWEEKNUM', 'UNICHAR', 'UNICODE', 'CEILING.MATH', 'FLOOR.MATH', 'ISFORMULA', 'TEXTBEFORE', 'TEXTAFTER', 'FORECAST.LINEAR', 'FORECAST.ETS', 'FORECAST.ETS.CONFINT', 'FORECAST.ETS.SEASONALITY', 'FORECAST.ETS.STAT', 'COVARIANCE.P', 'COVARIANCE.S', 'NORM.DIST', 'NORM.INV', 'NORM.S.DIST', 'NORM.S.INV', 'RANK.EQ', 'RANK.AVG', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.INC', 'QUARTILE.EXC', 'MODE.SNGL', 'STDEV.S', 'STDEV.P', 'VAR.S', 'VAR.P', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'LET', 'LAMBDA', 'XMATCH', 'RANDARRAY', 'TEXTSPLIT', 'VSTACK', 'HSTACK', 'TOCOL', 'TOROW', 'WRAPROWS', 'WRAPCOLS', 'TAKE', 'DROP', 'CHOOSECOLS', 'CHOOSEROWS', 'EXPAND', 'MAP', 'REDUCE', 'SCAN', 'BYROW', 'BYCOL', 'MAKEARRAY', 'MUNIT', 'ANCHORARRAY', 'SINGLE',
  ...('ACOT ACOTH AGGREGATE ARABIC ARRAYTOTEXT BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT BITOR BITRSHIFT BITXOR CEILING.PRECISE CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST COMBINA CONFIDENCE.NORM CONFIDENCE.T COT COTH CSC CSCH DECIMAL ENCODEURL ERF.PRECISE ERFC.PRECISE EXPON.DIST F.DIST F.DIST.RT F.INV F.INV.RT F.TEST FLOOR.PRECISE FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS GROUPBY HYPGEOM.DIST IMCOSH IMCOT IMCSC IMCSCH IMSEC IMSECH IMSINH IMTAN ISOMITTED LOGNORM.DIST LOGNORM.INV MODE.MULT NEGBINOM.DIST PDURATION PERCENTOF PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI PIVOTBY POISSON.DIST REGEXEXTRACT REGEXREPLACE REGEXTEST RRI SEC SECH SHEET SHEETS SKEW.P T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST TRIMRANGE VALUETOTEXT WEIBULL.DIST Z.TEST').split(' ')]);
const SHEETS = new Set(['FILTER', 'SORT']);
export function excelFormula(f: string): string {
  try { return tokens(f).map((x) => { if (x.k === 'table') return tablesAs(x.s, true); if (x.k !== 'call' || x.s.startsWith('_xlpm.')) return x.s; const n = x.s.replace(/^(?:_xlfn\.|_xlws\.)+/i, ''), up = n.toUpperCase(); return NEWER.has(up) ? `_xlfn.${SHEETS.has(up) ? '_xlws.' : ''}${up}` : up; }).join(''); } catch { return f; }
}

class Looks {
  fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>']; fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']; borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  formats: string[] = []; xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']; diffs: string[] = []; private ids = new Map<string, number>();
  private place(list: string[], x: string) { const i = list.indexOf(x); return i >= 0 ? i : list.push(x) - 1; }
  private font(s: Style, usual: boolean) { return `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}${s.s ? '<strike/>' : ''}${s.u ? '<u/>' : ''}${usual ? `<sz val="${s.size ?? 11}"/>` : ''}${s.color ? `<color rgb="FF${s.color.slice(1).toUpperCase()}"/>` : ''}${usual ? `<name val="${esc(s.font ?? 'Calibri')}"/><family val="2"/>` : ''}</font>`; }
  private border(s: Style) { const side = (n: string, v?: string) => { if (!v) return `<${n}/>`; const [kind, c] = v.split(' ') as [string, string]; return `<${n} style="${kind}"><color rgb="FF${c.slice(1).toUpperCase()}"/></${n}>`; }; return `<border>${side('left', s.bl)}${side('right', s.br)}${side('top', s.bt)}${side('bottom', s.bb)}<diagonal/></border>`; }
  /** `open` is for cells that may be filled in on a locked sheet. */
  id(raw: Style | undefined, open = false): number {
    const { runs: _r, ...s } = cleanStyle(raw), k = styleText(s) + (open ? '!' : ''); if (k === '{}') return 0;
    const before = this.ids.get(k); if (before !== undefined) return before;
    const font = this.place(this.fonts, this.font(s, true)), fill = s.fill ? this.place(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>`) : 0, border = this.place(this.borders, this.border(s)), nf = s.nf ? 164 + this.place(this.formats, s.nf) : 0;
    const align = s.h || s.v || s.wrap || s.indent ? `<alignment${s.h ? ` horizontal="${s.h}"` : s.indent ? ' horizontal="left"' : ''}${s.v && s.v !== 'bottom' ? ` vertical="${s.v === 'middle' ? 'center' : 'top'}"` : ''}${s.wrap ? ' wrapText="1"' : ''}${s.indent ? ` indent="${s.indent}"` : ''}/>` : '';
    const id = this.xfs.push(`<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${nf ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}${align ? ' applyAlignment="1"' : ''}${open ? ' applyProtection="1"' : ''}${align || open ? `>${align}${open ? '<protection locked="0"/>' : ''}</xf>` : '/>'}`) - 1;
    this.ids.set(k, id); return id;
  }
  /** The looks of tables, which Excel keeps by name. */
  tables = new Set<TableLook>();
  private tableStyles() {
    const dxf = (font: string, fill: string, border = '') => this.place(this.diffs, `<dxf>${font ? `<font>${font}</font>` : ''}${fill ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${fill}"/><bgColor rgb="FF${fill}"/></patternFill></fill>` : ''}${border ? `<border><left/><right/>${border}</border>` : ''}</dxf>`), up = (c: string) => c.slice(1).toUpperCase(), edge = (side: string, c: string) => `<${side} style="thin"><color rgb="FF${c}"/></${side}>`;
    return [...this.tables].map((k) => { const [head, band] = TABLE_LOOKS[k], line = up(head || '#64748b'), list = [['wholeTable', dxf('', '', `${edge('top', line)}${edge('bottom', line)}`)], ['headerRow', head ? dxf('<b/><color rgb="FFFFFFFF"/>', up(head)) : dxf('<b/>', '', `<top/>${edge('bottom', line)}`)], ['totalRow', dxf('<b/>', '', `${edge('top', line)}<bottom/>`)], ['secondRowStripe', dxf('', up(band))]]; return `<tableStyle name="Baobab ${k}" pivot="0" count="${list.length}">${list.map(([t, id]) => `<tableStyleElement type="${t}" dxfId="${id}"/>`).join('')}</tableStyle>`; });
  }
  diff(raw: Style): number { const s = cleanStyle(raw); return this.place(this.diffs, `<dxf>${this.font(s, false)}${s.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/><bgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/></patternFill></fill>` : ''}</dxf>`); }
  xml() {
    const styles = this.tableStyles(), list = (n: string, x: string[]) => `<${n} count="${x.length}">${x.join('')}</${n}>`;
    return `${HEAD}<styleSheet xmlns="${NS}">${this.formats.length ? list('numFmts', this.formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`)) : ''}${list('fonts', this.fonts)}${list('fills', this.fills)}${list('borders', this.borders)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list('cellXfs', this.xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${list('dxfs', this.diffs)}${styles.length ? list('tableStyles', styles) : ''}</styleSheet>`;
  }
}

/** A1# and @ have names of their own in the file, and so do the names LET and LAMBDA give. */
function operators(f: string, names: Map<string, 'name' | 'table'>): string {
  const t = tokens(f), out = t.map((x) => x.s), local = t.some((x) => x.k === 'call' && /^(?:LET|LAMBDA)$/i.test(x.s)), taking = t.some((x) => x.k === 'call' && /^(?:GROUPBY|PIVOTBY|BYROW|BYCOL|MAP|REDUCE|SCAN|MAKEARRAY)$/i.test(x.s));
  // SUM in GROUPBY(A1:A9,B1:B9,SUM) is a function handed over. A name that LET or LAMBDA gives stands there twice.
  const handed = (s: string) => taking && !!FUNCTIONS[s.toUpperCase()] && t.filter((y) => y.k === 'name' && y.s.toUpperCase() === s.toUpperCase()).length === 1;
  t.forEach((x, i) => {
    if (x.k === 'name' && names.get(x.s.toUpperCase()) === 'table') out[i] = `${x.s}[]`;
    if (x.k === 'name' && !names.has(x.s.toUpperCase()) && handed(x.s)) { out[i] = `_xleta.${x.s.toUpperCase()}`; return; }
    if (x.k === 'call' && local && !names.has(x.s.toUpperCase()) && !FUNCTIONS[x.s.replace(/^(?:_xlfn\.|_xlws\.)+/i, '').toUpperCase()]) out[i] = `_xlpm.${x.s}`;
    if (x.k === 'name' && local && !names.has(x.s.toUpperCase()) && !/^(?:true|false)$/i.test(x.s)) out[i] = `_xlpm.${x.s}`;
    if (x.k !== 'op') return;
    if (x.s === '#') { out[i - 1] = `_xlfn.ANCHORARRAY(${out[i - 1]}`; out[i] = ')'; }
    if (x.s === '@') { let j = i + 1; while (t[j]?.k === 'space') j++; let depth = 0; if (t[j]?.k === 'call') j++; if (t[j]?.s === '(') do { if (t[j]!.s === '(') depth++; if (t[j]!.s === ')') depth--; j++; } while (depth && t[j]); else { j++; if (t[j]?.s === ':') j += 2; } out[i] = '_xlfn.SINGLE('; out[j - 1] += ')'; }
  });
  return out.join('');
}
const ARRAY_META = `${HEAD}<metadata xmlns="${NS}" xmlns:xda="http://schemas.microsoft.com/office/spreadsheetml/2017/dynamicarray"><metadataTypes count="1"><metadataType name="XLDAPR" minSupportedVersion="120000" copy="1" pasteAll="1" pasteValues="1" merge="1" splitFirst="1" rowColShift="1" clearFormats="1" clearComments="1" assign="1" coerce="1" cellMeta="1"/></metadataTypes><futureMetadata name="XLDAPR" count="1"><bk><extLst><ext uri="{bdbb8cdc-fa1e-496e-a857-3c3f30c029c3}"><xda:dynamicArrayProperties fDynamic="1" fCollapsed="0"/></ext></extLst></bk></futureMetadata><cellMetadata count="1"><bk><rc t="1" v="0"/></bk></cellMetadata></metadata>`;

/** `values` writes what is seen instead of the formulas, for programs that lack some of the functions. `results: false` leaves out what formulas work out to, so that the program opening the file has to calculate. */
export function exportXlsx(book: Book, { results = true, values = false, assets }: { results?: boolean; values?: boolean; /** The bytes of the pictures, by the name of each. */ assets?: Map<string, Uint8Array> } = {}): Uint8Array {
  const w = book.toWorkbook(results), known = new Map<string, 'name' | 'table'>([...Object.keys(w.names).map((n) => [n.toUpperCase(), 'name'] as const), ...book.tables.map((t) => [t.name.toUpperCase(), 'table'] as const)]), looks = new Looks(), files: Record<string, Uint8Array> = {}, types: string[] = [], put = (path: string, xml: string, type?: string) => { files[path] = strToU8(xml); if (type) types.push(`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`); };
  const strings = new Map<string, number>(), bodies: string[] = []; let uses = 0, charts = 0, arrays = false, tabled = 0;
  const str = (s: string, st: Style = {}) => { uses++; const parts = partsOfText(st, s), body = parts ? parts.map((p) => partXml(p, st)).join('') : `<t xml:space="preserve">${cellText(s)}</t>`; let i = strings.get(body); if (i === undefined) { strings.set(body, i = strings.size); bodies.push(body); } return i; };
  const media = new Map<string, string>(), mediaOf = (id: string) => { let path = media.get(id); const bytes = assets?.get(id), type = bytes && imageType(bytes); if (path === undefined && bytes && type) { media.set(id, path = `media/image${media.size + 1}.${type.slice(6)}`); files[`xl/${path}`] = bytes; } return path; };
  w.sheets.forEach((s, n) => {
    const pictures = (s.pictures ?? []).flatMap((p) => { const path = mediaOf(p.asset); return path ? [{ p, path }] : []; }), shapes = s.shapes ?? [], drawn = s.charts.length + pictures.length + shapes.length > 0;
    const view = book.order[n]!, tables = (s.tables ?? []).map((t) => ({ t, q: parseRange(t.range)!, no: ++tabled }));
    // Excel refuses a file in which a heading differs from the name of its column.
    for (const { t, q } of tables) book.places.table!({ id: t.id })?.cols.forEach((c, i) => { const a = address(q.r1, q.c1 + i), { f: _f, c: _c, ...cell } = s.cells[a] ?? {}; s.cells[a] = { ...cell, v: c.name }; });
    // Rules cannot use the names of tables there.
    for (const x of [...s.rules, ...s.lists]) { const p = parseRange(x.range)!, plain = (f: string | undefined) => (f?.startsWith('=') ? `=${book.withoutTables(f.slice(1), view, { r: p.r1, c: p.c1 })}` : f); if (x.a !== undefined) x.a = plain(x.a)!; if (x.b !== undefined) x.b = plain(x.b)!; if ('list' in x && x.list) x.list = plain(x.list)!; }
    const notes = new Map<string, { r: number; c: number; text: string; who: string }>(), at = `xl/worksheets/_rels/sheet${n + 1}.xml.rels`;
    // What a formula fills beside itself is written too, for programs that do not work it out.
    const own = new Map<string, string>(), sparks: SparkLine[] = [];
    for (const [a, cell] of Object.entries(s.cells)) if (cell.f !== undefined && /^SPARKLINE\(/i.test(cell.f)) {
      const from = /^SPARKLINE\(\s*((?:(?:'(?:[^']|'')+'|[\p{L}\p{N}_.]+)!)?\$?[A-Z]+\$?\d+(?::\$?[A-Z]+\$?\d+)?)\s*[,)]/iu.exec(cell.f)?.[1], p = parseAddress(a)!, spark = book.drawnIn(view, p.r, p.c)?.spark;
      delete cell.f; delete cell.c; if (from && spark) sparks.push({ a, from: from.includes('!') ? from : `${quoteSheet(s.name)}!${from}`, kind: spark.kind, color: spark.color });
    }
    for (const [a, cell] of Object.entries(s.cells)) if (cell.f !== undefined) { const p = parseAddress(a)!, q = book.fills(view, p.r, p.c), plain = values || /\b(?:GET)?PIVOT(?:DATA)?\(/i.test(cell.f); if (plain) { delete cell.f; if (cell.c !== undefined) { cell.v = cell.c; delete cell.c; } } if (q) { if (!plain) { own.set(a, rangeName(q)); arrays = true; } if (results || plain) for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) { const k = address(r, c), v = book.value(view, r, c), st = book.style(view, r, c); if (k === a) { if (Object.keys(st).length) cell.s = st; if (plain) { if (v === null) delete cell.v; else cell.v = isError(v) ? v.code : v; } } else s.cells[k] = { ...(v !== null ? { v: isError(v) ? v.code : v } : {}), ...(Object.keys(st).length ? { s: st } : {}) }; } } else if (plain && cell.v === undefined) { const v = book.value(view, p.r, p.c); if (v !== null) cell.v = isError(v) ? v.code : v; } }
    for (const x of s.notes ?? []) { const p = parseAddress(x.cell)!, was = notes.get(x.cell); notes.set(x.cell, { ...p, who: was?.who ?? x.name, text: `${was ? `${was.text}\n` : ''}${x.name ? `${x.name}:\n` : ''}${x.text}` }); }
    const drawing = `${drawn ? '<drawing r:id="rId1"/>' : ''}${notes.size ? `<legacyDrawing r:id="rId${drawn ? 3 : 2}"/>` : ''}${tables.length ? `<tableParts count="${tables.length}">${tables.map((_, i) => `<tablePart r:id="rId${(drawn ? 1 : 0) + (notes.size ? 2 : 0) + i + 1}"/>`).join('')}</tableParts>` : ''}`;
    if (notes.size) { put(`xl/comments${n + 1}.xml`, commentsXml([...notes.values()]), 'spreadsheetml.comments'); files[`xl/drawings/vmlDrawing${n + 1}.vml`] = strToU8(boxes([...notes.values()], n + 1)); }
    put(`xl/worksheets/sheet${n + 1}.xml`, sheetXml(s, view, looks, str, drawing, own, known, n === w.sheets.findIndex((x) => !x.hidden), sparks), 'spreadsheetml.worksheet');
    const links = [...(drawn ? [['drawing', `../drawings/drawing${n + 1}.xml`]] : []), ...(notes.size ? [['comments', `../comments${n + 1}.xml`], ['vmlDrawing', `../drawings/vmlDrawing${n + 1}.vml`]] : []), ...tables.map((x) => ['table', `../tables/table${x.no}.xml`])];
    for (const { t, q, no } of tables) { looks.tables.add(t.look); put(`xl/tables/table${no}.xml`, tableXml(book, s, t, q, no, known), 'spreadsheetml.table'); }
    if (links.length) put(at, rels(links));
    if (!drawn) return;
    const live = book.charts(view).filter((c) => c.q), first = charts;
    put(`xl/drawings/drawing${n + 1}.xml`, `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${live.map((c, i) => anchor(c, view, i + 1)).join('')}${pictures.map(({ p }, i) => pictureXml(p, view, live.length + i + 1)).join('')}${shapes.map((x, i) => { const on = x.cell ? book.cellOf(view, x.cell) : null; return placed(boxOf(x), view, shapeXml(x, on ? book.text(on.sheet, on.r, on.c) : x.text, s.name, live.length + pictures.length + i + 1, (id) => { const k = shapes.findIndex((o) => o.id === id); return k < 0 ? undefined : { n: live.length + pictures.length + k + 1, shape: shapes[k]!.shape }; })); }).join('')}</xdr:wsDr>`, 'drawing');
    put(`xl/drawings/_rels/drawing${n + 1}.xml.rels`, rels([...live.map((_, i) => ['chart', `../charts/chart${first + i + 1}.xml`]), ...pictures.map((x) => ['image', `../${x.path}`])]));
    for (const c of live) put(`xl/charts/chart${++charts}.xml`, chartXml(book, c.on, c.q!, c), 'drawingml.chart');
  });
  const names = [...Object.entries(w.names).map(([n, f]) => `<definedName name="${esc(n)}">${esc(excelFormula(operators(f, known)))}</definedName>`), ...w.sheets.flatMap((s, i) => { const q = s.filter && !ofTable(s) && parseRange(s.filter.range); return q ? [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(`${quoteSheet(s.name)}!${fixed(q)}`)}</definedName>`] : []; })];
  put('xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><workbookPr defaultThemeVersion="124226"/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000" activeTab="${Math.max(0, w.sheets.findIndex((s) => !s.hidden))}"/></bookViews><sheets>${w.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${names.length ? `<definedNames>${names.join('')}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`, 'spreadsheetml.sheet.main');
  put('xl/_rels/workbook.xml.rels', rels([...w.sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`] as [string, string]), ['styles', 'styles.xml'], ['sharedStrings', 'sharedStrings.xml'], ...(arrays ? [['sheetMetadata', 'metadata.xml'] as [string, string]] : [])]));
  if (arrays) put('xl/metadata.xml', ARRAY_META, 'spreadsheetml.sheetMetadata');
  put('xl/styles.xml', looks.xml(), 'spreadsheetml.styles');
  put('xl/sharedStrings.xml', `${HEAD}<sst xmlns="${NS}" count="${uses}" uniqueCount="${strings.size}">${bodies.map((b) => `<si>${b}</si>`).join('')}</sst>`, 'spreadsheetml.sharedStrings');
  files['docProps/core.xml'] = strToU8(`${HEAD}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(w.meta.title)}</dc:title></cp:coreProperties>`);
  files['_rels/.rels'] = strToU8(`${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  files['[Content_Types].xml'] = strToU8(`${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/><Default Extension="xml" ContentType="application/xml"/>${[...new Set([...media.values()].map((x) => x.split('.').pop()!))].map((x) => `<Default Extension="${x}" ContentType="image/${x}"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${types.join('')}</Types>`);
  return zipSync(files, { level: 6, mtime: new Date('2000-01-01T12:00:00') });
}
const rels = (list: [string, string][] | string[][]) => `${HEAD}<Relationships xmlns="${PKG}/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const fixed = (q: Rect) => { const p = (r: number, c: number) => `$${colName(c)}$${r + 1}`; return q.r1 === q.r2 && q.c1 === q.c2 ? p(q.r1, q.c1) : `${p(q.r1, q.c1)}:${p(q.r2, q.c2)}`; };

function sheetXml(s: Sheet, view: SheetView, looks: Looks, str: (s: string, st?: Style) => number, drawing: string, own: Map<string, string>, known: Map<string, 'name' | 'table'>, active: boolean, sparks: SparkLine[]): string {
  const rows = new Map<number, string[]>(); let right = 0;
  // Cells that may be filled in on a locked sheet say so themselves, also the empty ones.
  const open = (r: number, c: number) => !!view.protect?.some((q) => inside(q, r, c)), whole = (c: number) => !!view.protect?.some((q) => q.c1 <= c && q.c2 >= c && q.r1 === 0 && q.r2 >= s.rows - 1); let left = 50_000;
  for (const q of view.protect ?? []) if (q.r1 > 0 || q.r2 < s.rows - 1) for (let r = q.r1; r <= q.r2 && left > 0; r++) for (let c = q.c1; c <= q.c2; c++, left--) s.cells[address(r, c)] ??= {}; else for (let c = q.c1; c <= q.c2; c++) s.colInfo[c] ??= {};
  const value = (v: Scalar) => (typeof v === 'number' ? ['', String(v)] : typeof v === 'boolean' ? [' t="b"', v ? '1' : '0'] : null);
  // Excel wants the cells of a row from left to right.
  for (const { a, r, c, cell } of Object.entries(s.cells).map(([a, cell]) => ({ a, cell, ...parseAddress(a)! })).sort((x, y) => x.r - y.r || x.c - y.c)) {
    const style = cell.s || view.protect ? looks.id(cell.s, open(r, c)) : 0, st = style ? ` s="${style}"` : ''; right = Math.max(right, c);
    let x: string;
    if (cell.f !== undefined) {
      const v = cell.c, plain = v === undefined ? null : value(v), bad = typeof v === 'string' && /^#[A-Z/0-9]+[!?]?$/.test(v) && (ERROR_CODES as string[]).concat('#CYCLE!', '#SPILL!').includes(v);
      const [t, val] = v === undefined ? ['', ''] : plain ?? (bad ? [' t="e"', (ERROR_CODES as string[]).includes(v as string) ? v as string : '#VALUE!'] : [' t="str"', cellText(v as string)]);
      const q = own.get(a);
      x = `<c r="${a}"${st}${t}${q ? ' cm="1"' : ''}><f${q ? ` t="array" ref="${q}"` : ''}>${esc(excelFormula(operators(cell.f, known)))}</f>${v === undefined ? '' : `<v>${val}</v>`}</c>`;
    } else if (cell.v !== undefined) { const plain = value(cell.v); x = plain ? `<c r="${a}"${st}${plain[0]}><v>${plain[1]}</v></c>` : `<c r="${a}"${st} t="s"><v>${str(cell.v as string, cell.s)}</v></c>`; } else x = `<c r="${a}"${st}/>`;
    const row = rows.get(r); if (row) row.push(x); else rows.set(r, [x]);
  }
  // Excel notes a folded group on the row after it.
  const shut = (list: Group[], i: number) => (list.some((g) => g.shut && g.to + 1 === i) ? ' collapsed="1"' : ''), deep = (list: Group[]) => list.reduce((n, g) => Math.max(n, g.level), 0);
  for (const g of view.groups.cols) if (g.shut && g.to + 1 < s.cols) s.colInfo[g.to + 1] ??= {};
  const numbers = new Set([...rows.keys(), ...view.groups.rows.filter((g) => g.shut && g.to + 1 < s.rows).map((g) => g.to + 1), ...Object.keys(s.rowInfo).map(Number), ...view.filteredOut]);
  const data = [...numbers].sort((a, b) => a - b).map((r) => { const l = s.rowInfo[r], look = l?.s ? looks.id(l.s) : 0, hidden = l?.hidden || view.filteredOut.has(r); return `<row r="${r + 1}"${look ? ` s="${look}" customFormat="1"` : ''}${l?.size !== undefined ? ` ht="${(l.size * 0.75).toFixed(2)}" customHeight="1"` : ''}${l?.level ? ` outlineLevel="${l.level}"` : ''}${hidden ? ' hidden="1"' : ''}${shut(view.groups.rows, r)}>${rows.get(r)?.join('') ?? ''}</row>`; }).join('');
  const cols = Object.entries(s.colInfo).map(([i, l]) => `<col min="${Number(i) + 1}" max="${Number(i) + 1}" width="${((l.size ?? COL_WIDTH) / 7).toFixed(6)}" customWidth="1"${l.s || whole(Number(i)) ? ` style="${looks.id(l.s, whole(Number(i)))}"` : ''}${l.level ? ` outlineLevel="${l.level}"` : ''}${l.hidden ? ' hidden="1"' : ''}${shut(view.groups.cols, Number(i))}/>`).join('');
  const { rows: fr, cols: fc } = s.frozen, corner = address(fr, fc), pane = fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight';
  const q = s.filter && !ofTable(s) && parseRange(s.filter.range), filter = q ? filterXml(s.filter!) : '';
  const total = view.lefts[Math.min(right + 1, view.cols.length)] ?? 0;
  return `${HEAD}<worksheet xmlns="${NS}" xmlns:r="${REL}"><sheetPr>${s.color ? `<tabColor rgb="FF${s.color.slice(1).toUpperCase()}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView${active ? ' tabSelected="1"' : ''} workbookViewId="0">${fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${corner}" activePane="${pane}" state="frozen"/><selection pane="${pane}"/>` : ''}</sheetView></sheetViews>`
    + `<sheetFormatPr defaultColWidth="${(COL_WIDTH / 7).toFixed(6)}" defaultRowHeight="${ROW_HEIGHT * 0.75}"${deep(view.groups.rows) ? ` outlineLevelRow="${deep(view.groups.rows)}"` : ''}${deep(view.groups.cols) ? ` outlineLevelCol="${deep(view.groups.cols)}"` : ''}/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${data}</sheetData>${view.protect ? '<sheetProtection sheet="1" objects="1" scenarios="1"/>' : ''}${filter}${s.merges.length ? `<mergeCells count="${s.merges.length}">${s.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${s.rules.map((r, i) => ruleXml(r, i + 1, looks)).join('')}`
    + `${s.lists.length ? `<dataValidations count="${s.lists.length}">${s.lists.map(entryXml).join('')}</dataValidations>` : ''}`
    + `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${total > 760 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${drawing}${sparksXml(sparks)}</worksheet>`;
}

const filterXml = (f: Filter) => `<autoFilter ref="${f.range}">${Object.entries(f.keep).map(([c, v]) => `<filterColumn colId="${c}"><filters${v.includes('') ? ' blank="1"' : ''}>${v.filter(Boolean).map((x) => `<filter val="${esc(x)}"/>`).join('')}</filters></filterColumn>`).join('')}</autoFilter>`;
/** The table whose filter this is. Excel keeps that filter with the table. */
const ofTable = (s: Sheet) => (s.tables ?? []).find((t) => { const q = parseRange(t.range)!, f = s.filter && parseRange(s.filter.range); return f && f.r1 === q.r1 && f.c1 === q.c1 && f.c2 === q.c2 && f.r2 === q.r2 - (t.totals ? 1 : 0); });
function tableXml(book: Book, s: Sheet, t: Table, q: Rect, no: number, known: Map<string, 'name' | 'table'>): string {
  const cols = book.places.table!({ id: t.id })!.cols, end = q.r2 - (t.totals ? 1 : 0), file = (f: string) => esc(excelFormula(operators(f, known)));
  const col = (name: string, i: number) => {
    const c = q.c1 + i, last = s.cells[address(q.r2, c)], first = s.cells[address(q.r1 + 1, c)]?.f, whole = first !== undefined && Array.from({ length: end - q.r1 }, (_, k) => s.cells[address(q.r1 + 1 + k, c)]?.f).every((f) => f === first), how = last?.f && /^SUBTOTAL\((101|103|104|105|109),/i.exec(last.f)?.[1];
    const plain = how && last!.f!.toUpperCase() === `SUBTOTAL(${how},${tableText(t.name, 'data', [name])})`.toUpperCase(), total = !t.totals || !last ? '' : last.f !== undefined ? ` totalsRowFunction="${plain ? { 101: 'average', 103: 'count', 104: 'max', 105: 'min', 109: 'sum' }[how as '109'] : 'custom'}"` : last.v !== undefined ? ` totalsRowLabel="${esc(valueText(last.v))}"` : '';
    // Only a formula made of names is the same text in every row. Others would be read as if they belonged to the first row.
    return `<tableColumn id="${i + 1}" name="${esc(name)}"${total}>${whole && !tokens(first).some((x) => x.k === 'a1') ? `<calculatedColumnFormula>${file(first)}</calculatedColumnFormula>` : ''}${total.includes('custom') ? `<totalsRowFormula>${file(last!.f!)}</totalsRowFormula>` : ''}</tableColumn>`;
  };
  return `${HEAD}<table xmlns="${NS}" id="${no}" name="${esc(t.name)}" displayName="${esc(t.name)}" ref="${t.range}"${t.totals ? ' totalsRowCount="1"' : ' totalsRowShown="0"'}>${ofTable(s) === t ? filterXml(s.filter!) : ''}<tableColumns count="${cols.length}">${cols.map((c, i) => col(c.name, i)).join('')}</tableColumns><tableStyleInfo name="Baobab ${t.look}" showFirstColumn="0" showLastColumn="0" showRowStripes="${t.bands ? 1 : 0}" showColumnStripes="0"/></table>`;
}
const TESTS = { between: 'between', notBetween: 'notBetween', equal: 'equal', notEqual: 'notEqual', greater: 'greaterThan', less: 'lessThan', atLeast: 'greaterThanOrEqual', atMost: 'lessThanOrEqual' };
function entryXml(l: ListRule): string {
  const limit = (x = '') => { if (x.startsWith('=')) return excelFormula(x.slice(1)); const { v } = readInput(x); return typeof v === 'number' ? String(v) : `"${x.replaceAll('"', '""')}"`; }, two = l.kind && l.kind !== 'formula' && /^(between|notBetween)$/.test(l.test ?? 'between');
  const type = l.kind ? { whole: 'whole', number: 'decimal', date: 'date', length: 'textLength', formula: 'custom' }[l.kind] : 'list', words = (name: string, x: string | undefined) => (x ? ` ${name}="${esc(x.slice(0, 255))}"` : '');
  return `<dataValidation type="${type}"${l.soft ? ' errorStyle="warning"' : ''}${l.kind && l.kind !== 'formula' ? ` operator="${TESTS[l.test ?? 'between']}"` : ''} allowBlank="1" showInputMessage="1" showErrorMessage="1"${words('error', l.message)}${words('prompt', l.hint)} sqref="${l.range}"><formula1>${esc(l.kind ? limit(l.a) : l.list.startsWith('=') ? excelFormula(l.list.slice(1)) : `"${l.list.replaceAll('"', '""')}"`)}</formula1>${two ? `<formula2>${esc(limit(l.b))}</formula2>` : ''}</dataValidation>`;
}
/** Small charts in cells. Excel keeps them beside the cells, not in them. */
const X14 = 'http://schemas.microsoft.com/office/spreadsheetml/2009/9/main';
export interface SparkLine { a: string; from: string; kind: 'line' | 'column' | 'winloss'; color: string }
const sparksXml = (list: SparkLine[]) => (list.length ? `<extLst><ext uri="{05C60535-1F16-4fd2-B633-F4F36F0B64E0}" xmlns:x14="${X14}"><x14:sparklineGroups xmlns:xm="http://schemas.microsoft.com/office/excel/2006/main">${list.map((x) => `<x14:sparklineGroup${x.kind === 'line' ? '' : ` type="${x.kind === 'column' ? 'column' : 'stacked'}"`} displayEmptyCellsAs="gap"${x.kind === 'line' ? '' : ' negative="1"'}><x14:colorSeries rgb="FF${x.color.slice(1).toUpperCase()}"/><x14:colorNegative rgb="FFC0392B"/><x14:sparklines><x14:sparkline><xm:f>${esc(x.from)}</xm:f><xm:sqref>${x.a}</xm:sqref></x14:sparkline></x14:sparklines></x14:sparklineGroup>`).join('')}</x14:sparklineGroups></ext></extLst>` : '');

/** The words of the comments, and the yellow boxes Excel shows them in. */
type Said = { r: number; c: number; text: string; who: string };
const commentsXml = (list: Said[]) => { const who = [...new Set(list.map((x) => x.who || 'Baobab'))]; return `${HEAD}<comments xmlns="${NS}"><authors>${who.map((w) => `<author>${esc(w)}</author>`).join('')}</authors><commentList>${list.map((x) => `<comment ref="${address(x.r, x.c)}" authorId="${who.indexOf(x.who || 'Baobab')}"><text><r><rPr><sz val="9"/><rFont val="Tahoma"/><family val="2"/></rPr><t xml:space="preserve">${cellText(x.text)}</t></r></text></comment>`).join('')}</commentList></comments>`; };
const boxes = (list: Said[], n: number) => `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${n}"/></o:shapelayout><v:shapetype id="_x0000_t202" coordsize="21600,21600" o:spt="202" path="m,l,21600r21600,l21600,xe"><v:stroke joinstyle="miter"/><v:path gradientshapeok="t" o:connecttype="rect"/></v:shapetype>${list.map((x, i) => `<v:shape id="_x0000_s${n * 1024 + i + 1}" type="#_x0000_t202" style="position:absolute;width:160pt;height:${Math.min(300, 30 + x.text.split('\n').reduce((a, l) => a + Math.ceil((l.length + 1) / 32), 0) * 13)}pt;z-index:${i + 1};visibility:hidden" fillcolor="#ffffe1" o:insetmode="auto"><v:fill color2="#ffffe1"/><v:shadow on="t" color="black" obscured="t"/><v:path o:connecttype="none"/><v:textbox style="mso-direction-alt:auto"/><x:ClientData ObjectType="Note"><x:MoveWithCells/><x:SizeWithCells/><x:AutoFill>False</x:AutoFill><x:Row>${x.r}</x:Row><x:Column>${x.c}</x:Column></x:ClientData></v:shape>`).join('')}</xml>`;

function ruleXml(r: Rule, n: number, looks: Looks): string {
  const first = r.range.split(':')[0]!, arg = (x = '') => (x.startsWith('=') ? excelFormula(x.slice(1)) : x.trim() !== '' && Number.isFinite(Number(x)) ? x : `"${x.replaceAll('"', '""')}"`), f = (...x: string[]) => x.map((y) => `<formula>${esc(y)}</formula>`).join(''), look = r.style ? ` dxfId="${looks.diff(r.style)}"` : '';
  const rule = (type: string, more = '', body = '') => `<conditionalFormatting sqref="${r.range}"><cfRule type="${type}"${look} priority="${n}"${more}>${body}</cfRule></conditionalFormatting>`;
  switch (r.kind) {
    case 'greater': return rule('cellIs', ' operator="greaterThan"', f(arg(r.a))); case 'less': return rule('cellIs', ' operator="lessThan"', f(arg(r.a))); case 'between': return rule('cellIs', ' operator="between"', f(arg(r.a), arg(r.b)));
    case 'equal': return rule('cellIs', ' operator="equal"', f(arg(r.a))); case 'notEqual': return rule('cellIs', ' operator="notEqual"', f(arg(r.a)));
    case 'contains': return rule('containsText', ` operator="containsText" text="${esc(r.a ?? '')}"`, f(`NOT(ISERROR(SEARCH("${(r.a ?? '').replaceAll('"', '""')}",${first})))`));
    case 'duplicate': return rule('duplicateValues'); case 'blank': return rule('containsBlanks', '', f(`LEN(TRIM(${first}))=0`)); case 'notBlank': return rule('notContainsBlanks', '', f(`LEN(TRIM(${first}))>0`));
    case 'top': case 'bottom': return rule('top10', ` rank="${Math.max(1, Math.trunc(Number(r.a)) || 10)}"${r.kind === 'bottom' ? ' bottom="1"' : ''}`); case 'above': return rule('aboveAverage'); case 'below': return rule('aboveAverage', ' aboveAverage="0"');
    case 'bar': return rule('dataBar', '', `<dataBar><cfvo type="num" val="0"/><cfvo type="max"/><color rgb="FF${(r.colors?.[0] ?? '#7db4ff').slice(1).toUpperCase()}"/></dataBar>`);
    case 'icons': return rule('iconSet', '', `<iconSet iconSet="${{ arrows: '3Arrows', lights: '3TrafficLights1', signs: '3Symbols2', flags: '3Flags' }[r.icons ?? 'arrows']}"><cfvo type="percent" val="0"/><cfvo type="percent" val="33"/><cfvo type="percent" val="67"/></iconSet>`);
    case 'formula': return rule('expression', '', f(arg(r.a)));
    case 'scale': { const c = r.colors?.length ? r.colors : ['#ffffff', '#1d7a46'], stops = c.length > 2 ? ['min', 'percentile" val="50', 'max'] : ['min', 'max'], use = c.length > 2 ? c.slice(0, 3) : [c[0]!, c.at(-1)!]; return rule('colorScale', '', `<colorScale>${stops.map((t) => `<cfvo type="${t}"/>`).join('')}${use.map((x) => `<color rgb="FF${x.slice(1).toUpperCase()}"/>`).join('')}</colorScale>`); }
  }
}

/** A part of a text with its whole look, as Excel wants it. */
const partXml = ({ text, look: l }: { text: string; look: PartLook }, st: Style) => { const on = (k: 'b' | 'i' | 'u' | 's') => l[k] ?? st[k], c = l.color ?? st.color; return `<r><rPr>${on('b') ? '<b/>' : ''}${on('i') ? '<i/>' : ''}${on('s') ? '<strike/>' : ''}${on('u') ? '<u/>' : ''}${l.up ? `<vertAlign val="${l.up > 0 ? 'superscript' : 'subscript'}"/>` : ''}<sz val="${l.size ?? st.size ?? 11}"/>${c ? `<color rgb="FF${c.slice(1).toUpperCase()}"/>` : ''}<rFont val="${esc(l.font ?? st.font ?? 'Calibri')}"/><family val="2"/></rPr><t xml:space="preserve">${cellText(text)}</t></r>`; };
/** Puts something over the cells, tied to those under its corners. */
function placed(c: { x: number; y: number; w: number; h: number }, view: SheetView, inner: string): string {
  const at = (edges: Float64Array, x: number) => { let i = 0; while (i < edges.length - 2 && edges[i + 1]! <= x) i++; return [i, Math.round((x - edges[i]!) * 9525)] as const; }, [col, dx] = at(view.lefts, c.x), [row, dy] = at(view.tops, c.y), [col2, dx2] = at(view.lefts, c.x + c.w), [row2, dy2] = at(view.tops, c.y + c.h);
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${dx}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${dy}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${col2}</xdr:col><xdr:colOff>${dx2}</xdr:colOff><xdr:row>${row2}</xdr:row><xdr:rowOff>${dy2}</xdr:rowOff></xdr:to>${inner}<xdr:clientData/></xdr:twoCellAnchor>`;
}
const anchor = (c: Chart, view: SheetView, n: number) => placed(c, view, `<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${n + 1}" name="Chart ${n}" descr="${esc(c.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${REL}" r:id="rId${n}"/></a:graphicData></a:graphic></xdr:graphicFrame>`);
const pictureXml = (p: Picture, view: SheetView, n: number) => { const { cut, shape } = lookOut({ ...p }, p.w, p.h); return placed(p, view, `<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${n + 1}" name="Picture ${n}" descr="${esc(p.alt)}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="${REL}" r:embed="rId${n}"/>${cut}<a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr>${shape}</xdr:spPr></xdr:pic>`); };

/** A chart as Office files keep it. `more` is for charts outside a spreadsheet: their own background, and the workbook that holds the numbers. */
export function chartXml(book: Book, s: SheetView, q: Rect, c: Chart, more: { back?: string; workbook?: string } = {}): string {
  const d = chartData(book, s, q, c), sheet = quoteSheet(s.name), ref = (r: Rect) => esc(`${sheet}!${fixed(r)}`), can = chartCan(c.kind), pie = can.round, stacked = can.stack && !!c.stacked, radar = c.kind === 'radar', scatter = c.kind === 'scatter';
  const texts = (r: Rect, v: string[]) => `<c:strRef><c:f>${ref(r)}</c:f><c:strCache><c:ptCount val="${v.length}"/>${v.map((x, i) => `<c:pt idx="${i}"><c:v>${esc(x)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
  const heading = (words: string, size: number) => `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="${size}" b="1"/></a:pPr><a:r><a:rPr lang="en-GB" sz="${size}" b="1"/><a:t>${esc(words)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>`;
  const tags = (line: boolean) => (c.labels ? `<c:dLbls>${pie || radar || c.kind === 'area' ? '' : `<c:dLblPos val="${line || scatter ? 't' : stacked ? 'ctr' : 'outEnd'}"/>`}<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="${pie ? 1 : 0}"/><c:showBubbleSize val="0"/></c:dLbls>` : '');
  const trend = (i: number) => (c.trend && can.trend && !stacked ? `<c:trendline><c:spPr><a:ln w="19050">${solid(i)}<a:prstDash val="dash"/></a:ln></c:spPr><c:trendlineType val="linear"/><c:dispRSqr val="0"/><c:dispEq val="0"/></c:trendline>` : '');
  const nums = (r: Rect, v: (number | null)[], nf = d.nf ?? 'General') => `<c:numRef><c:f>${ref(r)}</c:f><c:numCache><c:formatCode>${esc(nf)}</c:formatCode><c:ptCount val="${v.length}"/>${v.map((x, i) => (x === null ? '' : `<c:pt idx="${i}"><c:v>${x}</c:v></c:pt>`)).join('')}</c:numCache></c:numRef>`;
  const solid = (i: number) => `<a:solidFill><a:srgbClr val="${CHART_COLORS.light[i % CHART_COLORS.light.length]!.slice(1).toUpperCase()}"/></a:solidFill>`, lined = new Set(can.lines && !(stacked && c.full) ? c.lines ?? [] : []);
  const sers = (pie ? d.series.slice(0, 1) : d.series).map((x, i) => {
    const line = c.kind === 'line' || lined.has(i);
    const box: Rect = { r1: x.cells.from.r, c1: x.cells.from.c, r2: x.cells.to.r, c2: x.cells.to.c }, name = x.cells.name;
    const look = pie ? x.values.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${solid(k)}</c:spPr></c:dPt>`).join('') : `<c:spPr>${scatter ? '<a:ln w="19050"><a:noFill/></a:ln>' : line || radar ? `<a:ln w="25400" cap="rnd">${solid(i)}<a:round/></a:ln>` : solid(i)}</c:spPr>${line || radar ? '<c:marker><c:symbol val="none"/></c:marker>' : scatter ? `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>${solid(i)}</c:spPr></c:marker>` : c.kind === 'column' || c.kind === 'bar' ? '<c:invertIfNegative val="0"/>' : ''}`;
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name ? `<c:tx>${texts({ r1: name.r, c1: name.c, r2: name.r, c2: name.c }, [x.name])}</c:tx>` : ''}${look}${tags(line)}${trend(i)}${d.labelCells ? (scatter && d.xs ? `<c:xVal>${nums(d.labelCells, d.xs)}</c:xVal>` : `<c:cat>${d.dates ? nums(d.labelCells, d.dates.values, d.dates.nf) : texts(d.labelCells, d.labels)}</c:cat>`) : ''}<c:${scatter ? 'yVal' : 'val'}>${nums(box, x.values)}</c:${scatter ? 'yVal' : 'val'}>${line || scatter ? '<c:smooth val="0"/>' : ''}</c:ser>`;
  }), ser = sers.filter((_, i) => !lined.has(i)).join(''), also = sers.filter((_, i) => lined.has(i)).join('');
  const grouping = stacked ? (c.full ? 'percentStacked' : 'stacked') : c.kind === 'column' || c.kind === 'bar' ? 'clustered' : 'standard', axes = '<c:axId val="111"/><c:axId val="222"/>';
  const plot = c.kind === 'doughnut' ? `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>` : radar ? `<c:radarChart><c:radarStyle val="marker"/><c:varyColors val="0"/>${ser}${axes}</c:radarChart>` : pie ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>` : scatter ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${axes}</c:scatterChart>` : c.kind === 'line' ? `<c:lineChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${axes}</c:lineChart>` : c.kind === 'area' ? `<c:areaChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}${axes}</c:areaChart>` : `<c:barChart><c:barDir val="${c.kind === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${stacked ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>${also ? `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${also}<c:marker val="1"/>${axes}</c:lineChart>` : ''}`;
  const grid = '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D9DEE7"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>', side = c.kind === 'bar', axis = (kind: 'catAx' | 'valAx', id: number, cross: number, pos: string, lines: boolean, reversed = false, words = '', ends = false) => `<c:${kind}><c:axId val="${id}"/><c:scaling><c:orientation val="${reversed ? 'maxMin' : 'minMax'}"/>${ends && c.max !== undefined ? `<c:max val="${c.max}"/>` : ''}${ends && c.min !== undefined ? `<c:min val="${c.min}"/>` : ''}</c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${lines ? grid : ''}${words && can.axes ? heading(words, 1000) : ''}<c:numFmt formatCode="${stacked && c.full && kind === 'valAx' ? '0%' : 'General'}" sourceLinked="${stacked && c.full && kind === 'valAx' ? 0 : 1}"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="${cross}"/><c:crosses val="${side && kind === 'valAx' ? 'max' : 'autoZero'}"/></c:${kind}>`;
  const both = pie ? '' : scatter ? axis('valAx', 111, 222, 'b', false, false, c.xTitle) + axis('valAx', 222, 111, 'l', true, false, c.yTitle, true) : axis('catAx', 111, 222, side ? 'l' : 'b', false, side, c.xTitle) + axis('valAx', 222, 111, side ? 'b' : 'l', true, false, c.yTitle, can.axes);
  const title = c.title ? heading(c.title, 1300) : '';
  return `${HEAD}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}"><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="${c.title ? 0 : 1}"/><c:plotArea><c:layout/>${plot}${both}</c:plotArea>${pie || d.series.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>${more.back ? `<c:spPr><a:solidFill><a:srgbClr val="${more.back}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>` : ''}${more.workbook ? `<c:externalData r:id="${more.workbook}"><c:autoUpdate val="0"/></c:externalData>` : ''}</c:chartSpace>`;
}
