/** The page people come to with the address of a form. They need no account, unless the form asks for one. */
import './look.css';
import { CircleCheck, CloudOff, FileQuestion, Hourglass, Lock, LogIn, PenLine, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Data, FormContent } from '@baobab/forms';
import { api, ApiError, messageOf } from '../api.ts';
import { AuthScreen } from '../AuthScreen.tsx';
import { locale, t } from '../i18n.ts';
import { inFrame } from '../storage.ts';
import { appHere, keepApp } from '../shell.ts';
import { Button, toast } from '../ui/kit.tsx';
import { Done, type Sent } from './Done.tsx';
import { Fill, Post, type FilePost } from './Fill.tsx';
import { drop, send, sendWaiting, wait, waiting } from './waiting.ts';

type Door = { state: 'open'; id: string; form: FormContent; signed: boolean; named: boolean; once: boolean; name: string | null } | { state: 'closed' | 'early' | 'full' | 'account' | 'members' | 'done'; title: string; color: string; opens?: string };
const uuid = () => crypto.randomUUID();
interface Draft { id: string; began: number; data: Data }
const begin = (key: string): Draft => { try { const d = JSON.parse(sessionStorage.getItem(key) ?? ''); if (d && typeof d.id === 'string') return d; } catch { /* a fresh one */ } return { id: uuid(), began: Date.now(), data: {} }; };

export default function Answer({ token }: { token: string }) {
  const saved = `baobab-form-${token}`, typed = `baobab-typed-${token}`, [door, setDoor] = useState<Door | null>(null), [gone, setGone] = useState<'gone' | 'away' | null>(null), [old, setOld] = useState(false), [draft, setDraft] = useState<Draft>(() => begin(typed)), [busy, setBusy] = useState(false), [failed, setFailed] = useState(''), [sent, setSent] = useState<Sent | 'waiting' | null>(null), [kept, setKept] = useState(() => inFrame || appHere()), list = useSyncExternalStore(waiting.subscribe, waiting.list).filter((w) => w.token === token), turn = useRef(0);
  const look = useCallback(async () => { try { const d = await api<Door>('GET', `/answer/${token}`); setDoor(d); setOld(false); setGone(null); try { if (d.state === 'open') localStorage.setItem(saved, JSON.stringify(d)); else localStorage.removeItem(saved); } catch { /* only for use without a connection */ } } catch (e) { if (e instanceof ApiError && !e.offline) { localStorage.removeItem(saved); return setGone('gone'); } try { const d = JSON.parse(localStorage.getItem(saved) ?? '') as Door; setDoor(d); setOld(true); } catch { setGone('away'); } } }, [token, saved]);
  useEffect(() => { void look(); const again = () => void look(); addEventListener('online', again); return () => removeEventListener('online', again); }, [look]);
  useEffect(() => { document.title = door ? (door.state === 'open' ? door.form.meta.title : door.title) : 'Baobab Forms'; }, [door]);
  // The website around the form gives it as much room as it needs, and shows its beginning when something was sent. It is told nothing else.
  const page = useRef<HTMLDivElement>(null), ready = !!door, tellAround = (m: object) => { if (inFrame && parent !== window) parent.postMessage(m, '*'); };
  useEffect(() => { const el = page.current; if (!inFrame || !el) return; const w = new ResizeObserver(() => tellAround({ baobabHeight: Math.ceil(el.getBoundingClientRect().height) })); w.observe(el); return () => w.disconnect(); }, [ready]);
  useEffect(() => { if (sent) { scrollTo(0, 0); tellAround({ baobabTop: true }); } }, [sent]);
  const write = (data: Data) => { const d = { ...draft, data }; setDraft(d); setFailed(''); try { sessionStorage.setItem(typed, JSON.stringify(d)); } catch { /* it stays on the screen */ } };
  const fresh = () => { sessionStorage.removeItem(typed); setDraft({ id: uuid(), began: Date.now(), data: {} }); setSent(null); setFailed(''); turn.current++; void look(); };
  const submit = async () => {
    if (door?.state !== 'open') return; if (!Object.keys(draft.data).length) return setFailed(t('Answer at least one question.')); setBusy(true); setFailed(''); const w = { id: draft.id, token, data: draft.data, seconds: Math.min(1e7, Math.round((Date.now() - draft.began) / 1000)) };
    try { setSent(await send(w)); sessionStorage.removeItem(typed); } catch (e) { if (!(e instanceof ApiError) || !e.offline) { setFailed(messageOf(e)); if (e instanceof ApiError && [401, 409].includes(e.status)) void look(); } else try { wait({ ...w, title: door.form.meta.title, at: new Date().toISOString() }); sessionStorage.removeItem(typed); setSent('waiting'); } catch { setFailed(t('There is no connection, and this device is full. Your answers are not sent. Leave this page open and try again.')); } } finally { setBusy(false); }
  };
  const picture = useCallback((hash: string) => `/api/answer/${token}/pictures/${hash}`, [token]);
  const under = useRef(0); useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (under.current) e.preventDefault(); }; addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f); }, []);
  const post = useMemo((): FilePost => ({ busy: () => under.current > 0, put: async (question, f) => { under.current++; try { return await api('PUT', `/answer/${token}/files/${uuid()}?${new URLSearchParams({ question, name: f.name })}`, f); } finally { under.current--; } }, drop: (id) => void api('DELETE', `/answer/${token}/files/${id}`).catch(() => { /* it goes by itself after a week */ }) }), [token]);
  const say = (icon: ReactNode, title: string, text: string, more?: ReactNode) => <main className="sorry">{icon}<h1>{title}</h1><p>{text}</p>{more}</main>;
  const refused = list.filter((w) => w.refused), others = list.length - refused.length;
  const strip = list.length > 0 && <div className="forms-waiting">{others > 0 && sent !== 'waiting' && <p className="notice"><CloudOff />{others === 1 ? t('1 answer waits on this device for a connection.') : t('{n} answers wait on this device for a connection.', { n: others })} <button type="button" className="link" onClick={() => void sendWaiting()}>{t('Try now')}</button></p>}{refused.map((w) => <p className="notice error" key={w.id}><span>{t('Answers of {date} were not taken: {why}', { date: new Date(w.at).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }), why: w.refused! })}</span><Button icon={<PenLine />} onClick={() => { drop(w.id); setSent(null); turn.current++; setDraft({ id: w.id, began: Date.now() - w.seconds * 1000, data: w.data }); }}>{t('Look again')}</Button><Button icon={<Trash2 />} onClick={() => drop(w.id)}>{t('Delete')}</Button></p>)}</div>;
  if (gone === 'gone') return say(<FileQuestion />, t('This form does not exist'), t('It was deleted, or its address was changed. Ask the person who sent it for the new one.'));
  if (gone === 'away') return say(<CloudOff />, t('There is no connection right now.'), t('This form has not been opened on this device before. Connect once to load it.'), <Button look="primary" onClick={() => void look()}>{t('Try again')}</Button>);
  if (!door) return <div className="splash" aria-busy="true"><img src="/icon.svg" alt={t('Opening')} width="72" /></div>;
  if (door.state === 'account' && inFrame) return say(<Lock />, door.title, t('Only people with a Baobab account can answer. This form has to be opened in a window of its own.'), <a className="button primary" href={`/r/${token}`} target="_blank" rel="noopener">{t('Open')}</a>);
  if (door.state === 'account') return <AuthScreen why={t('Sign in to answer “{title}”.', { title: door.title })} onUser={(u) => { localStorage.setItem('baobab-user', JSON.stringify(u)); void look(); }} />;
  return <div className={inFrame ? 'forms-page framed' : 'forms-page'} ref={page}><main>
    {strip}{old && !sent && <p className="notice"><CloudOff />{t('You are offline. You can answer; it is sent when you are online again.')}</p>}
    {sent === 'waiting' ? <div className="forms-sheet" data-color={door.state === 'open' ? door.form.color : door.color}><div className="forms-done"><Hourglass /><h1>{t('Your answers are kept on this device')}</h1><p>{list.length ? t('There is no connection. They are sent by themselves as soon as there is one and this page, or any page of Baobab, is open.') : t('They have been sent now.')}</p>{door.state === 'open' && !door.once && <Button look="primary" onClick={fresh}>{t('Answer again')}</Button>}</div></div>
      : sent && door.state === 'open' ? <Done form={door.form} data={draft.data} sent={sent}>{sent.again && <Button onClick={fresh}>{t('Answer again')}</Button>}</Done>
      : door.state !== 'open' ? <div className="forms-sheet" data-color={door.color}><div className="forms-done">{door.state === 'done' ? <CircleCheck /> : door.state === 'early' ? <Hourglass /> : <Lock />}<h1>{door.title}</h1><p>{{ closed: t('This form takes no more answers.'), full: t('This form has all the answers it can take.'), done: t('You have answered this form already. Thank you.'), members: t('Only people of the organisation it comes from can answer this form.'), early: door.opens ? t('This form opens on {date}.', { date: new Date(door.opens).toLocaleString(locale, { dateStyle: 'full', timeStyle: 'short' }) }) : '' }[door.state]}</p></div></div>
      : <Post.Provider value={post}><Fill key={turn.current} form={door.form} data={draft.data} set={write} picture={picture} onSend={() => void submit()} sending={busy} sendLabel={busy ? t('Sending…') : t('Send')} failed={failed} note={<p className="forms-who">{door.named ? t('You answer as {name}. Your name and email address are kept with your answers.', { name: door.name ?? '' }) : door.signed ? t('Only people with an account can answer. Your name is not kept with your answers.') : t('Your name is not asked for, unless a question does so.')}</p>} /></Post.Provider>}
    </main><footer className="forms-foot"><small>{t('Never write passwords in a form.')} {t('Made with Baobab Forms.')}</small>{!kept && door.state === 'open' && !sent && <Button look="quiet" icon={<LogIn />} onClick={() => void keepApp().then(() => { setKept(true); toast(t('This form now also opens without a connection.')); }, () => toast(t('This browser does not allow it.'), { error: true }))}>{t('Keep for use without a connection')}</Button>}</footer></div>;
}
