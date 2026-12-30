/** Words in a shared document, in the form the text editor (ProseMirror through y-tiptap) reads and writes. */
import * as Y from 'yjs';
import { cleanItem, cleanPara, itemWords, type Item, type Para, type Run } from './model.ts';

const ATTRS = ['align', 'level', 'list', 'line', 'before', 'after'] as const;
/** The look of some words as the editor names it. */
export const wordMarks = (r: Run) => { const { color, size, font } = r; return { ...(r.b ? { bold: {} } : {}), ...(r.i ? { italic: {} } : {}), ...(r.u ? { underline: {} } : {}), ...(r.s ? { strike: {} } : {}), ...(color || size || font ? { look: { color: color ?? null, size: size ?? null, font: font ?? null } } : {}), ...(r.link ? { link: { href: r.link } } : {}), ...(r.up ? { raised: { up: r.up } } : {}) }; };

export function writeText(f: Y.XmlFragment, text: Para[]) {
  // A new part has no document yet, and nothing in it.
  if (f.doc && f.length) f.delete(0, f.length);
  f.insert(0, text.map((p) => {
    const e = new Y.XmlElement('paragraph'), parts: (Y.XmlText | Y.XmlElement)[] = [];
    for (const k of ATTRS) if (p[k] !== undefined) (e as Y.XmlElement<any>).setAttribute(k, p[k]);
    let now: Y.XmlText | null = null, at = 0;
    for (const r of p.runs) r.text.split('\n').forEach((x, i) => {
      if (i) { parts.push(new Y.XmlElement('hardBreak')); now = null; }
      if (!x) return;
      if (!now) { now = new Y.XmlText(); at = 0; parts.push(now); }
      now.insert(at, x, wordMarks(r)); at += x.length;
    });
    e.insert(0, parts);
    return e;
  }));
}

export function readText(f: Y.XmlFragment): Para[] {
  const out: Para[] = [];
  for (const e of f.toArray()) {
    if (!(e instanceof Y.XmlElement)) continue;
    const runs: Run[] = [];
    for (const c of e.toArray()) {
      if (c instanceof Y.XmlElement) { if (c.nodeName === 'hardBreak') runs.push({ text: '\n' }); continue; }
      if (!(c instanceof Y.XmlText)) continue;
      for (const d of c.toDelta() as { insert: unknown; attributes?: Record<string, any> }[]) {
        if (typeof d.insert !== 'string') continue;
        const a = d.attributes ?? {}, look = a.look ?? {};
        runs.push({ text: d.insert, ...(a.bold ? { b: 1 } : {}), ...(a.italic ? { i: 1 } : {}), ...(a.underline ? { u: 1 } : {}), ...(a.strike ? { s: 1 } : {}), up: a.raised?.up, color: look.color, size: look.size, font: look.font, link: a.link?.href });
      }
    }
    out.push(cleanPara({ ...e.getAttributes(), runs }));
  }
  return out.length ? out : [{ runs: [] }];
}

/** The live tables keep rows and columns by id, so two people can add some at the same time. */
export const inOrder = (m: Y.Map<any>): [string, any][] => { const at = (v: any) => String((v instanceof Y.Map ? v.get('k') : v?.k) ?? ''); return [...m.entries()].sort(([a, x], [b, y]) => { const p = at(x), q = at(y); return p < q ? -1 : p > q ? 1 : a < b ? -1 : 1; }); };
const sub = (m: Y.Map<any>, k: string) => { const v = m.get(k); return v instanceof Y.Map ? v : new Y.Map<any>(); };
export function readItem(id: string, m: Y.Map<any>): Item | null {
  const raw: Record<string, unknown> = { id };
  for (const [k, v] of m.entries()) if (!(v instanceof Y.AbstractType)) raw[k] = v;
  const text = m.get('text');
  if (text instanceof Y.XmlFragment) raw.text = readText(text);
  if (raw.kind === 'table') {
    const cols = inOrder(sub(m, 'cols')), cells = sub(m, 'cells');
    const rows = inOrder(sub(m, 'rows')), row = (id: string | undefined) => rows.findIndex(([r]) => r === id), col = (id: string | undefined) => cols.findIndex(([c]) => c === id);
    raw.joins = [...m.entries()].filter(([k]) => k.startsWith('j:')).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => { const [, r, c] = k.split(':'), [r2, c2] = String(v).split(':'); return [row(r), col(c), row(r2), col(c2)]; });
    const at = (list: [string, unknown][]) => new Map(list.map(([k], n) => [k, n])), rn = at(rows), cn = at(cols), styles: Record<string, unknown> = {}; for (const [k, v] of m.entries()) if (k.startsWith('s:')) { const [, r, c] = k.split(':'), y = rn.get(r!), x = cn.get(c!); if (y !== undefined && x !== undefined) styles[`${y}:${x}`] = v; } raw.styles = styles;
    raw.cols = cols.map(([, c]) => c?.w); raw.rows = rows.map(([r, v]) => ({ h: v?.h, cells: cols.map(([c]) => cells.get(`${r}:${c}`)) }));
  }
  return cleanItem(raw);
}
/** Every word of a live presentation, for search and previews. */
export function deckText(doc: Y.Doc, most = 200_000): string {
  let out = '';
  for (const [, s] of inOrder(doc.getMap('slides'))) {
    if (!(s instanceof Y.Map)) continue;
    for (const [id, m] of inOrder(sub(s, 'items'))) { const i = m instanceof Y.Map && readItem(id, m), x = i && itemWords(i).trim(); if (x) out += `${x}\n`; if (out.length > most) return out.slice(0, most).trim(); }
    const n = s.get('notes'); if (n instanceof Y.Text && n.length) out += `${n.toString()}\n`;
  }
  return out.slice(0, most).trim();
}
