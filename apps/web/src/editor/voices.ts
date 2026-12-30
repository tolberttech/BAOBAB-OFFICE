/** Reading a text aloud, one sentence after the other, with the voices of the device. */
import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { sentences } from '@baobab/docs/proof';
import { lettersOf } from './proof.ts';

export interface Sentence { from: number; to: number; /** What is said. */ text: string; /** The place of each letter in the document. */ at: number[] }

/** All that can be said in a paragraph. Words crossed out are not, nor are signs alone. */
function inBlock(node: Node, pos: number): Sentence[] {
  const { text, at } = lettersOf(node); return sentences(text).flatMap((s) => pieces(text, s)).filter((s) => /[\p{L}\p{N}]/u.test(text.slice(s.from, s.to))).map((s) => ({ from: pos + 1 + at[s.from]!, to: pos + 2 + at[s.to - 1]!, text: text.slice(s.from, s.to).replaceAll('\ufffc', ' '), at: at.slice(s.from, s.to).map((x) => pos + 1 + x) }));
}
/** Some voices stop in the middle of a very long sentence, so it is said in parts. */
function pieces(text: string, { from, to }: { from: number; to: number }): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = []; while (to - from > 260) { const part = text.slice(from, from + 240), cut = Math.max(part.lastIndexOf(', '), part.lastIndexOf('; '), part.lastIndexOf(': ')), end = from + (cut > 60 ? cut + 1 : part.lastIndexOf(' ') > 0 ? part.lastIndexOf(' ') : 240); out.push({ from, to: end }); from = end; while (/\s/.test(text[from] ?? '')) from++; } if (to > from) out.push({ from, to }); return out;
}
/** The sentence at a place, or the next one behind it. */
export function sentenceFrom(doc: Node, pos: number): Sentence | null {
  let found: Sentence | null = null; doc.descendants((n, p) => { if (found) return false; if (p + n.nodeSize <= pos) return false; if (!n.isTextblock) return true; found = inBlock(n, p).find((s) => s.to > pos) ?? null; return false; }); return found;
}
/** The one before a place. */
export function sentenceBefore(doc: Node, pos: number): Sentence | null {
  let found: Sentence | null = null; doc.descendants((n, p) => { if (p >= pos) return false; if (!n.isTextblock) return true; found = inBlock(n, p).filter((s) => s.to <= pos).at(-1) ?? found; return false; }); return found;
}
/** Only the letters of a sentence that lie within some place, or null when none does. */
export function within(s: Sentence, from: number, to: number): Sentence | null { const keep = s.at.flatMap((p, i) => (p >= from && p < to ? [i] : [])); if (!keep.length) return null; const a = keep[0]!, b = keep.at(-1)! + 1; return b - a === s.at.length ? s : { from: s.at[a]!, to: s.at[b - 1]! + 1, text: s.text.slice(a, b), at: s.at.slice(a, b) }; }
/** Where the cursor is, or what is chosen. In a text that can only be read the browser alone knows. */
export function chosenIn(editor: Editor): { from: number; to: number } {
  const s = getSelection(), { view } = editor; if (!editor.isEditable && s?.rangeCount && view.dom.contains(s.anchorNode)) { const r = s.getRangeAt(0); try { return { from: view.posAtDOM(r.startContainer, r.startOffset), to: view.posAtDOM(r.endContainer, r.endOffset) }; } catch { /* Not a place in the text. */ } }
  return editor.state.selection;
}

export interface Voice { id: string; name: string; lang: string; /** It speaks on this device. The others send the words to a server of their maker. */ here: boolean; own: SpeechSynthesisVoice }
export const voicesNow = (): Voice[] => speechSynthesis.getVoices().map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang.replace('_', '-'), here: v.localService, own: v })).sort((a, b) => a.lang.localeCompare(b.lang) || Number(b.here) - Number(a.here) || a.name.localeCompare(b.name));
const kept = (lang: string) => `baobab-voice-${lang}`;
/** The voice for a language: the one chosen before, or one of this device. One that sends words away is never taken unasked. */
export function voiceFor(lang: string, all: Voice[]): Voice | null {
  let id: string | null = null; try { id = localStorage.getItem(kept(lang)); } catch { /* Nothing was kept. */ } const own = all.find((v) => v.id === id); if (own) return own; const fit = all.filter((v) => v.here && v.lang.toLowerCase().split('-')[0] === lang), full = navigator.languages.map((l) => l.toLowerCase());
  return fit.find((v) => full.includes(v.lang.toLowerCase())) ?? fit.find((v) => v.own.default) ?? fit[0] ?? null;
}
export const keepVoice = (lang: string, id: string) => { try { localStorage.setItem(kept(lang), id); } catch { /* It lasts until the page is closed. */ } };
