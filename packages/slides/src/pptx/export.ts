/** Writes a presentation as a PowerPoint file. Everything a slide shows is written on the slide itself, so it looks the same whatever the program does with layouts. */
import { strToU8, zipSync } from 'fflate';
import { connectorOf, drawnLine, lineOf, imageType, MEDIA_TYPES, mediaType, SHAPE_PRESETS, spotNumber } from '@baobab/docs';
import { chartPart } from '@baobab/sheets/xlsx';
import { leftLine, topLine, skinId, type Line } from '../skins.ts';
import { backOf, cellLook, cellParas, decoration, HANG, INDENT, isOwn, joinAt, layoutItems, SLOTS, slideName, usual, type Blend, type Color, type DiagramItem, type Item, type LineItem, type Para, type Presentation, type Role, type Said, type Shadow, type ShapeItem, type Slide, type Slot, type TableItem, type Theme } from '../model.ts';
import { designOf, showOf, changedMasters, layoutName, layoutsOf, masterOf, plainMaster } from '../masters.ts';
import { ends } from '../lines.ts';
import { placed } from '../diagram.ts';
import { FIELDS } from '../acts.ts';
import { timingXml, transitionXml } from './timing.ts';
import { CIRCLE_FROM, WARPS } from '../art.ts';

const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', MEDIA_REL = 'http://schemas.microsoft.com/office/2007/relationships/media', HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, '&#10;');
export const emu = (n: number) => Math.round(n * 9525);
const PRESETS = SHAPE_PRESETS;
const HOLDERS: Record<Role, string> = { title: 'type="title"', subtitle: 'type="subTitle" idx="1"', body: 'idx="1"', body2: 'idx="2"', caption: 'type="body" idx="3"', picture: 'type="pic" idx="4"' };

export interface PptxOptions { asset: (hash: string) => Promise<Uint8Array | null>; author?: string; /** How much the words of a place were made smaller to fit, from 0 to 1. */ fit?: (slide: string, item: string) => number | undefined; /** Only the pictures of videos and sounds, for paper. */ still?: boolean }

export async function exportPptx(p: Presentation, o: PptxOptions): Promise<Uint8Array> {
  const zip: Record<string, Uint8Array> = {}, types: string[] = [], put = (path: string, xml: string, type?: string) => { zip[path] = strToU8(HEAD + xml); if (type) types.push(`<Override PartName="/${path}" ContentType="application/vnd.openxmlformats-officedocument.${type}+xml"/>`); };
  const rels = (path: string, list: [string, string, boolean?][]) => put(path, `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map(([type, target, out], i) => `<Relationship Id="rId${i + 1}" Type="${type.includes(':') ? type : `${REL}/${type}`}" Target="${esc(target)}"${out ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`);
  const { size } = p, media = new Map<string, string | null>(); const writers = new Map<string, { id: number; last: number }>(); let charts = 0, notes = 0;
  /** A sound or a video. It is written once, however often it is used. */
  const played = async (hash: string) => {
    if (!media.has(hash)) { const b = await o.asset(hash), type = b && mediaType(b), path = type ? `media/${hash.slice(0, 40)}.${MEDIA_TYPES[type]}` : null; media.set(hash, path); if (path) zip[`ppt/${path}`] = b!; }
    return media.get(hash) ?? null;
  };
  const picture = async (hash: string) => {
    if (!media.has(hash)) { const b = await o.asset(hash), type = b && imageType(b), ext = type?.slice(6).replace('jpeg', 'jpg'); media.set(hash, b && ext ? `media/${hash.slice(0, 40)}.${ext}` : null); if (b && ext) zip[`ppt/media/${hash.slice(0, 40)}.${ext}`] = b; }
    return media.get(hash) ?? null;
  };

  put('ppt/theme/theme1.xml', themeXml(p.theme), 'theme'); put('ppt/theme/theme2.xml', themeXml(p.theme), 'theme');
  // Master pages: what stands on every slide goes into the master, and the rest into its layout.
  type Links = [string, string, boolean?][]; const linking = (links: Links) => (type: string, target: string, out?: boolean) => { links.push([type, target, out]); return `rId${links.length}`; };
  const behindXml = async (items: Item[], from: number, s: Slide, link: ReturnType<typeof linking>, theme: Theme, every = false) => {
    const out: string[] = []; for (const [n, i] of items.entries()) { const id = from + n, x = i.role ? null : i.kind === 'picture' ? await picture(i.asset).then((f) => f && pictureXml(i, id, link('image', `../${f}`), theme)) : i.kind === 'line' ? lineXml(i, id, theme, { ...s, items }) : i.kind === 'diagram' ? diagramXml(i, id, theme, s) : i.kind === 'table' ? frame(i, id, tableXml(i, s, theme, (href) => link('hyperlink', href, true))) : i.kind === 'shape' ? shapeXml(i, id, s, theme, (href) => link('hyperlink', href, true)) : null; if (x) out.push(every ? x.replace(/ name="/, ' name="Every slide: ') : x); } return out;
  };
  // Each design is a master of its own, with its theme and its layouts, which are counted through all of them.
  const looks = [p, ...(p.designs ?? []).map((d) => designOf(p, d.id))], first1 = new Map<string, { from: number; layouts: Slide['layout'][] }>(); let made = 0;
  for (const [n, look] of looks.entries()) {
  const { theme } = look, from = made, ownTheme = `theme${n ? n + 2 : 1}.xml`; if (n) put(`ppt/theme/${ownTheme}`, themeXml(theme), 'theme');
  const masters = changedMasters(look), every = masterOf({ masters }, 'all'), ground: Slide = every ?? plainMaster('all', size, theme), layouts = layoutsOf({ masters }), first0: Links = [...layouts.map((_, i): [string, string] => ['slideLayout', `../slideLayouts/slideLayout${from + i + 1}.xml`]), ['theme', `../theme/${ownTheme}`]];
  first1.set(look.design ?? '', { from, layouts }); made += layouts.length;
  const ink = (s: Pick<Slide, 'bg' | 'blend'>) => usual({}, 0, s, theme).color, inked = !!every?.items.some((i) => i.kind === 'shape' && !i.color && i.text.length);
  const masterXml = master(theme, size, layouts.length, ground, await behindXml(every?.items ?? [], 100, ground, linking(first0), theme), 2147483649 + from + n, n ? p.designs![n - 1]!.name : '');
  put(`ppt/slideMasters/slideMaster${n + 1}.xml`, masterXml, 'presentationml.slideMaster');
  rels(`ppt/slideMasters/_rels/slideMaster${n + 1}.xml.rels`, first0);
  for (const [i, l] of layouts.entries()) {
    const m = masterOf({ masters }, l), s = m ?? plainMaster(l, size, theme, masters), links: Links = [['slideMaster', `../slideMasters/slideMaster${n + 1}.xml`]], link = linking(links);
    // A number that is dark on most slides could not be read on a dark title. Such a layout gets its own copy of what stands on every slide.
    const apart = inked && !m?.plain && ink(s) !== ink(ground), parts = [...(apart ? await behindXml(every!.items, 200, s, link, theme, true) : []), ...(m ? await behindXml(m.items, 400, s, link, theme) : [])];
    put(`ppt/slideLayouts/slideLayout${from + i + 1}.xml`, layout(l, layoutName({ masters }, l), theme, size, s, parts, !!m?.plain || apart), 'presentationml.slideLayout'); rels(`ppt/slideLayouts/_rels/slideLayout${from + i + 1}.xml.rels`, links);
  }
  }
  put('ppt/notesMasters/notesMaster1.xml', notesMaster(), 'presentationml.notesMaster'); rels('ppt/notesMasters/_rels/notesMaster1.xml.rels', [['theme', '../theme/theme2.xml']]);

  for (const [n, s] of p.slides.entries()) {
    const { theme, design } = showOf(p, s), { from, layouts } = first1.get(design ?? '')!, links: [string, string, boolean?][] = [['slideLayout', `../slideLayouts/slideLayout${from + Math.max(0, layouts.includes(s.layout) ? layouts.indexOf(s.layout) : layouts.indexOf('blank')) + 1}.xml`]], link = (type: string, target: string, out?: boolean) => { links.push([type, target, out]); return `rId${links.length}`; }, parts: string[] = [], starts: number[] = [], groups = o.still ? [] : groupsOf(s), plays = new Set<string>();
    for (const [k, i] of s.items.entries()) {
      const id = k + 2; starts.push(parts.length);
      if (i.kind === 'picture') {
        if (o.still && i.media?.said && i.media.sound) continue; const file = i.asset && await picture(i.asset), play = file && i.media && !o.still && await played(i.media.asset), at = play && `../${play}`; if (at) plays.add(i.id);
        if (file) parts.push(pictureXml(i, id, link('image', `../${file}`), theme, at ? { link: link(i.media!.sound ? 'audio' : 'video', at), embed: link(MEDIA_REL, at) } : undefined)); else if (!i.asset && i.role) parts.push(empty(i, id)); }
      else if (i.kind === 'chart') {
        charts++; const made = chartPart(i); zip[`ppt/embeddings/chart${charts}.xlsx`] = made.workbook; put(`ppt/charts/chart${charts}.xml`, made.xml, 'drawingml.chart');
        zip[`ppt/charts/_rels/chart${charts}.xml.rels`] = strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/package" Target="../embeddings/chart${charts}.xlsx"/></Relationships>`);
        parts.push(frame(i, id, `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${link('chart', `../charts/chart${charts}.xml`)}"/></a:graphicData>`));
      } else if (i.kind === 'table') parts.push(frame(i, id, tableXml(i, s, theme, (href) => link('hyperlink', href, true))));
      else if (i.kind === 'line') parts.push(lineXml(i, id, theme, s, o.still));
      else if (i.kind === 'diagram') parts.push(diagramXml(i, id, theme, s));
      else parts.push(shapeXml(i, id, s, theme, (href) => link('hyperlink', href, true), o.fit?.(s.id, i.id)));
    }
    for (const [a, b] of [...groups].reverse()) { const to = starts[b + 1] ?? parts.length; parts.splice(starts[a]!, to - starts[a]!, groupXml(s.items.slice(a, b + 1), GROUPS + a, parts.slice(starts[a], to))); }
    if (s.notes.trim()) {
      notes++; put(`ppt/notesSlides/notesSlide${notes}.xml`, notesXml(s.notes), 'presentationml.notesSlide'); rels(`ppt/notesSlides/_rels/notesSlide${notes}.xml.rels`, [['notesMaster', '../notesMasters/notesMaster1.xml'], ['slide', `../slides/slide${n + 1}.xml`]]);
      link('notesSlide', `../notesSlides/notesSlide${notes}.xml`);
    }
    if (s.talk) {
      // PowerPoint numbers the comments of each person.
      const known = new Map<string, [number, number]>(), corner = (id: string | undefined) => { const i = s.items.find((x) => x.id === id); return i ? `x="${Math.round(i.x * 6)}" y="${Math.round(i.y * 6)}"` : 'x="10" y="10"'; }, first = (x: Said) => s.talk!.find((y) => y.id === x.to) ?? x;
      for (const x of s.talk) { const name = x.name || 'Baobab', w = writers.get(name) ?? { id: writers.size, last: 0 }; writers.set(name, w); known.set(x.id, [w.id, ++w.last]); }
      put(`ppt/comments/comment${n + 1}.xml`, `<p:cmLst ${NS}>${s.talk.map((x) => { const [who, k] = known.get(x.id)!, up = x.to && known.get(x.to); return `<p:cm authorId="${who}" dt="${new Date(x.at).toISOString().slice(0, 23)}" idx="${k}"><p:pos ${corner(first(x).item)}/><p:text>${esc(x.text)}</p:text>${up ? `<p:extLst><p:ext uri="{C676402C-5697-4E1C-873F-D02D1690AC5C}"><p15:threadingInfo xmlns:p15="http://schemas.microsoft.com/office/powerpoint/2012/main" timeZoneBias="0"><p15:parentCm authorId="${up[0]}" idx="${up[1]}"/></p15:threadingInfo></p:ext></p:extLst>` : ''}</p:cm>`; }).join('')}</p:cmLst>`, 'presentationml.comments'); link('comments', `../comments/comment${n + 1}.xml`);
    }
    put(`ppt/slides/slide${n + 1}.xml`, `<p:sld ${NS}${s.hidden ? ' show="0"' : ''}${s.plain ? ' showMasterSp="0"' : ''}><p:cSld name="${esc(slideName(s))}">${back(backOf(s, theme), theme, s.blend)}${tree(parts)}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transitionXml(s.transition, s.wait)}${timingXml(oneForAll(s, groups), (id) => { const g = groups.find(([a]) => s.items[a]!.id === id); if (g) return GROUPS + g[0]; const k = s.items.findIndex((i) => i.id === id), i = s.items[k]; return !i || (i.kind === 'picture' && !i.asset && !i.role) ? undefined : k + 2; }, plays, size)}</p:sld>`, 'presentationml.slide');
    rels(`ppt/slides/_rels/slide${n + 1}.xml.rels`, links);
  }

  // Masters after the first come last, so that the slides keep their numbers.
  const first = 3, extra = first + p.slides.length + (writers.size ? 1 : 0) + (p.meta.loop ? 1 : 0);
  if (writers.size) put('ppt/commentAuthors.xml', `<p:cmAuthorLst ${NS}>${[...writers].map(([name, w]) => `<p:cmAuthor id="${w.id}" name="${esc(name)}" initials="${esc(name.split(/\s+/).map((v) => [...v][0] ?? '').join('').slice(0, 3))}" lastIdx="${w.last}" clrIdx="${w.id}"/>`).join('')}</p:cmAuthorLst>`, 'presentationml.commentAuthors');
  const ownShows = (p.shows ?? []).filter((w) => w.slides.length).map((w, n) => `<p:custShow name="${esc(w.name)}" id="${n}"><p:sldLst>${w.slides.map((s) => `<p:sld r:id="rId${first + p.slides.findIndex((x) => x.id === s)}"/>`).join('')}</p:sldLst></p:custShow>`).join('');
  put('ppt/presentation.xml', `<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst>${looks.map((_, n) => `<p:sldMasterId id="${2147483648 + n + (n ? first1.get(looks[n]!.design!)!.from : 0)}" r:id="rId${n ? extra + n : 1}"/>`).join('')}</p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>${p.slides.length ? `<p:sldIdLst>${p.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${first + i}"/>`).join('')}</p:sldIdLst>` : ''}<p:sldSz cx="${emu(size.w)}" cy="${emu(size.h)}"/><p:notesSz cx="6858000" cy="9144000"/>${ownShows ? `<p:custShowLst>${ownShows}</p:custShowLst>` : ''}</p:presentation>`, 'presentationml.presentation.main');
  if (p.meta.loop) put('ppt/presProps.xml', `<p:presentationPr ${NS}><p:showPr loop="1"/></p:presentationPr>`, 'presentationml.presProps');
  rels('ppt/_rels/presentation.xml.rels', [['slideMaster', 'slideMasters/slideMaster1.xml'], ['notesMaster', 'notesMasters/notesMaster1.xml'], ...p.slides.map((_, i): [string, string] => ['slide', `slides/slide${i + 1}.xml`]), ['theme', 'theme/theme1.xml'], ...(writers.size ? [['commentAuthors', 'commentAuthors.xml'] as [string, string]] : []), ...(p.meta.loop ? [['presProps', 'presProps.xml'] as [string, string]] : []), ...looks.slice(1).map((_, n): [string, string] => ['slideMaster', `slideMasters/slideMaster${n + 2}.xml`])]);
  const now = new Date().toISOString().replace(/\.\d+/, '');
  zip['docProps/core.xml'] = strToU8(`${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(p.meta.title)}</dc:title><dc:creator>${esc(o.author ?? '')}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${now}</dcterms:modified></cp:coreProperties>`);
  zip['docProps/app.xml'] = strToU8(`${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Baobab Slides</Application></Properties>`);
  zip['_rels/.rels'] = strToU8(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`);
  zip['[Content_Types].xml'] = strToU8(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Default Extension="webp" ContentType="image/webp"/>${Object.entries(MEDIA_TYPES).map(([type, ext]) => `<Default Extension="${ext}" ContentType="${type}"/>`).join('')}<Default Extension="xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${types.join('')}</Types>`);
  // The list of contents comes first in files Office writes, and some programs expect that.
  return zipSync({ '[Content_Types].xml': zip['[Content_Types].xml'], ...Object.fromEntries(Object.entries(zip).map(([k, v]) => [k, k.startsWith('ppt/media/') ? [v, { level: 0 as const }] as [Uint8Array, { level: 0 }] : v])) }, { level: 6 });
}

// ---- Colours and frames ------------------------------------------------------------------------------------------------

/** The names PowerPoint gives the colours. In a dark theme its "background" and "text" change places. */
const names = (t: Theme): Record<Slot, string> => ({ ...(t.bg === 'dk1' ? { dk1: 'bg1', lt1: 'tx1', dk2: 'bg2', lt2: 'tx2' } : { dk1: 'tx1', lt1: 'bg1', dk2: 'tx2', lt2: 'bg2' }), a1: 'accent1', a2: 'accent2', a3: 'accent3', a4: 'accent4', a5: 'accent5', a6: 'accent6' });
const color = (c: Color, t: Theme, clear = 0) => { const a = clear ? `<a:alpha val="${Math.round((100 - clear) * 1000)}"/>` : ''; return c.startsWith('#') ? `<a:srgbClr val="${c.slice(1).toUpperCase()}">${a}</a:srgbClr>` : `<a:schemeClr val="${names(t)[c as Slot]}">${a}</a:schemeClr>`; };
export const solid = (c: Color | undefined, t: Theme, clear = 0) => (c ? `<a:solidFill>${color(c, t, clear)}</a:solidFill>` : '<a:noFill/>');
const filling = (c: Color | undefined, blend: Blend | undefined, t: Theme, clear = 0) => (c && blend ? `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">${color(c, t, clear)}</a:gs><a:gs pos="100000">${color(blend.to, t, clear)}</a:gs></a:gsLst><a:lin ang="${blend.dir * 60_000}" scaled="0"/></a:gradFill>` : solid(c, t, clear));
const shade = (s: Shadow | undefined, t: Theme) => (s ? `<a:effectLst><a:outerShdw blurRad="${emu(s.blur)}" dist="${emu(s.far)}" dir="${Math.round(s.dir * 60_000)}" algn="ctr" rotWithShape="0">${color(s.color, t, s.clear)}</a:outerShdw></a:effectLst>` : '');
const back = (c: Color, t: Theme, blend?: Blend) => `<p:bg><p:bgPr>${filling(c, blend, t)}<a:effectLst/></p:bgPr></p:bg>`;
const tree = (parts: string[]) => `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${parts.join('')}</p:spTree>`;
export const xfrm = (i: Pick<Item, 'x' | 'y' | 'w' | 'h' | 'rot' | 'flipH' | 'flipV'>, tag = 'a:xfrm') => `<${tag}${i.rot ? ` rot="${Math.round(i.rot * 60_000)}"` : ''}${i.flipH ? ' flipH="1"' : ''}${i.flipV ? ' flipV="1"' : ''}><a:off x="${emu(i.x)}" y="${emu(i.y)}"/><a:ext cx="${emu(i.w)}" cy="${emu(i.h)}"/></${tag}>`;
/** "Fixed" in the name is how Baobab knows later that a thing belongs to the background. */
const named = (i: Pick<Item, 'alt' | 'fixed'>, id: number, name: string) => `<p:cNvPr id="${id}" name="${i.fixed ? 'Fixed ' : ''}${name} ${id - 1}"${i.alt ? ` descr="${esc(i.alt)}"` : ''}/>`;
export const stroke = (c: Color | undefined, w: number | undefined, t: Theme, dash?: 1, ends = '') => (c && w !== 0 ? `<a:ln w="${emu(w ?? 1)}">${solid(c, t)}${dash ? '<a:prstDash val="dash"/>' : ''}${ends}</a:ln>` : '<a:ln><a:noFill/></a:ln>');
const frame = (i: Item, id: number, inner: string) => `<p:graphicFrame><p:nvGraphicFramePr>${named(i, id, i.kind === 'table' ? 'Table' : 'Chart')}<p:cNvGraphicFramePr>${i.kind === 'table' ? '<a:graphicFrameLocks noGrp="1"/>' : ''}</p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>${xfrm(i, 'p:xfrm')}<a:graphic>${inner}</a:graphic></p:graphicFrame>`;

// ---- Words -------------------------------------------------------------------------------------------------------------

function typeface(font: string, t: Theme) { const f = esc(font === t.body ? '+mn-lt' : font === t.head ? '+mj-lt' : font); return f.startsWith('+') ? `<a:latin typeface="${f}"/>` : `<a:latin typeface="${f}"/><a:cs typeface="${f}"/>`; }
function paragraph(x: Para, item: Parameters<typeof usual>[0], s: Pick<Slide, 'bg' | 'blend'>, t: Theme, link: (href: string) => string): string {
  const level = x.level ?? 0, u = usual(item, level, s, t), left = level * INDENT + (x.list ? HANG : 0), space = (tag: string, v: number | undefined) => (v === undefined ? '' : `<a:${tag}><a:spcPts val="${Math.round(v * 100)}"/></a:${tag}>`);
  const pr = `<a:pPr marL="${emu(left)}" indent="${x.list ? -emu(HANG) : 0}" algn="${(item as Partial<ShapeItem>).art?.bend ? 'ctr' : { left: 'l', center: 'ctr', right: 'r', justify: 'just' }[x.align ?? 'left']}"${level ? ` lvl="${level}"` : ''}>${x.line ? `<a:lnSpc><a:spcPct val="${Math.round(x.line * 100_000)}"/></a:lnSpc>` : ''}${space('spcBef', x.before ?? u.before)}${space('spcAft', x.after)}${x.list === 'bullet' ? '<a:buFont typeface="Arial"/><a:buChar char="•"/>' : x.list === 'number' ? '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>' : '<a:buNone/>'}</a:pPr>`;
  const { art } = item as Partial<ShapeItem>, edge = art?.edge ? stroke(art.edge, art.edgeW, t) : '', glow = art?.glow ? `<a:effectLst><a:glow rad="${emu(art.glowR ?? 8)}">${color(art.glow, t, 45)}</a:glow></a:effectLst>` : '';
  const rpr = (tag: string, r: Para['runs'][number] | null) => `<a:${tag} lang="en-GB" sz="${Math.round((r?.size ?? u.size) * 100)}" b="${r?.b || u.b ? 1 : 0}"${r?.i ? ' i="1"' : ''}${r?.u ? ' u="sng"' : ''}${r?.s ? ' strike="sngStrike"' : ''}${r?.up ? ` baseline="${r.up > 0 ? 30_000 : -25_000}"` : ''} dirty="0">${edge}${r?.color || !art?.to ? solid(r?.color ?? u.color, t) : filling(u.color, { to: art.to, dir: art.dir ?? 0 }, t)}${glow}${typeface(r?.font ?? u.font, t)}${r?.link ? `<a:hlinkClick r:id="${link(r.link)}"/>` : ''}</a:${tag}>`;
  const runs = x.runs.map((r) => r.text.split('\n').map((v, i) => `${i ? `<a:br>${rpr('rPr', r)}</a:br>` : ''}${v ? `<a:r>${rpr('rPr', r)}<a:t>${esc(v.replace(/\t/g, ' '))}</a:t></a:r>` : ''}`).join('')).join('');
  // The number and the day are written by PowerPoint itself.
  const { auto } = item as Partial<ShapeItem>, field = auto === 'number' || auto === 'date' ? `<a:fld id="{${auto === 'number' ? 'B6F15528-21DE-4FAA-801E-634DDDAF4B2B' : '5BCAD085-E8A6-8845-BD4E-CB4CCA059FC4'}}" type="${auto === 'number' ? 'slidenum' : 'datetime3'}">${rpr('rPr', x.runs[0] ?? null)}<a:t>${auto === 'number' ? '‹#›' : new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</a:t></a:fld>` : '';
  return `<a:p>${pr}${field || runs}${rpr('endParaRPr', null)}</a:p>`;
}
const body = (i: ShapeItem, fit: number | undefined) => `<a:bodyPr wrap="${i.art?.bend ? 'none' : 'square'}" ${inset(i)}>${i.art?.bend ? `<a:prstTxWarp prst="${WARPS[i.art.bend]}"><a:avLst>${i.art.bend === 'circle' ? `<a:gd name="adj" fmla="val ${CIRCLE_FROM}"/>` : ''}</a:avLst></a:prstTxWarp>` : ''}${i.role ? `<a:normAutofit${fit && fit < 1 ? ` fontScale="${Math.round(fit * 100_000)}"` : ''}/>` : '<a:noAutofit/>'}</a:bodyPr><a:lstStyle/>`;

/** How far the words of a shape keep from its edges, and where they stand. */
export const inset = (i: ShapeItem) => { const [px, py] = i.pad ?? [10, 5]; return `lIns="${emu(px)}" tIns="${emu(py)}" rIns="${emu(px)}" bIns="${emu(py)}" rtlCol="0" anchor="${{ top: 't', middle: 'ctr', bottom: 'b' }[i.v ?? (i.role ? 'top' : 'middle')]}"`; };
export const geometry = (i: ShapeItem) => (i.path ? `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="r" b="b"/><a:pathLst><a:path w="10000" h="10000">${pathXml(i.path)}</a:path></a:pathLst></a:custGeom>` : `<a:prstGeom prst="${PRESETS[i.shape]}"><a:avLst/></a:prstGeom>`);
function shapeXml(i: ShapeItem, id: number, s: Slide, t: Theme, link: (href: string) => string, fit?: number): string {
  const seen = new Map<string, string>(), once = (h: string) => { if (!seen.has(h)) seen.set(h, link(h)); return seen.get(h)!; };
  const box = !i.fill && !i.line && i.shape === 'rect' && !i.path && !i.role;
  return `<p:sp><p:nvSpPr>${named(i, id, i.auto ? { number: 'Slide number', date: 'Day', footer: 'Footer' }[i.auto] : i.role === 'title' ? 'Title' : box ? 'Text' : i.role ? 'Text' : 'Shape')}<p:cNvSpPr${box ? ' txBox="1"' : ''}>${i.role ? '<a:spLocks noGrp="1"/>' : ''}</p:cNvSpPr><p:nvPr>${i.role ? `<p:ph ${HOLDERS[i.role]}/>` : ''}</p:nvPr></p:nvSpPr><p:spPr>${xfrm(i)}${geometry(i)}${filling(i.fill, i.blend, t, i.clear)}${stroke(i.line, i.lineW, t, i.dash)}${shade(i.shadow, t)}</p:spPr><p:txBody>${body(i, fit)}${i.text.map((x) => paragraph(x, i, s, t, once)).join('')}</p:txBody></p:sp>`;
}
function pathXml(path: string): string {
  return (path.match(/[MLCZ][^MLCZ]*/g) ?? []).map((c) => {
    const n = (c.match(/-?\d+(?:\.\d+)?/g) ?? []).map((v) => Math.round(Number(v))), pts: string[] = []; for (let k = 0; k + 1 < n.length; k += 2) pts.push(`<a:pt x="${n[k]}" y="${n[k + 1]}"/>`);
    if (c[0] === 'Z') return '<a:close/>'; if (c[0] === 'C') return Array.from({ length: Math.floor(pts.length / 3) }, (_, k) => `<a:cubicBezTo>${pts.slice(k * 3, k * 3 + 3).join('')}</a:cubicBezTo>`).join('');
    return pts.map((x, k) => (c[0] === 'M' && !k ? `<a:moveTo>${x}</a:moveTo>` : `<a:lnTo>${x}</a:lnTo>`)).join('');
  }).join('');
}
/** The mark of the note that holds the list of a diagram. */
export const DIAGRAM_NOTE = '{B0A0BAB0-0FF1-4CE0-9D1A-6A3A00000001}';
/** The numbers of groups start here, far from those of single things. */
const GROUPS = 900_000;
/** Which things stand in a group in the file, from the first to the last. PowerPoint has no places of a layout, tables or films in groups, and lets a group come and go only as a whole. */
function groupsOf(s: Slide): [number, number][] {
  const out: [number, number][] = [], acts = (i: Item) => JSON.stringify([...Object.values(FIELDS).flat() as string[], 'goTo', 'goWay'].map((k) => (i as unknown as Record<string, unknown>)[k]));
  for (let a = 0; a < s.items.length; a++) { const g = s.items[a]!.group; if (!g) continue; let b = a; while (s.items[b + 1]?.group === g) b++; const l = s.items.slice(a, b + 1); if (b > a && !s.items.some((i, n) => i.group === g && (n < a || n > b)) && l.every((i) => !i.role && !i.fixed && i.kind !== 'table' && !(i.kind === 'picture' && (i.media || !i.asset)) && acts(i) === acts(l[0]!) && !i.each)) out.push([a, b]); a = b; }
  return out;
}
/** For what happens on the slide, a group is one thing. */
const oneForAll = (s: Slide, groups: [number, number][]): Slide => (groups.length ? { ...s, items: s.items.flatMap((i, n) => { const g = groups.find(([a, b]) => n >= a && n <= b); return !g ? [i] : n === g[0] ? [{ ...i, kind: 'picture', asset: '' } as Item] : []; }) } : s);
function groupXml(list: Item[], id: number, parts: string[]): string {
  const box = list.map((i) => { const a = ((i.rot ?? 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a)), w = i.w * c + i.h * n, h = i.w * n + i.h * c, x = i.x + (i.w - w) / 2, y = i.y + (i.h - h) / 2; return [x, y, x + w, y + h] as const; }), x = Math.min(...box.map((b) => b[0])), y = Math.min(...box.map((b) => b[1])), at = (o: string, e: string) => `<a:${o} x="${emu(x)}" y="${emu(y)}"/><a:${e} cx="${emu(Math.max(...box.map((b) => b[2])) - x)}" cy="${emu(Math.max(...box.map((b) => b[3])) - y)}"/>`;
  return `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="${id}" name="Group ${id - GROUPS + 1}"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${at('off', 'ext')}${at('chOff', 'chExt')}</a:xfrm></p:grpSpPr>${parts.join('')}</p:grpSp>`;
}
/** A diagram becomes a group of ordinary shapes. The list it is made of goes along in a note that other programs leave alone. */
function diagramXml(i: DiagramItem, id: number, t: Theme, s: Slide): string {
  const spot = (tag: string, end: string) => `<a:${tag} x="${emu(i.x)}" y="${emu(i.y)}"/><a:${end} cx="${emu(i.w)}" cy="${emu(i.h)}"/>`, note = `<a:extLst><a:ext uri="${DIAGRAM_NOTE}"><bo:diagram xmlns:bo="urn:baobab-office:slides" form="${i.form}"${i.tint ? ` tint="${i.tint}"` : ''}${i.mixed ? ' mixed="1"' : ''}${i.soft ? ' soft="1"' : ''} words="${esc(i.words).replaceAll('\n', '&#10;').replaceAll('\t', '&#9;')}"/></a:ext></a:extLst>`;
  return `<p:grpSp><p:nvGrpSpPr>${named(i, id, 'Diagram').replace(/\/>$/, `>${note}</p:cNvPr>`)}<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm>${spot('off', 'ext')}${spot('chOff', 'chExt')}</a:xfrm></p:grpSpPr>${placed(i).map((x, n) => (x.kind === 'line' ? lineXml(x, id * 1000 + n, t, { ...s, items: [] }) : shapeXml(x, id * 1000 + n, s, t, () => ''))).join('')}</p:grpSp>`;
}
const empty = (i: Item, id: number) => `<p:sp><p:nvSpPr>${named(i, id, 'Picture')}<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph ${HOLDERS.picture}/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(i)}</p:spPr></p:sp>`;
const pictureXml = (i: Extract<Item, { kind: 'picture' }>, id: number, rel: string, t: Theme, play?: { link: string; embed: string }) => { const m = i.media, trim = m && (m.from || m.cut) ? `<p14:trim${m.from ? ` st="${Math.round(m.from * 1000)}"` : ''}${m.cut ? ` end="${Math.round(m.cut * 1000)}"` : ''}/>` : '', c = i.crop?.map((v) => Math.round(v * 100_000)); return `<p:pic><p:nvPicPr>${play ? named(i, id, m!.sound ? 'Sound' : 'Video').replace(/\/>$/, '><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr>') : named(i, id, 'Picture')}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>${play ? `<p:nvPr><a:${m!.sound ? 'audio' : 'video'}File r:link="${play.link}"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="${play.embed}">${trim}</p14:media></p:ext></p:extLst></p:nvPr>` : '<p:nvPr/>'}</p:nvPicPr><p:blipFill><a:blip r:embed="${rel}"/>${c ? `<a:srcRect l="${c[0]}" t="${c[1]}" r="${c[2]}" b="${c[3]}"/>` : ''}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(i)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${shade(i.shadow, t)}</p:spPr></p:pic>`; };
/** Office only knows the middles of the sides (and a few more). A line at another place stands right, and goes to the middle when its shape is moved there. */
function lineXml(i: LineItem, id: number, t: Theme, s: Slide, still = false): string {
  // LibreOffice would draw a line at a place of its own to the middle of the side. On paper nothing has to follow, so the line is only drawn.
  const hold = (tag: string, h: LineItem['from']) => { const k = h ? s.items.findIndex((x) => x.id === h.id) : -1, on = s.items[k]; return !h || !on ? '' : `<a:${tag} id="${k + 2}" idx="${on.kind === 'shape' && !on.path ? spotNumber(on.shape, h.side) : h.side}"/>`; }, held = still ? '' : `${hold('stCxn', i.from)}${hold('endCxn', i.to)}`;
  const pen = stroke(i.line, i.lineW, t, i.dash, `${i.start ? '<a:headEnd type="triangle"/>' : ''}${i.end ? '<a:tailEnd type="triangle"/>' : ''}`), flat = lineOf(...ends(i)), drawn = still && drawnLine({ ...i, ...flat, rot: undefined });
  if (drawn) return `<p:sp><p:nvSpPr>${named(i, id, 'Line')}<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(drawn.box)}${drawn.path}<a:noFill/>${pen}</p:spPr></p:sp>`;
  const { box, preset, adjust } = connectorOf(i, ...ends(i), !!held);
  return `<p:cxnSp><p:nvCxnSpPr>${named(i, id, 'Line')}${held ? `<p:cNvCxnSpPr>${held}</p:cNvCxnSpPr>` : '<p:cNvCxnSpPr/>'}<p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(box)}<a:prstGeom prst="${preset}">${adjust ? `<a:avLst>${adjust}</a:avLst>` : '<a:avLst/>'}</a:prstGeom>${pen}</p:spPr></p:cxnSp>`;
}

// ---- Tables and charts -------------------------------------------------------------------------------------------------

/** How a cell says that it is part of a joined one. */
const spans = (i: TableItem, r: number, c: number) => { const j = joinAt(i, r, c); if (!j) return ''; const down = j[2] - j[0] + 1, right = j[3] - j[1] + 1; return `${r === j[0] && down > 1 ? ` rowSpan="${down}"` : ''}${c === j[1] && right > 1 ? ` gridSpan="${right}"` : ''}${c > j[1] ? ' hMerge="1"' : ''}${r > j[0] ? ' vMerge="1"' : ''}`; };
function tableXml(i: TableItem, s: Slide, t: Theme, link: (href: string) => string): string {
  const line = (e: string, l: Line | undefined) => (l ? `<a:ln${e} w="${emu(l.w)}">${solid(l.color, t, l.clear)}${l.dash ? `<a:prstDash val="${l.dash === 'dot' ? 'sysDot' : 'dash'}"/>` : ''}</a:ln${e}>` : `<a:ln${e} w="0"><a:noFill/></a:ln${e}>`);
  // Inside of joined cells there are no lines.
  const lines = (r: number, c: number) => { const [r1, c1, r2, c2] = joinAt(i, r, c) ?? [r, c, r, c]; return line('L', c === c1 ? leftLine(i, r, c, s, t) : undefined) + line('R', c === c2 ? leftLine(i, r, c + 1, s, t) : undefined) + line('T', r === r1 ? topLine(i, r, c, s, t) : undefined) + line('B', r === r2 ? topLine(i, r + 1, c, s, t) : undefined); };
  const rows = i.rows.map((row, r) => { return `<a:tr h="${emu(row.h)}">${row.cells.map((c, k) => { const look = cellLook(i, r, k, s, t); return `<a:tc${spans(i, r, k)}><a:txBody><a:bodyPr/><a:lstStyle/>${cellParas(c, i.styles?.[`${r}:${k}`], look).map((v) => paragraph({ align: look.align, before: 0, ...v, runs: v.runs.map((x) => ({ size: look.size, ...x })) }, { size: look.size, color: look.color, font: look.font }, s, t, link)).join('')}</a:txBody><a:tcPr marL="95250" marR="95250" marT="47625" marB="47625" anchor="${{ top: 't', middle: 'ctr', bottom: 'b' }[look.v]}">${lines(r, k)}${solid(look.fill, t)}</a:tcPr></a:tc>`; }).join('')}</a:tr>`; }).join('');
  return `<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${i.head ? ' firstRow="1"' : ''}${i.side ? ' firstCol="1"' : ''}${i.last ? ' lastRow="1"' : ''}${i.flat ? '' : ' bandRow="1"'}><a:tableStyleId>${skinId(i)}</a:tableStyleId></a:tblPr><a:tblGrid>${i.cols.map((w) => `<a:gridCol w="${emu(w)}"/>`).join('')}</a:tblGrid>${rows}</a:tbl></a:graphicData>`;
}

// ---- Theme, master, layouts, notes ---------------------------------------------------------------------------------------

function themeXml(t: Theme): string {
  const c = (tag: string, s: Slot) => `<a:${tag}><a:srgbClr val="${t.colors[s].slice(1).toUpperCase()}"/></a:${tag}>`, fonts = (tag: string, f: string) => `<a:${tag}><a:latin typeface="${esc(f)}"/><a:ea typeface=""/><a:cs typeface=""/></a:${tag}>`, ph = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  return `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${esc(t.id === 'own' ? t.name : `Baobab ${t.name}`)}"><a:themeElements><a:clrScheme name="${esc(t.name)}">${c('dk1', 'dk1')}${c('lt1', 'lt1')}${c('dk2', 'dk2')}${c('lt2', 'lt2')}${SLOTS.slice(4).map((s, i) => c(`accent${i + 1}`, s)).join('')}${c('hlink', 'a2')}${c('folHlink', 'a5')}</a:clrScheme><a:fontScheme name="${esc(t.name)}">${fonts('majorFont', t.head)}${fonts('minorFont', t.body)}</a:fontScheme><a:fmtScheme name="Baobab"><a:fillStyleLst>${ph.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${[9525, 19050, 28575].map((w) => `<a:ln w="${w}">${ph}</a:ln>`).join('')}</a:lnStyleLst><a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${ph.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
}
const holder = (i: ReturnType<typeof layoutItems>[number], id: number, t: Theme, s: Pick<Slide, 'bg'>) => i.kind === 'picture' ? empty(i as Item, id) : shapeXml({ ...i, id: '', text: [{ ...(i as ShapeItem).text[0]!, runs: [{ text: i.role === 'title' ? 'Title' : 'Text' }] }] } as ShapeItem, id, s as Slide, t, () => '');
function decor(t: Theme, l: Slide['layout'], size: Presentation['size'], from: number) { return decoration(t, { layout: l }, size).map((d, n) => `<p:sp><p:nvSpPr><p:cNvPr id="${from + n}" name="Baobab decoration"/><p:cNvSpPr/><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr>${xfrm(d)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${solid(d.fill, t)}<a:ln><a:noFill/></a:ln></p:spPr></p:sp>`); }
function layout(l: Slide['layout'], name: string, t: Theme, size: Presentation['size'], s: Slide, parts: string[], alone: boolean): string {
  const type = { title: 'title', content: 'obj', two: 'twoObj', section: 'secHead', picture: 'picTx', titleOnly: 'titleOnly', quote: 'cust', blank: 'blank' }[isOwn(l) ? 'quote' : l], items = layoutItems(l, size, [s]);
  return `<p:sldLayout ${NS} type="${type}" preserve="1"${isOwn(l) ? ' userDrawn="1"' : ''}${alone ? ' showMasterSp="0"' : ''}><p:cSld name="${esc(name)}">${s.bg ? back(s.bg, t, s.blend) : ''}${tree([...decor(t, l, size, 50), ...parts, ...items.map((i, n) => holder(i, n + 2, t, s))])}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}
function master(t: Theme, size: Presentation['size'], layouts: number, ground: Slide, parts: string[], ids: number, name: string): string {
  const m = names(t), [title, content] = layoutItems('content', size), lvl = (n: number, pt: number, extra: string, font: string) => `<a:lvl${n}pPr marL="${emu((n - 1) * INDENT + HANG)}" indent="${-emu(HANG)}" algn="l">${extra}<a:defRPr sz="${pt * 100}"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="${font}"/></a:defRPr></a:lvl${n}pPr>`;
  return `<p:sldMaster ${NS}><p:cSld${name ? ` name="${esc(name)}"` : ''}>${back(backOf(ground, t), t, ground.blend)}${tree([holder(title!, 2, t, {}), holder(content!, 3, t, {}), ...parts])}</p:cSld><p:clrMap bg1="${m.lt1 === 'bg1' ? 'lt1' : 'dk1'}" tx1="${m.lt1 === 'bg1' ? 'dk1' : 'lt1'}" bg2="${m.lt1 === 'bg1' ? 'lt2' : 'dk2'}" tx2="${m.lt1 === 'bg1' ? 'dk2' : 'lt2'}" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst>${Array.from({ length: layouts }, (_, i) => `<p:sldLayoutId id="${ids + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldLayoutIdLst><p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:buNone/><a:defRPr sz="3600"${t.headBold ? ' b="1"' : ''}><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mj-lt"/></a:defRPr></a:lvl1pPr></p:titleStyle><p:bodyStyle>${[24, 21, 18, 17, 17].map((pt, i) => lvl(i + 1, pt, '<a:buFont typeface="Arial"/><a:buChar char="•"/>', '+mn-lt')).join('')}</p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`;
}
const noteShape = (id: number, name: string, ph: string, y: number, h: number, inner: string) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"${ph.includes('sldImg') ? ' noRot="1" noChangeAspect="1"' : ''}/></p:cNvSpPr><p:nvPr><p:ph ${ph}/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="${y}"/><a:ext cx="5486400" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>${inner}</p:sp>`;
const notesMaster = () => `<p:notesMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>${tree([noteShape(2, 'Slide', 'type="sldImg" idx="2"', 1143000, 3086100, ''), noteShape(3, 'Notes', 'type="body" sz="quarter" idx="3"', 4400550, 3600450, '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-GB"/><a:t>Notes</a:t></a:r></a:p></p:txBody>')])}</p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:notesStyle><a:lvl1pPr><a:defRPr sz="1200"/></a:lvl1pPr></p:notesStyle></p:notesMaster>`;
const notesXml = (text: string) => `<p:notes ${NS}><p:cSld>${tree([noteShape(2, 'Slide', 'type="sldImg"', 1143000, 3086100, ''), noteShape(3, 'Notes', 'type="body" idx="1"', 4400550, 3600450, `<p:txBody><a:bodyPr/><a:lstStyle/>${text.split('\n').map((l) => `<a:p>${l ? `<a:r><a:rPr lang="en-GB"/><a:t>${esc(l)}</a:t></a:r>` : ''}</a:p>`).join('')}</p:txBody>`)])}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`;
