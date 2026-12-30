import type { Editor } from '@tiptap/core';
import { languageOf } from '@baobab/docs/proof';
import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { language, locale, t } from '../i18n.ts';
import { IconButton } from '../ui/kit.tsx';
import { aloudKey } from './aloud.ts';
import { chosenIn, keepVoice, sentenceBefore, sentenceFrom, voiceFor, voicesNow, type Sentence, type Voice, within } from './voices.ts';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2], can = typeof speechSynthesis !== 'undefined';
const speedNow = () => { try { const n = Number(localStorage.getItem('baobab-speed')); return SPEEDS.includes(n) ? n : 1; } catch { return 1; } };
/** Reads the text aloud from the cursor on, or only what is chosen, and shows each word as it is said. */
export default function ReadAloud({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const [voices, setVoices] = useState<Voice[]>(() => (can ? voicesNow() : [])), [on, setOn] = useState(false), [speed, setSpeed] = useState(speedNow), [over, setOver] = useState(false), [wrong, setWrong] = useState(false);
  const [lang] = useState(() => languageOf(editor.state.doc.textBetween(0, Math.min(editor.state.doc.content.size, 8000), ' ', ' ')) ?? language), [voice, setVoice] = useState<Voice | null>(null), turn = useRef(0), last = useRef<{ from: number; to: number } | null>(null), only = useRef<{ from: number; to: number } | null>(null), live = useRef({ voice, speed }); live.current = { voice, speed };
  useEffect(() => { if (!can) return; const read = () => setVoices(voicesNow()); read(); speechSynthesis.addEventListener?.('voiceschanged', read); return () => speechSynthesis.removeEventListener?.('voiceschanged', read); }, []);
  useEffect(() => { setVoice((v) => voices.find((x) => x.id === v?.id) ?? voiceFor(lang, voices)); }, [voices, lang]);
  const mark = useCallback((p: { from: number; to: number; word: { from: number; to: number } | null } | null) => { if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(aloudKey, p).setMeta('addToHistory', false)); }, [editor]);
  const stop = useCallback(() => { turn.current++; if (can) speechSynthesis.cancel(); setOn(false); }, []);
  const say = useCallback((whole: Sentence | null) => {
    // When only some words are chosen, what lies around them in the sentence is not said.
    const s = whole && only.current ? within(whole, only.current.from, only.current.to) : whole;
    const mine = ++turn.current; speechSynthesis.cancel(); if (editor.isDestroyed) return;
    if (!s || !live.current.voice) { setOn(false); setOver(!s); mark(null); last.current = null; only.current = null; return; }
    setOn(true); setOver(false); setWrong(false); const u = new SpeechSynthesisUtterance(s.text); u.voice = live.current.voice.own; u.lang = live.current.voice.lang; u.rate = live.current.speed; mark({ from: s.from, to: s.to, word: null });
    const next = () => { const now = aloudKey.getState(editor.state)?.now; const at = now ? Math.max(now.to, now.from) : s.to; if (only.current) only.current = { ...only.current, from: at }; say(sentenceFrom(editor.state.doc, at)); };
    u.onboundary = (e) => { if (mine !== turn.current || editor.isDestroyed || (e.name && e.name !== 'word')) return; const size = /^[\p{L}\p{M}\p{N}'’-]+/u.exec(s.text.slice(e.charIndex))?.[0].length; if (!size) return; const now = aloudKey.getState(editor.state)?.now, moved = now ? now.from - s.from : 0; if (now && now.to - now.from === s.to - s.from) mark({ from: now.from, to: now.to, word: { from: s.at[e.charIndex]! + moved, to: s.at[e.charIndex + size - 1]! + 1 + moved } }); };
    u.onend = () => { if (mine === turn.current && !editor.isDestroyed) next(); }; u.onerror = (e) => { if (mine !== turn.current || e.error === 'interrupted' || e.error === 'canceled') return; stop(); setWrong(true); };
    speechSynthesis.speak(u); (window as unknown as { baobabSays?: unknown }).baobabSays = u; // Some browsers forget what is being said, and with it its end, when nothing else holds it.
    requestAnimationFrame(() => { const el = editor.isDestroyed ? null : editor.view.dom.querySelector('.aloud'), box = el?.getBoundingClientRect(); if (el && box && (box.top < 170 || box.bottom > innerHeight - 90)) el.scrollIntoView({ block: 'center' }); });
  }, [editor, mark, stop]);
  const play = () => {
    if (on) { stop(); return; } const sel = chosenIn(editor), was = last.current, now = aloudKey.getState(editor.state)?.now; last.current = { from: sel.from, to: sel.to };
    // Goes on where it stopped, unless another place was chosen since.
    if (now && was && was.from === sel.from && was.to === sel.to) { say(sentenceFrom(editor.state.doc, now.from)); return; }
    only.current = sel.to > sel.from ? { from: sel.from, to: sel.to } : null; /* Behind the last sentence there is nothing to read, as when somebody has just written it: then from the beginning. */ say(sentenceFrom(editor.state.doc, sel.from) ?? (only.current ? null : sentenceFrom(editor.state.doc, 0)));
  };
  const move = (back: boolean) => { const now = aloudKey.getState(editor.state)?.now; if (!now) { play(); return; } only.current = null; const s = back ? sentenceBefore(editor.state.doc, now.from) ?? sentenceFrom(editor.state.doc, 0) : sentenceFrom(editor.state.doc, Math.max(now.to, now.from)); if (on || !s) say(s); else mark({ from: s.from, to: s.to, word: null }); };
  const again = () => { const now = aloudKey.getState(editor.state)?.now; if (on && now) say(sentenceFrom(editor.state.doc, now.from)); };
  const started = useRef(false); useEffect(() => { if (voice && !started.current) { started.current = true; play(); } }, [voice]);
  useEffect(() => () => { stop(); mark(null); }, [stop, mark]);
  const names = new Intl.DisplayNames([locale], { type: 'language' }), called = (l: string) => { try { return names.of(l) ?? l; } catch { return l; } }, near = voices.filter((v) => v.lang.toLowerCase().split('-')[0] === lang), rest = voices.filter((v) => !near.includes(v)), option = (v: Voice) => <option key={v.id} value={v.id}>{`${v.name} · ${called(v.lang)}${v.here ? '' : ` · ${t('internet')}`}`}</option>;
  return <div className="find aloud-bar" role="region" aria-label={t('Read aloud')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
    <IconButton label={t('Previous sentence')} disabled={!voice} onClick={() => move(true)}><SkipBack /></IconButton><IconButton autoFocus className="aloud-play" label={on ? t('Pause') : t('Read aloud')} disabled={!voice} onClick={play}>{on ? <Pause /> : <Play />}</IconButton><IconButton label={t('Next sentence')} disabled={!voice} onClick={() => move(false)}><SkipForward /></IconButton>
    <select aria-label={t('Speed')} value={speed} onChange={(e) => { const n = Number(e.target.value); live.current.speed = n; setSpeed(n); try { localStorage.setItem('baobab-speed', String(n)); } catch { /* It lasts until the page is closed. */ } again(); }}>{SPEEDS.map((n) => <option key={n} value={n}>{new Intl.NumberFormat(locale).format(n)}×</option>)}</select>
    {voices.length > 0 && <select aria-label={t('Voice')} value={voice?.id ?? ''} onChange={(e) => { const v = voices.find((x) => x.id === e.target.value); if (!v) return; keepVoice(lang, v.id); live.current.voice = v; setVoice(v); again(); }}>{!voice && <option value="">{t('Choose a voice')}</option>}{near.length > 0 && <optgroup label={t('For this text')}>{near.map(option)}</optgroup>}{rest.length > 0 && <optgroup label={t('Other languages')}>{rest.map(option)}</optgroup>}</select>}
    <IconButton label={t('Close')} onClick={onClose}><X /></IconButton>
    <p role="status">{!can ? t('This browser cannot read aloud.') : !voices.length ? t('This device has no voices yet. They can be added in its settings, under speech or accessibility.') : wrong ? t('This voice did not work. Try another one.') : voice && !voice.here ? t('This voice works over the internet: the words it reads are sent to its maker.') : !voice ? (near.length ? t('The voices for this language work over the internet, so choose one yourself if you agree that the words are sent to its maker.') : t('No voice of this device is known to speak the language of this text. You can choose one yourself.')) : over ? t('That was the end.') : ''}</p>
  </div>;
}
