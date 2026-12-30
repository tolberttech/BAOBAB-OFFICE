/** A form as people who answer see it. The same parts show it while it is made, as a preview and in the answers. */
import './look.css';
import { ArrowDown, ArrowUp, Check, FileText, Heart, Paperclip, Star, X } from 'lucide-react';
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { asFile, asks, empty, ENDINGS, filesIn, fitsKind, MAX_FILE, mostFiles, OTHER, own, pages, problem, type Choice, type Data, type FormContent, type Question, type Value } from '@baobab/forms';
import { t } from '../i18n.ts';
import { messageOf } from '../api.ts';
import { sizeText } from '../ui/format.ts';
import { Button, IconButton } from '../ui/kit.tsx';

/** Where files go that are chosen as an answer. There is none in a preview. */
export interface FilePost { put: (question: string, file: File) => Promise<{ id: string; size: number; name: string }>; drop: (id: string) => void; /** Whether one is still on its way. */ busy: () => boolean }
export const Post = createContext<FilePost | null>(null);
function Files({ q, value, set, still, about }: { q: Question; value: Value | undefined; set: (v: Value | undefined) => void; still: boolean; about: object }) {
  const post = useContext(Post), list = filesIn(value), [going, setGoing] = useState<string[]>([]), [error, setError] = useState(''), input = useRef<HTMLInputElement>(null), now = useRef(list), /** While a file is on its way other questions are answered, and this must not take them back. */ last = useRef(set), [over, setOver] = useState(false), most = mostFiles(q), room = most - list.length - going.length; now.current = list; last.current = set;
  const keep = (l: typeof list) => { now.current = l; last.current(l.length ? l.map(asFile) : undefined); };
  const take = async (files: File[]) => {
    setError(''); if (!files.length || !post) return; if (files.length > room) setError(most === 1 ? t('Only one file can be sent here.') : t('Choose at most {n}.', { n: most })); const all = files.slice(0, Math.max(0, room)); setGoing((g) => [...g, ...all.map((f) => f.name)]);
    for (const f of all) { try { if (!fitsKind(q, f.name)) throw new Error(t('This kind of file is not asked for here.')); if (f.size > MAX_FILE) throw new Error(t('“{name}” is larger than 10 MB.', { name: f.name })); keep([...now.current, await post.put(q.id, f)]); } catch (e) { setError(messageOf(e)); } setGoing((g) => { const i = g.indexOf(f.name); return g.filter((_, n) => n !== i); }); }
  };
  return <div className="forms-files" role="group" {...about} data-over={over || undefined} onDragOver={(e) => { if (!still && post && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)} onDrop={(e) => { if (still || !post) return; e.preventDefault(); setOver(false); void take([...e.dataTransfer.files]); }}>
    {(list.length > 0 || going.length > 0) && <ul>{list.map((f) => <li key={f.id}><FileText aria-hidden="true" /><span>{f.name}</span><small>{sizeText(f.size)}</small><IconButton label={t('Take “{name}” away', { name: f.name })} onClick={() => { post?.drop(f.id); keep(list.filter((x) => x.id !== f.id)); input.current?.focus(); }}><X /></IconButton></li>)}{going.map((name, i) => <li key={i} aria-busy="true"><Paperclip aria-hidden="true" /><span>{name}</span><small role="status">{t('Sending…')}</small></li>)}</ul>}
    {(still || room > 0) && <label className="button plain"><Paperclip />{list.length ? t('Another file') : t('Choose a file')}<input ref={input} type="file" className="sr" disabled={still || !post} multiple={most > 1} accept={q.takes ? ENDINGS[q.takes].map((x) => `.${x}`).join() : undefined} onChange={(e) => { const l = [...e.target.files ?? []]; e.target.value = ''; void take(l); }} /></label>}
    <small>{[q.takes ? { picture: t('A picture'), document: t('A document: PDF, Word, Excel, PowerPoint or text'), media: t('A sound or a video') }[q.takes] : '', most > 1 ? t('At most {n} files.', { n: most }) : '', t('Up to 10 MB each.')].filter(Boolean).join(' · ')}{!still && !post && ` ${t('In the preview no files are sent.')}`}</small>{error && <p className="forms-wrong" role="alert">{t(error)}</p>}</div>;
}

export type PictureOf = (hash: string) => string | null | Promise<string | null>;
export function Picture({ of, from }: { of: { hash: string; alt: string }; from: PictureOf }) {
  const [url, setUrl] = useState<string | null>(null); useEffect(() => { let on = true; void Promise.resolve(from(of.hash)).then((u) => { if (on) setUrl(u); }); return () => { on = false; }; }, [of.hash, from]);
  return url ? <img className="forms-picture" src={url} alt={of.alt} /> : null;
}
const mix = (list: Choice[]) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
/** The same order for as long as the question is on the screen. */
function useOrder(q: Question, still: boolean): Choice[] { const list = q.choices ?? [], key = list.map((c) => c.id).join(), order = useMemo(() => (q.shuffle && !still ? mix(list) : list).map((c) => c.id), [key, q.shuffle, still]); return order.flatMap((id) => list.find((c) => c.id === id) ?? []); }

/** What is asked, without its title: the place for the answer. */
export function Input({ q, value, set, still = false, names, bad }: { q: Question; value: Value | undefined; set: (v: Value | undefined) => void; /** Only to look at. */ still?: boolean; names: string; bad?: string | undefined }) {
  const order = useOrder(q, still), one = !q.many && !['grid', 'rank', 'file'].includes(q.type), about = { 'aria-labelledby': names, ...(bad ? { 'aria-describedby': bad } : {}), ...(bad && one ? { 'aria-invalid': true } : {}), ...(q.required && one ? { 'aria-required': true } : {}) }, group = useId();
  if (q.type === 'file') return <Files q={q} value={value} set={set} still={still} about={about} />;
  if (q.type === 'choice') {
    const v = (Array.isArray(value) ? value : []) as string[], mine = v.find((x) => own(x) !== null), pick = (id: string, on: boolean) => set(q.many ? (on ? [...v, id] : v.filter((x) => x !== id && !(id.startsWith(`${OTHER}:`) && own(x) !== null))) : [id]);
    if (q.list && !q.many) return <div className="forms-list"><select {...about} value={mine !== undefined ? OTHER : v[0] ?? ''} disabled={still} onChange={(e) => set(e.target.value === '' ? undefined : [e.target.value === OTHER ? `${OTHER}:` : e.target.value])}><option value="">{t('Choose')}</option>{order.map((c) => <option key={c.id} value={c.id}>{c.text}</option>)}{q.other && <option value={OTHER}>{t('Other')}</option>}</select>{mine !== undefined && <input aria-label={t('Your own answer')} value={own(mine) ?? ''} maxLength={1000} onChange={(e) => set([`${OTHER}:${e.target.value}`])} />}</div>;
    return <div className="forms-choices" role={q.many ? 'group' : 'radiogroup'} {...about}>
      {q.many && (q.least || q.most) && <small>{q.least && q.most ? (q.least === q.most ? t('Choose {n}.', { n: q.least }) : t('Choose {a} to {b}.', { a: q.least, b: q.most })) : q.most ? t('Choose at most {n}.', { n: q.most }) : t('Choose at least {n}.', { n: q.least! })}</small>}
      {order.map((c) => <label key={c.id}><input type={q.many ? 'checkbox' : 'radio'} name={group} checked={v.includes(c.id)} disabled={still} onChange={(e) => pick(c.id, e.target.checked)} onClick={(e) => { if (!q.many && !q.required && e.detail && v.includes(c.id)) set(undefined); }} /><span>{c.text}</span></label>)}
      {q.other && <label><input type={q.many ? 'checkbox' : 'radio'} name={group} aria-label={t('Other')} checked={mine !== undefined} disabled={still} onChange={(e) => pick(`${OTHER}:`, e.target.checked)} /><span aria-hidden="true">{t('Other')}</span><input aria-label={t('Your own answer')} value={mine === undefined ? '' : own(mine) ?? ''} maxLength={1000} disabled={still} onChange={(e) => { const x = `${OTHER}:${e.target.value}`; set(q.many ? [...v.filter((y) => own(y) === null), x] : [x]); }} /></label>}</div>;
  }
  if (q.type === 'rating' || q.type === 'nps') {
    const from = q.type === 'nps' ? 0 : 1, n = q.type === 'nps' ? 11 : q.steps ?? 5, Look = q.look === 'heart' ? Heart : Star, picture = q.type === 'rating' && q.look !== 'number';
    return <div className="forms-scale"><div role="radiogroup" {...about} className={picture ? 'forms-stars' : 'forms-numbers'}>{Array.from({ length: n }, (_, i) => i + from).map((x) => <label key={x} data-on={picture ? typeof value === 'number' && x <= value : value === x} title={picture ? t('{n} of {of}', { n: x, of: n }) : undefined}><input type="radio" name={group} aria-label={picture ? t('{n} of {of}', { n: x, of: n }) : String(x)} checked={value === x} disabled={still} onChange={() => set(x)} onClick={(e) => { if (e.detail && value === x && !q.required) set(undefined); }} />{picture ? <Look aria-hidden="true" /> : <span aria-hidden="true">{x}</span>}</label>)}</div>{(q.low || q.high) && <p><small>{q.low}</small><small>{q.high}</small></p>}</div>;
  }
  if (q.type === 'grid') { const v = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, string[]>; return <div className="forms-grid"><table {...about}><thead><tr><td />{q.cols!.map((c) => <th key={c.id} scope="col">{c.text}</th>)}</tr></thead><tbody>{order.map((l) => <tr key={l.id}><th scope="row">{l.text}</th>{q.cols!.map((c) => { const on = !!v[l.id]?.includes(c.id); return <td key={c.id}><label><input type={q.many ? 'checkbox' : 'radio'} name={`${group}-${l.id}`} aria-label={`${l.text}: ${c.text}`} checked={on} disabled={still} onChange={(e) => set({ ...v, [l.id]: q.many ? (e.target.checked ? [...v[l.id] ?? [], c.id] : v[l.id]!.filter((x) => x !== c.id)) : [c.id] })} /><span aria-hidden="true">{c.text}</span></label></td>; })}</tr>)}</tbody></table></div>; }
  if (q.type === 'rank') {
    const v = Array.isArray(value) ? value as string[] : null, list = v ? v.flatMap((id) => q.choices!.find((c) => c.id === id) ?? []) : order, move = (i: number, by: number) => { const ids = list.map((c) => c.id), [x] = ids.splice(i, 1); ids.splice(i + by, 0, x!); set(ids); };
    return <div className="forms-rank" role="group" {...about}><ol>{list.map((c, i) => <li key={c.id}><b>{v ? i + 1 : '–'}</b><span>{c.text}</span><IconButton label={t('Move “{name}” up', { name: c.text })} disabled={still || i === 0} onClick={() => move(i, -1)}><ArrowUp /></IconButton><IconButton label={t('Move “{name}” down', { name: c.text })} disabled={still || i === list.length - 1} onClick={() => move(i, 1)}><ArrowDown /></IconButton></li>)}</ol>{!v && !still && <Button icon={<Check />} onClick={() => set(list.map((c) => c.id))}>{t('This order is right')}</Button>}</div>;
  }
  const text = typeof value === 'string' ? value : ''; if (q.type === 'date') return <input className="forms-date" type={q.what === 'time' ? 'time' : q.what === 'both' ? 'datetime-local' : 'date'} {...about} value={text} disabled={still} onChange={(e) => set(e.target.value.slice(0, 16) || undefined)} />;
  return q.long ? <textarea rows={still ? 3 : 5} {...about} value={text} maxLength={10_000} disabled={still} placeholder={still ? t('A long answer') : undefined} onChange={(e) => set(e.target.value || undefined)} />
    : <input {...about} value={text} maxLength={10_000} disabled={still} placeholder={still ? { number: t('A number'), email: t('An email address'), phone: t('A telephone number'), link: t('An address on the web'), none: t('A short answer') }[q.check ?? 'none'] : undefined} type={q.check === 'email' ? 'email' : q.check === 'phone' ? 'tel' : q.check === 'link' ? 'url' : 'text'} inputMode={q.check === 'number' ? 'decimal' : undefined} autoComplete={q.check === 'email' ? 'email' : q.check === 'phone' ? 'tel' : undefined} onChange={(e) => set(e.target.value || undefined)} />;
}
/** A question with its number, title and what is around it. */
export function Asked({ q, n, quiz, picture, wrong, id, children }: { q: Question; n: number | null; quiz: boolean; picture: PictureOf; wrong?: string | null | undefined; id: string; children?: ReactNode }) {
  if (q.type === 'section') return <header className="forms-part"><h2>{q.title || t('Next part')}</h2>{q.about && <p>{q.about}</p>}{q.picture && <Picture of={q.picture} from={picture} />}</header>;
  return <section className="forms-question" data-wrong={wrong ? '' : undefined} id={`${id}-box`}><h3 id={id}><span>{n}.</span> <span>{q.title || t('Question')}</span>{q.required && <em title={t('Needs an answer')}> *<span className="sr">{t('(needs an answer)')}</span></em>}{quiz && !!q.points && <small>{q.points === 1 ? t('1 mark') : t('{n} marks', { n: q.points })}</small>}</h3>{q.about && <p>{q.about}</p>}{q.picture && <Picture of={q.picture} from={picture} />}{children}{wrong && <p className="forms-wrong" id={`${id}-wrong`} role="alert">{t(wrong)}</p>}</section>;
}
export const Cover = ({ form, picture, children }: { form: Pick<FormContent, 'meta' | 'about' | 'picture'>; picture: PictureOf; children?: ReactNode }) => <header className="forms-cover">{form.picture && <Picture of={form.picture} from={picture} />}<h1>{form.meta.title}</h1>{form.about && <p>{form.about}</p>}{children}</header>;
/** Numbers count only what asks something. */
export const numbersOf = (list: Question[]) => new Map(list.filter(asks).map((q, i) => [q.id, i + 1]));

/** The whole form, page by page. */
export function Fill({ form, data, set, picture, onSend, sending, sendLabel, note, failed }: { form: FormContent; data: Data; set: (d: Data) => void; picture: PictureOf; onSend: () => void; sending?: boolean; sendLabel?: string; note?: ReactNode; failed?: string }) {
  const [at, setAt] = useState(0), [tried, setTried] = useState(false), post = useContext(Post), [hold, setHold] = useState(false), base = useId(), top = useRef<HTMLDivElement>(null), all = pages(form, data), page = Math.min(at, Math.max(0, all.length - 1)), here = all[page] ?? [], numbers = numbersOf(all.flat()), wrongs = new Map(here.filter(asks).flatMap((q) => { const p = problem(q, data[q.id]); return p ? [[q.id, p] as const] : []; })), last = page >= all.length - 1;
  const to = (n: number) => { setAt(n); setTried(false); requestAnimationFrame(() => { top.current?.scrollIntoView({ block: 'start' }); top.current?.focus({ preventScroll: true }); }); };
  useEffect(() => { setHold(false); }, [data]);
  const next = () => { if (post?.busy()) return setHold(true); if (wrongs.size) { setTried(true); const first = here.find((q) => wrongs.has(q.id))!; requestAnimationFrame(() => { const box = document.getElementById(`${base}-${first.id}-box`); box?.scrollIntoView({ block: 'center' }); box?.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true }); }); return; } if (last) onSend(); else to(page + 1); };
  const put = (q: Question, v: Value | undefined) => { const d = { ...data }; if (v === undefined || (Array.isArray(v) && !v.length)) delete d[q.id]; else d[q.id] = v; set(d); };
  // Answers that are wrong in themselves are said at once when one leaves the field; missing ones only after trying to go on.
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  return <div className="forms-sheet" data-color={form.color} ref={top} tabIndex={-1}>
    {page === 0 && <Cover form={form} picture={picture}>{note}{form.questions.some((q) => q.required) && <small>* {t('needs an answer')}</small>}</Cover>}
    {form.progress && all.length > 1 && <div className="forms-progress"><progress max={all.length} value={page + 1} aria-label={t('How far you are')} /><small>{t('Page {n} of {of}', { n: page + 1, of: all.length })}</small></div>}
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (!sending) next(); }}>
      {here.map((q) => { const id = `${base}-${q.id}`, wrong = tried || (left.has(q.id) && !empty(data[q.id])) ? wrongs.get(q.id) : undefined; return <div key={q.id} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setLeft((s) => new Set(s).add(q.id)); }}><Asked q={q} n={numbers.get(q.id) ?? null} quiz={form.quiz} picture={picture} wrong={wrong} id={id}>{asks(q) && <Input q={q} value={data[q.id]} set={(v) => put(q, v)} names={id} bad={wrong ? `${id}-wrong` : undefined} />}</Asked></div>; })}
      {!form.questions.length && <p className="forms-none">{t('This form has no questions yet.')}</p>}{(failed || hold) && <p className="notice error" role="alert">{hold ? t('A file is still being sent. Wait a moment.') : failed}</p>}
      <footer>{page > 0 && <Button onClick={() => (post?.busy() ? setHold(true) : to(page - 1))}>{t('Back')}</Button>}<span className="space" />{form.questions.length > 0 && <button type="submit" className="button primary" disabled={sending}>{last ? sendLabel ?? t('Send') : t('Next')}</button>}</footer>
    </form></div>;
}
