import './look.css';
import { languageOf } from '@baobab/docs/proof';
import { Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { language, locale, t } from '../i18n.ts';
import { IconButton } from '../ui/kit.tsx';
import { keepVoice, voiceFor, voicesNow, within, type Reader, type Sentence, type Voice } from './voices.ts';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2], can = typeof speechSynthesis !== 'undefined';
const speedNow = () => { try { const n = Number(localStorage.getItem('baobab-speed')); return SPEEDS.includes(n) ? n : 1; } catch { return 1; } };
/** Goes on with something that may still have to be looked up. At once if it can, because some browsers only speak right after a press. */
const got = <T,>(x: T | Promise<T>, f: (x: T) => void) => { if (x instanceof Promise) void x.then(f, () => undefined); else f(x); };
/** Reads aloud from the cursor on, or only what is chosen, and shows each word as it is said. `open` is asked once. */
export default function Bar({ open, onClose }: { open: () => Reader; onClose: () => void }) {
  const [reader] = useState(open);
  const [voices, setVoices] = useState<Voice[]>(() => (can ? voicesNow() : [])), [on, setOn] = useState(false), [speed, setSpeed] = useState(speedNow), [over, setOver] = useState<'' | 'end' | 'none'>(''), [wrong, setWrong] = useState(false);
  const [lang, setLang] = useState<string | null>(() => { const s = reader.sample(); return typeof s === 'string' ? languageOf(s) ?? language : null; }), any = useRef(false), [voice, setVoice] = useState<Voice | null>(null), turn = useRef(0), last = useRef<{ from: number; to: number } | null>(null), only = useRef<{ from: number; to: number } | null>(null), live = useRef({ voice, speed }); live.current = { voice, speed };
  useEffect(() => { if (!can) return; const read = () => setVoices(voicesNow()); read(); speechSynthesis.addEventListener?.('voiceschanged', read); return () => speechSynthesis.removeEventListener?.('voiceschanged', read); }, []);
  useEffect(() => { let left = false; if (!lang) got(reader.sample(), (s) => { if (!left) setLang(languageOf(s) ?? language); }); return () => { left = true; }; }, [reader, lang]);
  useEffect(() => { if (lang) setVoice((v) => voices.find((x) => x.id === v?.id) ?? voiceFor(lang, voices)); }, [voices, lang]);
  const stop = useCallback(() => { turn.current++; if (can) speechSynthesis.cancel(); setOn(false); }, []);
  const say = useCallback((next: Sentence | null | Promise<Sentence | null>) => {
    const mine = ++turn.current; speechSynthesis.cancel(); setOn(true); got(next, (whole) => {
      if (mine !== turn.current || reader.gone()) return;
      // When only some words are chosen, what lies around them in the sentence is not said.
      const s = whole && only.current ? within(whole, only.current.from, only.current.to) : whole;
      if (!s || !live.current.voice) { setOn(false); setOver(s ? '' : any.current ? 'end' : 'none'); reader.mark(null); last.current = null; only.current = null; return; }
      any.current = true; setOver(''); setWrong(false); const u = new SpeechSynthesisUtterance(s.text); u.voice = live.current.voice.own; u.lang = live.current.voice.lang; u.rate = live.current.speed; reader.mark({ from: s.from, to: s.to, word: null });
      u.onboundary = (e) => { if (mine !== turn.current || reader.gone() || (e.name && e.name !== 'word')) return; const size = /^[\p{L}\p{M}\p{N}'’-]+/u.exec(s.text.slice(e.charIndex))?.[0].length; if (!size) return; const now = reader.now(), moved = now ? now.from - s.from : 0; if (now && now.to - now.from === s.to - s.from) reader.mark({ from: now.from, to: now.to, word: { from: s.at[e.charIndex]! + moved, to: s.at[e.charIndex + size - 1]! + 1 + moved } }); };
      u.onend = () => { if (mine !== turn.current || reader.gone()) return; const now = reader.now(), at = now ? Math.max(now.to, now.from) : s.to; if (only.current) only.current = { ...only.current, from: at }; say(reader.from(at)); };
      u.onerror = (e) => { if (mine !== turn.current || e.error === 'interrupted' || e.error === 'canceled') return; stop(); setWrong(true); };
      speechSynthesis.speak(u); (window as unknown as { baobabSays?: unknown }).baobabSays = u; // Some browsers forget what is being said, and with it its end, when nothing else holds it.
      reader.show();
    });
  }, [reader, stop]);
  const play = () => {
    if (on) { stop(); return; } const sel = reader.chosen(), was = last.current, now = reader.now(); last.current = { from: sel.from, to: sel.to };
    // Goes on where it stopped, unless another place was chosen since.
    if (now && (sel.loose || (was && was.from === sel.from && was.to === sel.to))) { say(reader.from(now.from)); return; }
    only.current = sel.to > sel.from ? { from: sel.from, to: sel.to } : null; const first = reader.from(sel.from), begin = (s: Sentence | null) => s ?? (only.current ? null : reader.from(0));
    /* Behind the last sentence there is nothing to read, as when somebody has just written it: then from the beginning. */ say(first instanceof Promise ? first.then(begin) : begin(first));
  };
  const move = (back: boolean) => { const now = reader.now(); if (!now) { play(); return; } only.current = null; const s = back ? reader.before(now.from) : reader.from(Math.max(now.to, now.from)); if (on) { say(s); return; } const mine = ++turn.current; got(s, (x) => { if (mine !== turn.current) return; if (!x) { say(null); return; } reader.mark({ from: x.from, to: x.to, word: null }); reader.show(); }); };
  const again = () => { const now = reader.now(); if (on && now) say(reader.from(now.from)); };
  const started = useRef(false); useEffect(() => { if (voice && !started.current) { started.current = true; play(); } }, [voice]);
  useEffect(() => () => { stop(); reader.mark(null); }, [stop, reader]);
  const names = new Intl.DisplayNames([locale], { type: 'language' }), called = (l: string) => { try { return names.of(l) ?? l; } catch { return l; } }, near = voices.filter((v) => v.lang.toLowerCase().split('-')[0] === lang), rest = voices.filter((v) => !near.includes(v)), option = (v: Voice) => <option key={v.id} value={v.id}>{`${v.name} · ${called(v.lang)}${v.here ? '' : ` · ${t('internet')}`}`}</option>;
  return <div className="find aloud-bar" role="region" aria-label={t('Read aloud')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
    <IconButton label={t('Previous sentence')} disabled={!voice} onClick={() => move(true)}><SkipBack /></IconButton><IconButton autoFocus className="aloud-play" label={on ? t('Pause') : t('Read aloud')} disabled={!voice} onClick={play}>{on ? <Pause /> : <Play />}</IconButton><IconButton label={t('Next sentence')} disabled={!voice} onClick={() => move(false)}><SkipForward /></IconButton>
    <select aria-label={t('Speed')} value={speed} onChange={(e) => { const n = Number(e.target.value); live.current.speed = n; setSpeed(n); try { localStorage.setItem('baobab-speed', String(n)); } catch { /* It lasts until the page is closed. */ } again(); }}>{SPEEDS.map((n) => <option key={n} value={n}>{new Intl.NumberFormat(locale).format(n)}×</option>)}</select>
    {voices.length > 0 && <select aria-label={t('Voice')} value={voice?.id ?? ''} onChange={(e) => { const v = voices.find((x) => x.id === e.target.value); if (!v) return; if (lang) keepVoice(lang, v.id); live.current.voice = v; setVoice(v); again(); }}>{!voice && <option value="">{t('Choose a voice')}</option>}{near.length > 0 && <optgroup label={t('For this text')}>{near.map(option)}</optgroup>}{rest.length > 0 && <optgroup label={t('Other languages')}>{rest.map(option)}</optgroup>}</select>}
    <IconButton label={t('Close')} onClick={onClose}><X /></IconButton>
    <p role="status">{!can ? t('This browser cannot read aloud.') : !voices.length ? t('This device has no voices yet. They can be added in its settings, under speech or accessibility.') : wrong ? t('This voice did not work. Try another one.') : voice && !voice.here ? t('This voice works over the internet: the words it reads are sent to its maker.') : !lang ? '' : !voice ? (near.length ? t('The voices for this language work over the internet, so choose one yourself if you agree that the words are sent to its maker.') : t('No voice of this device is known to speak the language of this text. You can choose one yourself.')) : over === 'none' ? reader.none : over ? t('That was the end.') : ''}</p>
  </div>;
}
