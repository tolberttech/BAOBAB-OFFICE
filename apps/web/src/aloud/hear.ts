/** Writing what is said: the words a browser heard become text, with the signs that were said by name. Nothing here listens. */
export type Part = { text: string } | 'line' | 'paragraph' | 'scratch' | 'next';

/** Said anywhere. The longer names come first, so that “semi colon” is not taken for something shorter. */
const SAID: Record<string, [RegExp, string][]> = {
  en: [[/new paragraph/, '\n\n'], [/new line/, '\n'], [/(?:scratch|delete|undo) that/, '\b'], [/full stop/, '.'], [/question mark/, '?'], [/exclamation (?:mark|point)/, '!'], [/semi[ -]?colon/, ';'], [/comma/, ','], [/open (?:bracket|parenthesis|parentheses)/, '('], [/close (?:bracket|parenthesis|parentheses)/, ')'], [/open quotes?/, '“'], [/close quotes?/, '”']],
  fr: [[/nouveau paragraphe/, '\n\n'], [/(?:nouvelle ligne|(?:à|a) la ligne)/, '\n'], [/(?:efface|annule|supprime) (?:ça|cela)/, '\b'], [/point d['’ ]interrogation/, '?'], [/point d['’ ]exclamation/, '!'], [/point[ -]virgule/, ';'], [/deux[ -]points/, ':'], [/virgule/, ','], [/ouvr(?:ir|ez|e) la parenthèse/, '('], [/ferm(?:er|ez|e) la parenthèse/, ')'], [/ouvr(?:ir|ez|e) les guillemets/, '«'], [/ferm(?:er|ez|e) les guillemets/, '»']],
};
/** These are common words too (“a period of rain”), so they are signs only where the speaker stopped. */
const LAST: Record<string, [RegExp, string][]> = { en: [[/period/, '.'], [/colon/, ':']], fr: [[/point/, '.']] };

/** Said in a table of numbers, where a row is a line. */
const CELLS: Record<string, [RegExp, string][]> = { en: [[/next (?:cell|column)/, '\t'], [/next (?:row|line)/, '\n']], fr: [[/(?:cellule|colonne) suivante/, '\t'], [/ligne suivante/, '\n']] };

/** What was heard in one go, cut into words with their signs, new lines and corrections. `before` is the text in front of the cursor, in its paragraph. */
export function parts(heard: string, before: string, lang: string, cells = false): Part[] {
  const l = lang.slice(0, 2).toLowerCase(); let s = heard.replace(/\s+/g, ' ').trim();
  for (const [list, end] of [[cells ? CELLS[l] ?? [] : [], '(?![\\p{L}\\p{N}])'], [SAID[l] ?? [], '(?![\\p{L}\\p{N}])'], [LAST[l] ?? [], '[.!?]?$']] as const) for (const [name, sign] of list) s = s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name.source}${end}`, 'giu'), sign);
  const out: Part[] = [];
  for (const piece of s.split(/(\n\n|\n|\t|\u0008)/)) {
    // A browser that sets signs itself puts them around a spoken one as well.
    if (piece === '\n\n' || piece === '\n' || piece === '\t' || piece === '\b') { out.push(piece === '\b' ? 'scratch' : piece === '\t' ? 'next' : piece === '\n' ? 'line' : 'paragraph'); before = piece === '\b' ? before : ''; continue; }
    const text = joined(out.length ? piece.replace(/^[\s.,]+/, '') : piece, before, l); if (text) { out.push({ text }); before += text; }
  }
  return out;
}
/** Spaces and a capital letter as they belong behind what stands there already. */
function joined(piece: string, before: string, l: string): string {
  let s = piece.trim().replace(/\s+([.,;:!?)”»])/g, '$1').replace(/([(“«])\s+/g, '$1').replace(/[.,]+([.,;:!?])/g, '$1').replace(/([;:!?])[.,]+/g, '$1').replace(/([;:!?])\1+/g, '$1'); if (!s) return '';
  s = s.replace(/([.!?]\s+)(\p{Ll})/gu, (_, a: string, b: string) => a + b.toLocaleUpperCase()); if (l === 'fr') s = s.replace(/([^\s])([;:!?»])/g, '$1\u00a0$2').replace(/«(?=\S)/g, '«\u00a0');
  if (/(?:^|[.!?…]["”»)]?)\s*$/.test(before)) s = s.replace(/^([(“«]?\u00a0?)(\p{Ll})/u, (_, a: string, b: string) => a + b.toLocaleUpperCase());
  return before && !/[\s(“«]$/.test(before) && !/^[.,;:!?)”\u00a0]/.test(s) ? ` ${s}` : s;
}

/** The languages one can choose. Whether a browser knows one is only seen when it is asked, so nothing is promised here. */
export const TONGUES = ['en-GB', 'en-US', 'en-GH', 'en-KE', 'en-NG', 'en-TZ', 'en-ZA', 'en-IN', 'fr-FR', 'fr-CA', 'af-ZA', 'am-ET', 'ar-EG', 'ar-MA', 'de-DE', 'es-ES', 'es-MX', 'hi-IN', 'it-IT', 'pt-BR', 'pt-PT', 'sw-KE', 'sw-TZ', 'xh-ZA', 'zu-ZA'];
/** The one chosen last, or the one of the person's browser, or else the first that fits the language of the text. */
export function tongueFor(lang: string, own: readonly string[], kept: string | null): string {
  if (kept && TONGUES.includes(kept)) return kept; const fits = (x: string) => x.toLowerCase().startsWith(`${lang.toLowerCase()}-`);
  return own.map((x) => TONGUES.find((y) => y.toLowerCase() === x.toLowerCase())).find((x) => x && fits(x)) ?? TONGUES.find(fits) ?? 'en-GB';
}

export interface Heard { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
export interface Ear { lang: string; continuous: boolean; interimResults: boolean; processLocally?: boolean; onresult: ((e: Heard) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null; start(): void; stop(): void; abort(): void }
type Where = { langs: string[]; processLocally: boolean };
export interface Ears { new (): Ear; available?(o: Where): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>; install?(o: Where): Promise<boolean> }
/** The browser's own way to turn speech into words, if it has one. */
export const ears = (): Ears | null => { const w = globalThis as unknown as { SpeechRecognition?: Ears; webkitSpeechRecognition?: Ears }; return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null; };
