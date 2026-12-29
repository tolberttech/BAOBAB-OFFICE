/** Changed formatting that waits to be accepted. The mark `restyled` keeps, as JSON, what the words looked like before. */
import type { Mark, Node } from './index.ts';

export const STYLE_MARKS = ['bold', 'italic', 'underline', 'strike', 'subscript', 'superscript', 'code', 'textStyle', 'highlight'];
const ATTRS: Record<string, string[]> = { textStyle: ['color', 'backgroundColor', 'fontFamily', 'fontSize', 'lineHeight'], highlight: ['color'] };
/** Only the marks for the look of words, with attributes that cannot carry anything else. */
export function styleMarks(marks: readonly { type: string; attrs?: Record<string, any> | null | undefined }[]): Mark[] {
  const out: Mark[] = [];
  for (const type of STYLE_MARKS) {
    const m = marks.find((x) => x?.type === type); if (!m) continue;
    const attrs = Object.fromEntries((ATTRS[type] ?? []).flatMap((k) => { const v = m.attrs?.[k]; return typeof v === 'string' && v && v.length <= 200 && !/[;{}<>\\]|url\s*\(/i.test(v) ? [[k, v]] : []; }));
    if (type === 'textStyle' && !Object.keys(attrs).length) continue; out.push({ type, ...(Object.keys(attrs).length ? { attrs } : {}) });
  }
  return out;
}
export const styleKey = (marks: Parameters<typeof styleMarks>[0]): string => JSON.stringify(styleMarks(marks));
/** What the words looked like before. */
export function styleBefore(kept: unknown): Mark[] { try { const x: unknown = JSON.parse(String(kept)); return Array.isArray(x) ? styleMarks(x.filter((m) => m && typeof m === 'object')) : []; } catch { return []; } }
/** Marks words of `now` whose look is not that of `was`. */
export function restyled(was: Node, now: Node, by: { author: string; at: string }): Node {
  if (now.text === undefined || was.text === undefined) return now; const before = styleKey(was.marks ?? []); if (before === styleKey(now.marks ?? [])) return now;
  return { ...now, marks: [...(now.marks ?? []).filter((m) => m.type !== 'restyled'), { type: 'restyled', attrs: { author: by.author, authorId: null, at: by.at, before } }] };
}
