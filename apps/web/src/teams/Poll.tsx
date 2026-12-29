/** Questions to everyone in a chat, and the messages that stay in reach at its top. */
import { Pin, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, messageOf } from '../api.ts';
import { t } from '../i18n.ts';
import { Button, Dialog, Field, IconButton, Popover, toast } from '../ui/kit.tsx';
import type { Chat, Message, TeamStore } from './store.ts';
import { flat } from './words.ts';

export function NewPoll({ onSend, onClose }: { onSend: (question: string, poll: { choices: string[]; many: boolean }) => void; onClose: () => void }) {
  const [choices, setChoices] = useState([{ id: 0, text: '' }, { id: 1, text: '' }, { id: 2, text: '' }]), [many, setMany] = useState(false), [error, setError] = useState(''), next = useRef(3), last = useRef<HTMLInputElement>(null), grow = useRef(false); useEffect(() => { if (grow.current) { grow.current = false; last.current?.focus(); } }, [choices.length]);
  const add = () => { if (choices.length < 12) { grow.current = true; setChoices([...choices, { id: next.current++, text: '' }]); } };
  return <Dialog title={t('Ask everyone here')} onClose={onClose}><form className="new-poll" onSubmit={(e) => { e.preventDefault(); /* The window lies inside the box for messages. */ e.stopPropagation(); const question = String(new FormData(e.currentTarget).get('question')).trim(), all = choices.map((c) => c.text.trim()).filter(Boolean); if (all.length < 2) { setError(t('Write at least two choices.')); return; } if (new Set(all.map((c) => c.toLowerCase())).size < all.length) { setError(t('Two choices are the same.')); return; } onSend(question, { choices: all, many }); }}>
    <Field label={t('Question')} name="question" required maxLength={500} autoFocus placeholder={t('When do we meet?')} />
    <fieldset><legend>{t('Choices')}</legend>{choices.map((c, i) => <div key={c.id}><input ref={i === choices.length - 1 ? last : undefined} value={c.text} maxLength={200} aria-label={t('Choice {n}', { n: i + 1 })} onChange={(e) => setChoices(choices.map((x) => (x.id === c.id ? { ...x, text: e.target.value } : x)))} onKeyDown={(e) => { if (e.key === 'Enter' && i === choices.length - 1 && c.text.trim()) { e.preventDefault(); add(); } }} />{choices.length > 2 && <IconButton label={t('Take choice {n} away', { n: i + 1 })} onClick={() => setChoices(choices.filter((x) => x.id !== c.id))}><X /></IconButton>}</div>)}{choices.length < 12 && <Button look="quiet" icon={<Plus />} onClick={add}>{t('Another choice')}</Button>}</fieldset>
    <label className="check"><input type="checkbox" checked={many} onChange={(e) => setMany(e.target.checked)} />{t('People may choose more than one')}</label><p className="hint">{t('Everyone in the chat sees who chose what.')}</p>
    {error && <p className="error" role="alert">{t(error)}</p>}<footer><Button onClick={onClose}>{t('Cancel')}</Button><Button type="submit" look="primary">{t('Send')}</Button></footer></form></Dialog>;
}

export function PollCard({ m, store }: { m: Message; store: TeamStore }) {
  const poll = m.poll!, me = store.me.id, mine = poll.votes.flatMap((v, i) => (v.includes(me) ? [i] : [])), people = new Set(poll.votes.flat()).size, most = Math.max(0, ...poll.votes.map((v) => v.length)), all = store.peopleOf(m.chat), still = poll.closed || !!m.waiting || !!store.chat(m.chat)?.blocked;
  const vote = (i: number) => { const next = poll.many ? (mine.includes(i) ? mine.filter((x) => x !== i) : [...mine, i]) : mine.includes(i) ? [] : [i]; void store.act(m, 'vote', { choices: next }).catch((e) => toast(messageOf(e), { error: true })); };
  return <div className="poll" role="group" aria-label={t('Poll')}>{poll.choices.map((c, i) => { const v = poll.votes[i] ?? [], names = v.map((id) => (id === me ? t('You') : all.find((p) => p.id === id)?.name ?? t('Somebody'))).join(', '), part = people ? Math.round((v.length / people) * 100) : 0; return <button type="button" key={i} aria-pressed={mine.includes(i)} disabled={still} data-most={(poll.closed && most > 0 && v.length === most) || undefined} title={names} onClick={() => vote(i)}><span className="poll-bar" style={{ width: `${part}%` }} /><span className="poll-mark" data-many={poll.many || undefined} aria-hidden="true" /><span className="poll-words">{c}</span><b>{v.length}</b>{names && <span className="sr">{t('from {names}', { names })}</span>}</button>; })}
    <small>{poll.closed ? t('This poll has ended.') : poll.many ? t('Choose one or more.') : t('Choose one.')} {people === 1 ? t('1 person has chosen.') : t('{n} people have chosen.', { n: people })}</small>{m.by === me && !m.waiting && <Button look="quiet" onClick={() => void store.act(m, 'poll', { closed: !poll.closed }).catch((e) => toast(messageOf(e), { error: true }))}>{poll.closed ? t('Open it again') : t('End the poll')}</Button>}</div>;
}

const shortly = (m: Message) => flat(m.body).slice(0, 160) || m.files.map((f) => f.name).join(', ');
/** The newest pinned message, and behind it all others. */
export function Pinned({ store, chat, onOpen }: { store: TeamStore; chat: Chat; onOpen: (m: Message) => void }) {
  const [list, setList] = useState<Message[]>([]); useEffect(() => { let on = true; api<Message[]>('GET', `/chats/${chat.id}/pinned`).then((r) => { if (on) setList(r); }).catch(() => {}); return () => { on = false; }; }, [chat.id, store.online, store.pins]);
  const off = (m: Message) => void store.act(m, 'pin', { on: false }).catch((e) => toast(messageOf(e), { error: true })); if (!list.length) return null; const m = list[0]!;
  return <div className="pinned" role="region" aria-label={t('Pinned messages')}><Pin /><button type="button" onClick={() => onOpen(m)}><b>{m.name ?? t('Deleted account')}</b> {shortly(m)}</button>{list.length > 1 ? <Popover align="right" label={t('All {n} pinned messages', { n: list.length })} button={<span>{t('{n} pinned', { n: list.length })}</span>}>{(close) => <ul className="pinned-list">{list.map((x) => <li key={x.id}><button type="button" onClick={() => { close(); onOpen(x); }}><b>{x.name ?? t('Deleted account')}</b><span>{shortly(x)}</span></button><IconButton label={t('Take it off the top')} onClick={() => off(x)}><X /></IconButton></li>)}</ul>}</Popover> : <IconButton label={t('Take it off the top')} onClick={() => off(m)}><X /></IconButton>}</div>;
}
