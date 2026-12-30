/** Reading aloud with the voices of the device: what is said, and by whom. */
import { sentences } from '@baobab/docs/proof';

export interface Sentence { from: number; to: number; /** What is said. */ text: string; /** The place of each letter. */ at: number[] }
export interface Place { from: number; to: number; word: { from: number; to: number } | null }
type Soon<T> = T | Promise<T>;
/** Something that can be read aloud. Places are numbers that grow from its beginning to its end. */
export interface Reader {
  /** Enough of the text to tell its language. */ sample(): Soon<string>;
  /** Where the cursor is, or what is chosen. `loose`: nobody chose a place, so reading goes on where it stopped. */ chosen(): { from: number; to: number; loose?: boolean };
  /** The sentence at a place, or the next one behind it. */ from(pos: number): Soon<Sentence | null>;
  /** The one before a place, or the first. */ before(pos: number): Soon<Sentence | null>;
  /** Shows what is being said. */ mark(p: Place | null): void; now(): Place | null; /** Brings it into view. */ show(): void;
  gone(): boolean; /** Said when there is not one word. */ none: string;
}
/** The sentences in a paragraph as they are said, each with the place of its letters. Signs alone are left out. */
export const spoken = (text: string, at: number[]): Sentence[] => sentences(text).flatMap((s) => pieces(text, s)).filter((s) => /[\p{L}\p{N}]/u.test(text.slice(s.from, s.to))).map((s) => ({ from: at[s.from]!, to: at[s.to - 1]! + 1, text: text.slice(s.from, s.to).replaceAll('\ufffc', ' '), at: at.slice(s.from, s.to) }));
/** Some voices stop in the middle of a very long sentence, so it is said in parts. */
function pieces(text: string, { from, to }: { from: number; to: number }): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = []; while (to - from > 260) { const part = text.slice(from, from + 240), cut = Math.max(part.lastIndexOf(', '), part.lastIndexOf('; '), part.lastIndexOf(': ')), end = from + (cut > 60 ? cut + 1 : part.lastIndexOf(' ') > 0 ? part.lastIndexOf(' ') : 240); out.push({ from, to: end }); from = end; while (/\s/.test(text[from] ?? '')) from++; } if (to > from) out.push({ from, to }); return out;
}
/** Only the letters of a sentence that lie within some place, or null when none does. */
export function within(s: Sentence, from: number, to: number): Sentence | null { const keep = s.at.flatMap((p, i) => (p >= from && p < to ? [i] : [])); if (!keep.length) return null; const a = keep[0]!, b = keep.at(-1)! + 1; return b - a === s.at.length ? s : { from: s.at[a]!, to: s.at[b - 1]! + 1, text: s.text.slice(a, b), at: s.at.slice(a, b) }; }

export interface Voice { id: string; name: string; lang: string; /** It speaks on this device. The others send the words to a server of their maker. */ here: boolean; own: SpeechSynthesisVoice }
export const voicesNow = (): Voice[] => speechSynthesis.getVoices().map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang.replace('_', '-'), here: v.localService, own: v })).sort((a, b) => a.lang.localeCompare(b.lang) || Number(b.here) - Number(a.here) || a.name.localeCompare(b.name));
const kept = (lang: string) => `baobab-voice-${lang}`;
/** The voice for a language: the one chosen before, or one of this device. One that sends words away is never taken unasked. */
export function voiceFor(lang: string, all: Voice[]): Voice | null {
  let id: string | null = null; try { id = localStorage.getItem(kept(lang)); } catch { /* Nothing was kept. */ } const own = all.find((v) => v.id === id); if (own) return own; const fit = all.filter((v) => v.here && v.lang.toLowerCase().split('-')[0] === lang), full = navigator.languages.map((l) => l.toLowerCase());
  return fit.find((v) => full.includes(v.lang.toLowerCase())) ?? fit.find((v) => v.own.default) ?? fit[0] ?? null;
}
export const keepVoice = (lang: string, id: string) => { try { localStorage.setItem(kept(lang), id); } catch { /* It lasts until the page is closed. */ } };
