/** Baobab Teams: chats, teams and their channels. */
import './look.css';
import { ArrowLeft, AtSign, Ban, Bell, BellOff, ChevronDown, Ellipsis, Files as FilesIcon, Hash, Link, ListChecks, Lock, LogOut, MessageSquarePlus, NotebookPen, Pencil, Phone, Pin, PinOff, Plus, Search, Settings2, Trash2, UserPlus, Users, Video, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { api, messageOf, pathOf, type Kind, type User } from '../api.ts';
import { KindIcon } from '../Files.tsx';
import { locale, t, when } from '../i18n.ts';
import { go } from '../router.ts';
import { Button, Dialog, Field, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';
import { NoticeLine } from '../Notices.tsx';
import { useNotices } from '../notices.ts';
import { newsSeen } from './notify.ts';
import { Face, Offline, PickPeople } from './parts.tsx';
import { Pinned } from './Poll.tsx';
import { MyStatus, statusText } from './Status.tsx';
import { lastWords, teamStore, type Chat, type Message, type Someone, type Team, type TeamStore } from './store.ts';
import { Talk } from './Talk.tsx';
import { flat } from './words.ts';

const ChatTasks = lazy(() => import('./Tasks.tsx'));
type Ask = { is: 'chat' } | { is: 'team' } | { is: 'channel'; team: Team } | { is: 'people'; chat: Chat } | { is: 'rename'; chat: Chat } | { is: 'manage'; team: Team } | { is: 'sure'; title: string; text: string; yes: string; run: () => Promise<unknown> };
const oops = (e: unknown) => toast(messageOf(e), { error: true });
const linkTo = (path: string) => (e: React.MouseEvent) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go(path); } };

export default function Teams({ user, path }: { user: User; path: string }) {
  const store = teamStore(user), { state } = useNotices(), told = state === 'on' || state === 'open'; useSyncExternalStore(store.subscribe, store.snapshot);
  const at = path.replace(/^\/teams\/?/, ''), chat = store.chat(at), [ask, setAsk] = useState<Ask | null>(null), [panel, setPanel] = useState<'people' | 'files' | 'tasks' | null>(null), [q, setQ] = useState(''), [aim, setAim] = useState<string | null>(null), aimed = useCallback(() => setAim(null), []), titles = { people: t('People'), files: t('Files'), tasks: t('Tasks') };
  useEffect(() => { document.title = `${chat ? store.nameOf(chat) : t('Teams')} · Baobab Office`; }, [chat, store]);
  useEffect(() => { setPanel(null); newsSeen(); }, [at]);
  const jump = async (m: Message) => { setQ(''); go(`/teams/${m.chat}`); try { await store.reach(m.chat, m.replyTo && store.chat(m.chat)?.kind === 'channel' ? 0 : m.n); } catch (e) { oops(e); } setAim(m.id); };
  return (
    <div className="writer teams" data-open={!!at || undefined}>
      <header className="bar"><IconButton label={t('Home')} onClick={() => go('/')}><ArrowLeft /></IconButton><h1>{t('Teams')}</h1><span className="space" /><label className="bar-search"><Search /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search messages')} placeholder={t('Search messages')} /></label><Popover label={t('Notices')} align="right" button={told ? <Bell /> : <BellOff />}>{() => <NoticeLine />}</Popover><MyStatus store={store} /></header>
      <Offline store={store} />
      <div className="desk">
        <Lists store={store} at={at} onAsk={setAsk} />
        {q.trim().length > 1 ? <Found store={store} q={q} onOpen={(m) => void jump(m)} /> : at === 'activity' ? <Activity store={store} onOpen={(m) => void jump(m)} /> : chat ? <main className="talk" key={chat.id}><TalkBar store={store} chat={chat} panel={panel} onPanel={setPanel} onAsk={setAsk} /><Going store={store} chat={chat} /><Pinned store={store} chat={chat} onOpen={(m) => void jump(m)} /><Talk store={store} chat={chat} aim={aim} onAimed={aimed} /></main>
          : at && store.loaded && (store.online || store.chats.length) ? <main className="talk empty-talk"><Users /><h2>{t('This chat is not here')}</h2><p>{t('It was deleted, or you are no longer in it.')}</p></main> : <Welcome store={store} onAsk={setAsk} />}
        {panel && chat && <aside className="panel-side" aria-label={titles[panel]}><header><h2>{titles[panel]}</h2><IconButton label={t('Close')} onClick={() => setPanel(null)}><X /></IconButton></header>{panel === 'people' ? <People store={store} chat={chat} onAsk={setAsk} /> : panel === 'tasks' ? <Suspense fallback={<p className="hint">{t('Loading…')}</p>}><ChatTasks key={chat.id} store={store} chat={chat} /></Suspense> : <Sent store={store} chat={chat} />}</aside>}
      </div>
      {ask && <Asked store={store} ask={ask} onClose={() => setAsk(null)} />}
    </div>
  );
}

// ---- The list on the left ---------------------------------------------------------------------------------------------------

function Lists({ store, at, onAsk }: { store: TeamStore; at: string; onAsk: (a: Ask) => void }) {
  const newest = (a: Chat, b: Chat) => (b.last?.at ?? b.at).localeCompare(a.last?.at ?? a.at), pinned = store.chats.filter((c) => c.pinned).sort(newest), chats = store.chats.filter((c) => c.kind !== 'channel' && !c.pinned).sort(newest), called = store.chats.reduce((s, c) => s + (c.kind === 'channel' ? c.mentioned : 0), 0);
  const [shut, setShut] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('baobab-teams-shut') ?? '[]'); } catch { return []; } }), fold = (id: string) => { const next = shut.includes(id) ? shut.filter((x) => x !== id) : [...shut, id]; setShut(next); localStorage.setItem('baobab-teams-shut', JSON.stringify(next)); };
  return (
    <nav className="chat-lists" aria-label={t('Chats and teams')}>
      <div className="new"><Popover menu label={t('New')} className="wide-button" button={<><Plus /><span>{t('New')}</span><ChevronDown /></>}>{() => <><MenuItem icon={<MessageSquarePlus />} onClick={() => onAsk({ is: 'chat' })}>{t('Chat or group')}</MenuItem><MenuItem icon={<Users />} onClick={() => onAsk({ is: 'team' })}>{t('Team')}</MenuItem><MenuItem icon={<NotebookPen />} onClick={() => void store.make('direct', [store.me.id]).then((id) => go(`/teams/${id}`)).catch(oops)}>{t('Notes to myself')}</MenuItem></>}</Popover></div>
      <div className="lists">
        <a href="/teams/activity" className="chat-row" aria-current={at === 'activity' ? 'page' : undefined} onClick={linkTo('/teams/activity')}><span className="row-sign"><AtSign /></span><span className="row-text"><b>{t('Activity')}</b><small>{t('Where people speak to you')}</small></span>{called > 0 && <span className="news-count">{called}</span>}</a>
        {pinned.length > 0 && <section><h2>{t('Pinned')}</h2><ul>{pinned.map((c) => <Row key={c.id} c={c} store={store} at={at} wide />)}</ul></section>}
        <section><h2>{t('Chats')}</h2>{chats.length ? <ul>{chats.map((c) => <Row key={c.id} c={c} store={store} at={at} wide />)}</ul> : <p className="hint">{t('No chats yet.')}</p>}</section>
        <section><h2>{t('Your teams')}</h2>{!store.teams.length && <p className="hint">{t('A team has its own channels for its subjects.')}</p>}
          {store.teams.map((x) => { const all = store.chats.filter((c) => c.team === x.id).sort((a, b) => Number(b.main) - Number(a.main) || a.name.localeCompare(b.name)), closed = shut.includes(x.id), owner = x.people.some((p) => p.id === store.me.id && p.role === 'owner'); return (
            <div className="team" key={x.id}><div className="team-head"><button type="button" aria-expanded={!closed} onClick={() => fold(x.id)}><ChevronDown />{x.name}</button>
              <Popover menu align="right" label={t('Team {name}', { name: x.name })} button={<Ellipsis />}>{() => <><MenuItem icon={<Hash />} onClick={() => onAsk({ is: 'channel', team: x })}>{t('New channel')}</MenuItem><MenuItem icon={<Settings2 />} onClick={() => onAsk({ is: 'manage', team: x })}>{owner ? t('People and settings') : t('People')}</MenuItem><MenuItem icon={<LogOut />} onClick={() => onAsk({ is: 'sure', title: t('Leave {name}?', { name: x.name }), text: x.people.length === 1 ? t('You are the last person in this team. It is deleted with all its messages.') : t('You no longer see its channels, or files that were sent there. Someone in the team can add you again.'), yes: t('Leave'), run: () => store.run('DELETE', `/teams/${x.id}/people/${store.me.id}`) })}>{t('Leave the team')}</MenuItem></>}</Popover></div>
              <ul>{all.filter((c) => !closed || c.unread || c.id === at).map((c) => <Row key={c.id} c={c} store={store} at={at} />)}</ul></div>); })}</section>
      </div>
    </nav>
  );
}
function Row({ c, store, at, wide }: { c: Chat; store: TeamStore; at: string; wide?: boolean }) {
  const other = c.kind === 'direct' ? c.people?.find((p) => p.id !== store.me.id) ?? store.me : null, name = store.nameOf(c), n = c.kind === 'channel' || c.muted ? c.mentioned : c.unread, path = `/teams/${c.id}`;
  return <li><a href={path} className={wide ? 'chat-row' : 'chat-row small'} data-unread={(c.unread > 0 && !c.muted) || undefined} aria-current={at === c.id ? 'page' : undefined} onClick={linkTo(path)}>
    {c.kind === 'channel' ? <span className="row-sign">{c.closed ? <Lock /> : <Hash />}</span> : other ? <Face p={{ id: other.id, name }} here={!c.self && store.seen(other.id)} /> : <span className="row-sign group"><Users /></span>}
    <span className="row-text"><b>{name}</b>{wide && <small>{c.kind === 'channel' ? store.team(c.team)?.name : lastWords(c, store.me.id)}</small>}</span>
    {wide && c.last && c.kind !== 'channel' && <time dateTime={c.last.at}>{short(c.last.at)}</time>}{store.calls.has(c.id) && <Phone className="in-call" aria-label={t('A call is going on')} />}{c.muted && <BellOff className="muted" aria-label={t('Muted')} />}{n > 0 ? <span className="news-count" aria-label={t('{n} new', { n })}>{n > 99 ? '99+' : n}</span> : c.unread > 0 && !c.muted && <span className="news-count dot" role="img" aria-label={t('New messages')} />}</a></li>;
}
const short = (s: string) => { const d = new Date(s), now = new Date(); return d.toDateString() === now.toDateString() ? d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }) : +now - +d < 6 * 86_400_000 ? d.toLocaleDateString(locale, { weekday: 'short' }) : d.toLocaleDateString(locale, { day: 'numeric', month: 'short' }); };

const Welcome = ({ store, onAsk }: { store: TeamStore; onAsk: (a: Ask) => void }) => <main className="talk empty-talk"><Users /><h2>{store.chats.length ? t('Choose a chat') : t('Talk and work together')}</h2><p>{t('Write to one person, start a group, or make a team with channels for its subjects. Files you send open for the people of the chat.')}</p><div><Button look="primary" icon={<MessageSquarePlus />} onClick={() => onAsk({ is: 'chat' })}>{t('New chat')}</Button><Button icon={<Users />} onClick={() => onAsk({ is: 'team' })}>{t('New team')}</Button></div></main>;

// ---- Above a chat, and beside it -----------------------------------------------------------------------------------------------

const Guests = lazy(() => import('./Guests.tsx'));
function TalkBar({ store, chat: c, panel, onPanel, onAsk }: { store: TeamStore; chat: Chat; panel: string | null; onPanel: (p: 'people' | 'files' | 'tasks' | null) => void; onAsk: (a: Ask) => void }) {
  const people = store.peopleOf(c.id), other = c.kind === 'direct' && !c.self ? people.find((p) => p.id !== store.me.id) : undefined, here = people.filter((p) => p.id !== store.me.id && store.here.has(p.id)).length, team = store.team(c.team), owner = !!team?.people.some((p) => p.id === store.me.id && p.role === 'owner'), change = (part: Parameters<TeamStore['change']>[1]) => void store.change(c.id, part).catch(oops), name = store.nameOf(c), [guests, setGuests] = useState(false);
  return (
    <header className="talk-bar">{guests && <Suspense fallback={null}><Guests store={store} chat={c.id} onClose={() => setGuests(false)} /></Suspense>}<IconButton label={t('All chats')} className="only-small" onClick={() => go('/teams')}><ArrowLeft /></IconButton>
      <div><h2>{team ? <><span>{team.name}</span> {c.closed ? <Lock aria-label={t('Closed channel')} /> : <Hash aria-hidden="true" />}{name}</> : name}</h2><small>{c.about || (c.self ? t('Only you') : other ? statusText(store.statusOf(other.id), store.here.has(other.id), store.doing(other.id)) : c.kind === 'direct' ? '' : here ? t('{n} people, {m} online', { n: people.length, m: here }) : people.length === 1 ? t('1 person') : t('{n} people', { n: people.length }))}</small></div>
      {!c.self && !c.blocked && !store.calls.has(c.id) && <><IconButton label={t('Call')} onClick={() => void store.line.start(c.id, false)}><Phone /></IconButton><IconButton label={t('Call with camera')} onClick={() => void store.line.start(c.id, true)}><Video /></IconButton></>}
      {c.kind !== 'direct' && <IconButton label={t('People')} active={panel === 'people'} onClick={() => onPanel(panel === 'people' ? null : 'people')}><Users /></IconButton>}<IconButton label={t('Files')} active={panel === 'files'} onClick={() => onPanel(panel === 'files' ? null : 'files')}><FilesIcon /></IconButton><IconButton label={t('Tasks')} active={panel === 'tasks'} onClick={() => onPanel(panel === 'tasks' ? null : 'tasks')}><ListChecks /></IconButton>
      <Popover menu align="right" label={t('More')} button={<Ellipsis />}>{() => <>
        <MenuItem icon={c.pinned ? <PinOff /> : <Pin />} onClick={() => change({ pinned: !c.pinned })}>{c.pinned ? t('Take off the top') : t('Keep at the top')}</MenuItem>
        {!c.self && <MenuItem icon={c.muted ? <Bell /> : <BellOff />} onClick={() => change({ muted: !c.muted })}>{c.muted ? t('Tell me about new messages') : t('Mute')}</MenuItem>}
        {(c.kind === 'group' || (c.kind === 'channel' && !c.main && (owner || c.createdBy === store.me.id))) && <MenuItem icon={<Pencil />} onClick={() => onAsk({ is: 'rename', chat: c })}>{t('Name and subject')}</MenuItem>}
        {(c.kind === 'group' || c.closed) && <MenuItem icon={<UserPlus />} onClick={() => onAsk({ is: 'people', chat: c })}>{t('Add people')}</MenuItem>}
        {!c.self && !c.blocked && <MenuItem icon={<Link />} onClick={() => setGuests(true)}>{t('Guests in calls…')}</MenuItem>}
        {(c.kind === 'group' || c.closed) && <MenuItem icon={<LogOut />} onClick={() => onAsk({ is: 'sure', title: t('Leave {name}?', { name }), text: people.length === 1 ? t('You are the last person here. The messages are deleted.') : t('You no longer see its messages, or files that were sent here.'), yes: t('Leave'), run: () => store.run('DELETE', `/chats/${c.id}/people/${store.me.id}`).then(() => go('/teams')) })}>{t('Leave')}</MenuItem>}
        {other && <MenuItem icon={<Ban />} onClick={() => (c.blocked ? change({ blocked: false }) : onAsk({ is: 'sure', title: t('Block {name}?', { name }), text: t('They can no longer write to you or add you to groups. They are not told.'), yes: t('Block'), run: () => store.change(c.id, { blocked: true }) }))}>{c.blocked ? t('Unblock') : t('Block')}</MenuItem>}
        {c.kind === 'channel' && !c.main && owner && <MenuItem icon={<Trash2 />} onClick={() => onAsk({ is: 'sure', title: t('Delete the channel {name}?', { name }), text: t('All its messages are deleted for everyone. The files themselves stay with their owners.'), yes: t('Delete'), run: () => store.run('DELETE', `/chats/${c.id}`).then(() => go('/teams')) })}>{t('Delete the channel')}</MenuItem>}</>}</Popover>
    </header>
  );
}
/** A call in this chat that one can join. */
function Going({ store, chat }: { store: TeamStore; chat: Chat }) {
  const call = store.calls.get(chat.id), waiting = store.waiting.get(chat.id); if (store.line.chat === chat.id) return null;
  if (!call) return waiting ? <p className="notice call-going" role="status"><UserPlus /><span><b>{t('{name} asks to come in.', { name: waiting.map((g) => t('{name} (guest)', { name: g.name })).join(', ') })}</b> {t('Begin the call to let them in.')}</span><Button look="primary" onClick={() => void store.line.start(chat.id, false)}>{t('Call')}</Button><Button icon={<Video />} onClick={() => void store.line.start(chat.id, true)}>{t('With camera')}</Button></p> : null; const names = call.people.map((p) => p.name.split(' ')[0]).join(', ');
  return <p className="notice call-going"><Phone /><span><b>{t('A call is going on')}</b> {names}{call.people.some((p) => p.rec) && <> · {t('This call is recorded')}</>}</span><Button look="primary" onClick={() => void store.line.start(chat.id, false)}>{t('Join')}</Button><Button icon={<Video />} onClick={() => void store.line.start(chat.id, true)}>{t('With camera')}</Button></p>;
}
function People({ store, chat: c, onAsk }: { store: TeamStore; chat: Chat; onAsk: (a: Ask) => void }) {
  const team = store.team(c.team), own = c.createdBy === store.me.id || !!team?.people.some((p) => p.id === store.me.id && p.role === 'owner'), all = store.peopleOf(c.id).toSorted((a, b) => Number(store.here.has(b.id)) - Number(store.here.has(a.id)) || a.name.localeCompare(b.name)), choose = c.kind === 'group' || c.closed;
  const write = (p: Someone) => void store.make('direct', [p.id]).then((id) => go(`/teams/${id}`)).catch(oops);
  return <>{choose ? <Button icon={<UserPlus />} onClick={() => onAsk({ is: 'people', chat: c })}>{t('Add people')}</Button> : team && <p className="hint">{t('Everyone in {name} is in this channel.', { name: team.name })}</p>}
    <ul className="people-rows">{all.map((p) => { const me = p.id === store.me.id; return <li key={p.id}><Face p={p} here={me || store.seen(p.id)} /><span><b>{p.name}{me && ` (${t('you')})`}</b>{team?.people.find((x) => x.id === p.id)?.role === 'owner' && <small>{t('Owner of the team')}</small>}{(store.statusOf(p.id) || store.doing(p.id)) && <small>{statusText(store.statusOf(p.id), me || store.here.has(p.id), store.doing(p.id))}</small>}</span>{!me && <IconButton label={t('Write to {name}', { name: p.name })} onClick={() => write(p)}><MessageSquarePlus /></IconButton>}{!me && own && choose && <IconButton label={t('Remove {name}', { name: p.name })} onClick={() => onAsk({ is: 'sure', title: t('Remove {name}?', { name: p.name }), text: t('They no longer see the messages here, or files that were sent here.'), yes: t('Remove'), run: () => store.run('DELETE', `/chats/${c.id}/people/${p.id}`) })}><X /></IconButton>}</li>; })}</ul></>;
}
interface SentRow { id: string; kind: Kind; name: string; by: string | null; at: string }
function Sent({ store, chat }: { store: TeamStore; chat: Chat }) {
  const [list, setList] = useState<SentRow[] | null>(null), [error, setError] = useState(''), last = chat.last?.n; useEffect(() => { api<SentRow[]>('GET', `/chats/${chat.id}/files`).then((r) => { setList(r); setError(''); }).catch((e) => setError(messageOf(e))); }, [chat.id, last, store.online]);
  if (!list) return <p className="hint">{error || t('Loading…')}</p>; if (!list.length) return <p className="hint">{t('No files have been sent here yet.')}</p>;
  return <ul className="pick-files">{list.map((f) => <li key={f.id}><a href={pathOf(f)} onClick={linkTo(pathOf(f))}><KindIcon file={{ kind: f.kind, title: f.name }} /><span><b>{f.name}</b><small>{[f.by, when(f.at)].filter(Boolean).join(' · ')}</small></span></a></li>)}</ul>;
}

// ---- Messages from everywhere ------------------------------------------------------------------------------------------------------

function MessageList({ store, list, onOpen, empty }: { store: TeamStore; list: Message[] | null; onOpen: (m: Message) => void; empty: string }) {
  if (!list) return <p className="hint middle">{t('Loading…')}</p>; if (!list.length) return <p className="hint middle">{empty}</p>;
  return <ul className="from-everywhere">{list.map((m) => { const c = store.chat(m.chat), mine = m.by === store.me.id; return <li key={m.id}><button type="button" onClick={() => onOpen(m)}><Face p={{ id: m.by ?? '', name: m.name ?? t('Deleted account') }} /><span><b>{mine ? t('You') : m.name ?? t('Deleted account')}</b> <small>{c && (c.team ? `${store.team(c.team)?.name} › ${c.name}` : store.nameOf(c))} · {when(m.at)}</small><span className="snippet">{flat(m.body) || m.files.map((f) => f.name).join(', ')}</span>{mine && m.reactions.length > 0 && <span>{m.reactions.map((r) => `${r.emoji} ${r.by.length}`).join('  ')}</span>}</span></button></li>; })}</ul>;
}
function Activity({ store, onOpen }: { store: TeamStore; onOpen: (m: Message) => void }) {
  const [list, setList] = useState<Message[] | null>(null), [error, setError] = useState(''), news = store.chats.reduce((s, c) => s + c.mentioned, 0); useEffect(() => { api<Message[]>('GET', '/chats/activity').then((r) => { setList(r); setError(''); }).catch((e) => setError(messageOf(e))); }, [store.online, news]);
  return <main className="talk"><header className="talk-bar"><IconButton label={t('All chats')} className="only-small" onClick={() => go('/teams')}><ArrowLeft /></IconButton><div><h2>{t('Activity')}</h2><small>{t('Mentions, answers and reactions')}</small></div></header>{error && !list ? <p className="hint middle">{error}</p> : <MessageList store={store} list={list} onOpen={onOpen} empty={t('When someone mentions you, answers you or reacts to you, it appears here.')} />}</main>;
}
function Found({ store, q, onOpen }: { store: TeamStore; q: string; onOpen: (m: Message) => void }) {
  const [list, setList] = useState<Message[] | null>(null), [error, setError] = useState(''); useEffect(() => { let on = true; const timer = setTimeout(() => { api<Message[]>('GET', `/chats/search?q=${encodeURIComponent(q)}`).then((r) => { if (on) { setList(r); setError(''); } }).catch((e) => { if (on) setError(messageOf(e)); }); }, 200); return () => { on = false; clearTimeout(timer); }; }, [q]);
  return <main className="talk"><header className="talk-bar"><div><h2>{t('Messages with “{q}”', { q: q.trim() })}</h2></div></header>{error ? <p className="hint middle">{error}</p> : <MessageList store={store} list={list} onOpen={onOpen} empty={t('Nothing found.')} />}</main>;
}

// ---- Questions ---------------------------------------------------------------------------------------------------------------------

function Asked({ store, ask, onClose }: { store: TeamStore; ask: Ask; onClose: () => void }) {
  const [people, setPeople] = useState<(Someone & { email?: string })[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false), [closed, setClosed] = useState(false);
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { await work(); onClose(); } catch (e) { setError(messageOf(e)); setBusy(false); } }, ids = people.map((p) => p.email ?? p.id), form = (go: (f: FormData) => Promise<unknown>) => (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(() => go(f)); }, say = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
  const end = (yes: ReactNode, ok = true) => <>{error && <p className="error" role="alert">{t(error)}</p>}<footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary" disabled={busy || !ok}>{yes}</Button></footer></>;
  const inTeam = useMemo(() => (ask.is === 'channel' ? ask.team.people : ask.is === 'people' && ask.chat.closed ? store.team(ask.chat.team)?.people : undefined)?.filter((p) => p.id !== store.me.id), [ask, store]);
  if (ask.is === 'sure') return <Dialog title={ask.title} onClose={onClose}><p>{ask.text}</p>{error && <p className="error" role="alert">{t(error)}</p>}<footer><Button onClick={onClose}>{t('Cancel')}</Button><Button look="danger" disabled={busy} onClick={() => void run(ask.run)}>{ask.yes}</Button></footer></Dialog>;
  if (ask.is === 'chat') return <Dialog title={t('New chat')} onClose={onClose}><form onSubmit={form(async (f) => { const id = await store.make(people.length === 1 && !say(f, 'name') ? 'direct' : 'group', ids, { name: say(f, 'name') }); go(`/teams/${id}`); })}><PickPeople groups chosen={people} onChange={setPeople} label={t('Who do you want to talk with?')} />{people.length > 1 && <Field label={t('Name of the group')} name="name" maxLength={80} hint={t('You can leave this empty.')} />}{end(people.length > 1 ? t('Start the group') : t('Start the chat'), people.length > 0)}</form></Dialog>;
  if (ask.is === 'team') return <Dialog title={t('New team')} onClose={onClose}><form onSubmit={form(async (f) => { const id = crypto.randomUUID(); await store.run('PUT', `/teams/${id}`, { name: say(f, 'name'), about: say(f, 'about'), people: ids, first: t('General') }); const first = store.chats.find((c) => c.team === id); if (first) go(`/teams/${first.id}`); })}><Field label={t('Name of the team')} name="name" required maxLength={80} autoFocus /><Field label={t('What it is for')} name="about" maxLength={500} /><PickPeople groups chosen={people} onChange={setPeople} label={t('People')} />{end(t('Make the team'))}</form></Dialog>;
  if (ask.is === 'channel') return <Dialog title={t('New channel in {name}', { name: ask.team.name })} onClose={onClose}><form onSubmit={form(async (f) => { const id = await store.make('channel', closed ? ids : [], { team: ask.team.id, name: say(f, 'name'), closed }); go(`/teams/${id}`); })}><Field label={t('Name of the channel')} name="name" required maxLength={80} autoFocus hint={t('For example: Prices, Transport or Exam week')} />
    <label className="check"><input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />{t('Only for chosen people')}</label>{closed ? <PickPeople chosen={people} onChange={setPeople} from={inTeam} label={t('Who may see it?')} /> : <p className="hint">{t('Everyone in the team sees it, also people who join later.')}</p>}{end(t('Make the channel'))}</form></Dialog>;
  if (ask.is === 'people') return <Dialog title={t('Add people')} onClose={onClose}><form onSubmit={form(() => store.run('POST', `/chats/${ask.chat.id}/people`, { people: ids }))}><PickPeople chosen={people} onChange={setPeople} not={ask.chat.people?.map((p) => p.id)} from={inTeam} label={t('Who should be added?')} /><p className="hint">{t('They can read everything that was written here before.')}</p>{end(t('Add'), people.length > 0)}</form></Dialog>;
  if (ask.is === 'rename') return <Dialog title={t('Name and subject')} onClose={onClose}><form onSubmit={form((f) => store.change(ask.chat.id, { name: say(f, 'name'), about: say(f, 'about') }))}><Field label={t('Name')} name="name" defaultValue={ask.chat.name} maxLength={80} required={ask.chat.kind === 'channel'} autoFocus /><Field label={t('What it is about')} name="about" defaultValue={ask.chat.about} maxLength={500} />{end(t('Save'))}</form></Dialog>;
  return <Manage store={store} id={ask.team.id} onClose={onClose} />;
}
function Manage({ store, id, onClose }: { store: TeamStore; id: string; onClose: () => void }) {
  const team = store.team(id), [people, setPeople] = useState<(Someone & { email?: string })[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false), [sure, setSure] = useState(false), owner = !!team?.people.some((p) => p.id === store.me.id && p.role === 'owner'), base = `/teams/${id}`;
  const run = async (work: () => Promise<unknown>) => { setBusy(true); setError(''); try { await work(); return true; } catch (e) { setError(messageOf(e)); return false; } finally { setBusy(false); } }; if (!team) return null;
  return <Dialog title={team.name} onClose={onClose}>
    {owner ? <form className="team-form" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void run(() => store.run('PATCH', base, { name: String(f.get('name')).trim(), about: String(f.get('about')).trim() })).then((ok) => { if (ok) toast(t('Saved.')); }); }}><Field label={t('Name of the team')} name="name" defaultValue={team.name} required maxLength={80} /><Field label={t('What it is for')} name="about" defaultValue={team.about} maxLength={500} /><Button type="submit" disabled={busy}>{t('Save')}</Button></form> : team.about && <p>{team.about}</p>}
    {owner && <form className="team-form" onSubmit={(e) => { e.preventDefault(); void run(() => store.run('POST', `${base}/people`, { people: people.map((p) => p.email ?? p.id) })).then((ok) => { if (ok) setPeople([]); }); }}><PickPeople groups chosen={people} onChange={setPeople} not={team.people.map((p) => p.id)} label={t('Add people')} />{people.length > 0 && <Button type="submit" look="primary" disabled={busy}>{t('Add')}</Button>}</form>}
    {error && <p className="error" role="alert">{t(error)}</p>}
    <ul className="people-rows" aria-label={t('People')}>{team.people.map((p) => { const me = p.id === store.me.id; return <li key={p.id}><Face p={p} here={me || store.seen(p.id)} /><span><b>{p.name}{me && ` (${t('you')})`}</b></span>{owner ? <select aria-label={t('What {name} is in the team', { name: p.name })} value={p.role} disabled={busy} onChange={(e) => void run(() => store.run('PATCH', `${base}/people/${p.id}`, { role: e.target.value }))}><option value="owner">{t('Owner')}</option><option value="member">{t('Member')}</option></select> : p.role === 'owner' && <small>{t('Owner')}</small>}{owner && !me && <IconButton label={t('Remove {name}', { name: p.name })} disabled={busy} onClick={() => void run(() => store.run('DELETE', `${base}/people/${p.id}`))}><X /></IconButton>}</li>; })}</ul>
    <footer>{owner && (sure ? <Button look="danger" disabled={busy} onClick={() => void run(() => store.run('DELETE', base)).then((ok) => { if (ok) { onClose(); go('/teams'); } })}>{t('Yes, delete all its messages')}</Button> : <Button look="quiet" icon={<Trash2 />} onClick={() => setSure(true)}>{t('Delete the team')}</Button>)}<span className="space" /><Button look="primary" onClick={onClose}>{t('Done')}</Button></footer>
  </Dialog>;
}
