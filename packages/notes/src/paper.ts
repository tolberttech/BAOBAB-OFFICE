/** A notebook, or one page of it, as a document: for Word, PDF and paper. Also its words, for search. */
import { DEFAULT_META, HEADINGS, plainText, type DocumentContent, type Node } from '@baobab/docs';
import type { Tag } from './model.ts';
import type { Notebook, Page } from './model.ts';

export const SIGNS: Record<Tag, string> = { todo: '☐', done: '☑', important: '★', question: '?', idea: '✧', remember: '!', contact: '☎' };
/** Marks become signs in the text, and headings make room for those above them. */
function plainer(n: Node, deeper: number): Node {
  const { tag, ...attrs } = n.attrs ?? {}, sign = SIGNS[tag as Tag], out: Node = { ...n, ...(n.attrs ? { attrs } : {}) }; if (n.type === 'heading') out.attrs = { ...attrs, level: Math.min(HEADINGS.length, (Number(attrs.level) || 1) + deeper) };
  if (n.content) out.content = n.content.map((x) => plainer(x, deeper)); if (sign) out.content = [{ type: 'text', text: `${sign} ` }, ...(out.content ?? [])]; return out;
}
const text = (s: string): Node[] => (s ? [{ type: 'text', text: s }] : []), heading = (level: number, s: string): Node => ({ type: 'heading', attrs: { level: Math.min(HEADINGS.length, level) }, content: text(s) });
export function pagePaper(p: Page, usual = 'Untitled page'): DocumentContent { return { doc: { type: 'doc', content: [heading(1, p.title || usual), ...p.doc.content!.map((n) => plainer(n, 1))] }, meta: { ...DEFAULT_META, title: p.title || usual }, comments: [] }; }
export function bookPaper(n: Notebook): DocumentContent {
  const out: Node[] = [heading(1, n.meta.title), { type: 'tableOfContents' }], many = n.sections.length > 1 || !!n.sections[0]!.name;
  for (const s of n.sections) { const pages = n.pages.filter((p) => p.section === s.id); if (!pages.length) continue; if (many) out.push({ type: 'pageBreak' }, heading(1, s.name || 'Section')); pages.forEach((p, i) => { if (i || !many) out.push({ type: 'pageBreak' }); const at = (many ? 2 : 1) + p.level; out.push(heading(at, p.title || 'Untitled page'), ...p.doc.content!.map((x) => plainer(x, at))); }); }
  out.push({ type: 'paragraph' }); return { doc: { type: 'doc', content: out }, meta: { ...DEFAULT_META, title: n.meta.title, pageNumbers: 'center' }, comments: [] };
}
export const notebookText = (n: Notebook): string => n.sections.flatMap((s) => [s.name, ...n.pages.filter((p) => p.section === s.id).flatMap((p) => [p.title, plainText(p.doc)])]).filter(Boolean).join('\n');
