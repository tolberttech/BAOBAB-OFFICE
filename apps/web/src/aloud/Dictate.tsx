import './look.css';
import { Mic, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { locale, t } from '../i18n.ts';
import { Button, IconButton, Popover } from '../ui/kit.tsx';
import { ears, parts, tongueFor, TONGUES, type Ear, type Part } from './hear.ts';

/** Where the words go. */
export interface Desk { /** The language of the text. */ lang(): string; /** What stands in front of the cursor, in its paragraph. */ before(): string; /** False when it could not be written: the rest of what was said then is not either. */ write(p: Part): boolean | void; /** Whether there are cells to go to. */ cells?: boolean; /** Keeps its height while somebody speaks, so that what lies below does not move. */ brief?: boolean }

const TONGUE = 'baobab-tongue', AGREED = 'baobab-dictation-online', ASKING = 'baobab-ear-asked';
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* It lasts until the page is closed. */ } };
/** here: words are made on this device. load: they can be, once its language was loaded. away: only by the maker of the browser. */
type Way = 'here' | 'load' | 'away';
/** Questions of this page that wait for an answer. */
let asking = 0;
const WORDS: Record<string, [string, string][]> = {
  en: [['full stop', '.'], ['comma', ','], ['question mark', '?'], ['exclamation mark', '!'], ['semicolon', ';'], ['open bracket', '('], ['close bracket', ')'], ['open quote', '“'], ['close quote', '”']],
  fr: [['virgule', ','], ['point', '.'], ['point d’interrogation', '?'], ['point d’exclamation', '!'], ['point-virgule', ';'], ['deux points', ':'], ['ouvrir la parenthèse', '('], ['fermer la parenthèse', ')'], ['ouvrir les guillemets', '«'], ['fermer les guillemets', '»']],
}, ORDERS: Record<string, [string, string, string]> = { en: ['new line', 'new paragraph', 'scratch that'], fr: ['nouvelle ligne', 'nouveau paragraphe', 'efface ça'] }, NEXT: Record<string, string> = { en: 'next cell', fr: 'cellule suivante' };

/** Writes what is said at the cursor. A voice only leaves the device after somebody agreed to it here. */
export default function DictateBar({ desk, onClose }: { desk: Desk; onClose: () => void }) {
  const [Kind] = useState(ears), [lang, setLang] = useState(() => tongueFor(desk.lang(), navigator.languages, read(TONGUE))), [way, setWay] = useState<Way | null>(null), [agreed, setAgreed] = useState(() => read(AGREED) === 'yes'), [on, setOn] = useState(false), [now, setNow] = useState(''), [wrong, setWrong] = useState(''), [loading, setLoading] = useState(false);
  const ear = useRef<Ear | null>(null), asked = useRef(0);
  const stop = useCallback(() => { const e = ear.current; ear.current = null; setOn(false); setNow(''); if (e) { e.onresult = e.onend = e.onerror = null; e.abort(); } }, []);
  // A new language: the question is asked again, and an answer that comes late no longer counts.
  useEffect(() => {
    const mine = ++asked.current; setWay(null); if (!Kind) return; // A few browsers have the question but fall over when it is asked, page and all. One that did not live to answer is not asked again.
    if (!Kind.available || (!asking && read(ASKING) === Kind.name + navigator.userAgent)) { setWay('away'); return; } asking++; keep(ASKING, Kind.name + navigator.userAgent); const heard = () => { if (!--asking) keep(ASKING, ''); };
    Kind.available({ langs: [lang], processLocally: true }).finally(heard).then((x) => { if (mine === asked.current) setWay(x === 'available' ? 'here' : x === 'unavailable' ? 'away' : 'load'); }, () => { if (mine === asked.current) setWay('away'); });
  }, [Kind, lang]);
  useEffect(() => () => { asked.current++; stop(); }, [stop]);

  const start = useCallback((local: boolean) => {
    if (!Kind) return; stop(); setWrong(''); const e = new Kind(); e.lang = lang; e.continuous = true; e.interimResults = true; if ('processLocally' in e || local) e.processLocally = local;
    let begun = Date.now(), short = 0; const fail = (s: string) => { stop(); setWrong(s); };
    e.onresult = (r) => { let guess = ''; for (let i = r.resultIndex; i < r.results.length; i++) { const x = r.results[i]!, s = x[0]?.transcript ?? ''; if (x.isFinal) for (const p of parts(s, desk.before(), lang, desk.cells)) { if (desk.write(p) === false) break; } else guess += s; } setNow(guess.trim()); };
    e.onerror = ({ error }) => {
      if (error === 'no-speech' || error === 'aborted') return;
      fail(error === 'not-allowed' || error === 'service-not-allowed' ? t('This browser may not use the microphone here. You can allow it in the settings of the page, beside its address.') : error === 'audio-capture' ? t('No microphone was found.') : error === 'network' ? t('The words could not be fetched. Dictation needs a connection in this browser.') : error === 'language-not-supported' ? t('This browser does not know this language. Choose another one.') : t('Dictation stopped. Try again.'));
    };
    // Browsers stop by themselves after a silence. It goes on until the person stops it, unless it ends at once again and again.
    e.onend = () => { if (ear.current !== e) return; setNow(''); short = Date.now() - begun < 1000 ? short + 1 : 0; if (short > 3) { fail(t('Dictation stopped. Try again.')); return; } begun = Date.now(); try { e.start(); } catch { fail(t('Dictation stopped. Try again.')); } };
    ear.current = e; try { e.start(); setOn(true); } catch { fail(t('Dictation stopped. Try again.')); }
  }, [Kind, lang, desk, stop]);
  const load = async () => { const mine = asked.current; setLoading(true); setWrong(''); let ok = false; try { ok = !!(await Kind?.install?.({ langs: [lang], processLocally: true })); } catch { /* Said below. */ } setLoading(false); if (mine !== asked.current) return; if (ok) { setWay('here'); start(true); } else { setWay('away'); setWrong(t('This language could not be loaded.')); } };
  const agree = () => { keep(AGREED, 'yes'); setAgreed(true); start(false); };
  // What was agreed to before begins right away.
  const first = useRef(true); useEffect(() => { if (!way || !first.current) return; first.current = false; if (way === 'here') start(true); else if (way === 'away' && agreed) start(false); }, [way, agreed, start]);

  const names = new Intl.DisplayNames([locale], { type: 'language' }), l = lang.slice(0, 2), ready = way === 'here' || (!!way && agreed), order = ORDERS[l];
  return <div className={`find aloud-bar hears${desk.brief ? ' brief' : ''}`} role="region" aria-label={t('Dictate')} onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose(); }}>
    <IconButton autoFocus className="aloud-play" label={on ? t('Stop dictating') : t('Start dictating')} aria-pressed={on} disabled={!Kind || !ready || loading} onMouseDown={(e) => e.preventDefault()} onClick={() => (on ? stop() : start(way === 'here'))}>{on ? <Square /> : <Mic />}</IconButton>
    {Kind && <select aria-label={t('Language you speak')} value={lang} onChange={(e) => { stop(); setWrong(''); keep(TONGUE, e.target.value); setLang(e.target.value); }}>{TONGUES.map((x) => [x, names.of(x) ?? x] as const).sort((a, b) => a[1].localeCompare(b[1], locale)).map(([x, name]) => <option key={x} value={x}>{name}</option>)}</select>}
    {Kind && order && <Popover button={t('What you can say')} label={t('What you can say')}>{() => <dl className="hears-words" lang={l}>{[...WORDS[l]!, ...(desk.cells ? [[NEXT[l]!, t('The next cell')], [order[0], t('The row below')], [order[1], t('New line in the cell')]] : [[order[0], t('New line')], [order[1], t('New paragraph')]]), [order[2], t('Takes back what was written last')]].map(([say, does]) => <div key={say} style={{ display: 'contents' }}><dt>{say}</dt><dd>{does}</dd></div>)}</dl>}</Popover>}
    <IconButton label={t('Close')} onClick={onClose}><X /></IconButton>
    {on && now && <p className="hears-now" lang={lang}>{desk.brief && now.length > 60 ? `…${now.slice(-60)}` : now}…</p>}
    <p role="status">{!Kind ? t('This browser cannot write what you say. Chrome, Edge and Safari often can, and the keyboard of a phone usually has a microphone of its own.') : wrong || (loading ? t('The language is being loaded. This can take a few minutes.') : !way ? '' : on ? (way === 'here' ? t('Listening. Your voice stays on this device.') : t('Listening. Your voice may be sent to the maker of this browser.')) : way === 'load' && !agreed ? t('This browser can turn speech into words on this device, but it has to load the language first. Your voice then stays here.') : way === 'away' && !agreed ? t('This browser may send your voice over the internet to its maker, who turns it into words. Baobab neither keeps nor hears it. Do not use it for secrets, or when others in the room do not agree.') : t('Press the microphone and speak.'))}</p>
    {Kind && !on && !loading && way && way !== 'here' && (way === 'load' || !agreed) && <div className="hears-ask">{way === 'load' && <Button look="primary" onClick={() => void load()}>{t('Load the language')}</Button>}{way === 'away' && !agreed && <Button look="primary" onClick={agree}>{t('I agree, start')}</Button>}</div>}
  </div>;
}
