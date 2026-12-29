/** The text of a document as plain data, straight from its shared form. The editor can do this too, but it is far too large to fetch for a list of files. */
import * as Y from 'yjs';
import type { Node } from '@baobab/docs';

const inside = (e: Y.XmlFragment): Node[] => e.toArray().flatMap((x): Node[] => (x instanceof Y.XmlText
  // A mark that may lie over itself is stored with a code behind its name.
  ? (x.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[]).filter((d) => typeof d.insert === 'string').map((d) => ({ type: 'text', text: d.insert as string, ...(d.attributes ? { marks: Object.entries(d.attributes).map(([k, attrs]) => ({ type: k.replace(/--[\w+/=]{8}$/, ''), attrs })) as Node['marks'] & object } : {}) }))
  : x instanceof Y.XmlElement ? [{ type: x.nodeName, attrs: x.getAttributes() as Record<string, unknown>, content: inside(x) }] : []));
export const bodyOf = (e: Y.XmlFragment): Node => ({ type: 'doc', content: inside(e) });
