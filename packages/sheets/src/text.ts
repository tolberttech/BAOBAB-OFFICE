import * as Y from 'yjs';
import { valueText } from './values.ts';

/** The words and numbers typed into a workbook, for search and previews. Results of formulas are left out, because working them out takes time. */
export function typedText(doc: Y.Doc, limit = 200_000): string {
  let out = '';
  for (const y of doc.getMap('sheets').values()) {
    if (!(y instanceof Y.Map)) continue;
    const cells = y.get('cells'), rows = y.get('rows'), cols = y.get('cols'); if (!(cells instanceof Y.Map) || !(rows instanceof Y.Array) || !(cols instanceof Y.Array)) continue;
    const r = new Map(rows.toArray().map((x, i) => [x, i])), c = new Map(cols.toArray().map((x, i) => [x, i])), found: [number, string][] = [];
    for (const [k, v] of cells) if (typeof v === 'string' || typeof v === 'number') { const [a, b] = k.split(':'), i = r.get(a), j = c.get(b); if (i !== undefined && j !== undefined) found.push([i * 1e4 + j, typeof v === 'number' ? valueText(v) : v]); }
    out += `${found.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join(' ')} `; if (out.length > limit) break;
  }
  return out.slice(0, limit).trim();
}
