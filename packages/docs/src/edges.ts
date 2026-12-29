/**
 * Headers and footers: one line with words on the left, in the centre and on the right, divided by tabs as in Word. Names in curly brackets stand for
 * something that changes: the number of the page, of all pages, the title of the document and the day.
 */
import type { PartSettings } from './parts.ts';

export type Zones = [string, string, string];
export const EDGE_FIELDS = ['page', 'pages', 'title', 'date', 'logo'] as const; export type EdgeField = (typeof EDGE_FIELDS)[number];
export const zonesOf = (s: string): Zones => { const z = s.split('\t'); return [z[0] ?? '', z[1] ?? '', z.slice(2).join(' ')]; };
export const zonesText = (z: readonly string[]): string => z.join('\t').replace(/\t+$/, '');
export const numberPlace = (where: PartSettings['pageNumbers']) => ({ none: -1, left: 0, center: 1, right: 2 })[where];
/** The line at the foot of a page with its number in it. Words without a place of their own make room for a number on the left. */
export function footZones(words: string, where: PartSettings['pageNumbers'], total: boolean): Zones {
  const z = zonesOf(words), at = numberPlace(where), number = total ? '{page} / {pages}' : '{page}'; if (at < 0) return z;
  if (!at && !words.includes('\t')) { z[2] = z[0]; z[0] = ''; } z[at] = z[at] ? `${z[at]}  ${number}` : number; return z;
}
/** Words and names of fields, one after another. */
export const edgePieces = (s: string): ({ text: string } | { field: EdgeField })[] => s.split(/(\{(?:page|pages|title|date|logo)\})/).filter(Boolean).map((x) => (/^\{(page|pages|title|date|logo)\}$/.test(x) ? { field: x.slice(1, -1) as EdgeField } : { text: x }));
export const edgeWords = (s: string, now: Partial<Record<EdgeField, string>>): string => edgePieces(s).map((x) => ('text' in x ? x.text : now[x.field] ?? `{${x.field}}`)).join('');

export const LOGO = '{logo}', EDGE_KEYS = ['header', 'footer', 'firstHeader', 'firstFooter', 'evenHeader', 'evenFooter'] as const; export type EdgeKey = (typeof EDGE_KEYS)[number];
/** The picture is never higher than its margin leaves room for, so it does not lie on the text. Millimetres. */
export const logoHeight = (wanted: number, margin: number) => Math.max(3, Math.min(wanted, margin - 5));
export interface LogoPlace { foot: boolean; at: 0 | 1 | 2; first: boolean }
type EdgeSettings = Pick<PartSettings, EdgeKey | 'firstOwn' | 'evenOwn' | 'firstNumber'>;
/** Where the picture stands, or null when it stands nowhere. */
export function logoPlace(p: EdgeSettings): LogoPlace | null { const key = (['header', 'footer', ...(p.firstOwn ? (['firstHeader', 'firstFooter'] as const) : []), ...(p.evenOwn ? (['evenHeader', 'evenFooter'] as const) : [])] as const).find((k) => p[k].includes(LOGO)); return key ? { foot: /footer/i.test(key), at: Math.max(0, zonesOf(p[key]).findIndex((z) => z.includes(LOGO))) as 0 | 1 | 2, first: key.startsWith('first') } : null; }
/** Takes the picture from wherever it stood and puts it at one place, before the words there. On the first page only, that page gets a header of its own with the words it had. */
export function placeLogo(p: EdgeSettings, to: LogoPlace | null): Partial<EdgeSettings> {
  const out: Partial<EdgeSettings> = {}, was = (k: EdgeKey) => out[k] ?? p[k]; if (to?.first && !p.firstOwn) Object.assign(out, { firstOwn: true, firstNumber: true, firstHeader: p.header, firstFooter: p.footer });
  for (const k of EDGE_KEYS) if (was(k).includes(LOGO)) out[k] = zonesText(zonesOf(was(k)).map((z) => z.replaceAll(LOGO, '').replace(/ {2,}/g, ' ').trim())); if (!to) return out;
  for (const k of to.foot ? (['footer', 'firstFooter', 'evenFooter'] as const) : (['header', 'firstHeader', 'evenHeader'] as const)) { if (to.first ? !k.startsWith('first') : (k.startsWith('first') && !p.firstOwn) || (k.startsWith('even') && !p.evenOwn)) continue; const z = zonesOf(was(k)); z[to.at] = z[to.at] ? `${LOGO} ${z[to.at]}` : LOGO; out[k] = zonesText(z); }
  return out;
}
