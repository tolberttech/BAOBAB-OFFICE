/**
 * Headers and footers: one line with words on the left, in the centre and on the right, divided by tabs as in Word. Names in curly brackets stand for
 * something that changes: the number of the page, of all pages, the title of the document and the day.
 */
import type { PartSettings } from './parts.ts';

export type Zones = [string, string, string];
export const EDGE_FIELDS = ['page', 'pages', 'title', 'date'] as const; export type EdgeField = (typeof EDGE_FIELDS)[number];
export const zonesOf = (s: string): Zones => { const z = s.split('\t'); return [z[0] ?? '', z[1] ?? '', z.slice(2).join(' ')]; };
export const zonesText = (z: readonly string[]): string => z.join('\t').replace(/\t+$/, '');
export const numberPlace = (where: PartSettings['pageNumbers']) => ({ none: -1, left: 0, center: 1, right: 2 })[where];
/** The line at the foot of a page with its number in it. Words without a place of their own make room for a number on the left. */
export function footZones(words: string, where: PartSettings['pageNumbers'], total: boolean): Zones {
  const z = zonesOf(words), at = numberPlace(where), number = total ? '{page} / {pages}' : '{page}'; if (at < 0) return z;
  if (!at && !words.includes('\t')) { z[2] = z[0]; z[0] = ''; } z[at] = z[at] ? `${z[at]}  ${number}` : number; return z;
}
/** Words and names of fields, one after another. */
export const edgePieces = (s: string): ({ text: string } | { field: EdgeField })[] => s.split(/(\{(?:page|pages|title|date)\})/).filter(Boolean).map((x) => (/^\{(page|pages|title|date)\}$/.test(x) ? { field: x.slice(1, -1) as EdgeField } : { text: x }));
export const edgeWords = (s: string, now: Partial<Record<EdgeField, string>>): string => edgePieces(s).map((x) => ('text' in x ? x.text : now[x.field] ?? `{${x.field}}`)).join('');
