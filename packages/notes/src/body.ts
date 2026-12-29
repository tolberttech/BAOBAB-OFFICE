/** The text of a page between its shared form and plain data, without the editor: a server or a list of files does not need all of it. */
import * as Y from 'yjs';
import { plainText, type Mark, type Node } from '@baobab/docs';
import { isTag, type Tag } from './model.ts';

const inside = (e: Y.XmlFragment): Node[] => e.toArray().flatMap((x): Node[] => (x instanceof Y.XmlText
  // A mark that may lie over itself is stored with a code behind its name.
  ? (x.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]).filter((d) => typeof d.insert === 'string').map((d) => ({ type: 'text', text: d.insert as string, ...(d.attributes ? { marks: Object.entries(d.attributes).map(([k, attrs]) => ({ type: k.replace(/--[\w+/=]{8}$/, ''), attrs })) as Mark[] } : {}) }))
  : x instanceof Y.XmlElement ? [((attrs, content) => ({ type: x.nodeName, ...(Object.keys(attrs).length ? { attrs } : {}), ...(content.length ? { content } : {}) }))(x.getAttributes() as Record<string, unknown>, inside(x))] : []));
export const bodyOf = (e: Y.XmlFragment): Node => ({ type: 'doc', content: inside(e) });

function made(all: Node[], keep: boolean): (Y.XmlElement | Y.XmlText)[] {
  const out: (Y.XmlElement | Y.XmlText)[] = []; let run: { insert: string; attributes?: Record<string, unknown> }[] = []; const end = () => { if (!run.length) return; const x = new Y.XmlText(); x.applyDelta(run); out.push(x); run = []; };
  for (const n of all) {
    // The comments of a copied text stay with the text it was copied from.
    if (n.type === 'text') { const marks = (n.marks ?? []).filter((m) => keep || m.type !== 'comment'); if (n.text) run.push({ insert: n.text, ...(marks.length ? { attributes: Object.fromEntries(marks.map((m) => [m.type, m.attrs ?? {}])) } : {}) }); continue; }
    end(); const x = new Y.XmlElement(n.type); for (const [k, v] of Object.entries(n.attrs ?? {})) if (v !== null && v !== undefined) x.setAttribute(k, v as string); if (n.content?.length) x.insert(0, made(n.content, keep)); out.push(x);
  }
  end(); return out;
}
/** Puts a text into a page, in place of what it had. Within a transaction of its own or of the caller. */
export function fillBody(e: Y.XmlFragment, doc: Node, keep = false) { if (e.length) e.delete(0, e.length); e.insert(0, made(doc.content?.length ? doc.content : [{ type: 'paragraph' }], keep)); }
export const newBody = (doc: Node, keep = false) => { const e = new Y.XmlFragment(); fillBody(e, doc, keep); return e; };

export interface Tagged { tag: Tag; text: string; /** Which marked paragraph of the page this is, from 0. */ n: number }
export function tagsOf(doc: Node): Tagged[] { const out: Tagged[] = []; let n = 0; const visit = (x: Node) => { if (isTag(x.attrs?.tag)) out.push({ tag: x.attrs!.tag as Tag, text: plainText(x), n: n++ }); x.content?.forEach(visit); }; visit(doc); return out; }
