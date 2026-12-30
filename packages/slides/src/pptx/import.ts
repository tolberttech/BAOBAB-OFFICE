/** Reads PowerPoint files. What Baobab cannot keep is left out and named, never dropped in silence. */
import { leftLine, lineAbove, lineBefore, skinOf } from '../skins.ts';
import { bendFrom, type Art } from '../art.ts';
import { dockOn, ends, holds, lineOf, sidePoint, SIDES } from '../lines.ts';
import { strFromU8, unzipSync } from 'fflate';
import { bendOf, imageType, mediaType, NEAR_SHAPES as CLOSE, PRESET_SHAPES as NAMES, safeLink, sha256Hex } from '@baobab/docs';
import { all, child, find, findAll, parseXml, textOf, val, type El } from '@baobab/docs/xml';
import { readCharts } from '@baobab/sheets/xlsx';
import { runsFrom, type PartLook } from '@baobab/sheets/runs';
import { cellLook, letterLook, type CellStyle, joinAt, type Join, cleanItem, cleanPresentation, hexOf, isOwn, LAYOUT_NAMES, LAYOUTS, LINE, MAX_DESIGNS, MAX_OWN, newId, plain, SLOTS, THEMES, TRANSITIONS, usual, type Align, type Color, type DiagramItem, type Item, type Layout, type Media, type Para, type Presentation, type Role, type Run, type Said, type Shadow, type ShapeItem, type Slide, type Slot, type Theme } from '../model.ts';
import { partsOf } from '../diagram.ts';
import { designOf, changedMasters, masterId, pageOf, type MasterPage } from '../masters.ts';
import { readTiming } from './timing.ts';

export class PptxError extends Error {}
const WARNINGS = {
  animations: 'Some animations were simplified or left out. Things still come in one after the other.',
  transitions: 'Some changes between slides became a simple fade.',
  media: 'Some sounds or videos were left out: they are larger than 50 MB, in a format browsers cannot play such as WMV, or only linked to. A picture shows where they were.',
  metafile: 'Some pictures are in a format browsers cannot show, such as EMF, and were left out.',
  shapes: 'Some shapes are of a kind Baobab Slides does not have. They became rectangles.',
  adjusted: 'Some shapes have slightly different corners or points.',
  connectors: 'Some connecting lines with many corners became simpler.',
  gradient: 'Some colours that change gradually became simpler: two colours in one direction, or one colour.',
  effects: 'Glow, reflections, 3D and similar effects were left out. Ordinary shadows stay.',
  smartart: 'SmartArt became ordinary shapes and text.',
  charts: 'Some charts are of a kind Baobab Slides cannot draw. They were left out.',
  scales: 'Charts with two scales, or of several kinds at once, became one chart for each.',
  chartStyle: 'Charts keep their numbers, kind and colours, but not their fonts, effects and the colours of single columns.',
  tableLook: 'Tables keep their words with their looks, their lines and one alignment for each cell. A ready-made style that Baobab does not have becomes that of the theme.',
  objects: 'Embedded files and equations were left out, or became pictures.',
  background: 'Some backgrounds with a pattern became one colour.',
  macros: 'Macros were left out.',
} as const;
type Code = keyof typeof WARNINGS;
export interface SlideWarning { code: string; message: string }

const LIMIT_BYTES = 600 * 1024 * 1024, LIMIT_ENTRIES = 20_000, LIMIT_MEDIA = 50 * 1024 * 1024;
export async function importPptx(bytes: Uint8Array, fileName = 'presentation.pptx'): Promise<{ presentation: Presentation; assets: Map<string, Uint8Array>; warnings: SlideWarning[] }> {
  let files: Record<string, Uint8Array>;
  try {
    let total = 0, entries = 0;
    files = unzipSync(bytes, { filter: (f) => { if (/\.(avi|wmv|wma|bin|fntdata)$/i.test(f.name) || (/\.(mp4|m4v|mov|webm|ogv|mp3|wav|m4a|ogg)$/i.test(f.name) && f.originalSize > LIMIT_MEDIA)) return false; total += f.originalSize; if (++entries > LIMIT_ENTRIES || total > LIMIT_BYTES) throw new PptxError('This file is too large to open safely.'); return true; } });
  } catch (error) {
    if (error instanceof PptxError) throw error;
    if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new PptxError('This is an older .ppt file, or it is protected with a password. Open it in the program that made it, save it as .pptx without a password, and try again.');
    throw new PptxError('This is not a PowerPoint presentation, or it is damaged.');
  }
  try { return await new Reader(files).read(fileName.replace(/\.[^.]+$/, '').slice(0, 200) || 'Untitled presentation'); } catch (error) {
    if (error instanceof PptxError) throw error;
    throw new PptxError('This presentation could not be read. It may be damaged.', { cause: error });
  }
}

const on = (v: string | undefined, missing = false) => (v === undefined ? missing : v === '1' || v === 'true' || v === 'on');
const resolve = (base: string, target: string) => { if (target.startsWith('/')) return target.slice(1); const parts = base.split('/').slice(0, -1); for (const p of target.split('/')) if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); return parts.join('/'); };
const px = (v: string | undefined) => (Number(v) || 0) / 9525, near = (n: number) => Math.round(n * 100) / 100;

interface Link { id: string; type: string; target: string; out: boolean }
interface Box { x: number; y: number; w: number; h: number; rot: number; flipH: boolean; flipV: boolean }
type Move = (b: Box) => Box;
/** A page of the file: a slide, a layout or a master, with what its names and links mean. */
interface Page { path: string; root: El; links: Link[]; map: Record<string, string>; scheme: Record<string, string>; fonts: { head: string; body: string }; own: boolean }
interface Paint { hex: string; slot?: Slot; clear: number; blend?: { to: Paint; dir: number } }
interface TextLook { art?: Art; shadow?: Shadow; size?: number; b?: boolean; i?: boolean; u?: boolean; s?: boolean; up?: 1 | -1 | 0; caps?: boolean; color?: Paint; font?: string; align?: Align; list?: 'bullet' | 'number' | 'none'; line?: number; linePt?: number; before?: number; beforePct?: number; after?: number }

const FEW: Record<string, string> = { black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', gray: '808080', orange: 'ffa500', purple: '800080', cyan: '00ffff', magenta: 'ff00ff', brown: 'a52a2a' };

class Reader {
  private files: Record<string, Uint8Array>; private warnings = new Set<Code>(); private parts = new Map<string, El | undefined>(); private pages = new Map<string, Page>(); private assets = new Map<string, Uint8Array>(); private hashes = new Map<string, string | null>();
  private theme: Theme = THEMES[0]!; private mainTheme = ''; private size = { w: 1280, h: 720 }; private usualText: El | undefined;
  constructor(files: Record<string, Uint8Array>) { this.files = files; }
  private ours = false;
  private quiet = false; private warn(c: Code) { if (!this.quiet) this.warnings.add(c); }
  private part(path: string): El | undefined { if (!this.parts.has(path)) { const f = this.files[path]; this.parts.set(path, f && parseXml(strFromU8(f))); } return this.parts.get(path); }
  private links(path: string): Link[] { const cut = path.lastIndexOf('/') + 1; return all(this.part(`${path.slice(0, cut)}_rels/${path.slice(cut)}.rels`), 'Relationship').map((r) => ({ id: r.attrs.Id ?? '', type: (r.attrs.Type ?? '').split('/').pop()!, out: r.attrs.TargetMode === 'External', target: r.attrs.TargetMode === 'External' ? r.attrs.Target ?? '' : resolve(path, r.attrs.Target ?? '') })); }

  async read(title: string) {
    const main = this.links('').find((r) => r.type === 'officeDocument')?.target ?? 'ppt/presentation.xml', root = this.part(main);
    if (!root || root.name !== 'presentation') throw new PptxError('This is not a PowerPoint presentation. It may be a document or a spreadsheet.');
    const links = this.links(main), size = child(root, 'sldSz'), source = strFromU8(this.files[main]!);
    if (size) this.size = { w: Math.round(px(size.attrs.cx)), h: Math.round(px(size.attrs.cy)) };
    // Our own file, not saved by another program since.
    const by = this.files['docProps/app.xml'] && find(this.part('docProps/app.xml'), 'Application'); this.ours = !!by && textOf(by) === 'Baobab Slides';
    this.usualText = child(root, 'defaultTextStyle');
    if (Object.keys(this.files).some((f) => /vbaProject/i.test(f))) this.warn('macros');
    // Both the number and the link of a slide are called "id", so the links are read from the text itself.
    const ids = [...(/<(?:\w+:)?sldIdLst\b[\s\S]*?<\/(?:\w+:)?sldIdLst>/.exec(source)?.[0] ?? '').matchAll(/<(?:\w+:)?sldId\b[^>]*?\s\w+:id="([^"]+)"/g)].map((m) => m[1]);
    const paths = ids.map((id) => links.find((l) => l.id === id)).filter((l): l is Link => l?.type === 'slide' && !!this.files[l.target]).map((l) => l.target);
    await this.readDesigns(paths, links.filter((l) => l.type === 'slideMaster' && this.files[l.target]).map((l) => l.target)); const slides: Slide[] = [];
    for (const path of paths.slice(0, 1000)) slides.push(await this.slide(path));
    const shows = findAll(root, 'custShow').map((w) => ({ name: w.attrs.name ?? '', slides: findAll(w, 'sld').flatMap((x) => slides[paths.indexOf(links.find((l) => l.id === x.attrs.id)?.target ?? '')]?.id ?? []) })).filter((w) => w.slides.length);
    const presentation = cleanPresentation({ shows, meta: { title, ...(find(this.part(this.links(main).find((l) => l.type === 'presProps')?.target ?? ''), 'showPr')?.attrs.loop === '1' ? { loop: 1 } : {}) }, size: this.size, theme: this.designs[0]?.theme ?? this.theme, slides, masters: this.designs[0]?.masters, designs: this.designs.slice(1) });
    const slim = (p: Presentation, on: { masters?: Slide[] }) => { const l = changedMasters(p); if (l.length) on.masters = l; else delete on.masters; }; for (const d of presentation.designs ?? []) slim(designOf(presentation, d.id), d); slim({ ...presentation }, presentation);
    return { presentation, assets: this.assets, warnings: [...this.warnings].map((code) => ({ code, message: WARNINGS[code] })) };
  }

  // ---- Pages, themes and colours -------------------------------------------------------------------------------------------

  private page(path: string, under?: Page): Page {
    const known = this.pages.get(path); if (known) return known;
    const root = this.part(path); if (!root) throw new PptxError('A part of this presentation is missing.');
    const links = this.links(path), theme = links.find((l) => l.type === 'theme')?.target, elements = child(theme ? this.part(theme) : undefined, 'themeElements'), scheme: Record<string, string> = { ...under?.scheme };
    for (const c of child(elements, 'clrScheme')?.children ?? []) { const v = c.children.find((x) => x.name !== '#text'); if (v) scheme[c.name] = (v.attrs.lastClr ?? v.attrs.val ?? '000000').toLowerCase(); }
    const face = (n: string) => { const e = child(child(child(elements, 'fontScheme'), n), 'latin')?.attrs.typeface; return e || undefined; };
    const map = child(root, 'clrMap')?.attrs ?? child(child(root, 'clrMapOvr'), 'overrideClrMapping')?.attrs ?? under?.map ?? { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
    const p: Page = { path, root, links, scheme, map, fonts: { head: face('majorFont') ?? under?.fonts.head ?? 'Calibri', body: face('minorFont') ?? under?.fonts.body ?? 'Calibri' }, own: theme ? theme === this.mainTheme : under?.own ?? false };
    this.pages.set(path, p); return p;
  }
  private setTheme(master: string) {
    this.mainTheme = this.links(master).find((l) => l.type === 'theme')?.target ?? '';
    const p = this.page(master), name = this.part(this.mainTheme)?.attrs.name ?? '', keys = ['dk1', 'lt1', 'dk2', 'lt2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
    const colors = Object.fromEntries(SLOTS.map((s, i) => [s, `#${/^[0-9a-f]{6}$/.test(p.scheme[keys[i]!] ?? '') ? p.scheme[keys[i]!] : '000000'}`])) as Record<Slot, string>, back = this.back(p)?.slot;
    const known = THEMES.find((t) => name === `Baobab ${t.name}` && SLOTS.every((s) => t.colors[s] === colors[s]));
    this.theme = known ?? { id: 'own', name: name.slice(0, 80) || 'Own colours', colors, head: p.fonts.head, body: p.fonts.body, bg: back ?? 'lt1', decor: 'none' };
  }
  private paint(e: El | undefined, p: Page, ph?: Paint): Paint | undefined {
    const c = e?.children.find((x) => /Clr$/.test(x.name)); if (!c) return undefined;
    let hex: string | undefined, slot: Slot | undefined;
    if (c.name === 'schemeClr') {
      if (c.attrs.val === 'phClr') { if (!ph) return undefined; hex = ph.hex.slice(1); slot = ph.slot; } else { const v = p.map[c.attrs.val ?? ''] ?? c.attrs.val ?? ''; hex = p.scheme[v]; if (p.own) slot = SLOTS.find((s) => s === v.replace('accent', 'a')); }
    } else if (c.name === 'srgbClr') hex = c.attrs.val?.toLowerCase(); else if (c.name === 'sysClr') hex = (c.attrs.lastClr ?? (/window$/i.test(c.attrs.val ?? '') ? 'ffffff' : '000000')).toLowerCase(); else if (c.name === 'prstClr') hex = FEW[c.attrs.val ?? ''] ?? '808080';
    else if (c.name === 'scrgbClr') hex = ['r', 'g', 'b'].map((k) => Math.round(Math.max(0, Math.min(1, Number(c.attrs[k]) / 100_000)) ** (1 / 2.2) * 255).toString(16).padStart(2, '0')).join(''); else if (c.name === 'hslClr') hex = fromHsl(Number(c.attrs.hue) / 21_600_000, Number(c.attrs.sat) / 100_000, Number(c.attrs.lum) / 100_000);
    if (!hex || !/^[0-9a-f]{6}$/.test(hex)) return undefined;
    let clear = 0;
    for (const m of c.children) { const v = Number(m.attrs.val) / 100_000; if (m.name === 'alpha') { clear = Math.round((1 - v) * 100); continue; } const next = adjust(hex, m.name, v); if (next !== hex) { hex = next; slot = undefined; } }
    return { hex: `#${hex}`, clear, ...(slot ? { slot } : {}) };
  }
  /** The colour of a filling. `null` means that it has none; `undefined` that nothing is said. */
  private fill(e: El | undefined, p: Page, group?: Paint | null, ph?: Paint): Paint | null | undefined {
    for (const f of e?.children ?? []) switch (f.name) {
      case 'noFill': return null; case 'solidFill': return this.paint(f, p, ph); case 'grpFill': return group;
      case 'gradFill': {
        const stops = all(child(f, 'gsLst'), 'gs').sort((a, b) => Number(a.attrs.pos) - Number(b.attrs.pos)).map((g) => this.paint(g, p, ph)).filter((x): x is Paint => !!x), a = stops[0], b = stops.at(-1); if (stops.length !== 2 || child(f, 'path')) this.warn('gradient');
        // Rings around a middle have no direction, so they become one colour.
        return a && b && a !== b && !child(f, 'path') ? { ...a, blend: { to: b, dir: Math.round((Number(child(f, 'lin')?.attrs.ang) || 0) / 60_000) % 360 } } : stops[Math.floor((stops.length - 1) / 2)];
      }
      case 'pattFill': { this.warn('background'); return this.paint(child(f, 'fgClr'), p, ph); }
    }
    return undefined;
  }
  /** Which numbered shapes the ends of a line hang on, and who wrote comments. */
  private held = new Map<string, [string | undefined, string | undefined]>(); private people?: Map<string, string>;
  private use = (c: Paint): Color => { if (c.blend) this.warn('gradient'); return c.slot ?? c.hex as Color; };
  /** A colour with what it changes into, where Baobab can show that. */
  private both = (c: Paint) => ({ color: c.slot ?? c.hex as Color, ...(c.blend ? { blend: { to: this.use(c.blend.to), dir: c.blend.dir } } : {}) });
  private shadow(pr: El | undefined, p: Page): { shadow?: Shadow } {
    const list = child(pr, 'effectLst')?.children.filter((x) => x.name !== '#text') ?? [], s = list.find((x) => x.name === 'outerShdw'), c = this.paint(s, p); if (child(pr, 'effectDag') || child(pr, 'sp3d') || list.some((x) => x !== s)) this.warn('effects');
    return s && c ? { shadow: { blur: near(px(s.attrs.blurRad)), far: near(px(s.attrs.dist)), dir: near((Number(s.attrs.dir) || 0) / 60_000), color: this.use(c), clear: c.clear } } : {};
  }
  private back(p: Page): Paint | undefined { const bg = child(child(p.root, 'cSld'), 'bg'), ref = child(bg, 'bgRef'); if (ref) { if (Number(ref.attrs.idx) > 1001) this.warn('background'); return this.paint(ref, p); } return this.fill(child(bg, 'bgPr'), p) ?? undefined; }

  // ---- Slides ----------------------------------------------------------------------------------------------------------------

  /** The layouts whose places and background parts are kept in a master page. Other slides carry copies of theirs. */
  private masters: Slide[] = []; private designs: { id: string; name: string; master: string; theme: Theme; mainTheme: string; masters: Slide[]; photoBelow: boolean }[] = []; private kept = new Set<string>(); private layoutIds = new Map<string, string>(); private photoBelow = false;
  private under(path: string, type: string) { const l = this.links(path).find((x) => x.type === type)?.target; return l && this.files[l] ? l : undefined; }
  private layoutOf(layout: Page | undefined, taken: Set<Role>): Layout {
    const name = child(layout?.root, 'cSld')?.attrs.name; return ({ title: 'title', obj: 'content', twoObj: 'two', twoTxTwoObj: 'two', secHead: 'section', picTx: 'picture', titleOnly: 'titleOnly', blank: 'blank' } as Record<string, Layout>)[layout?.root.attrs.type ?? ''] ?? (name === 'Big words' ? 'quote' : taken.has('body2') ? 'two' : taken.has('body') ? 'content' : taken.has('title') ? 'titleOnly' : 'blank');
  }
  private async photoOf(x: Page | undefined): Promise<Item[]> { const pr = child(child(child(x?.root, 'cSld'), 'bg'), 'bgPr'), photo = child(pr, 'blipFill') && await this.picture(pr!, x!); return photo ? [{ id: newId(), kind: 'picture', x: 0, y: 0, w: this.size.w, h: this.size.h, asset: photo.asset, ...(photo.crop ? { crop: photo.crop } : {}), fixed: 1 }] : []; }
  /** Which design another master is part of, and the layouts that slides have. */
  private joined = new Map<string, Reader['designs'][number]>(); private busy = new Set<string>();
  private bare(m: Slide | undefined) { return JSON.stringify(m, (k, v) => (k === 'id' || k === 'name' ? undefined : v)); }
  /** Every master with slides is a design of its own. The first is the main one. */
  private async readDesigns(paths: string[], tops: string[]) {
    this.busy = new Set(paths.flatMap((p) => this.under(p, 'slideLayout') ?? [])); const used = new Set([...this.busy].map((l) => this.under(l, 'slideMaster'))), list = tops.filter((x) => this.ours || used.has(x)).slice(0, MAX_DESIGNS + 1);
    if (!list.length) { if (tops[0]) this.setTheme(tops[0]); return; }
    for (const [n, master] of list.entries()) {
      this.setTheme(master); this.masters = []; this.photoBelow = false; const name = child(this.part(master), 'cSld')?.attrs.name?.trim() || this.part(this.mainTheme)?.attrs.name?.replace(/^Baobab (?=.)/, '').trim() || `Design ${n + 1}`, d = { id: n ? newId() : '', name: name.slice(0, 80), master, theme: this.theme, mainTheme: this.mainTheme, masters: this.masters, photoBelow: false };
      await this.readMasters(paths, master, d.id); d.photoBelow = this.photoBelow;
      // LibreOffice writes a master for every layout. Those that look the same are one design, and so is one with the same colours and fonts for a single layout, which then keeps its own background parts.
      const colours = (x: typeof d) => JSON.stringify({ ...x.theme, name: '', bg: '' }), ground = (x: typeof d) => `${x.theme.bg} ${this.bare(x.masters[0])}`, single = [...this.busy].filter((l) => this.under(l, 'slideMaster') === master).length === 1, near = this.ours ? [] : this.designs.filter((x) => colours(x) === colours(d)), alike = near.find((x) => ground(x) === ground(d)), like = alike ?? (single ? near[0] : undefined); if (!like) { this.designs.push(d); continue; }
      for (const own of d.masters.slice(1)) {
        const m: Slide = alike ? own : { ...own, bg: own.bg ?? (d.theme.bg === like.theme.bg && !like.masters[0]?.bg ? undefined : d.theme.bg), plain: 1, items: [...(own.plain ? [] : d.masters[0]!.items.map((i) => ({ ...i, id: newId() }))), ...own.items] };
        const k = pageOf(m.id)!, there = like.masters.find((x) => pageOf(x.id) === k), one = isOwn(k) ? like.masters.find((x) => isOwn(pageOf(x.id)) && x.name === m.name && this.bare(x) === this.bare(m)) : there && this.bare(there) === this.bare(m) ? there : undefined, paths = [...this.layoutIds].filter(([, id]) => id === m.id).map(([p]) => p);
        const used = paths.some((p) => this.busy.has(p)); let id = one?.id;
        if (!one && !used && (there || !alike)) continue; if (!one) { const l: Layout = isOwn(k) || there ? `own-${newId()}` : k as Layout; id = masterId(l, like.id); like.masters.push({ ...m, id, layout: l, ...(isOwn(l) ? { name: m.name ?? LAYOUT_NAMES[k as keyof typeof LAYOUT_NAMES] } : {}) }); }
        for (const p of paths) this.layoutIds.set(p, id!);
      }
      this.joined.set(master, like);
    }
  }
  /** From here on, colours and places are those of this master. One that is not known counts as a stranger to the main design. */
  private enter(master: string | undefined) { const known = this.designs.find((x) => x.master === master) ?? this.joined.get(master ?? ''), d = known ?? this.designs[0]; if (d) { this.theme = d.theme; this.mainTheme = d.mainTheme; this.masters = d.masters; this.photoBelow = d.photoBelow; } if (known && master !== known.master) this.mainTheme = this.links(master!).find((l) => l.type === 'theme')?.target ?? this.mainTheme; return known?.id ?? ''; }
  private async readMasters(paths: string[], top: string, design: string) {
    const used = new Map<string, number>(); for (const p of paths) { const l = this.under(p, 'slideLayout'); if (l) used.set(l, (used.get(l) ?? 0) + 1); }
    const master = this.page(top), builtIn = this.theme.id !== 'own', tree = (x: Page) => child(child(x.root, 'cSld'), 'spTree'), best = new Map<Layout, { path: string; places: Item[]; page: Page }>(), own: { path: string; places: Item[]; page: Page }[] = [];
    for (const { type, target } of this.links(top)) if (type === 'slideLayout' && this.files[target]) {
      // Nobody needs to hear about a layout that no slide has.
      this.quiet = !used.has(target); const page = this.page(target, master), taken = new Set<Role>(), places = (await this.tree(tree(page), page, { master, roles: { taken }, places: true })).filter((i) => i.role), k = this.layoutOf(page, taken), was = best.get(k), one = { path: target, places, page };
      // Layouts that somebody made keep their name. A layout of a usual kind joins that kind, and the less used ones of a kind stay beside it when slides have them.
      if (page.root.attrs.userDrawn === '1' && /^(cust)?$/.test(page.root.attrs.type ?? '')) { own.push(one); continue; }
      if (was && used.has(target) && used.has(was.path)) own.push((used.get(target) ?? 0) > (used.get(was.path) ?? 0) ? was : one);
      if (!was || (used.get(target) ?? 0) > (used.get(was.path) ?? 0)) best.set(k, { path: target, places, page });
    }
    this.quiet = false; const ground = (x: Page) => { const b = child(child(x.root, 'cSld'), 'bg') && this.back(x); return b ? (({ color, blend }) => (blend || hexOf(color, this.theme) !== hexOf(this.theme.bg, this.theme) ? { bg: color, ...(blend ? { blend } : {}) } : {}))(this.both(b)) : null; };
    const photo = await this.photoOf(master), things = () => this.tree(tree(master), master, { behind: true, builtIn: builtIn && master.own }), add = (k: MasterPage, s: Partial<Slide>) => this.masters.push({ id: masterId(k, design), layout: k === 'all' ? 'blank' : k, notes: '', items: [], ...s }); this.photoBelow = photo.length > 0;
    add('all', { ...ground(master), items: [...photo, ...await things()] });
    const made = own.sort((a, b) => Number(used.has(b.path)) - Number(used.has(a.path))).slice(0, MAX_OWN), order = [...this.links(top)].map((l) => l.target); made.sort((a, b) => order.indexOf(a.path) - order.indexOf(b.path));
    for (const [k, { path, places, page }] of [...best, ...made.map((x) => [`own-${newId()}`, x] as [Layout, typeof x])]) {
      this.quiet = !used.has(path); const own = await this.photoOf(page), back = ground(page), copied = findAll(page.root, 'cNvPr').some((x) => /^Every slide: /.test(x.attrs.name ?? '')), joins = copied || on(page.root.attrs.showMasterSp, true), covers = photo.length > 0 && !!back;
      // A layout with a background of its own hides a picture in that of the master, but not the rest.
      add(k, { ...(isOwn(k) ? { name: (child(page.root, 'cSld')?.attrs.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Layout' } : {}), ...(back ?? ground(master)), ...(!joins || covers ? { plain: 1 } : {}), items: [...own, ...places.map((i) => { const { alt: _, ...x } = i; return x.kind === 'shape' ? { ...x, text: [{ ...x.text[0], runs: [] }] } : x; }), ...(joins && covers ? await things() : []), ...await this.tree(tree(page), page, { behind: true, builtIn: builtIn && page.own })] }); this.kept.add(path); this.layoutIds.set(path, masterId(k, design));
    }
    this.quiet = false;
  }
  private async slide(path: string): Promise<Slide> {
    const links = this.links(path), to = (l: Link[], type: string) => l.find((x) => x.type === type)?.target, layoutPath = to(links, 'slideLayout'), masterPath = layoutPath && to(this.links(layoutPath), 'slideMaster');
    const design = this.enter(masterPath), master = masterPath && this.files[masterPath] ? this.page(masterPath) : undefined, layout = layoutPath && this.files[layoutPath] ? this.page(layoutPath, master) : undefined, p = this.page(path, layout ?? master), root = p.root;
    const roles = { taken: new Set<Role>() }, numbers = new Map<string, string[]>(), items: Item[] = [], hides = !on(root.attrs.showMasterSp, true), builtIn = this.theme.id !== 'own' && p.own;
    const from = [p, layout, master].find((x) => child(child(x?.root, 'cSld'), 'bg')), back = from && this.back(from), lifted = !!layoutPath && this.kept.has(layoutPath) && !hides && !(from === p && (this.photoBelow || (await this.photoOf(layout)).length > 0)), plain = hides || (this.kept.size > 0 && !lifted);
    if (from === p || !lifted) items.push(...await this.photoOf(from));
    // What the layout and the master draw behind the slide becomes part of it, unless their master pages show it.
    if (!hides && !lifted) for (const under of [on(layout?.root.attrs.showMasterSp, true) ? master : undefined, layout]) if (under) for (const i of await this.tree(child(child(under.root, 'cSld'), 'spTree'), under, { behind: true, builtIn })) items.push({ ...i, fixed: 1 });
    items.push(...await this.tree(child(child(root, 'cSld'), 'spTree'), p, { layout, master, roles, numbers }));
    const type = this.masters.find((m) => layoutPath && m.id === this.layoutIds.get(layoutPath))?.layout ?? this.layoutOf(layout, roles.taken);
    const timing = child(root, 'timing');
    const change = child(root, 'transition') ?? find(all(root, 'AlternateContent').find((x) => find(x, 'transition')), 'transition'), how = change?.children.find((c) => !['#text', 'sndAc', 'extLst'].includes(c.name))?.name; const known = TRANSITIONS.find((x) => x === how && x !== 'none'); if (how && !known) this.warn('transitions');
    const notesPath = to(links, 'notesSlide'), notes = notesPath && this.part(notesPath), noted = notes ? findAll(notes, 'sp').find((s) => find(s, 'ph')?.attrs.type === 'body') : undefined, hex = back?.hex;
    const done = items.map((i) => cleanItem(i)).filter((i): i is Item => i !== null); if (timing && readTiming(timing, (n) => { const ids = numbers.get(n) ?? []; return done.filter((i) => ids.includes(i.id)); }, this.size)) this.warn('animations');
    // Lines hang on a thing again when they end at its edge.
    for (const i of done) { const h = i.kind === 'line' && this.held.get(i.id); if (i.kind === 'line' && h) h.forEach((n, k) => { const at = ends(i)[k]!, on = done.find((x) => holds(x) && x.id === numbers.get(n ?? '')?.[0]), side = on && SIDES.find((s) => Math.hypot(sidePoint(on, s)[0] - at[0], sidePoint(on, s)[1] - at[1]) < 3), dock = on && side === undefined ? dockOn(on, at, 3) : null; if (on && side !== undefined) i[k ? 'to' : 'from'] = { id: on.id, side }; else if (on && dock) i[k ? 'to' : 'from'] = { id: on.id, side: dock.side, at: dock.at }; }); }
    const talk = links.filter((l) => l.type === 'comments').flatMap((l) => this.talk(l.target, done, numbers));
    const wait = Number(change?.attrs.advTm) / 1000; return { ...(talk.length ? { talk } : {}), ...(wait > 0 ? { wait: Math.min(3600, Math.max(0.5, Math.round(wait * 10) / 10)) } : {}), id: newId(), ...(design ? { design } : {}), layout: isOwn(type) || LAYOUTS.includes(type) ? type : 'blank', notes: noted ? all(child(noted, 'txBody'), 'p').map((x) => findAll(x, 't').map(textOf).join('')).join('\n').trim() : '', items: done.map((i) => cleanItem(i)!), ...(back && (back.blend || hex !== hexOf(this.theme.bg, this.theme)) ? (({ color, blend }) => ({ bg: color, ...(blend ? { blend } : {}) }))(this.both(back)) : {}), ...(plain ? { plain: 1 as const } : {}), ...(on(root.attrs.show, true) ? {} : { hidden: 1 as const }), ...(how ? { transition: known ?? 'fade' as const } : {}) };
  }

  private async tree(e: El | undefined, p: Page, o: { /** The places of a layout, not what is in them. */ places?: boolean; behind?: boolean; builtIn?: boolean; layout?: Page; master?: Page; roles?: { taken: Set<Role> }; /** Which things came from which numbered shape. */ numbers?: Map<string, string[]>; move?: Move; group?: Paint | null; /** Within a group already. The outermost one counts. */ inside?: boolean }): Promise<Item[]> {
    const out: Item[] = [], note = (spid: string | undefined, from: number) => { if (spid && o.numbers) o.numbers.set(spid, out.slice(from).map((x) => x.id ||= newId())); }; let last: [string | undefined, number] = [undefined, 0]; const move = o.move ?? ((b) => b), list = (e?.children ?? []).flatMap((c) => { if (c.name !== 'AlternateContent') return [c]; const f = child(c, 'Fallback'), own = child(c, 'Choice'), use = f?.children.some((x) => x.name !== '#text') && !/chartex/.test(find(own, 'graphicData')?.attrs.uri ?? '') ? f : own; if (find(c, 'oMath')) this.warn('objects'); return use?.children ?? []; });
    for (const c of list) {
      const about = child(c.children.find((x) => /^nv/.test(x.name)), 'cNvPr')?.attrs ?? {}; note(...last); last = [about.id, out.length]; if (on(about.hidden)) continue;
      const more = { ...(about.descr ? { alt: about.descr } : {}), ...(/^Fixed /.test(about.name ?? '') ? { fixed: 1 as const } : {}) }, ph = o.behind ? undefined : find(c.children.find((x) => /^nv/.test(x.name)), 'ph');
      if (o.behind && (find(c.children.find((x) => /^nv/.test(x.name)), 'ph') || (o.builtIn && about.name === 'Baobab decoration') || /^Every slide: /.test(about.name ?? ''))) continue;
      const cast = this.shadow(child(c, 'spPr'), p); if (c.name === 'cxnSp' && cast.shadow) this.warn('effects');
      const mark = c.name === 'grpSp' && child(c, 'nvGrpSpPr') ? find(child(c, 'nvGrpSpPr')!, 'diagram') : undefined, xf = mark && child(child(c, 'grpSpPr'), 'xfrm'), spot = xf && this.box(xf);
      if (mark && spot) {
        // The list is only right as long as nobody has changed the words in the shapes themselves.
        const made = cleanItem({ kind: 'diagram', ...more, ...move({ ...spot, rot: 0, flipH: false, flipV: false }), id: newId(), ...mark.attrs, mixed: mark.attrs.mixed ? 1 : undefined, soft: mark.attrs.soft ? 1 : undefined }) as DiagramItem, said = (x: string[]) => x.join('').replace(/\s+/g, '');
        if (!spot.rot && !spot.flipH && !spot.flipV && said(findAll(c, 't').map(textOf)) === said(partsOf(made).map((x) => (x.kind === 'shape' ? plain(x.text) : '')))) { out.push(made); continue; }
      }
      if (c.name === 'grpSp') {
        const g = child(c, 'grpSpPr'), f = child(g, 'xfrm'), box = f && this.box(f), off = child(f, 'chOff'), ext = child(f, 'chExt'), cx = px(off?.attrs.x), cy = px(off?.attrs.y), sx = box && px(ext?.attrs.cx) ? box.w / px(ext?.attrs.cx) : 1, sy = box && px(ext?.attrs.cy) ? box.h / px(ext?.attrs.cy) : 1;
        const inner: Move = !box ? move : (b) => {
          let x = (b.x + b.w / 2 - cx) * sx, y = (b.y + b.h / 2 - cy) * sy, { rot, flipH, flipV } = b; const w = b.w * sx, h = b.h * sy;
          if (box.flipH) { x = box.w - x; flipH = !flipH; rot = -rot; } if (box.flipV) { y = box.h - y; flipV = !flipV; rot = -rot; }
          const a = (box.rot * Math.PI) / 180, dx = x - box.w / 2, dy = y - box.h / 2; x = box.x + box.w / 2 + dx * Math.cos(a) - dy * Math.sin(a); y = box.y + box.h / 2 + dx * Math.sin(a) + dy * Math.cos(a);
          return move({ x: x - w / 2, y: y - h / 2, w, h, rot: rot + box.rot, flipH, flipV });
        };
        const paint = this.fill(g, p, o.group); const made = await this.tree(c, p, { ...o, move: inner, group: paint === undefined ? o.group : paint, inside: true }), parts = made.filter((i) => !i.fixed); if (!o.inside && !o.behind && parts.length > 1) { const id = newId(); for (const i of parts) i.group = id; } out.push(...made); continue;
      }
      if (c.name === 'graphicFrame') { out.push(...await this.frame(c, p, move, more, o)); continue; }
      if (c.name === 'contentPart') { this.warn('objects'); continue; }
      if (c.name !== 'sp' && c.name !== 'pic' && c.name !== 'cxnSp') continue;

      const type = ph?.attrs.type ?? 'obj', idx = ph?.attrs.idx, group = /^(ctrTitle|title)$/.test(type) ? 'title' : ['body', 'obj', 'subTitle', 'pic', 'chart', 'tbl', 'dgm', 'media', 'clipArt'].includes(type) ? 'body' : type;
      const holders = (page: Page | undefined) => findAll(child(child(page?.root, 'cSld'), 'spTree'), 'sp').concat(findAll(child(child(page?.root, 'cSld'), 'spTree'), 'pic')).map((s) => ({ s, h: find(s.children.find((x) => /^nv/.test(x.name)), 'ph')?.attrs })).filter((x) => x.h);
      const above = ph ? [holders(o.layout).find(({ h }) => (idx !== undefined ? h!.idx === idx : /^(ctrTitle|title)$/.test(type) ? /^(ctrTitle|title)$/.test(h!.type ?? '') : (h!.type ?? 'obj') === type)) ?? holders(o.layout).find(({ h }) => (h!.type ?? 'obj') === type), holders(o.master).find(({ h }) => (group === 'title' ? h!.type === 'title' : group === 'body' ? h!.type === 'body' : h!.type === type))].map((x) => x?.s).filter((x): x is El => !!x) : [];
      const pr = child(c, 'spPr'), place = [c, ...above].map((s) => child(child(s, 'spPr'), 'xfrm')).find((x) => child(x, 'ext')); if (!place && !ph) continue;
      const box = move(place ? this.box(place) : { x: 0, y: 0, w: this.size.w, h: 100, rot: 0, flipH: false, flipV: false }), at = { id: newId(), x: near(box.x), y: near(box.y), w: near(box.w), h: near(box.h), ...(box.rot ? { rot: near(box.rot) } : {}), ...(box.flipH ? { flipH: 1 as const } : {}), ...(box.flipV ? { flipV: 1 as const } : {}), ...more };
      if (c.name === 'pic') {
        const g = child(pr, 'prstGeom')?.attrs.prst; if (g && g !== 'rect') this.warn('adjusted');
        const made = await this.picture(c, p), media = await this.film(child(c, 'nvPicPr'), p); if (made) out.push({ kind: 'picture', ...at, asset: made.asset, ...cast, ...(made.crop ? { crop: made.crop } : {}), ...(media ? { media } : {}) }); continue;
      }
      const style = child(c, 'style'), ref = (n: string) => { const r = child(style, n); return r && Number(r.attrs.idx ?? 0) !== 0 ? this.paint(r, p) : undefined; }, first = <T>(f: (s: El) => T | undefined) => { for (const s of [c, ...above]) { const v = f(s); if (v !== undefined) return v; } return undefined; };
      const ln = first((s) => child(child(s, 'spPr'), 'ln')), inkRef = ref('lnRef'), inked = this.fill(ln, p, undefined, inkRef), ink = inked === undefined ? (inkRef ?? null) : inked, lineW = near(ln?.attrs.w ? px(ln.attrs.w) : inkRef ? Number(child(style, 'lnRef')?.attrs.idx) * 0.67 : 1), dash = val(ln, 'prstDash') && val(ln, 'prstDash') !== 'solid' ? 1 as const : undefined;
      const preset = first((s) => child(child(s, 'spPr'), 'prstGeom'))?.attrs.prst ?? 'rect';
      if (c.name === 'cxnSp' || preset === 'line' || /^straightConnector/.test(preset)) {
        if (!ink) continue; const bent = bendOf(preset, box.rot), gd = findAll(child(pr, 'prstGeom') ?? pr!, 'gd'), [a, b] = ends(at);
        const hangs = !!findAll(c, 'stCxn').length || !!findAll(c, 'endCxn').length, own = bent && (bent.simpler || gd.some((g) => Math.abs(Number(g.attrs.fmla?.split(' ').pop()) - 50_000) > 4000));
        // One that hangs on something finds its way again.
        if (own && !(hangs && bent.bend === 'elbow')) this.warn('connectors');
        const more2 = bent && { rot: undefined, flipH: undefined, flipV: undefined, ...lineOf(a, b), bend: bent.bend, axes: bent.axes, ...(own && hangs ? { around: 1 } : {}) }, about2 = child(child(c, 'nvCxnSpPr'), 'cNvCxnSpPr'), held = (n: string) => child(about2, n)?.attrs.id;
        this.held.set(at.id, [held('stCxn'), held('endCxn')]);
        const tip = (n: string) => { const t = child(ln, n)?.attrs.type; return t && t !== 'none' ? 1 as const : undefined; };
        out.push(cleanItem({ kind: 'line', ...at, ...more2, line: this.use(ink), lineW: Math.max(0.5, lineW), dash, start: tip('headEnd'), end: tip('tailEnd') })!); continue;
      }
      const custom = child(pr, 'custGeom'), path = custom && this.outline(custom, box), shape = NAMES[preset] ?? CLOSE[preset] ?? 'rect'; if (!custom && !NAMES[preset]) this.warn(CLOSE[preset] ? 'adjusted' : 'shapes'); if (child(child(pr, 'prstGeom'), 'avLst')?.children.some((x) => x.name === 'gd')) this.warn('adjusted');
      const filled = first((s) => this.fill(child(s, 'spPr'), p, o.group)), fill = filled === undefined ? ref('fillRef') ?? null : filled;
      const photo = child(pr, 'blipFill') && await this.picture(pr!, p); if (photo) { out.push({ kind: 'picture', ...at, id: newId(), asset: photo.asset, ...cast, ...(photo.crop ? { crop: photo.crop } : {}) }); if (!c.children.some((x) => x.name === 'txBody' && findAll(x, 't').length)) continue; }
      let role: Role | undefined;
      if (ph && o.roles) { const want: Role[] = group === 'title' ? ['title'] : type === 'subTitle' ? ['subtitle'] : type === 'pic' ? ['picture'] : group === 'body' ? (type === 'body' && idx === '3' && p.own && this.theme.id !== 'own' ? ['caption'] : ['body', 'body2']) : []; role = want.find((r) => !o.roles!.taken.has(r)); if (role) o.roles.taken.add(role); }
      const said = findAll(child(c, 'txBody') ?? { name: '', attrs: {}, children: [], text: '' }, 't').some((x) => textOf(x).trim());
      if (role === 'picture' && (!said || o.places)) { out.push({ kind: 'picture', ...at, role, asset: '' }); continue; }
      if (ph && !role && !said) continue;
      const item: ShapeItem = { kind: 'shape', ...at, shape, text: [{ runs: [] }], ...(path ? { path } : {}), ...(role ? { role } : {}), ...(fill ? (({ color, blend }) => ({ fill: color, ...(blend ? { blend } : {}), ...(fill.clear ? { clear: fill.clear } : {}) }))(this.both(fill)) : {}), ...cast, ...(ink && lineW ? { line: this.use(ink), lineW, ...(dash ? { dash } : {}) } : {}) };
      this.words(item, c, above, group, p, o, this.paint(child(style, 'fontRef'), p));
      // Fields write themselves. Other words around them stay words.
      const fields = findAll(child(c, 'txBody') ?? c, 'fld').map((x) => x.attrs.type ?? ''), auto = fields.length === 1 && findAll(child(c, 'txBody')!, 't').filter((x) => textOf(x).trim()).length === 1 ? (fields[0] === 'slidenum' ? 'number' : /^datetime\d/.test(fields[0]!) ? 'date' : undefined) : this.ours && /^Footer \d+$/.test(about.name ?? '') ? 'footer' : undefined;
      if (auto) { item.auto = auto; if (auto !== 'footer') item.text = [{ ...(item.text.find((x) => x.runs.length) ?? item.text[0]), runs: [] }]; }
      out.push(item);
    }
    note(...last); return out;
  }
  /** Comments, in the old form and in the one PowerPoint writes since 2021. */
  private talk(path: string, items: Item[], numbers: Map<string, string[]>): Said[] {
    const out: Said[] = [], root = this.part(path), byNumber = new Map<string, string>(), when = (v: string | undefined) => { const n = Date.parse(v && !/Z|[+-]\d\d:\d\d$/.test(v) ? `${v}Z` : v ?? ''); return Number.isFinite(n) ? n : 0; };
    this.people ??= new Map(['ppt/commentAuthors.xml', 'ppt/authors.xml'].flatMap((f) => (this.files[f] ? this.part(f)!.children.filter((x) => x.attrs.id).map((x): [string, string] => [x.attrs.id!, x.attrs.name ?? '']) : [])));
    const words = (e: El | undefined) => all(child(e, 'txBody'), 'p').map((x) => findAll(x, 't').map(textOf).join('')).join('\n'), add = (x: El, text: string, date: string | undefined, more: Partial<Said>) => { const id = newId(); if (text.trim()) out.push({ id, by: '', name: this.people!.get(x.attrs.authorId ?? '') ?? '', at: when(date), text, ...more }); return id; };
    for (const c of all(root, 'cm')) {
      if (child(c, 'text')) {
        const pos = child(c, 'pos')?.attrs, up = find(c, 'parentCm')?.attrs, on = items.find((i) => Math.abs(i.x * 6 - Number(pos?.x)) < 1.5 && Math.abs(i.y * 6 - Number(pos?.y)) < 1.5), to = up && byNumber.get(`${up.authorId}:${up.idx}`);
        byNumber.set(`${c.attrs.authorId}:${c.attrs.idx}`, add(c, textOf(child(c, 'text')!), c.attrs.dt, to ? { to } : on ? { item: on.id } : {}));
      } else { const n = c.children.flatMap((x) => (x.name === 'txBody' || x.name === 'replyLst' ? [] : findAll(x, 'spMk')))[0]?.attrs.id, item = n && numbers.get(n)?.[0], to = add(c, words(c), c.attrs.created, { ...(item ? { item } : {}), ...(c.attrs.status === 'resolved' ? { done: 1 } : {}) }); for (const r of all(child(c, 'replyLst'), 'reply')) add(r, words(r), r.attrs.created, { to }); }
    }
    return out;
  }
  private box(x: El): Box { const o = child(x, 'off')?.attrs, e = child(x, 'ext')?.attrs; return { x: px(o?.x), y: px(o?.y), w: px(e?.cx), h: px(e?.cy), rot: (Number(x.attrs.rot) || 0) / 60_000, flipH: on(x.attrs.flipH), flipV: on(x.attrs.flipV) }; }
  private outline(e: El, box: Box): string | undefined {
    let out = ''; const paths = all(child(e, 'pathLst'), 'path');
    for (const p of paths) {
      const w = Number(p.attrs.w) || box.w * 9525 || 1, h = Number(p.attrs.h) || box.h * 9525 || 1, pt = (x: number, y: number) => `${Math.round((x / w) * 10_000)} ${Math.round((y / h) * 10_000)}`; let x = 0, y = 0, sx = 0, sy = 0;
      for (const c of p.children) {
        const pts = all(c, 'pt').map((q) => [Number(q.attrs.x), Number(q.attrs.y)] as [number, number]); if (pts.some(([a, b]) => !Number.isFinite(a) || !Number.isFinite(b))) { this.warn('shapes'); return undefined; }
        const last = pts.at(-1);
        if (c.name === 'moveTo' && last) { out += `M${pt(...last)}`; [sx, sy] = last; } else if (c.name === 'lnTo' && last) out += `L${pt(...last)}`; else if (c.name === 'cubicBezTo' && pts.length === 3) out += `C${pts.map((q) => pt(...q)).join(' ')}`;
        else if (c.name === 'quadBezTo' && pts.length === 2) { const [a, b] = pts as [[number, number], [number, number]]; out += `C${pt(x + (a[0] - x) * 2 / 3, y + (a[1] - y) * 2 / 3)} ${pt(b[0] + (a[0] - b[0]) * 2 / 3, b[1] + (a[1] - b[1]) * 2 / 3)} ${pt(...b)}`; }
        else if (c.name === 'arcTo') {
          const rx = Number(c.attrs.wR), ry = Number(c.attrs.hR), turn = (v: string | undefined) => (Number(v) / 60_000) * Math.PI / 180, from = turn(c.attrs.stAng), sweep = turn(c.attrs.swAng); if (![rx, ry, from, sweep].every(Number.isFinite)) { this.warn('shapes'); return undefined; }
          const mx = x - rx * Math.cos(from), my = y - ry * Math.sin(from), n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2))), d = sweep / n, k = (4 / 3) * Math.tan(d / 4);
          for (let i = 0; i < n; i++) { const a = from + d * i, b = a + d, q = (t: number, m: number): [number, number] => [mx + rx * (Math.cos(t) - m * Math.sin(t)), my + ry * (Math.sin(t) + m * Math.cos(t))]; out += `C${pt(...q(a, k))} ${pt(...q(b, -k))} ${pt(...q(b, 0))}`; }
          x = mx + rx * Math.cos(from + sweep); y = my + ry * Math.sin(from + sweep); continue;
        } else if (c.name === 'close') { out += 'Z'; x = sx; y = sy; continue; }
        if (last) [x, y] = last;
      }
    }
    return out || undefined;
  }

  // ---- Pictures ----------------------------------------------------------------------------------------------------------------

  /** The sound or the video behind a picture. */
  private async film(e: El | undefined, p: Page): Promise<Media | null> {
    if (!e) return null; const inside = find(e, 'media'), sound = find(e, 'audioFile') ?? find(e, 'wavAudioFile'), file = find(e, 'videoFile') ?? sound; if (!inside && !file) return null;
    const link = [inside?.attrs.embed, file?.attrs.embed, file?.attrs.link].map((id) => p.links.find((l) => l.id === id && !l.out)).find((l) => l && this.files[l.target]), b = link && this.files[link.target], type = b && mediaType(b);
    if (!b || !type) { this.warn('media'); return null; } const h = await sha256Hex(b); this.assets.set(h, b);
    const trim = inside && find(inside, 'trim')?.attrs, st = Number(trim?.st) || 0, end = Number(trim?.end) || 0;
    return { asset: h, ...(sound || type.startsWith('audio/') ? { sound: 1 as const } : {}), ...(st > 0 ? { from: st / 1000 } : {}), ...(end > 0 ? { cut: end / 1000 } : {}) };
  }
  private async picture(e: El, p: Page): Promise<{ asset: string; crop?: [number, number, number, number] } | null> {
    const fill = child(e, 'blipFill'), id = child(fill, 'blip')?.attrs.embed, link = p.links.find((l) => l.id === id); if (!link || link.out) { this.warn('metafile'); return null; }
    if (!this.hashes.has(link.target)) { const b = this.files[link.target]; if (!b || !imageType(b)) { this.warn('metafile'); this.hashes.set(link.target, null); } else { const h = await sha256Hex(b); this.assets.set(h, b); this.hashes.set(link.target, h); } }
    const asset = this.hashes.get(link.target), c = child(fill, 'srcRect')?.attrs, crop = c && ['l', 't', 'r', 'b'].map((k) => Math.max(0, Number(c[k] ?? 0) / 100_000)) as [number, number, number, number]; if (!asset) return null;
    return { asset, ...(crop?.some((v) => v > 0) ? { crop } : {}) };
  }

  // ---- Words -------------------------------------------------------------------------------------------------------------------

  private look(e: El | undefined, p: Page): TextLook {
    if (!e) return {};
    const r = e.name === 'rPr' || e.name === 'endParaRPr' || e.name === 'defRPr' ? e : child(e, 'defRPr'), a = r?.attrs ?? {}, out: TextLook = {}, said = (v: string | undefined) => (v === undefined ? undefined : on(v)), face = child(r, 'latin')?.attrs.typeface, c = r && this.fill(r, p);
    const put = <K extends keyof TextLook>(k: K, v: TextLook[K] | undefined) => { if (v !== undefined) out[k] = v; };
    put('size', a.sz ? Number(a.sz) / 100 : undefined); put('b', said(a.b)); put('i', said(a.i)); put('u', a.u ? a.u !== 'none' : undefined); put('s', a.strike ? a.strike !== 'noStrike' : undefined); put('up', a.baseline ? Math.sign(parseFloat(a.baseline) || 0) as 1 | -1 | 0 : undefined); put('caps', a.cap ? a.cap === 'all' : undefined); put('color', c ? { ...c, blend: undefined } : undefined);
    const ln = child(r, 'ln'), edge = ln && this.fill(ln, p), list = child(r, 'effectLst')?.children.filter((x) => x.name !== '#text') ?? [], glow = list.find((x) => x.name === 'glow'), shine = this.paint(glow, p), fallen = list.find((x) => x.name === 'outerShdw') ? this.shadow({ ...r!, children: [{ ...child(r, 'effectLst')!, children: list.filter((x) => x.name === 'outerShdw') }] }, p).shadow : undefined; if (list.some((x) => !['glow', 'outerShdw'].includes(x.name))) this.warn('effects');
    const art: Art = { ...(c?.blend ? { to: this.use(c.blend.to), dir: c.blend.dir } : {}), ...(edge ? { edge: this.use(edge), edgeW: near(px(ln!.attrs.w ?? '9525')) } : {}), ...(glow && shine ? { glow: this.use(shine), glowR: near(px(glow.attrs.rad)) } : {}) }; put('art', Object.keys(art).length ? art : undefined); put('shadow', fallen); put('font', face ? (face.startsWith('+mj') ? p.fonts.head : face.startsWith('+mn') ? p.fonts.body : face) : undefined);
    if (r === e) return out;
    put('align', ({ l: 'left', ctr: 'center', r: 'right', just: 'justify', dist: 'justify' } as Record<string, Align>)[e.attrs.algn ?? '']); put('list', child(e, 'buNone') ? 'none' : child(e, 'buAutoNum') ? 'number' : child(e, 'buChar') || child(e, 'buBlip') ? 'bullet' : undefined);
    const space = (n: string) => { const s = child(e, n), pt = child(s, 'spcPts'), pc = child(s, 'spcPct'); return { pt: pt && Number(pt.attrs.val) / 100, pc: pc && (Number(String(pc.attrs.val).replace('%', '000')) || 0) / 100_000 }; }, line = space('lnSpc'), before = space('spcBef'), after = space('spcAft');
    if (line.pc) { out.line = line.pc; } else if (line.pt) out.linePt = line.pt; if (before.pt !== undefined) { out.before = before.pt; } else if (before.pc !== undefined) out.beforePct = before.pc; put('after', after.pt);
    return out;
  }
  private words(item: ShapeItem, c: El, above: El[], group: string, p: Page, o: { layout?: Page; master?: Page }, ref: Paint | undefined) {
    const tx = child(c, 'txBody'), bodies = [tx, ...above.map((s) => child(s, 'txBody'))].map((t) => child(t, 'bodyPr')), of = (k: string) => bodies.map((b) => b?.attrs[k]).find((v) => v !== undefined), anchor = of('anchor'), pad = [of('lIns'), of('tIns')].map((v, i) => (v === undefined ? (i ? 5 : 10) : near(px(v))));
    item.v = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top'; if (Math.abs(pad[0]! - 10) > 0.5 || Math.abs(pad[1]! - 5) > 0.5) item.pad = pad as [number, number]; if (of('vert') && of('vert') !== 'horz') this.warn('adjusted');
    const styles = child((o.master ?? p).root, 'txStyles'), under = [this.usualText, child(styles, group === 'title' ? 'titleStyle' : group === 'body' ? 'bodyStyle' : 'otherStyle')], shrunk = item.role ? 1 : Number(child(bodies[0], 'normAutofit')?.attrs.fontScale ?? 100_000) / 100_000;
    const base = (lvl: number): TextLook => { const at = (e: El | undefined) => this.look(child(e, `lvl${lvl + 1}pPr`), p); return Object.assign({ size: 18 }, ...under.map(at), ref ? { color: ref } : {}, ...above.toReversed().map((s) => at(child(child(s, 'txBody'), 'lstStyle'))), at(child(tx, 'lstStyle'))) as TextLook; };
    const levels = new Map<number, TextLook>(), level = (n: number) => { if (!levels.has(n)) levels.set(n, base(n)); return levels.get(n)!; };
    const read = all(tx, 'p').map((e) => {
      const pr = child(e, 'pPr'), lvl = Math.min(8, Number(pr?.attrs.lvl ?? 0) || 0), para: TextLook = { ...level(lvl), ...this.look(pr, p) }, runs: { text: string; look: TextLook; link?: string }[] = [];
      for (const r of e.children) {
        if (r.name === 'br') { runs.push({ text: '\n', look: { ...para, ...this.look(child(r, 'rPr'), p) } }); continue; } if (r.name !== 'r' && r.name !== 'fld') { if (/math/i.test(r.name)) this.warn('objects'); continue; }
        const look = { ...para, ...this.look(child(r, 'rPr'), p) }, link = find(child(r, 'rPr'), 'hlinkClick')?.attrs.id, url = link && p.links.find((l) => l.id === link && l.out)?.target, t = child(r, 't'), text = t ? textOf(t).replace(/[\u000b\n]/g, '\n') : '';
        if (text) runs.push({ text: look.caps ? text.toUpperCase() : text, look, ...(url && safeLink(url) ? { link: url } : {}) });
      }
      return { lvl: Math.min(4, lvl), para: runs.length ? para : { ...para, ...this.look(child(e, 'endParaRPr'), p) }, runs };
    });
    // The look of the first words becomes that of the whole text; other words say how they differ.
    const slide: Pick<Slide, 'bg' | 'blend'> = {}, back = [p, o.layout, o.master].map((x) => x && this.back(x)).find(Boolean); if (back) { const b = this.both(back); slide.bg = b.color; if (b.blend) slide.blend = b.blend; }
    const first = read.find((x) => x.runs.length) ?? read[0]; if (!first) return;
    const main = first.runs[0]?.look ?? first.para, own = (l: TextLook) => near((l.size ?? 18) * shrunk), plainLook = usual(item, first.lvl, slide, this.theme);
    const form = child(bodies.find((b) => child(b, 'prstTxWarp')), 'prstTxWarp'), warp = form?.attrs.prst, from = /^val (-?\d+)$/.exec(find(form, 'gd')?.attrs.fmla ?? '')?.[1], bend = bendFrom(warp, from === undefined ? undefined : Number(from)); if (warp && !bend && !/^text(NoShape|Plain)$/.test(warp)) this.warn('effects');
    if (main.art || bend) item.art = { ...main.art, ...(bend ? { bend } : {}) }; if (main.shadow && !item.fill && !item.shadow) item.shadow = main.shadow; if (read.some((x) => x.runs.some((r) => r.look.art && JSON.stringify(r.look.art) !== JSON.stringify(main.art)))) this.warn('effects');
    if (Math.round(own(main)) !== plainLook.size) item.size = near(own(main) / (usual({ size: 100 }, first.lvl, slide, this.theme).size / 100));
    if (main.color && main.color.hex !== hexOf(plainLook.color, this.theme)) item.color = this.use(main.color); if (main.font && main.font !== plainLook.font) item.font = main.font;
    if (read.every((x) => x.runs.every((r) => r.look.b)) && main.b && !plainLook.b) item.bold = 1; else if (plainLook.b && read.every((x) => x.runs.every((r) => !r.look.b)) && read.some((x) => x.runs.length)) item.bold = 0;
    item.text = read.map(({ lvl, para, runs }): Para => {
      const u = usual(item, lvl, slide, this.theme), before = para.before ?? (para.beforePct !== undefined ? near(para.beforePct * own(para) * LINE) : 0), line = para.line ?? (para.linePt ? para.linePt / (own(para) * LINE) : 1);
      return { runs: runs.map(({ text, look, link }): Run => ({ text, ...(look.b && !u.b ? { b: 1 } : {}), ...(look.i ? { i: 1 } : {}), ...(look.u && !link ? { u: 1 } : {}), ...(look.s ? { s: 1 } : {}), ...(look.up ? { up: look.up } : {}), ...(Math.round(own(look)) !== Math.round(u.size) ? { size: own(look) } : {}), ...(look.color && look.color.hex !== hexOf(u.color, this.theme) && !link ? { color: this.use(look.color) } : {}), ...(look.font && look.font !== u.font ? { font: look.font } : {}), ...(link ? { link } : {}) })),
        ...(para.align && para.align !== 'left' ? { align: para.align } : {}), ...(lvl ? { level: lvl } : {}), ...(para.list && para.list !== 'none' && (runs.length || item.role) ? { list: para.list } : {}), ...(Math.abs(line - 1) > 0.02 ? { line: near(line) } : {}), ...(Math.abs(before - u.before) > 0.5 ? { before } : {}), ...(para.after ? { after: para.after } : {}) };
    });
  }

  // ---- Tables, charts, SmartArt ---------------------------------------------------------------------------------------------------

  /** What each cell of a table has by itself, compared with what Baobab gives it anyway. */
  private cells(trs: El[], table: Parameters<typeof leftLine>[0] & Parameters<typeof cellLook>[0] & { joins: Join[] }, size: number, known: boolean, p: Page, o: { layout?: Page; master?: Page }): Record<string, CellStyle> {
    const out: Record<string, CellStyle> = {}, back = [p, o.layout, o.master].map((x) => x && this.back(x)).find(Boolean), slide: Pick<Slide, 'bg' | 'blend'> = {}; if (back) { const b = this.both(back); slide.bg = b.color; if (b.blend) slide.blend = b.blend; }
    const lost = !known;
    trs.forEach((tr, r) => all(tr, 'tc').forEach((tc, c) => {
      const leads = (e: El | undefined) => { const id = find(e, 'hlinkClick')?.attrs.id, url = id && p.links.find((k) => k.id === id && k.out)?.target; return url ? safeLink(url) ?? undefined : undefined; };
      const tp = child(tc, 'tcPr'), ps = all(child(tc, 'txBody'), 'p'), looks = ps.flatMap((q) => { const under = this.look(child(q, 'pPr'), p), rs = all(q, 'r').filter((x) => textOf(child(x, 't') ?? x)); return rs.map((x) => ({ ...under, ...this.look(child(x, 'rPr'), p), ...(leads(child(x, 'rPr')) ? { u: undefined } : {}), long: textOf(child(x, 't') ?? x).length })); }), long = new Map<string, number>(), same = (y: TextLook) => JSON.stringify([y.b, y.i, y.u, y.s, y.up, y.size, y.font, y.color?.hex]);
      // The look of most of the letters is that of the cell; the other words say how they differ.
      for (const y of looks) long.set(same(y), (long.get(same(y)) ?? 0) + y.long); const l: TextLook = [...looks].sort((a, b) => long.get(same(b))! - long.get(same(a))!)[0] ?? { ...this.look(child(ps[0], 'pPr'), p), ...this.look(child(ps[0], 'endParaRPr'), p) }, x: CellStyle = {}, was = cellLook(table, r, c, slide, this.theme);
      const f = this.fill(tp, p), hex = (k: Color | undefined) => k && hexOf(k, this.theme); if (f ? f.hex !== hex(was.fill) : was.fill && f === null) x.fill = f ? this.use(f) : 'none';
      const now = cellLook({ ...table, styles: { [`${r}:${c}`]: x } }, r, c, slide, this.theme); if (l.color && l.color.hex !== hex(now.color)) x.color = this.use(l.color);
      if (l.b !== undefined && l.b !== now.b) x.b = l.b ? 1 : 0; if (l.i) x.i = 1; if (l.u) x.u = 1; if (l.s) x.s = 1; if (l.size && l.size !== size) x.size = l.size; if (l.font && l.font !== this.theme.body) x.font = l.font; if (l.align && l.align !== 'left') x.align = l.align;
      const v = tp?.attrs.anchor; if (v === 'b') x.v = 'bottom'; else if (v !== 'ctr') x.v = 'top';
      // Lines of its own. Inside of joined cells there are none.
      const [r1, c1, r2, c2] = joinAt(table, r, c) ?? [r, c, r, c]; for (const [key, name, here, usual] of [['et', 'lnT', r === r1, lineAbove(table, r, slide, this.theme)], ['eb', 'lnB', r === r2, lineAbove(table, r + 1, slide, this.theme)], ['el', 'lnL', c === c1, lineBefore(table, c, slide, this.theme)], ['er', 'lnR', c === c2, lineBefore(table, c + 1, slide, this.theme)]] as const) {
        const ln = here ? child(tp, name) : undefined, ink = this.fill(ln, p), w = ln?.attrs.w ? px(ln.attrs.w) : 1.33, dash = val(ln, 'prstDash') ?? 'solid', kind = /dot$/i.test(dash) && !/dash/i.test(dash) ? 'dot' as const : dash === 'solid' ? undefined : 'dash' as const;
        if (ink === null ? usual : ink && !(usual && !kind && ink.hex === hex(usual.color) && Math.abs(w - usual.w) < 0.1 && Math.round(ink.clear) === (usual.clear ?? 0))) x[key] = ink ? { color: this.use(ink), w: near(w), ...(Math.round(ink.clear) ? { clear: Math.round(ink.clear) } : {}), ...(kind ? { dash: kind } : {}) } : 'none';
      }
      // Lists, and paragraphs that are moved in or aligned by themselves. A new line within a paragraph has no point of its own.
      const paras: NonNullable<CellStyle['paras']> = []; let at = 0;
      for (const q of ps) {
        const pr = child(q, 'pPr'), said = this.look(pr, p), level = Math.min(4, Number(pr?.attrs.lvl ?? 0) || 0), full = textOf(q).length > 0, list = full && said.list && said.list !== 'none' ? said.list : undefined, align = full && (said.align ?? 'left') !== (l.align ?? 'left') ? said.align ?? 'left' : undefined, own = { ...(level ? { level } : {}), ...(align ? { align } : {}) }, breaks = all(q, 'br').length;
        for (let n = 0; n <= breaks; n++, at++) if (level || align || (list && !n)) paras.push([at, { ...own, ...(list && !n ? { list } : {}) }]);
      }
      if (paras.length) x.paras = paras;
      if (long.size > 1 || looks.some((y) => y.up) || ps.some((q) => all(q, 'r').some((v) => leads(child(v, 'rPr'))))) {
        const full = cellLook({ ...table, styles: { [`${r}:${c}`]: x } }, r, c, slide, this.theme), parts = ps.flatMap((q, n): { text: string; look: PartLook | null }[] => { const under = this.look(child(q, 'pPr'), p); return [...(n ? [{ text: '\n', look: null }] : []), ...q.children.flatMap((v): { text: string; look: PartLook | null }[] => { if (v.name === 'br') return [{ text: '\n', look: null }]; if (v.name !== 'r' && v.name !== 'fld') return []; const link = leads(child(v, 'rPr')), y: TextLook = { ...under, ...this.look(child(v, 'rPr'), p) }; return [{ text: textOf(child(v, 't') ?? v), look: { b: (y.b ?? now.b) ? 1 as const : 0 as const, i: y.i ? 1 as const : 0 as const, u: y.u && !link ? 1 as const : 0 as const, s: y.s ? 1 as const : 0 as const, ...(y.up ? { up: y.up } : {}), ...(link ? { link } : {}), color: y.color ? this.use(y.color) : now.color, size: y.size ?? size, font: y.font ?? this.theme.body } }]; })]; });
        const runs = runsFrom(parts, letterLook(full)); if (runs) x.runs = runs;
      }
      if (Object.keys(x).length) out[`${r}:${c}`] = x;
    }));
    if (lost && !this.ours) this.warn('tableLook'); return out;
  }
  private async frame(c: El, p: Page, move: Move, more: { alt?: string; fixed?: 1 }, o: Parameters<Reader['tree']>[2]): Promise<Item[]> {
    const f = child(c, 'xfrm'), b = move(f ? this.box(f) : { x: 0, y: 0, w: 400, h: 300, rot: 0, flipH: false, flipV: false }), at = { id: newId(), x: near(b.x), y: near(b.y), w: near(b.w), h: near(b.h), ...more }, data = child(child(c, 'graphic'), 'graphicData'), tbl = child(data, 'tbl');
    if (tbl) {
      const cols = all(child(tbl, 'tblGrid'), 'gridCol').map((g) => px(g.attrs.w)), trs = all(tbl, 'tr'), size = findAll(tbl, 'rPr').map((r) => Number(r.attrs.sz)).find(Boolean);
      const rows = trs.map((r) => ({ h: px(r.attrs.h), cells: all(r, 'tc').map((x) => { return all(child(x, 'txBody'), 'p').map((q) => q.children.map((v) => (v.name === 'br' ? '\n' : v.name === 'r' || v.name === 'fld' ? textOf(child(v, 't') ?? v) : '')).join('')).join('\n'); }) }));
      const joins = trs.flatMap((r, y) => all(r, 'tc').flatMap((x, k) => { const a = Number(x.attrs.rowSpan) || 1, b = Number(x.attrs.gridSpan) || 1; return !on(x.attrs.hMerge) && !on(x.attrs.vMerge) && a * b > 1 ? [[y, k, y + a - 1, k + b - 1] satisfies Join] : []; }));
      const pr = child(tbl, 'tblPr'), said = (k: string) => (on(pr?.attrs[k]) ? 1 as const : undefined), id = child(pr, 'tableStyleId'), was = id ? textOf(id) : '', skin = !was && this.ours ? {} : skinOf(was), w = cols.reduce((a, v) => a + v, 0), h = rows.reduce((a, r) => a + r.h, 0), plainTable = { kind: 'table', ...at, w: w || at.w, h: h || at.h, cols, rows, joins, head: said('firstRow'), last: said('lastRow'), side: said('firstCol'), flat: said('bandRow') ? undefined : 1 as const, ...skin, size: size && size !== 1600 ? size / 100 : size ? undefined : 18 };
      const made = cleanItem({ ...plainTable, styles: this.cells(trs, { ...plainTable, size: size ? size / 100 : 18 }, size ? size / 100 : 18, !!skin, p, o) }); return made ? [made] : [];
    }
    const id = child(data, 'chart')?.attrs.id, link = id && p.links.find((l) => l.id === id);
    if (link) { const { made, lost, plain } = this.chart(link.target, p); if (lost) this.warn('charts'); if (plain && made.length) this.warn('chartStyle'); if (made.length > 1) this.warn('scales'); const high = near(at.h / Math.max(1, made.length)); return made.map((c, i) => ({ kind: 'chart', ...at, ...c, ...(made.length > 1 ? { id: i ? newId() : at.id, y: near(at.y + i * high), h: high } : {}) })); }
    if (/diagram/.test(data?.attrs.uri ?? '')) {
      this.warn('smartart'); const drawing = p.links.find((l) => l.type === 'diagramDrawing' && (p.links.filter((x) => x.type === 'diagramDrawing').length === 1 || this.near(p, data!, l))), root = drawing && this.part(drawing.target); if (!root) return [];
      return this.tree(child(root, 'spTree'), { ...p, links: this.links(drawing.target) }, { ...o, roles: undefined, move: (q) => move({ ...q, x: q.x + (f ? this.box(f).x : 0), y: q.y + (f ? this.box(f).y : 0) }) });
    }
    this.warn('objects'); const pic = find(data, 'pic'), made = pic && await this.picture(pic, p); return made ? [{ kind: 'picture', ...at, asset: made.asset }] : [];
  }
  /** The drawing of a SmartArt is numbered like its data. */
  private near(p: Page, data: El, l: Link): boolean { const dm = find(data, 'relIds')?.attrs.dm, d = p.links.find((x) => x.id === dm)?.target; return !!d && /(\d+)\.xml$/.exec(d)?.[1] === /(\d+)\.xml$/.exec(l.target)?.[1]; }
  private chart(path: string, p: Page) { const c = (n: string) => p.scheme[p.map[n] ?? n] ?? '000000'; return readCharts(this.part(path), ['bg1', 'tx1', 'bg2', 'tx2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'].map(c)); }
}

// ---- Changing colours the way the format describes -----------------------------------------------------------------------------------

const rgbOf = (hex: string) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number], text2 = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
function fromHsl(h: number, s: number, l: number): string { const f = (n: number) => { const k = (n + h * 12) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)].map(text2).join(''); }
function adjust(hex: string, how: string, v: number): string {
  const [r, g, b] = rgbOf(hex), max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = !d ? 0 : (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6, at = (x: number) => Math.max(0, Math.min(1, x));
  const linear = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), back = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
  switch (how) {
    case 'lumMod': return fromHsl(h, s, at(l * v)); case 'lumOff': return fromHsl(h, s, at(l + v)); case 'satMod': return fromHsl(h, at(s * v), l); case 'satOff': return fromHsl(h, at(s + v), l); case 'hueOff': return fromHsl((h + (v * 100_000) / 21_600_000 + 1) % 1, s, l);
    case 'shade': return [r, g, b].map((x) => text2(back(linear(x) * v))).join(''); case 'tint': return [r, g, b].map((x) => text2(back(linear(x) * v + (1 - v)))).join(''); case 'inv': return [r, g, b].map((x) => text2(1 - x)).join(''); case 'gray': return text2(0.3 * r + 0.59 * g + 0.11 * b).repeat(3);
    default: return hex;
  }
}
