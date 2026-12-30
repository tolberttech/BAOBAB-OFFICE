/** The panel with grammar, style and how easy a text is to read. */
import { ease, type Lang, type Rule } from '@baobab/docs/proof';
import * as engine from '@baobab/docs/proof';
import type { Editor } from '@tiptap/core';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { DecorationSet } from '@tiptap/pm/view';
import { Check, Ellipsis, EyeOff, Replace, Settings2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '../i18n.ts';
import { Button, MenuItem, Popover, toast } from '../ui/kit.tsx';
import { marksOf, proofKey, readAll, type Found } from './proof.ts';

const words = (): Record<Rule, [name: string, why: string]> => ({
  double: [t('The same word twice'), t('Leave out one of the two.')],
  article: [t('“A” or “an”'), t('“An” stands before the sound of a vowel, “a” before all others.')],
  sound: [t('Words that sound alike'), t('Another word is meant here that sounds nearly the same.')],
  spelling: [t('Spelling'), t('This word is written in another way.')],
  verb: [t('Form of the verb'), t('The verb does not fit the words beside it.')],
  plural: [t('One or many'), t('The number does not fit, or this word has no plural.')],
  phrase: [t('How it is usually said'), t('These words are usually put together in another way.')],
  capital: [t('Capital letter'), t('The size of the first letter does not fit here.')],
  elision: [t('Joining of small words'), t('Before a vowel the small word changes, or two become one.')],
  space: [t('Spaces'), t('There is a space too many or too few.')],
  sign: [t('Signs'), t('There is a sign too many.')],
  bracket: [t('Brackets'), t('The other half of this bracket is missing.')],
  long: [t('Long sentence'), t('Two shorter sentences are easier to follow.')],
  wordy: [t('Shorter words'), t('This can be said with fewer or simpler words.')],
  passive: [t('Who does it?'), t('It is clearer to begin with the one who does something: “My brother ploughed the field.”')],
  begin: [t('The same beginning'), t('Three sentences in a row begin with the same word.')],
  formal: [t('Informal'), t('In a formal letter this is usually written in another way.')],
});
/** What this person does not want to hear about, on this device. */
interface Wishes { off: Rule[]; formal: boolean; ignored: string[] }
const KEY = 'baobab-proof', load = (): Wishes => { try { return { off: [], formal: false, ignored: [], ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { off: [], formal: false, ignored: [] }; } };
const nameOf = (f: Found) => `${f.rule} ${f.text.toLowerCase()}`, alike = (a: Found, b: Found) => a.rule === b.rule && a.better[0] === b.better[0] && (a.rule === 'space' || a.text === b.text);
/** Spaces cannot be seen on a button, so they get a name. */
const shown = (s: string, from: string) => (s === '' ? t('Leave out') : s === ' ' ? t('One space') : /^\s/.test(s) && !/^\s/.test(from) ? t('With a space before it') : /\s$/.test(s) && !/\s$/.test(from) && s.length < 3 ? t('With a space after it') : s.trim() || s);
const STEP = 60;

export default function Proof({ editor, editable, file }: { editor: Editor; editable: boolean; file: string }) {
  const own = `${KEY} ${file}`, [asked, setAsked] = useState<Lang | 'auto'>(() => { try { return (localStorage.getItem(own) as Lang | null) ?? 'auto'; } catch { return 'auto'; } }), [wishes, setWishes] = useState(load), [now, setNow] = useState<string | null>(null), [more, setMore] = useState(STEP), [doc, setDoc] = useState(editor.state.doc), list = useRef<HTMLUListElement>(null);
  const wish = (w: Partial<Wishes>) => setWishes((x) => { const y = { ...x, ...w }; try { localStorage.setItem(KEY, JSON.stringify({ ...y, ignored: y.ignored.slice(-500) })); } catch { /* It lasts until the page is closed. */ } return y; });
  const all = useMemo(() => readAll(doc, engine, asked), [doc, asked]), found = useMemo(() => all.found.filter((f) => !wishes.off.includes(f.rule) && (wishes.formal || f.rule !== 'formal') && !wishes.ignored.includes(nameOf(f))), [all, wishes]), read = useMemo(() => ease(all.paragraphs), [all]), says = useMemo(words, []);
  const key = (f: Found) => `${f.from} ${f.rule}`, current = found.find((f) => key(f) === now) ?? null;
  // Reading waits for a short pause in the typing.
  useEffect(() => { let timer = 0; /* Another page of a notebook has another editor. */ setDoc(editor.state.doc); const changed = () => { clearTimeout(timer); timer = window.setTimeout(() => setDoc(editor.state.doc), 450); }; editor.on('update', changed); return () => { clearTimeout(timer); editor.off('update', changed); }; }, [editor]);
  const mark = useCallback((d: DecorationSet) => { if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(proofKey, d).setMeta('addToHistory', false)); }, [editor]);
  useEffect(() => { if (editor.state.doc === doc) mark(marksOf(doc, found, current)); }, [found, current, doc, mark, editor]); useEffect(() => () => mark(DecorationSet.empty), [mark]);
  // The card belongs to the words in which the cursor stands.
  useEffect(() => { const moved = () => { const { from, to } = editor.state.selection, at = found.filter((f) => from >= f.from && to <= f.to).sort((a, b) => a.to - a.from - (b.to - b.from))[0]; if (at) setNow(key(at)); }; editor.on('selectionUpdate', moved); return () => { editor.off('selectionUpdate', moved); }; }, [editor, found]);
  useEffect(() => { list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }, [now]);
  const show = (f: Found) => { setNow(key(f)); if (editor.state.doc !== doc) return; editor.commands.setTextSelection({ from: f.from, to: f.to }); const at = editor.view.domAtPos(f.from).node; (at instanceof Element ? at : at.parentElement)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  /** Puts in what is better, from the end to the beginning, so that the places before stay true. */
  const mend = (which: Found[], better?: string) => {
    if (editor.state.doc !== doc) { setDoc(editor.state.doc); toast(t('The text has just changed. Try again.')); return; } const { tr } = editor.state;
    for (const f of which.toReversed()) { const b = better ?? f.better[0]!; let { from, to } = f; /* A word that goes takes its space with it. */ if (b === '' && /^\s/.test(f.after)) to++; if (b === '') tr.delete(from, to); else tr.insertText(b, from, to); }
    // Each correction can be taken back by itself.
    const step = () => yUndoPluginKey.getState(editor.state)?.undoManager.stopCapturing(); step(); editor.view.dispatch(tr); step(); setDoc(editor.state.doc); const next = which.length === 1 ? found[found.indexOf(which[0]!) + 1] : undefined; setNow(next ? `${tr.mapping.map(next.from)} ${next.rule}` : null);
  };
  const count = (k: Found['kind']) => found.filter((f) => f.kind === k).length, easy = read.score === null ? null : read.score >= 70 ? t('Easy to read') : read.score >= 50 ? t('Fairly easy to read') : read.score >= 30 ? t('Hard to read') : t('Very hard to read'), minutes = Math.max(1, Math.round(read.words / 200));
  return <div className="proof">
    <label className="field">{t('Language of the text')}<select value={asked} onChange={(e) => { const v = e.target.value as Lang | 'auto'; setAsked(v); try { if (v === 'auto') localStorage.removeItem(own); else localStorage.setItem(own, v); } catch { /* It lasts until the page is closed. */ } }}><option value="auto">{t('By itself: {name}', { name: { en: t('English'), fr: t('French'), other: t('Another language') }[all.lang] })}</option><option value="en">{t('English')}</option><option value="fr">{t('French')}</option><option value="other">{t('Another language')}</option></select>{all.lang === 'other' && <small>{t('Grammar is checked in English and French. In other languages only spaces and signs are.')}</small>}</label>
    <label className="switch"><input type="checkbox" checked={wishes.formal} onChange={(e) => wish({ formal: e.target.checked })} /><span><b>{t('Formal letter')}</b><small>{t('Also show words that are too casual for an office.')}</small></span></label>
    <div className="row"><b role="status">{found.length === 0 ? t('Nothing found') : found.length === 1 ? t('1 suggestion') : t('{n} suggestions', { n: found.length })}</b>
      <Popover align="right" label={t('What is checked')} button={<Settings2 />}>{() => <fieldset className="proof-rules"><legend>{t('What is checked')}</legend>{engine.RULES.filter((r) => r !== 'formal').map((r) => <label key={r} className="check"><input type="checkbox" checked={!wishes.off.includes(r)} onChange={(e) => wish({ off: e.target.checked ? wishes.off.filter((x) => x !== r) : [...wishes.off, r] })} />{says[r][0]}</label>)}{wishes.ignored.length > 0 && <Button onClick={() => wish({ ignored: [] })}>{t('Show {n} ignored again', { n: wishes.ignored.length })}</Button>}</fieldset>}</Popover></div>
    {found.length > 0 && <p className="proof-kinds">{([['wrong', t('To correct')], ['clear', t('Could be clearer')], ['formal', t('Too casual')]] as const).filter(([k]) => count(k)).map(([k, name]) => <span key={k} data-kind={k}>{name}: {count(k)}</span>)}</p>}
    <ul ref={list}>{found.slice(0, more).map((f, i) => { const same = f.better.length ? found.filter((x) => alike(x, f)) : []; return <li key={`${i} ${f.rule}`} data-kind={f.kind} aria-current={f === current || undefined}>
      <button type="button" className="quoted" onClick={() => show(f)}><b>{says[f.rule][0]}</b><span>{f.rule === 'long' ? `${f.text.slice(0, 90)}…` : <>{f.before.length === 32 && '…'}{f.before}<mark>{f.text}</mark>{f.after}{f.after.length === 32 && '…'}</>}</span><small>{says[f.rule][1]}</small></button>
      <span className="proof-better">{editable && f.better.map((b) => <Button key={b} look="primary" icon={<Check />} aria-label={t('Change to: {word}', { word: shown(b, f.text) })} onClick={() => mend([f], b)}>{shown(b, f.text)}</Button>)}<Popover menu align="right" label={t('More about this suggestion')} button={<Ellipsis />}>{() => <>{editable && same.length > 1 && <MenuItem icon={<Replace />} onClick={() => mend(same)}>{t('Change all {n} like this', { n: same.length })}</MenuItem>}<MenuItem icon={<EyeOff />} onClick={() => wish({ ignored: [...wishes.ignored, nameOf(f)] })}>{t('Ignore these words')}</MenuItem><MenuItem icon={<Settings2 />} onClick={() => wish(f.rule === 'formal' ? { formal: false } : { off: [...wishes.off, f.rule] })}>{t('Do not check this any more')}</MenuItem></>}</Popover></span></li>; })}</ul>
    {found.length > more && <Button onClick={() => setMore(more + STEP)}>{t('Show more')}</Button>}
    {read.words > 0 && <section className="proof-ease"><h3>{t('How it reads')}</h3>{read.score !== null && <><meter min={0} max={100} low={30} high={50} optimum={100} value={read.score} aria-label={easy!} /><p><b>{easy}</b> <small>{t('{n} of 100', { n: read.score })}</small></p></>}<dl><dt>{t('Words')}</dt><dd>{read.words.toLocaleString()}</dd><dt>{t('Sentences')}</dt><dd>{read.sentences.toLocaleString()}</dd><dt>{t('Words in a sentence')}</dt><dd>{read.length.toFixed(1)}</dd><dt>{t('Time to read')}</dt><dd>{minutes === 1 ? t('1 minute') : t('{n} minutes', { n: minutes })}</dd></dl></section>}
    <p className="hint">{t('This works on your device, by fixed rules and without AI. It finds common mistakes, not all of them, so read the text once more yourself.')}</p>
  </div>;
}
