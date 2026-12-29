/** What people say about themselves: whether they want to be disturbed, with a few words, for a time. */
import './look.css';
import { useState } from 'react';
import { api, messageOf } from '../api.ts';
import { locale, t } from '../i18n.ts';
import { Button, Field, Popover, toast } from '../ui/kit.tsx';
import type { Status, TeamStore } from './store.ts';

export const STATE_NAMES = { free: 'Free to talk', busy: 'Busy', quiet: 'Do not disturb', away: 'Be right back' } as const;
const HINTS: Record<Status['state'], string> = { free: 'Notices and calls reach you.', busy: 'Others see it. Notices still reach you.', quiet: 'No notices and no ringing. Messages wait for you, and reminders still come.', away: 'Others see that you may not answer at once.' };
/** The words under somebody's name. */
type Doing = ReturnType<TeamStore['doing']>;
/** What somebody does now, by their calls and their calendar. */
const doingText = (d: NonNullable<Doing>) => (d.what === 'call' ? t('In a call') : d.until - Date.now() < 12 * 3_600_000 ? t('In an event until {time}', { time: moment(new Date(d.until).toISOString()) }) : t('In an event'));
export function statusText(s: Status | null, here: boolean, doing: Doing = null): string {
  const state = doing ? (here || doing.what === 'call' ? doingText(doing) : `${t('Not online')} · ${doingText(doing)}`) : s && s.state !== 'free' && (here || s.state === 'quiet') ? t(STATE_NAMES[s.state]) : here ? t('Online') : t('Not online'); return s?.words ? `${state} · ${s.words}` : state;
}
const moment = (iso: string) => { const d = new Date(iso); return d.toLocaleString(locale, d.toDateString() === new Date().toDateString() ? { hour: 'numeric', minute: '2-digit' } : { weekday: 'long', hour: 'numeric', minute: '2-digit' }); };
const ends = (how: string): string | null => { const d = new Date(); if (how === 'half') d.setMinutes(d.getMinutes() + 30); else if (how === 'hour') d.setHours(d.getHours() + 1); else if (how === 'four') d.setHours(d.getHours() + 4); else if (how === 'day') d.setHours(24, 0, 0, 0); else if (how === 'week') { d.setHours(24, 0, 0, 0); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); } else return null; return d.toISOString(); };

export function MyStatus({ store }: { store: TeamStore }) {
  const now = store.statusOf(store.me.id), doing = store.doing(store.me.id), said = doing ? t(doing.what === 'call' ? 'In a call' : 'In an event') : t(STATE_NAMES[now?.state ?? 'free']);
  return <Popover label={t('My status: {state}', { state: said })} align="right" className="my-state" button={<><i className="dot" data-state={store.online ? doing?.what ?? now?.state ?? 'free' : 'gone'} aria-hidden="true" /><span>{said}</span></>}>{(close) => <Choose store={store} now={now} close={close} />}</Popover>;
}
function Choose({ store, now, close }: { store: TeamStore; now: Status | null; close: () => void }) {
  const [state, setState] = useState<Status['state']>(now?.state ?? 'free'), [words, setWords] = useState(now?.words ?? ''), [how, setHow] = useState(now ? 'as' : 'day'), [busy, setBusy] = useState(false), plain = state === 'free' && !words.trim();
  const save = async (s: Status) => { setBusy(true); try { await api('PUT', '/me/status', s); close(); } catch (e) { toast(messageOf(e), { error: true }); } finally { setBusy(false); } };
  return <form className="my-status" onSubmit={(e) => { e.preventDefault(); void save({ state, words: words.trim(), until: plain ? null : how === 'as' ? now?.until ?? null : ends(how) }); }}>
    <fieldset className="plain"><legend>{t('My status')}</legend>{(Object.keys(STATE_NAMES) as Status['state'][]).map((s) => <label key={s} className="state"><input type="radio" name="state" value={s} checked={state === s} onChange={() => setState(s)} /><i className="dot" data-state={s} aria-hidden="true" /><span><b>{t(STATE_NAMES[s])}</b><small>{t(HINTS[s])}</small></span></label>)}</fieldset>
    <Field label={t('In a few words')} maxLength={80} value={words} placeholder={t('In the field until three')} onChange={(e) => setWords(e.target.value)} />
    {!plain && <label className="field">{t('For how long')}<select value={how} onChange={(e) => setHow(e.target.value)}>{now && <option value="as">{now.until ? t('As now, until {time}', { time: moment(now.until) }) : t('As now, until I change it')}</option>}<option value="half">{t('30 minutes')}</option><option value="hour">{t('1 hour')}</option><option value="four">{t('4 hours')}</option><option value="day">{t('Today')}</option><option value="week">{t('This week')}</option><option value="ever">{t('Until I change it')}</option></select></label>}
    <label className="forms-switch"><input type="checkbox" checked={store.follows} disabled={!store.online} onChange={(e) => void store.setFollows(e.target.checked).catch((x) => toast(messageOf(x), { error: true }))} /><span>{t('Follow my calls and my calendar')}<small>{t('While you are free, others see “In a call” or “In an event”, never with whom or what. Events only show to your teams, if your calendar allows it.')}</small></span></label>
    <p className="hint">{t('Seen by people who share a chat or a team with you.')}</p>
    <footer>{now && <Button disabled={busy} onClick={() => void save({ state: 'free', words: '', until: null })}>{t('Take it away')}</Button>}<Button type="submit" look="primary" disabled={busy || !store.online}>{t('Save')}</Button></footer></form>;
}
