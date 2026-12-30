/** Small parts of Teams: the words of a message, picture signs, people, files. */
import './look.css';
import { Check, CloudOff, Search, Users, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, pathOf, type FileInfo } from '../api.ts';
import { hereOf, lookOf } from '../drive.ts';
import { KindIcon } from '../Files.tsx';
import { t } from '../i18n.ts';
import { local } from '../local.ts';
import { go } from '../router.ts';
import { Avatar, Button, Dialog, IconButton } from '../ui/kit.tsx';
import { EMOJI } from './emoji.ts';
import type { SentFile, Someone, TeamStore } from './store.ts';
import { blocks, onlyPictures, type Bit } from './words.ts';

const draw = (all: Bit[], me: string): ReactNode[] => all.map((b, i) => (b.is === 'text' ? b.text : b.is === 'code' ? <code key={i}>{b.text}</code> : b.is === 'link' ? <a key={i} href={b.url} target="_blank" rel="noopener noreferrer nofollow">{b.text}</a> : b.is === 'name' ? <b key={i} className={b.text === `@${me}` || b.text === '@everyone' ? 'at me' : 'at'}>{b.text}</b> : b.is === 'b' ? <strong key={i}>{draw(b.in, me)}</strong> : b.is === 'i' ? <em key={i}>{draw(b.in, me)}</em> : <s key={i}>{draw(b.in, me)}</s>));
export function Words({ body, names, me }: { body: string; names: string[]; me: string }) {
  const all = useMemo(() => blocks(body, names), [body, names]); if (onlyPictures(body)) return <p className="big-signs">{body.trim()}</p>;
  return <>{all.map((b, i) => (b.is === 'line' ? <p key={i}>{b.in.length ? draw(b.in, me) : <br />}</p> : b.is === 'code' ? <pre key={i} tabIndex={0}><code>{b.text}</code></pre> : b.is === 'quote' ? <blockquote key={i}>{b.in.map((x, n) => <p key={n}>{draw(x, me)}</p>)}</blockquote> : b.numbered ? <ol key={i} start={b.from}>{b.in.map((x, n) => <li key={n}>{draw(x, me)}</li>)}</ol> : <ul key={i} className="dots">{b.in.map((x, n) => <li key={n}>{draw(x, me)}</li>)}</ul>))}</>;
}
/** A person, with a green dot while they are here. */
export const Face = ({ p, here }: { p: Someone; here?: boolean | 'busy' | 'quiet' | 'away' | 'call' | 'event' }) => { const said = here === 'call' ? t('In a call') : here === 'event' ? t('In an event') : here === 'busy' ? t('Busy') : here === 'quiet' ? t('Do not disturb') : here === 'away' ? t('Be right back') : t('Online'); return <span className="face" data-here={!!here}><Avatar name={p.name} decorative />{here && <span className="dot" data-state={here === true ? 'free' : here} role="img" aria-label={said} title={said} />}</span>; };

export function Signs({ onPick }: { onPick: (sign: string) => void }) {
  const [q, setQ] = useState(''), find = q.trim().toLowerCase(), found = EMOJI.map((g) => ({ ...g, all: g.all.filter((x) => !find || x.words.includes(find)) })).filter((g) => g.all.length);
  return <div className="signs"><input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Find a picture sign')} placeholder={t('Find: happy, rice, Ghana…')} /><div className="signs-list" tabIndex={0} role="group" aria-label={t('Picture signs')}>{found.map((g) => <section key={g.name}><h3>{t(g.name)}</h3><div>{g.all.map((x) => <button type="button" key={x.sign} aria-label={t(x.words)} title={t(x.words)} onClick={() => onPick(x.sign)}>{x.sign}</button>)}</div></section>)}{!found.length && <p className="hint">{t('Nothing found.')}</p>}</div></div>;
}

/** A file that was sent. Pictures show themselves. */
export function FileCard({ f }: { f: SentFile }) {
  const picture = f.kind === 'file' && lookOf(f.name) === 'picture', [src, setSrc] = useState<string | null>(null), [bad, setBad] = useState(false), [tries, setTries] = useState(0);
  // What was sent from this device is shown before it has been uploaded.
  useEffect(() => { if (!picture || !f.id) return; let url = '', on = true; setBad(false); void hereOf({ id: f.id, content: null }).catch(() => null).then((b) => { if (!on) return; if (b) url = URL.createObjectURL(b); setSrc(url || `/api/files/${f.id}/content?show`); }); return () => { on = false; if (url) URL.revokeObjectURL(url); }; }, [picture, f.id]);
  // A message can arrive before its picture has been uploaded completely.
  useEffect(() => { if (!bad || !picture || tries >= 6) return; const timer = setTimeout(() => { setTries(tries + 1); setSrc((s) => s && `${s.split('&')[0]}${s.startsWith('/') ? `&${tries + 1}` : ''}`); setBad(false); }, 1500 * 2 ** tries); return () => clearTimeout(timer); }, [bad, picture, tries]);
  if (!f.id) return <span className="file-card gone"><X /><span><b>{f.name}</b><small>{t('This file was deleted')}</small></span></span>;
  const path = pathOf({ id: f.id, kind: f.kind }), open = (e: React.MouseEvent) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go(path); } };
  return picture && !bad ? <a className="sent-picture" href={path} onClick={open} aria-label={t('Picture: {name}', { name: f.name })}>{src && <img src={src} alt={f.name} loading="lazy" onError={() => setBad(true)} />}</a>
    : <a className="file-card" href={path} onClick={open}><KindIcon file={{ kind: f.kind, title: f.name }} /><span><b>{f.name}</b><small>{f.role === 'editor' ? t('Everyone here can change it') : f.role === 'viewer' ? t('Everyone here can read it') : t('Opens for people who may see it')}</small></span></a>;
}

/** Choosing people: those who are known by name, and anyone by their email address. */
export function PickPeople({ chosen, onChange, not = [], from, label, groups: whole = false }: { chosen: (Someone & { email?: string })[]; onChange: (p: (Someone & { email?: string })[]) => void; not?: string[]; /** Only these people can be chosen. */ from?: Someone[]; label: string; /** Whether the groups of the organisation are offered, to choose all their people at once. */ groups?: boolean }) {
  const [q, setQ] = useState(''), [found, setFound] = useState<(Someone & { email?: string })[]>([]), [error, setError] = useState(false), [answered, setAnswered] = useState<string | null>(null), w = q.trim().toLowerCase();
  useEffect(() => { if (from) { setAnswered(q); setFound(from.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()))); return; } let on = true; const timer = setTimeout(() => { api<(Someone & { email: string })[]>('GET', `/people?q=${encodeURIComponent(q)}`).then((r) => { if (on) { setFound(r); setError(false); setAnswered(q); } }).catch(() => { if (on) setError(true); }); }, q ? 200 : 0); return () => { on = false; clearTimeout(timer); }; }, [q, from]);
  const [groups, setGroups] = useState<{ id: string; name: string; people: Someone[] }[]>([]); useEffect(() => { if (whole) api<{ groups: typeof groups }>('GET', '/org/groups?names').then((r) => setGroups(r.groups)).catch(() => { /* people can still be chosen one by one */ }); }, [whole]);
  const rest = (g: { people: Someone[] }) => g.people.filter((p) => !not.includes(p.id) && !chosen.some((c) => c.id === p.id)), sets = groups.filter((g) => g.name.toLowerCase().includes(w) && rest(g).length);
  // While the answer to a new question is on its way, the old one must not offer the wrong person.
  const list = found.filter((p) => (p.name.toLowerCase().includes(w) || p.email?.toLowerCase() === w) && !not.includes(p.id) && !chosen.some((c) => c.id === p.id)), add = (p: Someone & { email?: string }) => { onChange([...chosen, p]); setQ(''); };
  return <div className="pick-people"><div className="field"><label htmlFor="pick-people">{label}</label><input id="pick-people" type="text" autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} placeholder={from ? t('A name') : t('A name, or a complete email address')} onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) { e.preventDefault(); add(list[0]); } else if (e.key === 'Backspace' && !q && chosen.length) onChange(chosen.slice(0, -1)); }} /></div>
    {chosen.length > 0 && <ul className="chips" aria-label={t('Chosen')}>{chosen.map((p) => <li key={p.id}><Avatar name={p.name} decorative /><span>{p.name}</span><IconButton label={t('Take {name} out', { name: p.name })} onClick={() => onChange(chosen.filter((c) => c.id !== p.id))}><X /></IconButton></li>)}</ul>}
    <ul className="found-list" aria-label={t('People')}>{sets.slice(0, 8).map((g) => <li key={g.id}><button type="button" onClick={() => { onChange([...chosen, ...rest(g)]); setQ(''); }}><span className="pick-group"><Users aria-hidden="true" /></span><span><b>{g.name}</b><small>{rest(g).length === 1 ? t('Group: 1 person') : t('Group: {n} people', { n: rest(g).length })}</small></span></button></li>)}{list.slice(0, 8).map((p) => <li key={p.id}><button type="button" onClick={() => add(p)}><Avatar name={p.name} decorative /><span><b>{p.name}</b>{p.email && <small>{p.email}</small>}</span></button></li>)}</ul>
    {error ? <p className="hint">{t('People can be found when you are online.')}</p> : !list.length && !sets.length && answered === q && w.length > 1 && <p className="hint">{from ? t('Nobody with this name is in the team.') : t('Nobody found. People you do not work with yet are found by their complete email address.')}</p>}</div>;
}

/** Choosing files of this person that are already in Baobab. */
export function PickFiles({ onPick, onClose }: { onPick: (f: FileInfo[]) => void; onClose: () => void }) {
  const [q, setQ] = useState(''), [files, setFiles] = useState<FileInfo[]>([]), [chosen, setChosen] = useState<FileInfo[]>([]);
  useEffect(() => { let on = true; const timer = setTimeout(async () => { const s = q.trim().toLowerCase(), here = (await (await local()).getAll('files')).filter((f) => !f.trashedAt && f.title.toLowerCase().includes(s)).sort((a, b) => (b.openedAt ?? b.updatedAt).localeCompare(a.openedAt ?? a.updatedAt)); if (on) setFiles(here.slice(0, 50)); const more = await api<{ files: FileInfo[] }>('GET', `/files?view=recent&q=${encodeURIComponent(q)}`).catch(() => null); if (on && more) setFiles([...more.files, ...here.filter((h) => !more.files.some((f) => f.id === h.id))].slice(0, 50)); }, q ? 180 : 0); return () => { on = false; clearTimeout(timer); }; }, [q]);
  const is = (f: FileInfo) => chosen.some((c) => c.id === f.id);
  return <Dialog title={t('Send files from Baobab')} onClose={onClose}><label className="find-field"><Search /><input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Find a file')} placeholder={t('Find a file')} /></label>
    <ul className="pick-files">{files.map((f) => <li key={f.id}><label><input type="checkbox" checked={is(f)} onChange={() => setChosen(is(f) ? chosen.filter((c) => c.id !== f.id) : [...chosen, f])} /><KindIcon file={f} /><span>{f.title}</span></label></li>)}{!files.length && <li className="hint">{t('No files found.')}</li>}</ul>
    <footer><Button onClick={onClose}>{t('Cancel')}</Button><Button look="primary" icon={<Check />} disabled={!chosen.length} onClick={() => onPick(chosen.slice(0, 20))}>{t('Add')}</Button></footer></Dialog>;
}
export const Offline = ({ store }: { store: TeamStore }) => (store.online ? null : <p className="notice reading"><CloudOff />{t('You are offline. You can read what is here and write: messages are sent when the connection is back.')}</p>);
