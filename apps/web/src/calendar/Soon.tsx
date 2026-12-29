/** Reminders over everything else, and what comes today on Home. */
import { Bell, CalendarDays, Video, X } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { t } from '../i18n.ts';
import { go } from '../router.ts';
import type { TeamStore } from '../teams/store.ts';
import { Button, IconButton } from '../ui/kit.tsx';
import { clock, near, untilWords } from './say.ts';
import { here, today, type CalendarStore, type Shown } from './store.ts';
import { localTime } from '@baobab/calendar';

const useTick = () => { const [, set] = useState(0); useEffect(() => { const x = setInterval(() => set((n) => n + 1), 20_000); return () => clearInterval(x); }, []); };
function Join({ s, teams, done }: { s: Shown; teams: TeamStore; done?: () => void }) { const c = teams.chat(s.event.chat); return c ? <Button look="green" icon={<Video />} onClick={() => { done?.(); go(`/teams/${c.id}`); if (teams.line.chat !== c.id) void teams.line.start(c.id, false); }}>{t('Join the call')}</Button> : null; }
export function Reminders({ store, teams }: { store: CalendarStore; teams: TeamStore }) {
  useTick(); useSyncExternalStore(store.subscribe, store.snapshot); if (!store.reminders.length) return null;
  return <section className="cal-reminders" role="alert" aria-label={t('Reminders')}>{store.reminders.slice(-4).map((r) => { const close = () => store.dismiss(r.id); return <div key={r.id} data-color={r.what.color}><Bell /><div><b>{r.what.title || t('No title')}</b><small>{r.what.allDay ? near(r.what.start, today()) : `${untilWords(r.what.from - Date.now())}, ${clock(localTime(r.what.from, here))}`}{r.what.place && ` · ${r.what.place}`}</small><span><Join s={r.what} teams={teams} done={close} /><Button onClick={() => { close(); go(`/calendar/${r.what.event.id}`); }}>{t('Open')}</Button><Button onClick={() => store.later(r, 5)}>{t('In 5 minutes again')}</Button></span></div><IconButton label={t('Close the reminder')} onClick={close}><X /></IconButton></div>; })}</section>;
}
/** The rest of today, or what comes next in the week. */
export function Soon({ store, teams }: { store: CalendarStore; teams: TeamStore }) {
  useTick(); useSyncExternalStore(store.subscribe, store.snapshot); const now = Date.now(), all = store.between(now, now + 7 * 86_400_000).filter((s) => s.to > now), list = all.sort((a, b) => a.from - b.from).slice(0, 3), asked = store.asked.length; if (!list.length && !asked) return null;
  return <section className="cal-soon" aria-label={t('Coming up')}><h2><CalendarDays />{t('Coming up')}</h2><ul>{list.map((s) => <li key={s.id} data-color={s.color}><a href={`/calendar/${s.event.id}`} onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go(`/calendar/${s.event.id}`); } }}><b>{s.title || t('No title')}</b><small>{s.from <= now ? (s.allDay ? t('Today') : t('Now')) : near(s.allDay ? s.start : localTime(s.from, here).slice(0, 10), today())}{!s.allDay && `, ${clock(localTime(s.from, here))}`}</small></a>{!s.allDay && s.from - now < 900_000 && <Join s={s} teams={teams} />}</li>)}{asked > 0 && <li><a href="/calendar" onClick={(e) => { if (!e.ctrlKey && !e.metaKey) { e.preventDefault(); go('/calendar'); } }}><b>{asked === 1 ? t('1 invitation') : t('{n} invitations', { n: asked })}</b><small>{t('waits for your answer')}</small></a></li>}</ul></section>;
}
