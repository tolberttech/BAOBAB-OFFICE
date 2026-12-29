/** The messages of one chat. */
import './look.css';
import { ArrowDown, Check, Clock, Copy, CornerUpLeft, Ellipsis, Forward, Pencil, Pin, PinOff, SmilePlus, Trash2, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { messageOf } from '../api.ts';
import { locale, t } from '../i18n.ts';
import { Button, Dialog, IconButton, MenuItem, Popover, toast } from '../ui/kit.tsx';
import { Composer } from './Composer.tsx';
import { QUICK } from './emoji.ts';
import { PollCard } from './Poll.tsx';
import { Face, FileCard, Signs, Words } from './parts.tsx';
import { eventText, type Chat, type Message, type TeamStore } from './store.ts';
import { flat } from './words.ts';

const time = (s: string) => new Date(s).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }), dayOf = (s: string) => new Date(s).toDateString();
const dayName = (s: string) => { const d = new Date(s), now = new Date(), y = new Date(now); y.setDate(y.getDate() - 1); return d.toDateString() === now.toDateString() ? t('Today') : d.toDateString() === y.toDateString() ? t('Yesterday') : d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }); };

export function Talk({ store, chat, aim, onAimed }: { store: TeamStore; chat: Chat; /** A message to go to. */ aim: string | null; onAimed: () => void }) {
  const list = store.messages(chat.id), [error, setError] = useState(''), [answer, setAnswer] = useState<Message | null>(null), [loading, setLoading] = useState(false), [lit, setLit] = useState<string | null>(null), [low, setLow] = useState(true), scroll = useRef<HTMLDivElement>(null), stick = useRef(true), held = useRef<number | null>(null), posts = chat.kind === 'channel';
  // Where the new messages began when this chat was opened. The line stays there while the person reads.
  const [newFrom] = useState(() => (chat.unread ? chat.readTo : null));
  useEffect(() => { void store.show(chat.id).catch((e) => setError(messageOf(e))); return () => store.hide(chat.id); }, [store, chat.id]);
  useEffect(() => { if (store.online) setError(''); }, [store.online]);
  const bottom = () => { const s = scroll.current; if (s) s.scrollTop = s.scrollHeight; };
  useLayoutEffect(() => { const s = scroll.current; if (!s) return; if (held.current !== null) { s.scrollTop = s.scrollHeight - held.current; held.current = null; } else if (stick.current) bottom(); }, [list?.length, list?.at(-1)?.id]);
  // Pictures and long words change the height after the messages are drawn.
  useEffect(() => { const s = scroll.current, inner = s?.firstElementChild; if (!s || !inner) return; const o = new ResizeObserver(() => { if (stick.current) bottom(); }); o.observe(inner); o.observe(s); return () => o.disconnect(); }, []);
  const earlier = async () => { if (loading || !chat.from) return; setLoading(true); const s = scroll.current!; held.current = s.scrollHeight - s.scrollTop; try { await store.earlier(chat.id); } catch (e) { held.current = null; if (store.online) toast(messageOf(e), { error: true }); } finally { setLoading(false); } };
  const jump = useCallback((id: string) => { const e = document.getElementById(`m-${id}`); if (!e) return false; stick.current = false; e.scrollIntoView({ block: 'center' }); setLit(id); setTimeout(() => setLit(null), 2200); return true; }, []);
  useEffect(() => { if (aim && list && chat.from !== undefined && jump(aim)) onAimed(); }, [aim, list, chat.from, jump, onAimed]);
  const byId = useMemo(() => new Map(list?.map((m) => [m.id, m])), [list]);
  const names = useMemo(() => [...store.peopleOf(chat.id).map((p) => p.name), 'everyone'], [store, chat.id, chat.people, store.teams]);
  const top = useMemo(() => (posts ? list?.filter((m) => !m.replyTo || !byId.has(m.replyTo)) : list) ?? [], [list, posts, byId]);
  const under = useMemo(() => { const all = new Map<string, Message[]>(); if (posts) for (const m of list ?? []) if (m.replyTo && byId.has(m.replyTo)) all.set(m.replyTo, [...all.get(m.replyTo) ?? [], m]); return all; }, [list, posts, byId]);
  const key = (e: KeyboardEvent<HTMLElement>) => { const now = (e.target as HTMLElement).closest<HTMLElement>('.message'); if (e.target !== now || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; const all = [...scroll.current!.querySelectorAll<HTMLElement>('.message')], to = all[all.indexOf(now) + (e.key === 'ArrowDown' ? 1 : -1)]; if (to) { e.preventDefault(); to.focus(); to.scrollIntoView({ block: 'nearest' }); } };
  const writing = store.writing(chat.id), out: ReactNode[] = []; let day = '', line = false, before: Message | null = null; const lastId = list?.at(-1)?.id;
  for (const m of top) {
    if (dayOf(m.at) !== day) { day = dayOf(m.at); before = null; out.push(<li key={`d${m.id}`} className="day"><span>{dayName(m.at)}</span></li>); }
    if (!line && newFrom !== null && m.n > newFrom && m.by !== store.me.id && !m.event) { line = true; before = null; out.push(<li key="new" className="day new"><span>{t('New')}</span></li>); }
    if (m.event) { before = null; out.push(<li key={m.id} className="event" id={`m-${m.id}`}>{eventText(m.event, m.by === store.me.id ? t('You') : m.name ?? t('Deleted account'))} <time dateTime={m.at}>{time(m.at)}</time></li>); continue; }
    const joined = !posts && before?.by === m.by && !m.replyTo && +new Date(m.at) - +new Date(before!.at) < 5 * 60_000;
    const item = (x: Message, j: boolean) => <Item key={x.id} m={x} store={store} chat={chat} names={names} joined={j} lit={lit === x.id} last={x.id === lastId} quoted={!posts && x.replyTo ? byId.get(x.replyTo) ?? null : undefined} onQuote={jump} onAnswer={() => setAnswer(posts && x.replyTo ? byId.get(x.replyTo) ?? x : x)} />;
    out.push(posts ? <li key={m.id} className="post"><ol>{item(m, false)}</ol><Answers all={under.get(m.id) ?? []} draw={(x) => item(x, false)} newFrom={newFrom} aim={aim ?? lit} />{answer?.id === m.id ? <Composer key={m.id} store={store} chat={chat.id} answer={m} label={t('Write an answer')} onDone={() => setAnswer(null)} /> : !m.waiting && <Button look="quiet" className="answer" icon={<CornerUpLeft />} onClick={() => setAnswer(m)}>{t('Answer')}</Button>}</li> : item(m, joined)); before = m;
  }
  const seen = lastSeen(store, chat, list ?? []);
  return (
    <div className="talk-body">
      <div className="messages" ref={scroll} onKeyDown={key} onScroll={(e) => { const s = e.currentTarget, near = s.scrollHeight - s.scrollTop - s.clientHeight < 60; stick.current = near; if (near !== low) setLow(near); if (s.scrollTop < 80 && s.scrollHeight > s.clientHeight) void earlier(); }}>
        <div>
          {chat.from ? <Button look="quiet" className="earlier" disabled={loading || !store.online} onClick={() => void earlier()}>{loading ? t('Loading…') : t('Show earlier messages')}</Button> : null}
          {!list && !error && <p className="hint middle" role="status">{store.online || !store.loaded ? t('Loading…') : t('These messages are not on this device yet. They come when you are online.')}</p>}{error && !list && <p className="hint middle">{error}</p>}
          <ol aria-label={posts ? t('Posts') : t('Messages')}>{out}</ol>
          {list && !list.some((m) => !m.event) && <p className="hint middle">{chat.self ? t('Write down what you want to remember. Only you see this.') : posts ? t('Nothing has been posted here yet. Write the first post.') : t('Say hello.')}</p>}
          {seen && <p className="seen"><Check />{seen}</p>}
        </div>
      </div>
      {!low && <button type="button" className="to-end" onClick={() => { stick.current = true; bottom(); }} aria-label={t('Go to the newest message')} title={t('Go to the newest message')}><ArrowDown /></button>}
      <p className="writing" role="status">{writing.length === 1 ? t('{name} is writing…', { name: writing[0]!.name }) : writing.length > 1 ? t('{names} are writing…', { names: writing.slice(0, 3).map((p) => p.name.split(' ')[0]).join(', ') }) : ''}</p>
      {chat.blocked ? <p className="notice reading">{t('You blocked this person. Nobody can write here.')} <Button onClick={() => void store.change(chat.id, { blocked: false }).catch((e) => toast(messageOf(e), { error: true }))}>{t('Unblock')}</Button></p>
        : <Composer key={chat.id} store={store} chat={chat.id} answer={posts ? null : answer} label={posts ? t('Start a new post') : t('Write a message')} onDone={() => { setAnswer(null); stick.current = true; bottom(); }} focus={!matchMedia('(pointer: coarse)').matches} />}
      <Announce store={store} list={list} />
    </div>
  );
}
/** Who has read the last message this person wrote. */
function lastSeen(store: TeamStore, chat: Chat, list: Message[]): string {
  const m = list.at(-1); if (chat.kind === 'channel' || chat.self || !m || m.by !== store.me.id || m.waiting || m.event) return ''; const who = chat.people?.filter((p) => p.id !== store.me.id && (chat.reads[p.id] ?? 0) >= m.n) ?? [], others = (chat.people?.length ?? 1) - 1;
  return !who.length ? '' : chat.kind === 'direct' ? t('Seen') : who.length === others && others > 1 ? t('Seen by everyone') : t('Seen by {names}', { names: who.map((p) => p.name.split(' ')[0]).join(', ') });
}
/** Says a new message aloud for people who listen to the screen. */
function Announce({ store, list }: { store: TeamStore; list: Message[] | null }) { const last = list?.at(-1), first = useRef(true), [text, setText] = useState(''); useEffect(() => { if (first.current || !last) { if (last) first.current = false; return; } if (last.by !== store.me.id && !last.deleted && !last.event) setText(`${last.name ?? t('Deleted account')}: ${flat(last.body) || t('sent a file')}`); }, [last?.id]); return <p className="sr" role="log" aria-live="polite">{text}</p>; }

/** The answers under a post. Many are folded away, except the newest. */
function Answers({ all, draw, newFrom, aim }: { all: Message[]; draw: (m: Message) => ReactNode; newFrom: number | null; aim: string | null }) {
  const [open, setOpen] = useState(false), show = open || all.length <= 3 || all.slice(0, -2).some((m) => m.id === aim || (newFrom !== null && m.n > newFrom)); if (!all.length) return null;
  return <div className="answers">{!show && <Button look="quiet" onClick={() => setOpen(true)}>{t('Show {n} earlier answers', { n: all.length - 2 })}</Button>}<ol aria-label={t('Answers')}>{(show ? all : all.slice(-2)).map(draw)}</ol></div>;
}

function Item({ m, store, chat, names, joined, lit, last, quoted, onQuote, onAnswer }: { m: Message; store: TeamStore; chat: Chat; names: string[]; joined: boolean; lit: boolean; last: boolean; /** The message this one answers, null when it is not here any more. */ quoted?: Message | null; onQuote: (id: string) => boolean; onAnswer: () => void }) {
  const [near, setNear] = useState(false), [held, setHeld] = useState(false), [editing, setEditing] = useState(false), [asking, setAsking] = useState(false), [sending, setSending] = useState(false), mine = m.by === store.me.id, who = m.name ?? t('Deleted account'), owner = store.team(chat.team)?.people.some((p) => p.id === store.me.id && p.role === 'owner'), run = (work: Promise<unknown>) => void work.catch((e) => toast(messageOf(e), { error: true })), all = store.peopleOf(chat.id), tools = !m.deleted && !m.waiting && !editing && (near || held);
  // On a phone a touch on the message shows what can be done with it, and a touch elsewhere puts that away.
  const row = useRef<HTMLLIElement>(null); useEffect(() => { if (!held) return; const away = (e: PointerEvent) => { if (!row.current?.contains(e.target as Node)) setHeld(false); }; document.addEventListener('pointerdown', away); return () => document.removeEventListener('pointerdown', away); }, [held]);
  return (
    <li ref={row} onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button, form') && !getSelection()?.toString()) setHeld(true); }} id={`m-${m.id}`} className="message" tabIndex={last ? 0 : -1} data-joined={joined || undefined} data-lit={lit || undefined} data-mine={mine || undefined} data-called={(!mine && (m.everyone || m.mentions.includes(store.me.id))) || undefined} aria-label={t('{name}, {time}', { name: who, time: time(m.at) })} onPointerEnter={(e) => { if (e.pointerType !== 'touch') setNear(true); }} onPointerLeave={(e) => { if (e.pointerType !== 'touch') setNear(false); }} onFocus={(e) => { if (e.target.matches(':focus-visible')) setHeld(true); }} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.querySelector('[aria-expanded=true]')) setHeld(false); }}>
      <span className="who-is">{joined ? <time dateTime={m.at}>{time(m.at)}</time> : <Face p={{ id: m.by ?? '', name: who }} here={!mine && !!m.by && store.seen(m.by)} />}</span>
      <div className="talk-said">
        {!joined && <header><b>{who}</b><time dateTime={m.at} title={new Date(m.at).toLocaleString(locale)}>{time(m.at)}</time>{m.edited && <small>{t('changed')}</small>}{m.pinned && <Pin className="is-pinned" aria-label={t('Pinned')} />}</header>}
        {quoted !== undefined && !m.deleted && <button type="button" className="quoted" disabled={!quoted} onClick={() => quoted && onQuote(quoted.id)}>{quoted ? <><b>{quoted.by === store.me.id ? t('You') : quoted.name ?? t('Deleted account')}</b> {quoted.deleted ? t('This message was deleted') : flat(quoted.body).slice(0, 140) || quoted.files.map((f) => f.name).join(', ')}</> : t('An earlier message')}</button>}
        {m.deleted ? <p className="gone">{t('This message was deleted')}</p> : editing ? <Composer store={store} chat={chat.id} edit={m} label={t('Change your message')} onDone={() => setEditing(false)} /> : <>{m.body && <div className="talk-words"><Words body={m.body} names={names} me={store.me.name} />{joined && m.edited && <small>{t('changed')}</small>}</div>}{m.poll && <PollCard m={m} store={store} />}{m.files.length > 0 && <div className="sent-files">{m.files.map((f, i) => <FileCard key={f.id ?? i} f={f} />)}</div>}</>}
        {m.reactions.length > 0 && <div className="reactions" role="group" aria-label={t('Reactions')}>{m.reactions.map((r) => { const by = r.by.map((id) => (id === store.me.id ? t('You') : all.find((p) => p.id === id)?.name ?? t('Somebody'))).join(', '); return <button type="button" key={r.emoji} aria-pressed={r.by.includes(store.me.id)} title={by} onClick={() => run(store.react(m, r.emoji))}>{r.emoji} <span>{r.by.length}</span><span className="sr">{t('from {names}', { names: by })}</span></button>; })}</div>}
        {m.waiting && (m.problem ? <p className="error unsent" role="alert"><TriangleAlert />{t(m.problem)} <Button look="quiet" onClick={() => void store.retry(m.id)}>{t('Try again')}</Button><Button look="quiet" onClick={() => void store.drop(m.id)}>{t('Delete')}</Button></p> : <small className="unsent"><Clock />{store.online ? t('Sending…') : t('Will be sent when you are online')}</small>)}
      </div>
      {tools && <div className="message-tools" role="toolbar" aria-label={t('Message')}>{QUICK.slice(0, 3).map((q) => <IconButton key={q} label={t('Answer with {sign}', { sign: q })} onClick={() => run(store.react(m, q))}><span className="sign">{q}</span></IconButton>)}
        <Popover align="right" label={t('More picture signs')} button={<SmilePlus />}>{(close) => <Signs onPick={(s) => { close(); run(store.react(m, s)); }} />}</Popover><IconButton label={t('Answer')} onClick={onAnswer}><CornerUpLeft /></IconButton>
        <Popover menu align="right" label={t('More')} button={<Ellipsis />}>{() => <>{m.body && <MenuItem icon={<Copy />} onClick={() => navigator.clipboard.writeText(m.body).then(() => toast(t('Copied.')), () => toast(t('The browser does not allow copying here.')))}>{t('Copy the words')}</MenuItem>}<MenuItem icon={m.pinned ? <PinOff /> : <Pin />} onClick={() => run(store.act(m, 'pin', { on: !m.pinned }))}>{m.pinned ? t('Take it off the top') : t('Pin to the top')}</MenuItem>{!m.poll && <MenuItem icon={<Forward />} onClick={() => setSending(true)}>{t('Send on')}</MenuItem>}{mine && !m.poll && <MenuItem icon={<Pencil />} onClick={() => setEditing(true)}>{t('Change')}</MenuItem>}{(mine || owner) && <MenuItem icon={<Trash2 />} onClick={() => setAsking(true)}>{t('Delete')}</MenuItem>}</>}</Popover></div>}
      {asking && <Dialog title={t('Delete this message?')} onClose={() => setAsking(false)}><p>{m.files.length ? t('It disappears for everyone, and people here can no longer open the files through it.') : t('It disappears for everyone.')}</p><footer><Button onClick={() => setAsking(false)}>{t('Keep it')}</Button><Button look="danger" onClick={() => { setAsking(false); run(store.remove(m)); }}>{t('Delete')}</Button></footer></Dialog>}
      {sending && <SendTo store={store} title={t('Send on')} not={null} onClose={() => setSending(false)} onPick={(c) => { setSending(false); void store.send(c.id, { body: m.body, replyTo: null, mentions: [], everyone: false, files: m.files.flatMap((f) => (f.id ? [{ id: f.id, name: f.name, kind: f.kind, role: f.role ?? 'viewer' }] : [])) }); toast(t('Sent to {name}.', { name: store.nameOf(c) })); }} />}
    </li>
  );
}
/** Choosing the chat something goes to. */
export function SendTo({ store, title, not, onPick, onClose, children }: { store: TeamStore; title: string; not: string | null; onPick: (c: Chat) => void; onClose: () => void; children?: ReactNode }) {
  const [q, setQ] = useState(''), name = (c: Chat) => (c.team ? `${store.team(c.team)?.name ?? ''} › ${store.nameOf(c)}` : store.nameOf(c)), all = store.chats.filter((c) => c.id !== not && !c.blocked && name(c).toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => (b.last?.at ?? b.at).localeCompare(a.last?.at ?? a.at));
  return <Dialog title={title} onClose={onClose}>{children}<input type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Find a chat')} placeholder={t('Find a chat')} /><ul className="found-list" aria-label={t('Chats')}>{all.slice(0, 30).map((c) => <li key={c.id}><button type="button" onClick={() => onPick(c)}><Face p={{ id: c.id, name: name(c) }} /><b>{name(c)}</b></button></li>)}{!all.length && <li className="hint">{t('No chats found. Start one in Teams first.')}</li>}</ul></Dialog>;
}
