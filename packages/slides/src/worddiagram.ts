/** Diagrams that stand in a document of Writer instead of on a slide. */
import { cleanItem, THEMES, type DiagramItem } from './model.ts';

/** The colours of diagrams in a document, which has no theme of its own. */
export const DIAGRAM_THEME = THEMES[0]!;
export type WordDiagram = Pick<DiagramItem, 'form' | 'words' | 'tint' | 'mixed' | 'soft'>;
/** A diagram in a document, from what the document keeps of it. */
export function cleanDiagram(data: unknown): WordDiagram { let r: unknown = data; if (typeof data === 'string') try { r = data.length < 60_000 ? JSON.parse(data) : {}; } catch { r = {}; } const { form, words, tint, mixed, soft } = cleanItem({ ...(typeof r === 'object' && r !== null ? r : {}), kind: 'diagram', id: 'd', x: 0, y: 0, w: 560, h: 320 }) as DiagramItem; return { form, words, ...(tint ? { tint } : {}), ...(mixed ? { mixed } : {}), ...(soft ? { soft } : {}) }; }
/** What the document keeps. The form comes first, which is how a diagram is told from a chart. */
export const wordDiagramOf = ({ form, words, ...rest }: WordDiagram): string => JSON.stringify({ form, words, ...rest });
