/** Writes Excel files, with the results of formulas, so that programs which do not calculate can show them too. */
import { strToU8, zipSync } from 'fflate';
import { type Book, type SheetView } from '../book.ts';
import { CHART_COLORS, chartData } from '../chart.ts';
import { tokens } from '../formula.ts';
import { address, cleanStyle, COL_WIDTH, colName, parseAddress, parseRange, quoteSheet, ROW_HEIGHT, styleText, type Chart, type Rect, type Rule, type Scalar, type Sheet, type Style } from '../model.ts';
import { ERROR_CODES } from '../values.ts';

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A line of text in a cell, where Excel reads _x000D_ as a code. */
const cellText = (s: string) => esc(s.replace(/_(?=x[0-9A-Fa-f]{4}_)/g, '_x005F_'));
/** Functions added after 2007 are stored with a prefix, or Excel shows #NAME?. */
const NEWER = new Set(['CONCAT', 'TEXTJOIN', 'IFS', 'SWITCH', 'MAXIFS', 'MINIFS', 'XLOOKUP', 'IFNA', 'XOR', 'NUMBERVALUE', 'DAYS', 'ISOWEEKNUM', 'UNICHAR', 'UNICODE', 'CEILING.MATH', 'FLOOR.MATH', 'ISFORMULA', 'TEXTBEFORE', 'TEXTAFTER', 'FORECAST.LINEAR', 'COVARIANCE.P', 'COVARIANCE.S', 'NORM.DIST', 'NORM.INV', 'NORM.S.DIST', 'NORM.S.INV', 'RANK.EQ', 'RANK.AVG', 'PERCENTILE.INC', 'PERCENTILE.EXC', 'QUARTILE.INC', 'QUARTILE.EXC', 'MODE.SNGL', 'STDEV.S', 'STDEV.P', 'VAR.S', 'VAR.P', 'FILTER', 'SORT', 'SORTBY', 'UNIQUE', 'SEQUENCE', 'LET', 'LAMBDA', 'XMATCH', 'RANDARRAY', 'TEXTSPLIT', 'VSTACK', 'HSTACK', 'TOCOL', 'TOROW']);
const SHEETS = new Set(['FILTER', 'SORT']);
export function excelFormula(f: string): string {
  try { return tokens(f).map((x) => { if (x.k !== 'call') return x.s; const n = x.s.replace(/^(?:_xlfn\.|_xlws\.)+/i, ''), up = n.toUpperCase(); return NEWER.has(up) ? `_xlfn.${SHEETS.has(up) ? '_xlws.' : ''}${up}` : up; }).join(''); } catch { return f; }
}

class Looks {
  fonts = ['<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>']; fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>']; borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>'];
  formats: string[] = []; xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>']; diffs: string[] = []; private ids = new Map<string, number>();
  private place(list: string[], x: string) { const i = list.indexOf(x); return i >= 0 ? i : list.push(x) - 1; }
  private font(s: Style, usual: boolean) { return `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}${s.s ? '<strike/>' : ''}${s.u ? '<u/>' : ''}${usual ? `<sz val="${s.size ?? 11}"/>` : ''}${s.color ? `<color rgb="FF${s.color.slice(1).toUpperCase()}"/>` : ''}${usual ? `<name val="${esc(s.font ?? 'Calibri')}"/><family val="2"/>` : ''}</font>`; }
  private border(s: Style) { const side = (n: string, v?: string) => { if (!v) return `<${n}/>`; const [kind, c] = v.split(' ') as [string, string]; return `<${n} style="${kind}"><color rgb="FF${c.slice(1).toUpperCase()}"/></${n}>`; }; return `<border>${side('left', s.bl)}${side('right', s.br)}${side('top', s.bt)}${side('bottom', s.bb)}<diagonal/></border>`; }
  id(raw: Style | undefined): number {
    const s = cleanStyle(raw), k = styleText(s); if (k === '{}') return 0;
    const before = this.ids.get(k); if (before !== undefined) return before;
    const font = this.place(this.fonts, this.font(s, true)), fill = s.fill ? this.place(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>`) : 0, border = this.place(this.borders, this.border(s)), nf = s.nf ? 164 + this.place(this.formats, s.nf) : 0;
    const align = s.h || s.v || s.wrap || s.indent ? `<alignment${s.h ? ` horizontal="${s.h}"` : s.indent ? ' horizontal="left"' : ''}${s.v && s.v !== 'bottom' ? ` vertical="${s.v === 'middle' ? 'center' : 'top'}"` : ''}${s.wrap ? ' wrapText="1"' : ''}${s.indent ? ` indent="${s.indent}"` : ''}/>` : '';
    const id = this.xfs.push(`<xf numFmtId="${nf}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0"${nf ? ' applyNumberFormat="1"' : ''}${font ? ' applyFont="1"' : ''}${fill ? ' applyFill="1"' : ''}${border ? ' applyBorder="1"' : ''}${align ? ` applyAlignment="1">${align}</xf>` : '/>'}`) - 1;
    this.ids.set(k, id); return id;
  }
  diff(raw: Style): number { const s = cleanStyle(raw); return this.place(this.diffs, `<dxf>${this.font(s, false)}${s.fill ? `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/><bgColor rgb="FF${s.fill.slice(1).toUpperCase()}"/></patternFill></fill>` : ''}</dxf>`); }
  xml() {
    const list = (n: string, x: string[]) => `<${n} count="${x.length}">${x.join('')}</${n}>`;
    return `${HEAD}<styleSheet xmlns="${NS}">${this.formats.length ? list('numFmts', this.formats.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`)) : ''}${list('fonts', this.fonts)}${list('fills', this.fills)}${list('borders', this.borders)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list('cellXfs', this.xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${list('dxfs', this.diffs)}</styleSheet>`;
  }
}

/** `results: false` leaves out what formulas work out to, so that the program opening the file has to calculate. */
export function exportXlsx(book: Book, { results = true }: { results?: boolean } = {}): Uint8Array {
  const w = book.toWorkbook(results), looks = new Looks(), files: Record<string, Uint8Array> = {}, types: string[] = [], put = (path: string, xml: string, type?: string) => { files[path] = strToU8(xml); if (type) types.push(`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`); };
  const strings = new Map<string, number>(); let uses = 0, charts = 0;
  const str = (s: string) => { uses++; let i = strings.get(s); if (i === undefined) strings.set(s, i = strings.size); return i; };
  w.sheets.forEach((s, n) => {
    const view = book.order[n]!, drawing = s.charts.length ? `<drawing r:id="rId1"/>` : '';
    put(`xl/worksheets/sheet${n + 1}.xml`, sheetXml(s, view, looks, str, drawing, n === w.sheets.findIndex((x) => !x.hidden)), 'spreadsheetml.worksheet');
    if (!s.charts.length) return;
    put(`xl/worksheets/_rels/sheet${n + 1}.xml.rels`, rels([['drawing', `../drawings/drawing${n + 1}.xml`]]));
    const live = book.charts(view).filter((c) => c.q), first = charts;
    put(`xl/drawings/drawing${n + 1}.xml`, `${HEAD}<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">${live.map((c, i) => anchor(c, view, i + 1)).join('')}</xdr:wsDr>`, 'drawing');
    put(`xl/drawings/_rels/drawing${n + 1}.xml.rels`, rels(live.map((_, i) => ['chart', `../charts/chart${first + i + 1}.xml`])));
    for (const c of live) put(`xl/charts/chart${++charts}.xml`, chartXml(book, c.on, c.q!, c), 'drawingml.chart');
  });
  const names = [...Object.entries(w.names).map(([n, f]) => `<definedName name="${esc(n)}">${esc(excelFormula(f))}</definedName>`), ...w.sheets.flatMap((s, i) => { const q = s.filter && parseRange(s.filter.range); return q ? [`<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${esc(`${quoteSheet(s.name)}!${fixed(q)}`)}</definedName>`] : []; })];
  put('xl/workbook.xml', `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><workbookPr defaultThemeVersion="124226"/><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="24000" windowHeight="12000" activeTab="${Math.max(0, w.sheets.findIndex((s) => !s.hidden))}"/></bookViews><sheets>${w.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}"${s.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets>${names.length ? `<definedNames>${names.join('')}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`, 'spreadsheetml.sheet.main');
  put('xl/_rels/workbook.xml.rels', rels([...w.sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`] as [string, string]), ['styles', 'styles.xml'], ['sharedStrings', 'sharedStrings.xml']]));
  put('xl/styles.xml', looks.xml(), 'spreadsheetml.styles');
  put('xl/sharedStrings.xml', `${HEAD}<sst xmlns="${NS}" count="${uses}" uniqueCount="${strings.size}">${[...strings.keys()].map((s) => `<si><t xml:space="preserve">${cellText(s)}</t></si>`).join('')}</sst>`, 'spreadsheetml.sharedStrings');
  files['docProps/core.xml'] = strToU8(`${HEAD}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${esc(w.meta.title)}</dc:title></cp:coreProperties>`);
  files['_rels/.rels'] = strToU8(`${HEAD}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
  files['[Content_Types].xml'] = strToU8(`${HEAD}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${types.join('')}</Types>`);
  return zipSync(files, { level: 6, mtime: new Date('2000-01-01T12:00:00') });
}
const rels = (list: [string, string][] | string[][]) => `${HEAD}<Relationships xmlns="${PKG}/relationships">${list.map(([type, target], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${type}" Target="${target}"/>`).join('')}</Relationships>`;
const fixed = (q: Rect) => { const p = (r: number, c: number) => `$${colName(c)}$${r + 1}`; return q.r1 === q.r2 && q.c1 === q.c2 ? p(q.r1, q.c1) : `${p(q.r1, q.c1)}:${p(q.r2, q.c2)}`; };

function sheetXml(s: Sheet, view: SheetView, looks: Looks, str: (s: string) => number, drawing: string, active: boolean): string {
  const rows = new Map<number, string[]>(); let right = 0;
  const value = (v: Scalar) => (typeof v === 'number' ? ['', String(v)] : typeof v === 'boolean' ? [' t="b"', v ? '1' : '0'] : null);
  for (const [a, cell] of Object.entries(s.cells)) {
    const { r, c } = parseAddress(a)!, style = cell.s ? looks.id(cell.s) : 0, st = style ? ` s="${style}"` : ''; right = Math.max(right, c);
    let x: string;
    if (cell.f !== undefined) {
      const v = cell.c, plain = v === undefined ? null : value(v), bad = typeof v === 'string' && /^#[A-Z/0-9]+[!?]?$/.test(v) && (ERROR_CODES as string[]).concat('#CYCLE!', '#SPILL!').includes(v);
      const [t, val] = v === undefined ? ['', ''] : plain ?? (bad ? [' t="e"', (ERROR_CODES as string[]).includes(v as string) ? v as string : '#VALUE!'] : [' t="str"', cellText(v as string)]);
      x = `<c r="${a}"${st}${t}><f>${esc(excelFormula(cell.f))}</f>${v === undefined ? '' : `<v>${val}</v>`}</c>`;
    } else if (cell.v !== undefined) { const plain = value(cell.v); x = plain ? `<c r="${a}"${st}${plain[0]}><v>${plain[1]}</v></c>` : `<c r="${a}"${st} t="s"><v>${str(cell.v as string)}</v></c>`; } else x = `<c r="${a}"${st}/>`;
    const row = rows.get(r); if (row) row.push(x); else rows.set(r, [x]);
  }
  const numbers = new Set([...rows.keys(), ...Object.keys(s.rowInfo).map(Number), ...view.filteredOut]);
  const data = [...numbers].sort((a, b) => a - b).map((r) => { const l = s.rowInfo[r], look = l?.s ? looks.id(l.s) : 0, hidden = l?.hidden || view.filteredOut.has(r); return `<row r="${r + 1}"${look ? ` s="${look}" customFormat="1"` : ''}${l?.size !== undefined ? ` ht="${(l.size * 0.75).toFixed(2)}" customHeight="1"` : ''}${hidden ? ' hidden="1"' : ''}>${rows.get(r)?.join('') ?? ''}</row>`; }).join('');
  const cols = Object.entries(s.colInfo).map(([i, l]) => `<col min="${Number(i) + 1}" max="${Number(i) + 1}" width="${((l.size ?? COL_WIDTH) / 7).toFixed(6)}" customWidth="1"${l.s ? ` style="${looks.id(l.s)}"` : ''}${l.hidden ? ' hidden="1"' : ''}/>`).join('');
  const { rows: fr, cols: fc } = s.frozen, corner = address(fr, fc), pane = fr && fc ? 'bottomRight' : fr ? 'bottomLeft' : 'topRight';
  const q = s.filter && parseRange(s.filter.range), filter = q ? `<autoFilter ref="${s.filter!.range}">${Object.entries(s.filter!.keep).map(([c, v]) => `<filterColumn colId="${c}"><filters${v.includes('') ? ' blank="1"' : ''}>${v.filter(Boolean).map((x) => `<filter val="${esc(x)}"/>`).join('')}</filters></filterColumn>`).join('')}</autoFilter>` : '';
  const total = view.lefts[Math.min(right + 1, view.cols.length)] ?? 0;
  return `${HEAD}<worksheet xmlns="${NS}" xmlns:r="${REL}"><sheetPr>${s.color ? `<tabColor rgb="FF${s.color.slice(1).toUpperCase()}"/>` : ''}<pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView${active ? ' tabSelected="1"' : ''} workbookViewId="0">${fr || fc ? `<pane${fc ? ` xSplit="${fc}"` : ''}${fr ? ` ySplit="${fr}"` : ''} topLeftCell="${corner}" activePane="${pane}" state="frozen"/><selection pane="${pane}"/>` : ''}</sheetView></sheetViews>`
    + `<sheetFormatPr defaultColWidth="${(COL_WIDTH / 7).toFixed(6)}" defaultRowHeight="${ROW_HEIGHT * 0.75}"/>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${data}</sheetData>${filter}${s.merges.length ? `<mergeCells count="${s.merges.length}">${s.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}${s.rules.map((r, i) => ruleXml(r, i + 1, looks)).join('')}`
    + `${s.lists.length ? `<dataValidations count="${s.lists.length}">${s.lists.map((l) => `<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="${l.range}"><formula1>${esc(l.list.startsWith('=') ? l.list.slice(1) : `"${l.list.replaceAll('"', '""')}"`)}</formula1></dataValidation>`).join('')}</dataValidations>` : ''}`
    + `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${total > 760 ? 'landscape' : 'portrait'}" fitToWidth="1" fitToHeight="0"/>${drawing}</worksheet>`;
}

function ruleXml(r: Rule, n: number, looks: Looks): string {
  const first = r.range.split(':')[0]!, arg = (x = '') => (x.startsWith('=') ? excelFormula(x.slice(1)) : x.trim() !== '' && Number.isFinite(Number(x)) ? x : `"${x.replaceAll('"', '""')}"`), f = (...x: string[]) => x.map((y) => `<formula>${esc(y)}</formula>`).join(''), look = r.style ? ` dxfId="${looks.diff(r.style)}"` : '';
  const rule = (type: string, more = '', body = '') => `<conditionalFormatting sqref="${r.range}"><cfRule type="${type}"${look} priority="${n}"${more}>${body}</cfRule></conditionalFormatting>`;
  switch (r.kind) {
    case 'greater': return rule('cellIs', ' operator="greaterThan"', f(arg(r.a))); case 'less': return rule('cellIs', ' operator="lessThan"', f(arg(r.a))); case 'between': return rule('cellIs', ' operator="between"', f(arg(r.a), arg(r.b)));
    case 'equal': return rule('cellIs', ' operator="equal"', f(arg(r.a))); case 'notEqual': return rule('cellIs', ' operator="notEqual"', f(arg(r.a)));
    case 'contains': return rule('containsText', ` operator="containsText" text="${esc(r.a ?? '')}"`, f(`NOT(ISERROR(SEARCH("${(r.a ?? '').replaceAll('"', '""')}",${first})))`));
    case 'duplicate': return rule('duplicateValues'); case 'blank': return rule('containsBlanks', '', f(`LEN(TRIM(${first}))=0`)); case 'notBlank': return rule('notContainsBlanks', '', f(`LEN(TRIM(${first}))>0`));
    case 'formula': return rule('expression', '', f(arg(r.a)));
    case 'scale': { const c = r.colors?.length ? r.colors : ['#ffffff', '#1d7a46'], stops = c.length > 2 ? ['min', 'percentile" val="50', 'max'] : ['min', 'max'], use = c.length > 2 ? c.slice(0, 3) : [c[0]!, c.at(-1)!]; return rule('colorScale', '', `<colorScale>${stops.map((t) => `<cfvo type="${t}"/>`).join('')}${use.map((x) => `<color rgb="FF${x.slice(1).toUpperCase()}"/>`).join('')}</colorScale>`); }
  }
}

function anchor(c: Chart, view: SheetView, n: number): string {
  const at = (edges: Float64Array, x: number) => { let i = 0; while (i < edges.length - 2 && edges[i + 1]! <= x) i++; return [i, Math.round((x - edges[i]!) * 9525)] as const; }, [col, dx] = at(view.lefts, c.x), [row, dy] = at(view.tops, c.y), [col2, dx2] = at(view.lefts, c.x + c.w), [row2, dy2] = at(view.tops, c.y + c.h);
  return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${dx}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${dy}</xdr:rowOff></xdr:from><xdr:to><xdr:col>${col2}</xdr:col><xdr:colOff>${dx2}</xdr:colOff><xdr:row>${row2}</xdr:row><xdr:rowOff>${dy2}</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${n + 1}" name="Chart ${n}" descr="${esc(c.title)}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${REL}" r:id="rId${n}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
}

/** A chart as Office files keep it. `more` is for charts outside a spreadsheet: their own background, and the workbook that holds the numbers. */
export function chartXml(book: Book, s: SheetView, q: Rect, c: Chart, more: { back?: string; workbook?: string } = {}): string {
  const d = chartData(book, s, q, c), sheet = quoteSheet(s.name), ref = (r: Rect) => esc(`${sheet}!${fixed(r)}`), pie = c.kind === 'pie', scatter = c.kind === 'scatter';
  const texts = (r: Rect, v: string[]) => `<c:strRef><c:f>${ref(r)}</c:f><c:strCache><c:ptCount val="${v.length}"/>${v.map((x, i) => `<c:pt idx="${i}"><c:v>${esc(x)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
  const nums = (r: Rect, v: (number | null)[], nf = d.nf ?? 'General') => `<c:numRef><c:f>${ref(r)}</c:f><c:numCache><c:formatCode>${esc(nf)}</c:formatCode><c:ptCount val="${v.length}"/>${v.map((x, i) => (x === null ? '' : `<c:pt idx="${i}"><c:v>${x}</c:v></c:pt>`)).join('')}</c:numCache></c:numRef>`;
  const solid = (i: number) => `<a:solidFill><a:srgbClr val="${CHART_COLORS.light[i % CHART_COLORS.light.length]!.slice(1).toUpperCase()}"/></a:solidFill>`, line = c.kind === 'line';
  const ser = (pie ? d.series.slice(0, 1) : d.series).map((x, i) => {
    const box: Rect = { r1: x.cells.from.r, c1: x.cells.from.c, r2: x.cells.to.r, c2: x.cells.to.c }, name = x.cells.name;
    const look = pie ? x.values.map((_, k) => `<c:dPt><c:idx val="${k}"/><c:bubble3D val="0"/><c:spPr>${solid(k)}</c:spPr></c:dPt>`).join('') : `<c:spPr>${scatter ? '<a:ln w="19050"><a:noFill/></a:ln>' : line ? `<a:ln w="25400" cap="rnd">${solid(i)}<a:round/></a:ln>` : solid(i)}</c:spPr>${line ? '<c:marker><c:symbol val="none"/></c:marker>' : scatter ? `<c:marker><c:symbol val="circle"/><c:size val="7"/><c:spPr>${solid(i)}</c:spPr></c:marker>` : c.kind === 'column' || c.kind === 'bar' ? '<c:invertIfNegative val="0"/>' : ''}`;
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/>${name ? `<c:tx>${texts({ r1: name.r, c1: name.c, r2: name.r, c2: name.c }, [x.name])}</c:tx>` : ''}${look}${d.labelCells ? (scatter && d.xs ? `<c:xVal>${nums(d.labelCells, d.xs)}</c:xVal>` : `<c:cat>${d.dates ? nums(d.labelCells, d.dates.values, d.dates.nf) : texts(d.labelCells, d.labels)}</c:cat>`) : ''}<c:${scatter ? 'yVal' : 'val'}>${nums(box, x.values)}</c:${scatter ? 'yVal' : 'val'}>${line || scatter ? '<c:smooth val="0"/>' : ''}</c:ser>`;
  }).join('');
  const grouping = c.stacked ? 'stacked' : c.kind === 'column' || c.kind === 'bar' ? 'clustered' : 'standard', axes = '<c:axId val="111"/><c:axId val="222"/>';
  const plot = pie ? `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>` : scatter ? `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${axes}</c:scatterChart>` : line ? `<c:lineChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}<c:marker val="1"/>${axes}</c:lineChart>` : c.kind === 'area' ? `<c:areaChart><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}${axes}</c:areaChart>` : `<c:barChart><c:barDir val="${c.kind === 'bar' ? 'bar' : 'col'}"/><c:grouping val="${grouping}"/><c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${c.stacked ? '<c:overlap val="100"/>' : ''}${axes}</c:barChart>`;
  const grid = '<c:majorGridlines><c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="D9DEE7"/></a:solidFill></a:ln></c:spPr></c:majorGridlines>', side = c.kind === 'bar', axis = (kind: 'catAx' | 'valAx', id: number, cross: number, pos: string, lines: boolean, reversed = false) => `<c:${kind}><c:axId val="${id}"/><c:scaling><c:orientation val="${reversed ? 'maxMin' : 'minMax'}"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${lines ? grid : ''}<c:numFmt formatCode="General" sourceLinked="1"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:crossAx val="${cross}"/><c:crosses val="${side && kind === 'valAx' ? 'max' : 'autoZero'}"/></c:${kind}>`;
  const both = pie ? '' : scatter ? axis('valAx', 111, 222, 'b', false) + axis('valAx', 222, 111, 'l', true) : axis('catAx', 111, 222, side ? 'l' : 'b', false, side) + axis('valAx', 222, 111, side ? 'b' : 'l', true);
  const title = c.title ? `<c:title><c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="1300" b="1"/></a:pPr><a:r><a:rPr lang="en-GB" sz="1300" b="1"/><a:t>${esc(c.title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : '';
  return `${HEAD}<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}"><c:roundedCorners val="0"/><c:chart>${title}<c:autoTitleDeleted val="${c.title ? 0 : 1}"/><c:plotArea><c:layout/>${plot}${both}</c:plotArea>${pie || d.series.length > 1 ? '<c:legend><c:legendPos val="b"/><c:overlay val="0"/></c:legend>' : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>${more.back ? `<c:spPr><a:solidFill><a:srgbClr val="${more.back}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>` : ''}${more.workbook ? `<c:externalData r:id="${more.workbook}"><c:autoUpdate val="0"/></c:externalData>` : ''}</c:chartSpace>`;
}
